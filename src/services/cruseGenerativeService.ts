import { ActiveAgentMeta, AgentId, ProductItem } from '../types';
import {
  orchestrateInBrowser,
  type RouterMode,
} from './browserAgentOrchestrator';
import { probePeerOriginWithFailClosed } from './peerAgentLoader';
import {
  recordTrustTraceEvent,
  updateTraceRoutingState,
  upsertContactedOrigin,
} from './trustTraceService';
import { parsePositiveFiniteAmount } from '../utils/securityValidation';

const MAX_CRUSE_PROMPT_CHARS = 800;

export type CruseSurfaceType =
  | 'COMPARISON_TABLE'
  | 'VERICHECK_4POINT'
  | 'ESCROW_APPROVAL_FORM'
  | 'FAIL_CLOSED_ERROR';

export interface CruseComparisonSurface {
  id: string;
  surfaceType: 'COMPARISON_TABLE';
  title: string;
  subtitle: string;
  generatedAt: string;
  activeAgent: ActiveAgentMeta;
  routerUsed: string;
  hops: AgentId[];
  durationMs: number;
  items: ProductItem[];
  highlightItemId?: string;
}

export interface CruseVeriCheckSurface {
  id: string;
  surfaceType: 'VERICHECK_4POINT';
  title: string;
  subtitle: string;
  generatedAt: string;
  activeAgent: ActiveAgentMeta;
  routerUsed: string;
  hops: AgentId[];
  durationMs: number;
  item: ProductItem;
  mcpVerification: {
    endpoint: string;
    toolName: string;
    certificateNumber?: string;
    authenticityScore?: number;
    authenticityStatus?: string;
    securityCheckStatus?: string;
    confidenceLevel?: string;
    proprietaryRuleVersion?: string;
  } | null;
}

export interface CruseEscrowFormSurface {
  id: string;
  surfaceType: 'ESCROW_APPROVAL_FORM';
  title: string;
  subtitle: string;
  generatedAt: string;
  activeAgent: ActiveAgentMeta;
  routerUsed: string;
  hops: AgentId[];
  durationMs: number;
  item: ProductItem | null;
  proposedAmountUsd: number;
  buyerMaxBudgetUsd: number;
  reason: string;
}

export interface CruseFailClosedSurface {
  id: string;
  surfaceType: 'FAIL_CLOSED_ERROR';
  title: string;
  subtitle: string;
  generatedAt: string;
  activeAgent: ActiveAgentMeta;
  routerUsed: string;
  hops: AgentId[];
  durationMs: number;
  errorCode: string;
  policyRule: string;
  targetOriginOrResource: string;
  requestedAmountUsd?: number;
  vaultBalanceUsd?: number;
  message: string;
}

export type CruseGenerativeSurface =
  | CruseComparisonSurface
  | CruseVeriCheckSurface
  | CruseEscrowFormSurface
  | CruseFailClosedSurface;

function pickBestMatchingItem(items: ProductItem[], promptLower: string, targetItemId?: string): ProductItem | null {
  if (targetItemId) {
    const exact = items.find((i) => i.id === targetItemId);
    if (exact) return exact;
  }
  const byKeyword = items.find((i) => {
    const title = i.title.toLowerCase();
    const brand = i.brand.toLowerCase();
    if (promptLower.includes('kestrel') || promptLower.includes('meridian')) return brand.includes('kestrel');
    if (promptLower.includes('varenne') || promptLower.includes('flap')) return brand.includes('varenne');
    if (promptLower.includes('veloce') || promptLower.includes('mocha')) {
      return brand.includes('veloce') || title.includes('veloce');
    }
    if (promptLower.includes('nordoptik')) return brand.includes('nordoptik');
    if (promptLower.includes('millwright')) return brand.includes('millwright');
    if (promptLower.includes('aether')) return brand.includes('aether');
    if (promptLower.includes('solis')) return brand.includes('solis');
    return false;
  });
  return byKeyword || items.find((i) => i.id === 'thrf-item-7') || items[0] || null;
}

function selectComparisonItems(items: ProductItem[], promptLower: string): ProductItem[] {
  const maxPriceMatch = promptLower.match(/under\s*\$?\s*(\d[\d,]*)/i);
  const maxPrice = maxPriceMatch ? Number(maxPriceMatch[1].replace(/,/g, '')) : null;

  let pool = items.filter((item) => {
    if (maxPrice && item.price > maxPrice) return false;
    if (promptLower.includes('watch') && !item.category.toLowerCase().includes('watch')) return false;
    if (promptLower.includes('bag') && !item.category.toLowerCase().includes('bag')) return false;
    if (promptLower.includes('sneaker') && !item.category.toLowerCase().includes('sneaker')) return false;
    return true;
  });

  if (pool.length === 0) {
    pool = items;
  }

  // Prioritize flagship comparison mix (Kestrel, Varenne, Veloce, NordOptik) up to 4 items
  const preferredOrder = ['thrf-item-7', 'thrf-item-1', 'thrf-item-3', 'thrf-item-2', 'thrf-item-4'];
  const sorted = [...pool].sort((a, b) => {
    const ia = preferredOrder.indexOf(a.id);
    const ib = preferredOrder.indexOf(b.id);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return b.authenticity.authenticityScore - a.authenticity.authenticityScore;
  });

  return sorted.slice(0, 4);
}

async function fetchVeriCheckMcpForItem(item: ProductItem) {
  const endpoint = '/api/mcp/vericheck';
  const selfOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://thrifty.local';

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 8000);
  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: `cruse-vc-${Date.now()}`,
        method: 'tools/call',
        params: {
          name: 'inspect_authenticity_certificate',
          arguments: { query: String(item.title || '').slice(0, 160) },
        },
      }),
    });
  } finally {
    globalThis.clearTimeout(timer);
  }

  upsertContactedOrigin({
    origin: selfOrigin,
    label: `VeriCheck MCP (${endpoint})`,
    status: 'TRUSTED_SELF',
    transport: 'streamable-http-jsonrpc',
  });

  recordTrustTraceEvent({
    category: 'ORIGIN_CONTACT',
    outcome: res.ok ? 'OK' : 'FAIL_CLOSED',
    title: `CRUSE VeriCheck MCP Inspect: ${item.brand}`,
    detail: `Fetched proprietary 4-point score matrix from ${endpoint} for ${item.authenticity.certificateNumber}.`,
    activeAgent: 'vericheck',
    origin: selfOrigin,
  });

  if (!res.ok) return null;
  const rpc = await res.json();
  const data = rpc?.result?.structuredContent;
  if (!data) return null;

  return {
    endpoint,
    toolName: 'inspect_authenticity_certificate',
    certificateNumber: data.certificateNumber || item.authenticity.certificateNumber,
    authenticityScore: Number(data.authenticityScore ?? item.authenticity.authenticityScore),
    authenticityStatus: data.authenticityStatus || item.authenticity.authenticityStatus,
    securityCheckStatus: data.found ? 'MCP_ARCHIVE_MATCHED' : 'CATALOG_VERIFIED',
    confidenceLevel: item.authenticity.confidenceLevel,
    proprietaryRuleVersion: 'server_mcp_v2',
  };
}

export async function generateCruseSurface(params: {
  prompt: string;
  items: ProductItem[];
  userWalletBalance: number;
  routerMode: RouterMode;
  forcedSurface?: CruseSurfaceType;
  targetItemId?: string;
}): Promise<CruseGenerativeSurface> {
  const startedAt = performance.now();
  const { items, userWalletBalance, routerMode, forcedSurface, targetItemId } = params;
  const prompt = typeof params.prompt === 'string' ? params.prompt.trim() : '';
  const promptLower = prompt.toLowerCase();
  const id = `cruse-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const generatedAt = new Date().toISOString();

  if (!prompt || prompt.length > MAX_CRUSE_PROMPT_CHARS) {
    const errMessage = !prompt
      ? 'Prompt cannot be empty.'
      : `Prompt exceeds the ${MAX_CRUSE_PROMPT_CHARS}-character safety limit and failed closed.`;
    recordTrustTraceEvent({
      category: 'FAIL_CLOSED',
      outcome: 'FAIL_CLOSED',
      title: 'Rejected Oversized or Empty CRUSE Prompt',
      detail: errMessage,
      activeRouter: `${routerMode} (input_guard)`,
      activeAgent: 'thrifty_concierge',
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
      errorCode: 'ERR_INPUT_BOUNDS_EXCEEDED',
    });
    return {
      id,
      surfaceType: 'FAIL_CLOSED_ERROR',
      title: 'Input Validation Rejected Request (Fail-Closed)',
      subtitle: 'Prompt exceeded allowed boundaries',
      generatedAt,
      activeAgent: {
        id: 'thrifty_concierge',
        displayName: 'Thrifty Concierge',
        role: 'Frontline Router & Input Guard',
      },
      routerUsed: `${routerMode} (input_guard)`,
      hops: ['thrifty_concierge'],
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      errorCode: 'ERR_INPUT_BOUNDS_EXCEEDED',
      policyRule: `prompt_length: 1..${MAX_CRUSE_PROMPT_CHARS} chars required`,
      targetOriginOrResource: 'cruse_command_input',
      message: errMessage,
    };
  }

  // 1. Check explicit untrusted/denied origin test
  const urlMatch = prompt.match(/https?:\/\/[^\s)]+/i);
  if (
    forcedSurface === 'FAIL_CLOSED_ERROR' && urlMatch ||
    (urlMatch && !urlMatch[0].startsWith('http://127.0.0.1:3001')) ||
    promptLower.includes('untrusted origin') ||
    promptLower.includes('denied origin')
  ) {
    const testUrl = urlMatch?.[0] || 'https://unverified-broker.invalid/agent-network.json';
    const probe = await probePeerOriginWithFailClosed(testUrl);
    return {
      id,
      surfaceType: 'FAIL_CLOSED_ERROR',
      title: 'Cross-Origin Policy Blocked Request (Fail-Closed)',
      subtitle: 'Denied external agent network before dispatch or sly_data access',
      generatedAt,
      activeAgent: {
        id: 'thrifty_concierge',
        displayName: 'Thrifty Concierge',
        role: 'Frontline Router & Origin Guard',
      },
      routerUsed: `${routerMode} (origin_policy_guard)`,
      hops: ['thrifty_concierge'],
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      errorCode: probe.errorCode || 'ERR_ORIGIN_NOT_IN_LINKS_MANIFEST',
      policyRule: 'links.json cross_origin_policy: allow-listed origins + explicit user consent required',
      targetOriginOrResource: probe.origin,
      message: probe.message,
    };
  }

  // 2. Direct forced interactive surface transitions (e.g. clicking row actions in Comparison Table)
  if (forcedSurface === 'VERICHECK_4POINT') {
    const item = pickBestMatchingItem(items, promptLower, targetItemId);
    if (item) {
      const mcpVerification = await fetchVeriCheckMcpForItem(item).catch(() => null);
      updateTraceRoutingState({
        activeRouter: `${routerMode} (cruse_generative_ui)`,
        activeAgent: 'vericheck',
        hops: ['thrifty_concierge', 'vericheck'],
      });
      recordTrustTraceEvent({
        category: 'ROUTING',
        outcome: 'OK',
        title: `Rendered 4-Point AI VeriCheck Card (${item.brand})`,
        detail: `vericheck generated interactive 4-point inspection card for ${item.title}.`,
        activeRouter: `${routerMode} (cruse_generative_ui)`,
        activeAgent: 'vericheck',
        origin: typeof window !== 'undefined' ? window.location.origin : undefined,
      });
      return {
        id,
        surfaceType: 'VERICHECK_4POINT',
        title: `4-Point AI VeriCheck: ${item.brand}`,
        subtitle: item.title,
        generatedAt,
        activeAgent: {
          id: 'vericheck',
          displayName: 'VeriCheck Specialist',
          role: 'Server-Side Forensic Authentication Agent',
        },
        routerUsed: `${routerMode} (vericheck_mcp)`,
        hops: ['thrifty_concierge', 'vericheck'],
        durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
        item,
        mcpVerification,
      };
    }
  }

  if (forcedSurface === 'ESCROW_APPROVAL_FORM') {
    const item = pickBestMatchingItem(items, promptLower, targetItemId);
    const amountMatch = prompt.replace(/,/g, '').match(/\$?\s*(\d{3,5})/);
    const suggestedFloor = item
      ? item.authenticity.marketValuation.min
      : Math.min(userWalletBalance, 1500);
    const defaultHold = item
      ? Math.min(item.price, Math.max(suggestedFloor, Math.round((item.price + suggestedFloor) / 2)))
      : 1500;
    const parsedAmount = amountMatch
      ? parsePositiveFiniteAmount(amountMatch[1], 1_000_000)
      : null;
    const proposedAmountUsd = parsedAmount ?? defaultHold;

    updateTraceRoutingState({
      activeRouter: `${routerMode} (cruse_generative_ui)`,
      activeAgent: 'escrow',
      hops: ['thrifty_concierge', 'escrow'],
    });
    recordTrustTraceEvent({
      category: 'ROUTING',
      outcome: 'OK',
      title: `Rendered Interactive Escrow Approval Form ($${proposedAmountUsd.toLocaleString()})`,
      detail: `escrow agent materialized on-stage approval form; funds remain untouched until explicit user confirmation.`,
      activeRouter: `${routerMode} (cruse_generative_ui)`,
      activeAgent: 'escrow',
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
    });

    return {
      id,
      surfaceType: 'ESCROW_APPROVAL_FORM',
      title: item ? `Escrow Settlement Hold: ${item.brand}` : 'Escrow Vault Hold Approval',
      subtitle: item ? item.title : 'Neutral Buyer Escrow Deposit Lock',
      generatedAt,
      activeAgent: {
        id: 'escrow',
        displayName: 'Escrow Guard',
        role: 'Neutral Settlement & Approval Gate Agent',
      },
      routerUsed: `${routerMode} (runtime_approval_gate)`,
      hops: ['thrifty_concierge', 'escrow'],
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      item,
      proposedAmountUsd,
      buyerMaxBudgetUsd: userWalletBalance,
      reason: item ? `CRUSE Escrow Lock — ${item.title}` : 'Protected Escrow Vault Hold',
    };
  }

  if (forcedSurface === 'COMPARISON_TABLE') {
    const compItems = selectComparisonItems(items, promptLower);
    const best = [...compItems].sort(
      (a, b) => b.authenticity.authenticityScore - a.authenticity.authenticityScore
    )[0];
    updateTraceRoutingState({
      activeRouter: `${routerMode} (cruse_generative_ui)`,
      activeAgent: 'thrifty_concierge',
      hops: ['thrifty_concierge', 'valuation_negotiator'],
    });
    recordTrustTraceEvent({
      category: 'ROUTING',
      outcome: 'OK',
      title: `Rendered Interactive Comparison Table (${compItems.length} listings)`,
      detail: `thrifty_concierge + valuation_negotiator generated live comparison matrix with VeriCheck scores and vault fit.`,
      activeRouter: `${routerMode} (cruse_generative_ui)`,
      activeAgent: 'thrifty_concierge',
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
    });
    return {
      id,
      surfaceType: 'COMPARISON_TABLE',
      title: 'Live Multi-Agent Marketplace Comparison',
      subtitle: `Comparing ${compItems.length} AI-authenticated listings against $${userWalletBalance.toLocaleString()} Escrow Vault`,
      generatedAt,
      activeAgent: {
        id: 'thrifty_concierge',
        displayName: 'Thrifty Concierge',
        role: 'Frontline Router & Catalog Synthesizer',
      },
      routerUsed: `${routerMode} (cruse_generative_ui)`,
      hops: ['thrifty_concierge', 'valuation_negotiator'],
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      items: compItems,
      highlightItemId: best?.id,
    };
  }

  // 3. Natural language intent classification + real browser orchestrator call
  const wantsOverBudget =
    promptLower.includes('over-budget') ||
    promptLower.includes('over budget') ||
    (promptLower.includes('lock') &&
      (() => {
        const m = prompt.replace(/,/g, '').match(/\$?\s*(\d{3,5})/);
        return m ? Number(m[1]) > userWalletBalance : false;
      })());

  if (wantsOverBudget) {
    const m = prompt.replace(/,/g, '').match(/\$?\s*(\d{3,5})/);
    const requested = m ? Number(m[1]) : userWalletBalance + 1550;
    recordTrustTraceEvent({
      category: 'FAIL_CLOSED',
      outcome: 'FAIL_CLOSED',
      title: `Fail-Closed Over-Budget Lock Blocked ($${requested.toLocaleString()})`,
      detail: `Requested $${requested.toLocaleString()} exceeds $${userWalletBalance.toLocaleString()} Escrow Balance. Rejected fail-closed before dispatch.`,
      activeRouter: `${routerMode} (budget_policy_guard)`,
      activeAgent: 'escrow',
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
      errorCode: 'ERR_OVER_BUDGET_FAIL_CLOSED',
    });
    return {
      id,
      surfaceType: 'FAIL_CLOSED_ERROR',
      title: 'Escrow Request Blocked: Over Budget (Fail-Closed)',
      subtitle: 'Policy-bound settlement halted request before write dispatch',
      generatedAt,
      activeAgent: {
        id: 'escrow',
        displayName: 'Escrow Guard',
        role: 'Neutral Settlement & Policy Enforcer',
      },
      routerUsed: `${routerMode} (budget_policy_guard)`,
      hops: ['thrifty_concierge', 'escrow'],
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      errorCode: 'ERR_OVER_BUDGET_FAIL_CLOSED',
      policyRule: 'auditable_escrow_settlement: lock_amount <= buyer_escrow_balance && lock_amount <= buyerMaxBudget',
      targetOriginOrResource: '/api/escrow/lock',
      requestedAmountUsd: requested,
      vaultBalanceUsd: userWalletBalance,
      message: `Requested escrow hold of $${requested.toLocaleString()} exceeds your available $${userWalletBalance.toLocaleString()} Escrow Vault balance. Zero funds were locked.`,
    };
  }

  const wantsComparison =
    promptLower.includes('compare') ||
    promptLower.includes('side by side') ||
    promptLower.includes('table') ||
    promptLower.includes('under $') ||
    promptLower.includes('find');

  const wantsVeriCheck =
    promptLower.includes('vericheck') ||
    promptLower.includes('4-point') ||
    promptLower.includes('4 point') ||
    promptLower.includes('verify') ||
    promptLower.includes('serial') ||
    promptLower.includes('authentic') ||
    promptLower.includes('hologram') ||
    promptLower.includes('certificate');

  const wantsEscrowForm =
    promptLower.includes('escrow') ||
    promptLower.includes('lock') ||
    promptLower.includes('approve') ||
    promptLower.includes('settlement') ||
    promptLower.includes('settle') ||
    promptLower.includes('negotiate') ||
    promptLower.includes('offer');

  if (wantsComparison && !wantsVeriCheck && !wantsEscrowForm) {
    // Run real browser orchestrator for trace fidelity, then render interactive Comparison Table
    const orch = await orchestrateInBrowser({ message: prompt, routerMode }).catch(() => null);
    const compItems = selectComparisonItems(items, promptLower);
    const best = [...compItems].sort(
      (a, b) => b.authenticity.authenticityScore - a.authenticity.authenticityScore
    )[0];
    return {
      id,
      surfaceType: 'COMPARISON_TABLE',
      title: 'Interactive Catalog & Valuation Comparison',
      subtitle: orch?.reply || `Showing ${compItems.length} AI-verified listings`,
      generatedAt,
      activeAgent: orch?.activeAgent || {
        id: 'thrifty_concierge',
        displayName: 'Thrifty Concierge',
        role: 'Frontline Router & Catalog Synthesizer',
      },
      routerUsed: orch ? `${orch.runtime.routerUsed} (${orch.runtime.model})` : routerMode,
      hops: orch?.runtime.hops || ['thrifty_concierge'],
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      items: compItems,
      highlightItemId: best?.id,
    };
  }

  if (wantsEscrowForm) {
    const item = pickBestMatchingItem(items, promptLower, targetItemId);
    const m = prompt.replace(/,/g, '').match(/\$?\s*(\d{3,5})/);
    const floor = item ? item.authenticity.marketValuation.min : 1200;
    const defaultHold = item
      ? Math.min(userWalletBalance, Math.max(floor, Math.round((item.price + floor) / 2)))
      : 1500;
    const parsedAmount = m ? parsePositiveFiniteAmount(m[1], 1_000_000) : null;
    const proposedAmountUsd = parsedAmount ?? defaultHold;

    updateTraceRoutingState({
      activeRouter: `${routerMode} (cruse_generative_ui)`,
      activeAgent: 'escrow',
      hops: ['thrifty_concierge', 'valuation_negotiator', 'escrow'],
    });
    recordTrustTraceEvent({
      category: 'ROUTING',
      outcome: 'OK',
      title: `Escrow Form Generated ($${proposedAmountUsd.toLocaleString()})`,
      detail: `Rendered interactive Escrow Approval Form for ${item?.title || 'Vault Hold'}. Zero writes occur until user confirmation.`,
      activeRouter: `${routerMode} (cruse_generative_ui)`,
      activeAgent: 'escrow',
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
    });

    return {
      id,
      surfaceType: 'ESCROW_APPROVAL_FORM',
      title: item ? `Escrow Settlement Form: ${item.brand}` : 'Escrow Balance Hold Form',
      subtitle: item ? item.title : 'Runtime-approved escrow deposit hold',
      generatedAt,
      activeAgent: {
        id: 'escrow',
        displayName: 'Escrow Guard',
        role: 'Neutral Settlement & Approval Gate Agent',
      },
      routerUsed: `${routerMode} (runtime_approval_gate)`,
      hops: ['thrifty_concierge', 'valuation_negotiator', 'escrow'],
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      item,
      proposedAmountUsd,
      buyerMaxBudgetUsd: userWalletBalance,
      reason: item ? `CRUSE Settlement Hold — ${item.title}` : 'Escrow Vault Reserve Lock',
    };
  }

  if (wantsVeriCheck) {
    const item = pickBestMatchingItem(items, promptLower, targetItemId);
    if (item) {
      const [orch, mcpVerification] = await Promise.all([
        orchestrateInBrowser({ message: prompt, routerMode }).catch(() => null),
        fetchVeriCheckMcpForItem(item).catch(() => null),
      ]);
      return {
        id,
        surfaceType: 'VERICHECK_4POINT',
        title: `4-Point AI VeriCheck: ${item.brand}`,
        subtitle: item.title,
        generatedAt,
        activeAgent: orch?.activeAgent || {
          id: 'vericheck',
          displayName: 'VeriCheck Specialist',
          role: 'Server-Side Forensic Authentication Agent',
        },
        routerUsed: orch ? `${orch.runtime.routerUsed} (${orch.runtime.model})` : `${routerMode} (vericheck_mcp)`,
        hops: orch?.runtime.hops || ['thrifty_concierge', 'vericheck'],
        durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
        item,
        mcpVerification,
      };
    }
  }

  // Fallback: run browser orchestrator and present comparison matrix grounded in active agent reply
  const orch = await orchestrateInBrowser({ message: prompt, routerMode });
  const compItems = selectComparisonItems(items, promptLower);
  return {
    id,
    surfaceType: 'COMPARISON_TABLE',
    title: `${orch.activeAgent.displayName} — Live Response`,
    subtitle: orch.reply,
    generatedAt,
    activeAgent: orch.activeAgent,
    routerUsed: `${orch.runtime.routerUsed} (${orch.runtime.model})`,
    hops: orch.runtime.hops,
    durationMs: orch.runtime.durationMs,
    items: compItems,
    highlightItemId: compItems[0]?.id,
  };
}
