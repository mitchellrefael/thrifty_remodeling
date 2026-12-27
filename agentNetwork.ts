export type AgentId =
  | 'thrifty_concierge'
  | 'vericheck'
  | 'escrow'
  | 'valuation_negotiator';

export interface AgentToolSpec {
  name: string;
  description: string;
}

export interface AgentNodeSpec {
  id: AgentId;
  display_name: string;
  role: string;
  tier: 'router' | 'specialist';
  description: string;
  model: string;
  instructions: string;
  downstreams: AgentId[];
  mcp_server?: string;
  tools: AgentToolSpec[];
}

export interface McpServerBinding {
  transport: 'streamable-http-jsonrpc';
  endpoint: string;
  privacy: 'proprietary_server_side';
  tools: string[];
}

export type LocalSiteActionId =
  | 'lock_escrow_balance'
  | 'release_escrow_funds'
  | 'publish_verified_listing';

export interface LocalSiteActionSpec {
  id: LocalSiteActionId;
  title: string;
  description: string;
  endpoint: string;
  method: 'POST';
  requires_user_approval: boolean;
  confirmation_owner: 'browser_runtime';
  retry_on_timeout: false;
  timeout_ms: number;
}

export interface AgentNetworkSpec {
  network: {
    id: string;
    name: string;
    version: string;
    execution_mode: 'static_graph';
    execution_runtime: 'browser_js';
    entry_agent: AgentId;
    max_delegation_depth: number;
    cors_enabled: boolean;
  };
  llm_config: {
    provider: 'google-genai';
    default_model: string;
    default_router_endpoint: string;
    fallback_mode: 'deterministic_static_router';
  };
  mcp_servers: Record<string, McpServerBinding>;
  local_site_actions: Record<LocalSiteActionId, LocalSiteActionSpec>;
  extensions: {
    policy_bound_negotiation: {
      id: string;
      version: string;
      buyer_agent: AgentId;
      seller_agent: AgentId;
      max_rounds: number;
      require_final_user_approval_before_lock: boolean;
      enforce_buyer_max_price: boolean;
      enforce_seller_floor_price: boolean;
      sly_data_blocked_during_negotiation: (
        | 'shippingAddress'
        | 'walletBalance'
        | 'walletAccountLast4'
        | 'buyerEmail'
        | 'buyerPhone'
      )[];
    };
    auditable_escrow_settlement: {
      id: string;
      version: string;
      settlement_agent: AgentId;
      local_site_action_id: LocalSiteActionId;
      receipt_algorithm: 'SHA-256-audit-chain';
      requires_user_approval_modal: boolean;
      retry_on_timeout: false;
    };
  };
  agents: Record<AgentId, AgentNodeSpec>;
}

export const STATIC_AGENT_NETWORK: AgentNetworkSpec = {
  network: {
    id: 'thrifty-multi-agent-network',
    name: 'Thrifty Marketplace Static Multi-Agent Graph',
    version: '1.0.0',
    execution_mode: 'static_graph',
    execution_runtime: 'browser_js',
    entry_agent: 'thrifty_concierge',
    max_delegation_depth: 1,
    cors_enabled: true,
  },
  llm_config: {
    provider: 'google-genai',
    default_model: 'gemini-3.8-flash',
    default_router_endpoint: '/api/llm/generate',
    fallback_mode: 'deterministic_static_router',
  },
  mcp_servers: {
    vericheck_mcp: {
      transport: 'streamable-http-jsonrpc',
      endpoint: '/api/mcp/vericheck',
      privacy: 'proprietary_server_side',
      tools: [
        'verify_serial_archive',
        'inspect_authenticity_certificate',
        'score_authenticity_signals',
      ],
    },
  },
  local_site_actions: {
    lock_escrow_balance: {
      id: 'lock_escrow_balance',
      title: 'Lock Escrow Balance',
      description:
        'Lock funds from the buyer Escrow Balance ($3,250 vault) into an escrow protection hold.',
      endpoint: '/api/escrow/lock',
      method: 'POST',
      requires_user_approval: true,
      confirmation_owner: 'browser_runtime',
      retry_on_timeout: false,
      timeout_ms: 8000,
    },
    release_escrow_funds: {
      id: 'release_escrow_funds',
      title: 'Release Escrow Funds',
      description:
        'Confirm inspection completion and release vaulted escrow funds to the seller.',
      endpoint: '/api/orders/:id/release-funds',
      method: 'POST',
      requires_user_approval: true,
      confirmation_owner: 'browser_runtime',
      retry_on_timeout: false,
      timeout_ms: 8000,
    },
    publish_verified_listing: {
      id: 'publish_verified_listing',
      title: 'Publish Verified Listing',
      description:
        'Publish an AI-verified listing to the Thrifty marketplace catalog.',
      endpoint: '/api/items',
      method: 'POST',
      requires_user_approval: true,
      confirmation_owner: 'browser_runtime',
      retry_on_timeout: false,
      timeout_ms: 8000,
    },
  },
  extensions: {
    policy_bound_negotiation: {
      id: 'policy_bound_negotiation',
      version: '1.0.0',
      buyer_agent: 'thrifty_concierge',
      seller_agent: 'valuation_negotiator',
      max_rounds: 4,
      require_final_user_approval_before_lock: true,
      enforce_buyer_max_price: true,
      enforce_seller_floor_price: true,
      sly_data_blocked_during_negotiation: [
        'shippingAddress',
        'walletAccountLast4',
        'buyerEmail',
        'buyerPhone',
      ],
    },
    auditable_escrow_settlement: {
      id: 'auditable_escrow_settlement',
      version: '1.0.0',
      settlement_agent: 'escrow',
      local_site_action_id: 'lock_escrow_balance',
      receipt_algorithm: 'SHA-256-audit-chain',
      requires_user_approval_modal: true,
      retry_on_timeout: false,
    },
  },
  agents: {
    thrifty_concierge: {
      id: 'thrifty_concierge',
      display_name: 'Thrifty Concierge',
      role: 'Frontline Router & Authenticated Catalog Discovery',
      tier: 'router',
      description:
        'Entry agent for buyer and seller requests. Handles catalog search directly and delegates forensic authenticity, escrow protection, and pricing/negotiation queries along static downstream edges.',
      model: 'gemini-3.8-flash',
      instructions:
        'You are thrifty_concierge, the frontline coordinator of the Thrifty pre-loved marketplace. Answer general marketplace questions and search the authenticated catalog directly via search_marketplace. Whenever a user asks about authenticity, serial numbers, hallmarks, or certificates, delegate to vericheck. Whenever a user asks about order tracking, escrow vault protection, 48-hour inspection windows, or fund release, delegate to escrow. Whenever a user asks about fair market price, valuation ranges, or negotiating/countering an offer, delegate to valuation_negotiator.',
      downstreams: ['vericheck', 'escrow', 'valuation_negotiator'],
      tools: [
        {
          name: 'search_marketplace',
          description:
            'Search verified pre-loved catalog items by brand, keyword, category, or budget.',
        },
        {
          name: 'delegate_to_vericheck',
          description:
            'Delegate authenticity verification, serial archive lookup, or condition grading to the vericheck specialist agent.',
        },
        {
          name: 'delegate_to_escrow',
          description:
            'Delegate order vault lookup, tracking, 48-hour inspection timers, and dispute policy questions to the escrow specialist agent.',
        },
        {
          name: 'delegate_to_valuation_negotiator',
          description:
            'Delegate resale market valuation and buyer/seller offer negotiation strategy to the valuation_negotiator specialist agent.',
        },
      ],
    },
    vericheck: {
      id: 'vericheck',
      display_name: 'VeriCheck Forensics',
      role: 'Authenticity Verification, Serial Archives & Condition Grading',
      tier: 'specialist',
      description:
        'Dedicated authentication specialist invoking the server-side VeriCheck MCP endpoint for proprietary serial archive validation, signal scoring, and certificate lookups.',
      model: 'gemini-3.8-flash',
      instructions:
        'You are vericheck, Thrifty forensic authentication specialist. Always invoke your scoped VeriCheck MCP tools on /api/mcp/vericheck (verify_serial_archive, inspect_authenticity_certificate, or score_authenticity_signals) to evaluate authenticity without exposing or guessing proprietary scoring rules.',
      downstreams: [],
      mcp_server: '/api/mcp/vericheck',
      tools: [
        {
          name: 'verify_serial_archive',
          description:
            'Call the server-side VeriCheck MCP server to validate a serial number or hologram against proprietary brand archives.',
        },
        {
          name: 'inspect_authenticity_certificate',
          description:
            'Call the server-side VeriCheck MCP server to retrieve and summarize a 4-point forensic inspection certificate.',
        },
        {
          name: 'score_authenticity_signals',
          description:
            'Call the server-side VeriCheck MCP server to compute a proprietary authenticity score and verdict.',
        },
      ],
    },
    escrow: {
      id: 'escrow',
      display_name: 'Escrow Protection',
      role: 'Escrow Vault Status, Delivery Tracking & Runtime-Approved Locks',
      tier: 'specialist',
      description:
        'Dedicated transaction safety specialist tracking neutral escrow deposits, insured courier milestones, 48-hour inspection countdowns, and invoking runtime-approved Escrow Balance locks and fund releases.',
      model: 'gemini-3.8-flash',
      instructions:
        'You are escrow, Thrifty transaction protection specialist. Look up active orders in the escrow depository, explain zero-fraud escrow rules, and invoke local site actions lock_escrow_balance or release_escrow_funds when users ask to lock Escrow Balance or release funds. Runtime-owned user confirmation is enforced automatically before any write executes.',
      downstreams: [],
      tools: [
        {
          name: 'check_escrow_status',
          description:
            'Look up live escrow vault status, courier tracking number, and remaining inspection hours for an order ID.',
        },
        {
          name: 'explain_escrow_policy',
          description:
            'Provide exact escrow vault lock, 48-hour inspection, automatic release, and dispute refund terms.',
        },
        {
          name: 'lock_escrow_balance',
          description:
            'Local site action (requires runtime-owned user approval) to lock funds from the $3,250 Escrow Balance.',
        },
        {
          name: 'release_escrow_funds',
          description:
            'Local site action (requires runtime-owned user approval) to release vaulted escrow funds for a delivered order.',
        },
      ],
    },
    valuation_negotiator: {
      id: 'valuation_negotiator',
      display_name: 'Valuation & Negotiator',
      role: 'Fair Resale Valuation & Offer Counter-Strategy',
      tier: 'specialist',
      description:
        'Dedicated secondary-market economist benchmarking asking prices against verified comps and crafting fair, trust-preserving counter-offers.',
      model: 'gemini-3.8-flash',
      instructions:
        'You are valuation_negotiator, Thrifty pre-loved pricing and negotiation specialist. Evaluate buyer offers against item condition and verified resale bands, recommend strategic counter-offers, and draft courteous messages that highlight AI authenticity and escrow protection.',
      downstreams: [],
      tools: [
        {
          name: 'evaluate_market_offer',
          description:
            'Analyze an offer price against listing price, item condition, and secondary resale valuation range.',
        },
        {
          name: 'compare_catalog_valuation',
          description:
            'Retrieve verified market min/max/recommended valuation bands for items in the Thrifty catalog.',
        },
      ],
    },
  },
};

function escapeHoconString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

export function serializeNetworkToHocon(spec: AgentNetworkSpec = STATIC_AGENT_NETWORK): string {
  const lines: string[] = [
    '# Thrifty Data-Only Static Multi-Agent Graph Definition (HOCON)',
    '# Published with CORS enabled over HTTPS',
    '',
    'network {',
    `  id = "${escapeHoconString(spec.network.id)}"`,
    `  name = "${escapeHoconString(spec.network.name)}"`,
    `  version = "${escapeHoconString(spec.network.version)}"`,
    `  execution_mode = "${spec.network.execution_mode}"`,
    `  execution_runtime = "${spec.network.execution_runtime}"`,
    `  entry_agent = "${spec.network.entry_agent}"`,
    `  max_delegation_depth = ${spec.network.max_delegation_depth}`,
    `  cors_enabled = ${spec.network.cors_enabled}`,
    '}',
    '',
    'llm_config {',
    `  provider = "${spec.llm_config.provider}"`,
    `  default_model = "${spec.llm_config.default_model}"`,
    `  default_router_endpoint = "${escapeHoconString(spec.llm_config.default_router_endpoint)}"`,
    `  fallback_mode = "${spec.llm_config.fallback_mode}"`,
    '}',
    '',
    'mcp_servers {',
    ...Object.entries(spec.mcp_servers).flatMap(([key, srv]) => [
      `  ${key} {`,
      `    transport = "${srv.transport}"`,
      `    endpoint = "${escapeHoconString(srv.endpoint)}"`,
      `    privacy = "${srv.privacy}"`,
      `    tools = [${srv.tools.map((t) => `"${t}"`).join(', ')}]`,
      '  }',
    ]),
    '}',
    '',
    'local_site_actions {',
    ...Object.entries(spec.local_site_actions).flatMap(([key, act]) => [
      `  ${key} {`,
      `    id = "${act.id}"`,
      `    title = "${escapeHoconString(act.title)}"`,
      `    endpoint = "${escapeHoconString(act.endpoint)}"`,
      `    method = "${act.method}"`,
      `    requires_user_approval = ${act.requires_user_approval}`,
      `    confirmation_owner = "${act.confirmation_owner}"`,
      `    retry_on_timeout = ${act.retry_on_timeout}`,
      `    timeout_ms = ${act.timeout_ms}`,
      '  }',
    ]),
    '}',
    '',
    'extensions {',
    '  policy_bound_negotiation {',
    `    id = "${spec.extensions.policy_bound_negotiation.id}"`,
    `    version = "${spec.extensions.policy_bound_negotiation.version}"`,
    `    buyer_agent = "${spec.extensions.policy_bound_negotiation.buyer_agent}"`,
    `    seller_agent = "${spec.extensions.policy_bound_negotiation.seller_agent}"`,
    `    max_rounds = ${spec.extensions.policy_bound_negotiation.max_rounds}`,
    `    require_final_user_approval_before_lock = ${spec.extensions.policy_bound_negotiation.require_final_user_approval_before_lock}`,
    `    enforce_buyer_max_price = ${spec.extensions.policy_bound_negotiation.enforce_buyer_max_price}`,
    `    enforce_seller_floor_price = ${spec.extensions.policy_bound_negotiation.enforce_seller_floor_price}`,
    '  }',
    '  auditable_escrow_settlement {',
    `    id = "${spec.extensions.auditable_escrow_settlement.id}"`,
    `    version = "${spec.extensions.auditable_escrow_settlement.version}"`,
    `    settlement_agent = "${spec.extensions.auditable_escrow_settlement.settlement_agent}"`,
    `    local_site_action_id = "${spec.extensions.auditable_escrow_settlement.local_site_action_id}"`,
    `    receipt_algorithm = "${spec.extensions.auditable_escrow_settlement.receipt_algorithm}"`,
    `    requires_user_approval_modal = ${spec.extensions.auditable_escrow_settlement.requires_user_approval_modal}`,
    `    retry_on_timeout = ${spec.extensions.auditable_escrow_settlement.retry_on_timeout}`,
    '  }',
    '}',
    '',
    'agents {',
  ];

  const agentList = Object.values(spec.agents);
  agentList.forEach((agent, idx) => {
    lines.push(`  ${agent.id} {`);
    lines.push(`    id = "${agent.id}"`);
    lines.push(`    display_name = "${escapeHoconString(agent.display_name)}"`);
    lines.push(`    role = "${escapeHoconString(agent.role)}"`);
    lines.push(`    tier = "${agent.tier}"`);
    lines.push(`    description = "${escapeHoconString(agent.description)}"`);
    lines.push(`    model = "${agent.model}"`);
    if (agent.mcp_server) {
      lines.push(`    mcp_server = "${escapeHoconString(agent.mcp_server)}"`);
    }
    lines.push(`    instructions = "${escapeHoconString(agent.instructions)}"`);

    if (agent.downstreams.length === 0) {
      lines.push('    downstreams = []');
    } else {
      lines.push(
        `    downstreams = [${agent.downstreams.map((d) => `"${d}"`).join(', ')}]`
      );
    }

    lines.push('    tools = [');
    agent.tools.forEach((tool, toolIdx) => {
      const comma = toolIdx < agent.tools.length - 1 ? ',' : '';
      lines.push('      {');
      lines.push(`        name = "${escapeHoconString(tool.name)}"`);
      lines.push(`        description = "${escapeHoconString(tool.description)}"`);
      lines.push(`      }${comma}`);
    });
    lines.push('    ]');
    lines.push('  }');
    if (idx < agentList.length - 1) {
      lines.push('');
    }
  });

  lines.push('}');
  lines.push('');
  return lines.join('\n');
}

export function buildAgentManifest(baseUrl: string) {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return {
    schema_version: '1.0',
    name: 'thrifty-multi-agent-copilot',
    display_name: 'Thrifty Multi-Agent Marketplace Copilot',
    description:
      'Static 4-agent orchestration graph for pre-loved luxury authentication, escrow vault tracking, catalog discovery, and resale valuation.',
    protocol: 'static-multi-agent-graph/v1',
    execution_runtime: STATIC_AGENT_NETWORK.network.execution_runtime,
    base_url: cleanBase,
    entry_agent: STATIC_AGENT_NETWORK.network.entry_agent,
    cors: {
      enabled: true,
      allow_origin: '*',
      allow_methods: ['GET', 'POST', 'OPTIONS'],
      allow_headers: ['Content-Type', 'Authorization', 'X-Requested-With'],
    },
    endpoints: {
      manifest: `${cleanBase}/agent-manifest.json`,
      links: `${cleanBase}/links.json`,
      network_json: `${cleanBase}/agent-network.json`,
      network_hocon: `${cleanBase}/agent-network.hocon`,
      llm_router: `${cleanBase}/api/llm/generate`,
      vericheck_mcp: `${cleanBase}/api/mcp/vericheck`,
      escrow_lock_action: `${cleanBase}/api/escrow/lock`,
      catalog_items: `${cleanBase}/api/items`,
      orders: `${cleanBase}/api/orders`,
    },
    mcp_servers: {
      vericheck_mcp: {
        transport: 'streamable-http-jsonrpc',
        endpoint: `${cleanBase}/api/mcp/vericheck`,
        privacy: 'proprietary_server_side',
      },
    },
    local_site_actions: Object.values(STATIC_AGENT_NETWORK.local_site_actions),
    extensions: STATIC_AGENT_NETWORK.extensions,
    agents: Object.values(STATIC_AGENT_NETWORK.agents).map((agent) => ({
      id: agent.id,
      display_name: agent.display_name,
      role: agent.role,
      tier: agent.tier,
      model: agent.model,
      downstreams: agent.downstreams,
      ...(agent.mcp_server ? { mcp_server: `${cleanBase}${agent.mcp_server}` } : {}),
      tools: agent.tools.map((t) => t.name),
    })),
  };
}

export function buildLinksManifest(baseUrl: string, peerOrigin = 'http://127.0.0.1:3001') {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanPeer = peerOrigin.replace(/\/+$/, '');
  return {
    schema_version: '1.0',
    publisher: 'thrifty-multi-agent-copilot',
    publisher_origin: cleanBase,
    cross_origin_policy: {
      require_explicit_user_consent: true,
      sly_data_default: 'deny_all_by_default' as const,
      local_site_actions_cross_origin: 'disabled' as const,
    },
    peers: [
      {
        name: 'atelier_provenance',
        display_name: 'Atelier Provenance & Horology Peer Network',
        description:
          'Independent second-origin static multi-agent graph for vintage watch calibers and atelier leather hallmarks.',
        origin: cleanPeer,
        manifest_url: `${cleanPeer}/agent-manifest.json`,
        network_url: `${cleanPeer}/agent-network.json`,
        network_hocon_url: `${cleanPeer}/agent-network.hocon`,
        gateway_fallback_url: `${cleanBase}/api/peer-gateway/atelier_provenance`,
        trust_tier: 'external_peer' as const,
        requires_explicit_consent: true,
        requested_sly_data_keys: ['shippingAddress', 'walletBalance', 'walletAccountLast4'],
      },
    ],
  };
}
