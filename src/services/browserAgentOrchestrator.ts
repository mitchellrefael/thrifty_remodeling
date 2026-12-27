import {
  ActiveAgentMeta,
  AgentId,
  AgentNetworkSpec,
  OrderItem,
  ProductItem,
} from '../types';
import { executeProtectedSiteAction } from './siteActionsRuntime';
import {
  recordTrustTraceEvent,
  updateTraceRoutingState,
  upsertContactedOrigin,
} from './trustTraceService';
import { parsePositiveFiniteAmount } from '../utils/securityValidation';

const MAX_PROMPT_CHARS = 1000;
const MAX_TOOL_CALLS_PER_TURN = 2;

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timer);
  }
}

function validateAgentNetworkSpec(candidate: any): candidate is AgentNetworkSpec {
  if (!candidate || typeof candidate !== 'object') return false;
  if (!candidate.network || typeof candidate.network.entry_agent !== 'string') return false;
  const maxDepth = candidate.network.max_delegation_depth;
  if (typeof maxDepth !== 'number' || !Number.isFinite(maxDepth) || maxDepth < 1 || maxDepth > 5) {
    return false;
  }
  if (!candidate.agents || typeof candidate.agents !== 'object') return false;
  if (!candidate.agents[candidate.network.entry_agent]) return false;
  return true;
}

export type RouterMode = 'default_llm_router' | 'browser_static_router';

export interface BrowserOrchestrationResult {
  reply: string;
  activeAgent: ActiveAgentMeta;
  delegation: {
    from: AgentId;
    to: AgentId;
    reason: string;
  } | null;
  executedTool: {
    name: string;
    arguments: Record<string, any>;
    result: any;
    mcpServerEndpoint?: string;
  } | null;
  runtime: {
    executionLocation: 'browser_js';
    routerUsed: RouterMode;
    model: string;
    hops: AgentId[];
    durationMs: number;
  };
}

interface LlmFunctionCall {
  id?: string;
  name: string;
  args?: Record<string, any>;
}

interface LlmRouterResponse {
  available: boolean;
  model?: string;
  text?: string;
  functionCalls?: LlmFunctionCall[];
  candidateContent?: any;
  reason?: string;
}

const CONCIERGE_TOOL_DECLARATIONS = [
  {
    name: 'search_marketplace',
    description:
      'Search available pre-loved authentic items in the Thrifty catalog by keyword, brand, category, or max price.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Brand or product search keyword' },
        category: {
          type: 'STRING',
          description:
            'Optional category (Designer Bags, Sneakers, Vintage Streetwear, Watches & Jewelry, Collectibles & Cameras, Electronics & Audio, Vintage Books, Designer Clothes, Toys, Shoes)',
        },
        maxPrice: { type: 'NUMBER', description: 'Optional maximum price in USD' },
      },
      required: ['query'],
    },
  },
  {
    name: 'delegate_to_vericheck',
    description:
      'Delegate authenticity checks, serial number / hologram verification, hallmark analysis, condition grading, or certificate lookups to the vericheck specialist agent.',
    parameters: {
      type: 'OBJECT',
      properties: {
        task: { type: 'STRING', description: 'Specific verification request for vericheck' },
        brand: { type: 'STRING', description: 'Brand name if mentioned' },
        serialCode: { type: 'STRING', description: 'Serial number or date code if provided' },
      },
      required: ['task'],
    },
  },
  {
    name: 'delegate_to_escrow',
    description:
      'Delegate order tracking, escrow vault protection, 48-hour inspection countdowns, fund releases, and refund guarantee questions to the escrow specialist agent.',
    parameters: {
      type: 'OBJECT',
      properties: {
        task: { type: 'STRING', description: 'Specific escrow or order tracking request' },
        orderId: { type: 'STRING', description: 'Order ID such as ORD-98421 if mentioned' },
      },
      required: ['task'],
    },
  },
  {
    name: 'delegate_to_valuation_negotiator',
    description:
      'Delegate resale valuation, fair price benchmarking, and buyer/seller offer negotiation strategy to the valuation_negotiator specialist agent.',
    parameters: {
      type: 'OBJECT',
      properties: {
        task: { type: 'STRING', description: 'Specific pricing or negotiation request' },
        brand: { type: 'STRING', description: 'Brand or item mentioned' },
        offerAmount: { type: 'NUMBER', description: 'Proposed offer amount in USD if provided' },
      },
      required: ['task'],
    },
  },
];

const SPECIALIST_TOOL_DECLARATIONS: Record<
  Exclude<AgentId, 'thrifty_concierge'>,
  Array<Record<string, any>>
> = {
  vericheck: [
    {
      name: 'verify_serial_archive',
      description:
        'Forensically look up a luxury serial number, hologram prefix, or factory code against vintage manufacturing archives.',
      parameters: {
        type: 'OBJECT',
        properties: {
          brand: { type: 'STRING', description: 'Brand name (e.g. Maison Varenne, Kestrel Horology, Veloce Kicks, NordOptik)' },
          serialCode: {
            type: 'STRING',
            description: 'Serial code, hologram prefix, or factory batch code',
          },
        },
        required: ['brand', 'serialCode'],
      },
    },
    {
      name: 'inspect_authenticity_certificate',
      description:
        'Look up an item authenticity certificate and 4-point forensic inspection summary from the server-side VeriCheck MCP server.',
      parameters: {
        type: 'OBJECT',
        properties: {
          query: { type: 'STRING', description: 'Item title, brand, or certificate number' },
        },
        required: ['query'],
      },
    },
    {
      name: 'score_authenticity_signals',
      description:
        'Invoke the server-side VeriCheck MCP server to compute a proprietary authenticity score and risk status.',
      parameters: {
        type: 'OBJECT',
        properties: {
          brand: { type: 'STRING', description: 'Brand name' },
          serialQuality: { type: 'STRING', description: 'CLEAN, WORN, MISSING, or SUSPICIOUS' },
          hardwareQuality: { type: 'STRING', description: 'CLEAN, WORN, or SUSPICIOUS' },
          stitchingQuality: { type: 'STRING', description: 'CLEAN, MINOR_VARIANCE, or IRREGULAR' },
          materialQuality: { type: 'STRING', description: 'GENUINE_PATINA or SYNTHETIC_SHEEN' },
        },
        required: ['brand'],
      },
    },
  ],
  escrow: [
    {
      name: 'check_escrow_status',
      description:
        'Lookup the live escrow vault status, courier tracking number, and 48-hour inspection countdown for an order.',
      parameters: {
        type: 'OBJECT',
        properties: {
          orderId: { type: 'STRING', description: 'Order identifier such as ORD-98421' },
        },
        required: ['orderId'],
      },
    },
    {
      name: 'explain_escrow_policy',
      description:
        'Retrieve official Thrifty escrow vault protection rules, 48-hour inspection window, and refund guarantees.',
      parameters: {
        type: 'OBJECT',
        properties: {
          topic: {
            type: 'STRING',
            description: 'Specific policy aspect such as refund, payout, or inspection',
          },
        },
        required: ['topic'],
      },
    },
    {
      name: 'lock_escrow_balance',
      description:
        'Local site action (enforces runtime-owned user approval before write) to lock funds from the buyer Escrow Balance.',
      parameters: {
        type: 'OBJECT',
        properties: {
          amount: { type: 'NUMBER', description: 'USD amount to lock from Escrow Balance (up to 3250)' },
          reason: { type: 'STRING', description: 'Purpose or item label for the escrow lock' },
        },
        required: ['amount'],
      },
    },
    {
      name: 'release_escrow_funds',
      description:
        'Local site action (enforces runtime-owned user approval before write) to release vaulted escrow funds for a delivered order.',
      parameters: {
        type: 'OBJECT',
        properties: {
          orderId: { type: 'STRING', description: 'Order identifier such as ORD-98421' },
        },
        required: ['orderId'],
      },
    },
  ],
  valuation_negotiator: [
    {
      name: 'evaluate_market_offer',
      description:
        'Evaluate a buyer offer against an item listing price and verified secondary market valuation band.',
      parameters: {
        type: 'OBJECT',
        properties: {
          itemQuery: { type: 'STRING', description: 'Item brand or title in catalog' },
          offerAmount: { type: 'NUMBER', description: 'Buyer offer in USD' },
        },
        required: ['itemQuery'],
      },
    },
    {
      name: 'compare_catalog_valuation',
      description:
        'Retrieve verified market min/max/recommended valuation bands for items in the Thrifty catalog.',
      parameters: {
        type: 'OBJECT',
        properties: {
          itemQuery: { type: 'STRING', description: 'Item brand or title' },
        },
        required: ['itemQuery'],
      },
    },
  ],
};

let cachedNetworkSpec: AgentNetworkSpec | null = null;

export async function loadStaticAgentNetwork(forceRefresh = false): Promise<AgentNetworkSpec> {
  if (cachedNetworkSpec && !forceRefresh) {
    return cachedNetworkSpec;
  }
  const res = await fetchWithTimeout('/agent-network.json', {}, 6000);
  if (!res.ok) {
    throw new Error(`Failed to fetch /agent-network.json (${res.status})`);
  }
  const spec = await res.json();
  if (!validateAgentNetworkSpec(spec)) {
    recordTrustTraceEvent({
      category: 'FAIL_CLOSED',
      outcome: 'FAIL_CLOSED',
      title: 'Invalid Static Agent Network Spec',
      detail: 'Fetched /agent-network.json failed schema or max_delegation_depth validation.',
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
      errorCode: 'ERR_INVALID_AGENT_NETWORK',
    });
    throw new Error('Published /agent-network.json failed strict schema validation.');
  }
  cachedNetworkSpec = spec;
  return spec;
}

async function fetchBrowserDomainState(): Promise<{
  items: ProductItem[];
  orders: OrderItem[];
}> {
  const [itemsRes, ordersRes] = await Promise.all([
    fetchWithTimeout('/api/items', {}, 6000).catch(() => null),
    fetchWithTimeout('/api/orders', {}, 6000).catch(() => null),
  ]);

  const itemsJson = itemsRes && itemsRes.ok ? await itemsRes.json().catch(() => ({ items: [] })) : { items: [] };
  const ordersJson = ordersRes && ordersRes.ok ? await ordersRes.json().catch(() => ({ orders: [] })) : { orders: [] };

  return {
    items: Array.isArray(itemsJson.items) ? itemsJson.items : [],
    orders: Array.isArray(ordersJson.orders) ? ordersJson.orders : [],
  };
}

function buildAgentMeta(spec: AgentNetworkSpec, agentId: AgentId): ActiveAgentMeta {
  const node = spec.agents[agentId];
  return {
    id: node.id,
    displayName: node.display_name,
    role: node.role,
  };
}

// Visitor-side tool execution engines over live marketplace & escrow data
function executeSearchMarketplaceInBrowser(
  items: ProductItem[],
  args: { query?: string; category?: string; maxPrice?: number }
) {
  const query = (args.query || '').toLowerCase();
  const category = (args.category || '').toLowerCase();
  const maxPrice = args.maxPrice ? Number(args.maxPrice) : undefined;

  const matched = items
    .filter((i) => {
      const matchQ =
        !query ||
        query === 'all' ||
        i.title.toLowerCase().includes(query) ||
        i.brand.toLowerCase().includes(query) ||
        i.category.toLowerCase().includes(query);
      const matchCat = !category || i.category.toLowerCase().includes(category);
      const matchPrice = !maxPrice || i.price <= maxPrice;
      return matchQ && matchCat && matchPrice;
    })
    .slice(0, 3);

  return {
    itemsFoundCount: matched.length,
    items: matched.map((i) => ({
      id: i.id,
      title: i.title,
      brand: i.brand,
      price: i.price,
      condition: i.condition,
      authenticityScore: i.authenticity.authenticityScore,
      certificateNumber: i.authenticity.certificateNumber,
      status: i.status,
    })),
  };
}

// Typed MCP JSON-RPC 2.0 Client for server-side proprietary AI VeriCheck
async function callVericheckMcpTool(
  endpoint: string,
  toolName: string,
  args: Record<string, any>
): Promise<Record<string, any>> {
  const res = await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: `vericheck-${Date.now()}`,
        method: 'tools/call',
        params: {
          name: toolName,
          arguments: args,
        },
      }),
    },
    8000
  );

  const selfOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://thrifty.local';
  upsertContactedOrigin({
    origin: selfOrigin,
    label: `VeriCheck MCP (${endpoint})`,
    status: 'TRUSTED_SELF',
    transport: 'streamable-http-jsonrpc',
  });
  recordTrustTraceEvent({
    category: 'ORIGIN_CONTACT',
    outcome: res.ok ? 'OK' : 'FAIL_CLOSED',
    title: `Server MCP Call: ${toolName}`,
    detail: `Dispatched proprietary VeriCheck check to ${endpoint} on first-party origin.`,
    activeAgent: 'vericheck',
    origin: selfOrigin,
  });

  if (!res.ok) {
    throw new Error(`VeriCheck MCP server returned HTTP ${res.status}`);
  }

  const rpc = await res.json();
  if (rpc.error) {
    throw new Error(rpc.error.message || 'VeriCheck MCP tool error');
  }
  if (rpc.result?.structuredContent) {
    return rpc.result.structuredContent;
  }
  const textPayload = rpc.result?.content?.[0]?.text;
  return textPayload ? JSON.parse(textPayload) : {};
}

function executeCheckEscrowStatusInBrowser(orders: OrderItem[], orderIdRaw: string) {
  const orderId = (orderIdRaw || '').toUpperCase().trim();
  const foundOrder =
    orders.find((o) => o.id.toUpperCase() === orderId) ||
    (orderId === '' ? orders[0] : undefined);

  if (foundOrder) {
    return {
      found: true,
      orderId: foundOrder.id,
      productTitle: foundOrder.productTitle,
      status: foundOrder.status,
      trackingNumber: foundOrder.trackingNumber,
      escrowHoursRemaining: foundOrder.escrowReleaseCountdownHours,
      totalVaulted: foundOrder.totalAmount,
      estimatedDelivery: foundOrder.estimatedDelivery,
    };
  }
  return {
    found: false,
    message: `No active order matching ${orderId} was found in the escrow vault registry.`,
  };
}

function executeEvaluateOfferInBrowser(
  items: ProductItem[],
  itemQuery: string,
  offerAmount?: number
) {
  const q = (itemQuery || '').toLowerCase();
  const item =
    items.find((i) => i.title.toLowerCase().includes(q) || i.brand.toLowerCase().includes(q)) ||
    items[0];

  if (!item) {
    return {
      error: 'Catalog items unavailable for valuation comparison.',
    };
  }

  const val = item.authenticity.marketValuation;
  const offer =
    offerAmount && offerAmount > 0 ? Number(offerAmount) : Math.round(item.price * 0.88);
  const discountPct = Math.round(((item.price - offer) / item.price) * 100);
  const isWithinBand = offer >= val.min;
  const suggestedCounter =
    offer >= item.price
      ? item.price
      : isWithinBand
      ? Math.round((item.price + offer) / 2)
      : Math.max(val.min, Math.round(item.price * 0.92));

  return {
    itemId: item.id,
    itemTitle: item.title,
    brand: item.brand,
    askingPrice: item.price,
    offerAmount: offer,
    discountPercent: discountPct,
    marketMin: val.min,
    marketMax: val.max,
    recommendedPrice: val.recommendedPrice,
    suggestedCounterPrice: suggestedCounter,
    assessment: isWithinBand ? 'FAIR_WITHIN_MARKET_BAND' : 'BELOW_MARKET_FLOOR',
    draftReply: `Thank you for your offer of $${offer.toLocaleString()} on this AI-certified ${item.brand} (${item.authenticity.authenticityScore}% verified, ${item.condition}). Given the verified market range of $${val.min.toLocaleString()}–$${val.max.toLocaleString()} and $0-fee escrow protection, I can meet you at $${suggestedCounter.toLocaleString()}.`,
  };
}

// Call stateless default LLM model router (no server-side agent state or orchestration)
async function callDefaultLlmRouter(
  endpoint: string,
  payload: {
    model: string;
    systemInstruction: string;
    contents: any[];
    tools: Array<{ functionDeclarations: Array<Record<string, any>> }>;
  }
): Promise<LlmRouterResponse> {
  try {
    const res = await fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      10000
    );
    if (!res.ok) {
      return { available: false, reason: `http_${res.status}` };
    }
    return (await res.json()) as LlmRouterResponse;
  } catch (err: any) {
    return {
      available: false,
      reason: err?.name === 'AbortError' ? 'llm_timeout' : 'network_error',
    };
  }
}

// Visitor-side deterministic static graph fallback (zero LLM calls; proprietary VeriCheck still runs via server MCP)
async function runBrowserStaticRouter(
  spec: AgentNetworkSpec,
  message: string,
  items: ProductItem[],
  orders: OrderItem[],
  startedAt: number
): Promise<BrowserOrchestrationResult> {
  const lower = message.toLowerCase();
  const entryId = spec.network.entry_agent;
  const vericheckMcpEndpoint = spec.agents.vericheck?.mcp_server || '/api/mcp/vericheck';

  if (
    lower.includes('escrow') ||
    lower.includes('ord-') ||
    lower.includes('order') ||
    lower.includes('track') ||
    lower.includes('refund') ||
    lower.includes('release') ||
    lower.includes('lock') ||
    lower.includes('balance')
  ) {
    // Write Action 1: Lock Escrow Balance (requires runtime-owned user confirmation)
    if (lower.includes('lock') && (lower.includes('escrow') || lower.includes('balance') || lower.includes('3250') || lower.includes('3,250'))) {
      const amtMatch = message.replace(/,/g, '').match(/\$?\s*(\d{2,6})/);
      const balanceRes = await fetchWithTimeout('/api/escrow/balance', {}, 6000)
        .then((r) => r.json())
        .catch(() => ({ balance: 3250 }));
      const currentBalance = Number(balanceRes.balance ?? 3250);
      const parsedAmount = amtMatch
        ? parsePositiveFiniteAmount(amtMatch[1], 1_000_000)
        : parsePositiveFiniteAmount(currentBalance, 1_000_000);
      const amount = parsedAmount ?? currentBalance;

      const outcome = await executeProtectedSiteAction('lock_escrow_balance', {
        summary: `Lock $${amount.toLocaleString()} from your $${currentBalance.toLocaleString()} Escrow Balance into a protected neutral escrow hold.`,
        targetLabel: `$${currentBalance.toLocaleString()} Escrow Balance`,
        amountUsd: amount,
        currentBalanceUsd: currentBalance,
        initiatedBy: 'browser_agent',
        payload: {
          amount,
          reason: 'Agent-assisted Escrow Balance Lock',
        },
      });

      return {
        reply: outcome.message,
        activeAgent: buildAgentMeta(spec, 'escrow'),
        delegation: {
          from: entryId,
          to: 'escrow',
          reason: 'Protected local site action lock_escrow_balance routed with runtime user approval',
        },
        executedTool: {
          name: 'lock_escrow_balance',
          arguments: { amount },
          result: outcome,
        },
        runtime: {
          executionLocation: 'browser_js',
          routerUsed: 'browser_static_router',
          model: 'deterministic_static_router',
          hops: [entryId, 'escrow'],
          durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
        },
      };
    }

    // Write Action 2: Release Escrow Funds (requires runtime-owned user confirmation)
    if (lower.includes('release')) {
      const orderMatch = message.match(/ord-\d+/i);
      const orderId = orderMatch ? orderMatch[0].toUpperCase() : orders[0]?.id || 'ORD-98421';
      const targetOrder = orders.find((o) => o.id.toUpperCase() === orderId);

      const outcome = await executeProtectedSiteAction('release_escrow_funds', {
        summary: `Finalize inspection and release $${(targetOrder?.totalAmount ?? 0).toLocaleString()} vaulted escrow funds for order ${orderId} to the seller.`,
        targetLabel: orderId,
        amountUsd: targetOrder?.totalAmount,
        endpointOverride: `/api/orders/${orderId}/release-funds`,
        initiatedBy: 'browser_agent',
        payload: { orderId },
      });

      return {
        reply: outcome.message,
        activeAgent: buildAgentMeta(spec, 'escrow'),
        delegation: {
          from: entryId,
          to: 'escrow',
          reason: 'Protected local site action release_escrow_funds routed with runtime user approval',
        },
        executedTool: {
          name: 'release_escrow_funds',
          arguments: { orderId },
          result: outcome,
        },
        runtime: {
          executionLocation: 'browser_js',
          routerUsed: 'browser_static_router',
          model: 'deterministic_static_router',
          hops: [entryId, 'escrow'],
          durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
        },
      };
    }

    const orderMatch = message.match(/ord-\d+/i);
    const orderId = orderMatch ? orderMatch[0].toUpperCase() : 'ORD-98421';
    const result = executeCheckEscrowStatusInBrowser(orders, orderId);
    return {
      reply: result.found
        ? `Order ${result.orderId} (${result.productTitle}) is currently ${result.status} with $${result.totalVaulted?.toLocaleString()} protected in escrow and ${result.escrowHoursRemaining}h remaining in your 48-hour inspection window.`
        : result.message || 'No matching order found.',
      activeAgent: buildAgentMeta(spec, 'escrow'),
      delegation: {
        from: entryId,
        to: 'escrow',
        reason: 'Escrow vault & order tracking query routed in browser static graph',
      },
      executedTool: {
        name: 'check_escrow_status',
        arguments: { orderId },
        result,
      },
      runtime: {
        executionLocation: 'browser_js',
        routerUsed: 'browser_static_router',
        model: 'deterministic_static_router',
        hops: [entryId, 'escrow'],
        durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      },
    };
  }

  if (
    lower.includes('serial') ||
    lower.includes('authentic') ||
    lower.includes('verify') ||
    lower.includes('fake') ||
    lower.includes('replica') ||
    lower.includes('certificate') ||
    lower.includes('score') ||
    lower.includes('3xxxxxx')
  ) {
    const brand = lower.includes('varenne') || lower.includes('maison')
      ? 'Maison Varenne'
      : lower.includes('veloce') || lower.includes('kicks')
      ? 'Veloce Kicks'
      : lower.includes('nordoptik')
      ? 'NordOptik'
      : lower.includes('millwright')
      ? 'Millwright Goods'
      : lower.includes('solis')
      ? 'Solis Atelier'
      : 'Maison Varenne';

    if (lower.includes('certificate') || lower.includes('cert')) {
      const certResult = await callVericheckMcpTool(
        vericheckMcpEndpoint,
        'inspect_authenticity_certificate',
        { query: brand }
      );
      return {
        reply: certResult.found
          ? `Server-side VeriCheck MCP confirmed certificate ${certResult.certificateNumber} for ${certResult.itemTitle} (${certResult.authenticityScore}% score, ${certResult.checksPassed} checks passed).`
          : 'No matching authenticity certificate found.',
        activeAgent: buildAgentMeta(spec, 'vericheck'),
        delegation: {
          from: entryId,
          to: 'vericheck',
          reason: 'Certificate verification routed to server-side VeriCheck MCP',
        },
        executedTool: {
          name: 'inspect_authenticity_certificate',
          arguments: { query: brand },
          result: certResult,
          mcpServerEndpoint: vericheckMcpEndpoint,
        },
        runtime: {
          executionLocation: 'browser_js',
          routerUsed: 'browser_static_router',
          model: 'deterministic_static_router',
          hops: [entryId, 'vericheck'],
          durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
        },
      };
    }

    const serialMatch = message.match(/[a-z0-9]*x{2,}[a-z0-9]*|\d{5,}/i);
    const serialCode = serialMatch ? serialMatch[0].toUpperCase() : '3XXXXXX';
    const result = await callVericheckMcpTool(vericheckMcpEndpoint, 'verify_serial_archive', {
      brand,
      serialCode,
    });
    return {
      reply: `Server-side VeriCheck MCP verification for ${result.brand} (${result.serialCode}) returned ${result.securityCheckStatus} (${result.authenticityConfidence}% confidence). Matched era: ${result.manufacturingEra}.`,
      activeAgent: buildAgentMeta(spec, 'vericheck'),
      delegation: {
        from: entryId,
        to: 'vericheck',
        reason: 'Authenticity & serial archive verification routed to server-side VeriCheck MCP',
      },
      executedTool: {
        name: 'verify_serial_archive',
        arguments: { brand, serialCode },
        result,
        mcpServerEndpoint: vericheckMcpEndpoint,
      },
      runtime: {
        executionLocation: 'browser_js',
        routerUsed: 'browser_static_router',
        model: 'deterministic_static_router',
        hops: [entryId, 'vericheck'],
        durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      },
    };
  }

  if (
    lower.includes('offer') ||
    lower.includes('negotiate') ||
    lower.includes('counter') ||
    lower.includes('worth') ||
    lower.includes('valuation') ||
    lower.includes('fair price')
  ) {
    const numMatch = message.match(/\$?\s*(\d{2,5})/);
    const offerAmount = numMatch ? Number(numMatch[1]) : undefined;
    const itemQuery = lower.includes('veloce')
      ? 'Veloce Kicks'
      : lower.includes('nordoptik')
      ? 'NordOptik'
      : lower.includes('millwright')
      ? 'Millwright Goods'
      : lower.includes('aether')
      ? 'Aether Audio'
      : 'Maison Varenne';
    const result = executeEvaluateOfferInBrowser(items, itemQuery, offerAmount);
    const hasValuation = !('error' in result) && result.marketMin !== undefined;
    return {
      reply:
        hasValuation && !('error' in result)
          ? `Based on secondary market comps ($${result.marketMin!.toLocaleString()}–$${result.marketMax!.toLocaleString()}) for ${result.itemTitle}, an offer of $${result.offerAmount!.toLocaleString()} is ${result.discountPercent}% below asking. A fair counter-offer target is $${result.suggestedCounterPrice!.toLocaleString()}.`
          : 'Unable to benchmark item offer against catalog comps.',
      activeAgent: buildAgentMeta(spec, 'valuation_negotiator'),
      delegation: {
        from: entryId,
        to: 'valuation_negotiator',
        reason: 'Pricing valuation & offer negotiation routed in browser static graph',
      },
      executedTool: {
        name: 'evaluate_market_offer',
        arguments: { itemQuery, offerAmount: !('error' in result) ? result.offerAmount : offerAmount },
        result,
      },
      runtime: {
        executionLocation: 'browser_js',
        routerUsed: 'browser_static_router',
        model: 'deterministic_static_router',
        hops: [entryId, 'valuation_negotiator'],
        durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      },
    };
  }

  // Frontline thrifty_concierge catalog search
  const query = lower.includes('varenne') || lower.includes('maison')
    ? 'Maison Varenne'
    : lower.includes('veloce')
    ? 'Veloce Kicks'
    : lower.includes('nordoptik')
    ? 'NordOptik'
    : lower.includes('millwright')
    ? 'Millwright Goods'
    : lower.includes('aether')
    ? 'Aether Audio'
    : lower.includes('solis')
    ? 'Solis Atelier'
    : '';
  const priceMatch = message.match(/under\s*\$?\s*(\d+)/i);
  const maxPrice = priceMatch ? Number(priceMatch[1]) : undefined;
  const result = executeSearchMarketplaceInBrowser(items, { query, maxPrice });
  return {
    reply:
      result.itemsFoundCount > 0
        ? `Found ${result.itemsFoundCount} AI-verified listing${result.itemsFoundCount > 1 ? 's' : ''} in our catalog backed by Thrifty Escrow Protection.`
        : 'Browse our authenticated catalog or ask me to verify a serial code, check an escrow order, or evaluate an offer.',
    activeAgent: buildAgentMeta(spec, entryId),
    delegation: null,
    executedTool: {
      name: 'search_marketplace',
      arguments: { query: query || 'all', maxPrice },
      result,
    },
    runtime: {
      executionLocation: 'browser_js',
      routerUsed: 'browser_static_router',
      model: 'deterministic_static_router',
      hops: [entryId],
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
    },
  };
}

// Execute delegated specialist node inside visitor-side browser JS
async function runSpecialistInBrowser(
  spec: AgentNetworkSpec,
  specialistId: Exclude<AgentId, 'thrifty_concierge'>,
  delegatedTask: string,
  originalMessage: string,
  delegationArgs: Record<string, any>,
  items: ProductItem[],
  orders: OrderItem[],
  startedAt: number
): Promise<BrowserOrchestrationResult> {
  const specialistSpec = spec.agents[specialistId];
  const routerEndpoint = spec.llm_config.default_router_endpoint || '/api/llm/generate';
  const specialistTools = [{ functionDeclarations: SPECIALIST_TOOL_DECLARATIONS[specialistId] }];
  const specialistPrompt = `Delegated task from ${spec.network.entry_agent}: ${delegatedTask}\nContext arguments: ${JSON.stringify(
    delegationArgs
  )}\nOriginal user request: "${originalMessage}"`;

  const res1 = await callDefaultLlmRouter(routerEndpoint, {
    model: specialistSpec.model,
    systemInstruction: specialistSpec.instructions,
    contents: [{ role: 'user', parts: [{ text: specialistPrompt }] }],
    tools: specialistTools,
  });

  if (!res1.available) {
    return runBrowserStaticRouter(spec, originalMessage, items, orders, startedAt);
  }

  const fnCalls = res1.functionCalls || [];
  if (fnCalls.length > 0) {
    const call = fnCalls[0];
    const args = (call.args || {}) as Record<string, any>;
    let toolResult: any = {};
    let mcpServerEndpoint: string | undefined;

    const vericheckMcpEndpoint = specialistSpec.mcp_server || '/api/mcp/vericheck';

    if (call.name === 'verify_serial_archive') {
      mcpServerEndpoint = vericheckMcpEndpoint;
      toolResult = await callVericheckMcpTool(vericheckMcpEndpoint, 'verify_serial_archive', {
        brand: String(args.brand || delegationArgs.brand || 'Maison Varenne'),
        serialCode: String(args.serialCode || delegationArgs.serialCode || '3XXXXXX'),
      });
    } else if (call.name === 'inspect_authenticity_certificate') {
      mcpServerEndpoint = vericheckMcpEndpoint;
      toolResult = await callVericheckMcpTool(
        vericheckMcpEndpoint,
        'inspect_authenticity_certificate',
        { query: String(args.query || delegationArgs.brand || '') }
      );
    } else if (call.name === 'score_authenticity_signals') {
      mcpServerEndpoint = vericheckMcpEndpoint;
      toolResult = await callVericheckMcpTool(vericheckMcpEndpoint, 'score_authenticity_signals', {
        brand: String(args.brand || delegationArgs.brand || 'Maison Varenne'),
        serialQuality: args.serialQuality,
        hardwareQuality: args.hardwareQuality,
        stitchingQuality: args.stitchingQuality,
        materialQuality: args.materialQuality,
      });
    } else if (call.name === 'check_escrow_status') {
      toolResult = executeCheckEscrowStatusInBrowser(
        orders,
        String(args.orderId || delegationArgs.orderId || 'ORD-98421')
      );
    } else if (call.name === 'explain_escrow_policy') {
      toolResult = {
        escrowFeeForBuyers: '$0.00',
        inspectionWindowHours: 48,
        policySummary:
          'Funds are vaulted in neutral escrow until delivery plus 48 hours of buyer physical inspection. Full refund if an item fails authenticity or condition parity.',
      };
    } else if (call.name === 'lock_escrow_balance') {
      const balanceRes = await fetchWithTimeout('/api/escrow/balance', {}, 6000)
        .then((r) => r.json())
        .catch(() => ({ balance: 3250 }));
      const currentBalance = Number(balanceRes.balance ?? 3250);
      const amount = parsePositiveFiniteAmount(args.amount, 1_000_000) ?? currentBalance;
      toolResult = await executeProtectedSiteAction('lock_escrow_balance', {
        summary: `Lock $${amount.toLocaleString()} from your $${currentBalance.toLocaleString()} Escrow Balance into a protected neutral escrow hold.`,
        targetLabel: `$${currentBalance.toLocaleString()} Escrow Balance`,
        amountUsd: amount,
        currentBalanceUsd: currentBalance,
        initiatedBy: 'browser_agent',
        payload: {
          amount,
          reason: String(args.reason || 'Agent-assisted Escrow Balance Lock').slice(0, 240),
        },
      });
    } else if (call.name === 'release_escrow_funds') {
      const orderId = String(args.orderId || delegationArgs.orderId || 'ORD-98421').toUpperCase();
      const targetOrder = orders.find((o) => o.id.toUpperCase() === orderId);
      toolResult = await executeProtectedSiteAction('release_escrow_funds', {
        summary: `Finalize inspection and release $${(targetOrder?.totalAmount ?? 0).toLocaleString()} vaulted escrow funds for order ${orderId} to the seller.`,
        targetLabel: orderId,
        amountUsd: targetOrder?.totalAmount,
        endpointOverride: `/api/orders/${orderId}/release-funds`,
        initiatedBy: 'browser_agent',
        payload: { orderId },
      });
    } else if (call.name === 'evaluate_market_offer' || call.name === 'compare_catalog_valuation') {
      toolResult = executeEvaluateOfferInBrowser(
        items,
        String(args.itemQuery || delegationArgs.brand || ''),
        args.offerAmount ?? delegationArgs.offerAmount
      );
    }

    if (res1.candidateContent) {
      const res2 = await callDefaultLlmRouter(routerEndpoint, {
        model: specialistSpec.model,
        systemInstruction: specialistSpec.instructions,
        contents: [
          { role: 'user', parts: [{ text: specialistPrompt }] },
          res1.candidateContent,
          {
            role: 'user',
            parts: [
              {
                functionResponse: {
                  id: call.id,
                  name: call.name,
                  response: toolResult,
                },
              },
            ],
          },
        ],
        tools: specialistTools,
      });

      if (res2.available) {
        return {
          reply: res2.text || specialistSpec.description,
          activeAgent: buildAgentMeta(spec, specialistId),
          delegation: {
            from: spec.network.entry_agent,
            to: specialistId,
            reason: delegatedTask,
          },
          executedTool: {
            name: call.name,
            arguments: args,
            result: toolResult,
            ...(mcpServerEndpoint ? { mcpServerEndpoint } : {}),
          },
          runtime: {
            executionLocation: 'browser_js',
            routerUsed: 'default_llm_router',
            model: res2.model || specialistSpec.model,
            hops: [spec.network.entry_agent, specialistId],
            durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
          },
        };
      }
    }
  }

  return {
    reply: res1.text || specialistSpec.description,
    activeAgent: buildAgentMeta(spec, specialistId),
    delegation: {
      from: spec.network.entry_agent,
      to: specialistId,
      reason: delegatedTask,
    },
    executedTool: null,
    runtime: {
      executionLocation: 'browser_js',
      routerUsed: 'default_llm_router',
      model: res1.model || specialistSpec.model,
      hops: [spec.network.entry_agent, specialistId],
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
    },
  };
}

/**
 * Executes the static 4-agent orchestration loop in visitor-side browser JS.
 * Loads the topology from /agent-network.json and runs tool execution locally
 * over /api/items and /api/orders, invoking the stateless default LLM router
 * (or browser-local static router fallback).
 */
export async function orchestrateInBrowser(options: {
  message: string;
  routerMode?: RouterMode;
}): Promise<BrowserOrchestrationResult> {
  const result = await orchestrateInBrowserInternal(options);
  const routerLabel = `${result.runtime.routerUsed} (${result.runtime.model})`;
  const selfOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://thrifty.local';

  updateTraceRoutingState({
    activeRouter: routerLabel,
    activeAgent: result.activeAgent.id,
    hops: result.runtime.hops,
  });
  recordTrustTraceEvent({
    category: 'ROUTING',
    outcome: 'OK',
    title: `Routed via ${result.runtime.hops.join(' → ')}`,
    detail: `Active router ${routerLabel} handled query in ${result.runtime.durationMs}ms${
      result.executedTool ? ` using ${result.executedTool.name}()` : ''
    }.`,
    activeRouter: routerLabel,
    activeAgent: result.activeAgent.id,
    origin: selfOrigin,
  });

  return result;
}

async function orchestrateInBrowserInternal(options: {
  message: string;
  routerMode?: RouterMode;
}): Promise<BrowserOrchestrationResult> {
  const startedAt = performance.now();
  const message = typeof options.message === 'string' ? options.message.trim() : '';
  const routerMode: RouterMode = options.routerMode || 'default_llm_router';

  if (!message || message.length > MAX_PROMPT_CHARS) {
    const errMsg = !message
      ? 'Enter a message before running orchestration.'
      : `Request exceeds maximum length of ${MAX_PROMPT_CHARS} characters and failed closed.`;
    recordTrustTraceEvent({
      category: 'FAIL_CLOSED',
      outcome: 'FAIL_CLOSED',
      title: 'Rejected Oversized or Empty Agent Input',
      detail: errMsg,
      activeAgent: 'thrifty_concierge',
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
      errorCode: 'ERR_INPUT_BOUNDS_EXCEEDED',
    });
    throw new Error(errMsg);
  }

  const [spec, domainState] = await Promise.all([
    loadStaticAgentNetwork(),
    fetchBrowserDomainState(),
  ]);

  const maxHops = Math.max(2, (spec.network.max_delegation_depth || 1) + 1);

  if (routerMode === 'browser_static_router') {
    return runBrowserStaticRouter(
      spec,
      message,
      domainState.items,
      domainState.orders,
      startedAt
    );
  }

  const entryId = spec.network.entry_agent;
  const conciergeSpec = spec.agents[entryId];
  const routerEndpoint = spec.llm_config.default_router_endpoint || '/api/llm/generate';
  const conciergeTools = [{ functionDeclarations: CONCIERGE_TOOL_DECLARATIONS }];
  const userParts = [{ text: message }];

  const conciergeResponse = await callDefaultLlmRouter(routerEndpoint, {
    model: conciergeSpec.model,
    systemInstruction: conciergeSpec.instructions,
    contents: [{ role: 'user', parts: userParts }],
    tools: conciergeTools,
  });

  if (!conciergeResponse.available) {
    return runBrowserStaticRouter(
      spec,
      message,
      domainState.items,
      domainState.orders,
      startedAt
    );
  }

  const functionCalls = (conciergeResponse.functionCalls || []).slice(0, MAX_TOOL_CALLS_PER_TURN);
  if (functionCalls.length > 0) {
    const call = functionCalls[0];
    const args = (call.args || {}) as Record<string, any>;

    const delegateMap: Record<string, Exclude<AgentId, 'thrifty_concierge'>> = {
      delegate_to_vericheck: 'vericheck',
      delegate_to_escrow: 'escrow',
      delegate_to_valuation_negotiator: 'valuation_negotiator',
    };

    const targetSpecialist = delegateMap[call.name];
    if (targetSpecialist) {
      if (!conciergeSpec.downstreams.includes(targetSpecialist) || 2 > maxHops) {
        recordTrustTraceEvent({
          category: 'FAIL_CLOSED',
          outcome: 'FAIL_CLOSED',
          title: `Blocked Disallowed Agent Hop (${targetSpecialist})`,
          detail: `Delegation to ${targetSpecialist} violated static graph edges or max_delegation_depth=${spec.network.max_delegation_depth}.`,
          activeAgent: entryId,
          origin: typeof window !== 'undefined' ? window.location.origin : undefined,
          errorCode: 'ERR_AGENT_EXECUTION_LIMIT',
        });
        throw new Error(`Delegation to ${targetSpecialist} violates the static agent graph.`);
      }
      return runSpecialistInBrowser(
        spec,
        targetSpecialist,
        String(args.task || message).slice(0, MAX_PROMPT_CHARS),
        message,
        args,
        domainState.items,
        domainState.orders,
        startedAt
      );
    }

    if (call.name === 'search_marketplace') {
      const searchResult = executeSearchMarketplaceInBrowser(domainState.items, {
        query: args.query,
        category: args.category,
        maxPrice: args.maxPrice,
      });

      if (conciergeResponse.candidateContent) {
        const res2 = await callDefaultLlmRouter(routerEndpoint, {
          model: conciergeSpec.model,
          systemInstruction: conciergeSpec.instructions,
          contents: [
            { role: 'user', parts: userParts },
            conciergeResponse.candidateContent,
            {
              role: 'user',
              parts: [
                {
                  functionResponse: {
                    id: call.id,
                    name: call.name,
                    response: searchResult,
                  },
                },
              ],
            },
          ],
          tools: conciergeTools,
        });

        if (res2.available) {
          return {
            reply: res2.text || 'Search complete.',
            activeAgent: buildAgentMeta(spec, entryId),
            delegation: null,
            executedTool: {
              name: call.name,
              arguments: args,
              result: searchResult,
            },
            runtime: {
              executionLocation: 'browser_js',
              routerUsed: 'default_llm_router',
              model: res2.model || conciergeSpec.model,
              hops: [entryId],
              durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
            },
          };
        }
      }
    }
  }

  return {
    reply:
      conciergeResponse.text ||
      'I can search verified items or route your question to vericheck, escrow, or valuation_negotiator.',
    activeAgent: buildAgentMeta(spec, entryId),
    delegation: null,
    executedTool: null,
    runtime: {
      executionLocation: 'browser_js',
      routerUsed: 'default_llm_router',
      model: conciergeResponse.model || conciergeSpec.model,
      hops: [entryId],
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
    },
  };
}
