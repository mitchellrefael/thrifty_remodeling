export type AgentId =
  | 'thrifty_concierge'
  | 'vericheck'
  | 'escrow'
  | 'valuation_negotiator';

export interface InspectionCheck {
  aspect: string;
  status: 'PASSED' | 'WARNING' | 'FAILED';
  notes: string;
}

export interface AuthenticityReport {
  certificateNumber: string;
  authenticityStatus: 'AUTHENTIC' | 'LIKELY_AUTHENTIC' | 'SUSPICIOUS_REPLICA' | 'INCONCLUSIVE';
  authenticityScore: number;
  conditionGrade: string;
  conditionScore: number;
  confidenceLevel: 'HIGH' | 'MEDIUM' | 'LOW';
  identifiedModel: string;
  inspectionChecks: InspectionCheck[];
  keyObservations: string[];
  riskAlerts?: string[];
  marketValuation: {
    min: number;
    max: number;
    recommendedPrice: number;
    reasoning: string;
  };
  verifiedAt: string;
  optimizedListingTitle?: string;
  optimizedDescription?: string;
  suggestedTags?: string[];
}

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  role: 'buyer' | 'seller' | 'admin';
  status: 'ACTIVE' | 'FLAGGED' | 'BANNED';
  flagsCount: number;
  banReason?: string;
  bannedAt?: string;
}

export interface ProductItem {
  id: string;
  title: string;
  brand: string;
  category: string;
  sellerUserId?: string;
  sellerAccountStatus?: UserAccount['status'];
  targetAudience?: string[];
  bestForTag?: string;
  variantDetails?: Record<string, string>;
  price: number;
  originalRetailPrice: number;
  condition: string;
  size?: string;
  description: string;
  images: string[];
  seller: {
    id: string;
    name: string;
    avatar: string;
    rating: number;
    salesCount: number;
    verified: boolean;
    memberSince: string;
    responseTime: string;
  };
  authenticity: AuthenticityReport;
  escrowProtected: boolean;
  status: 'AVAILABLE' | 'IN_ESCROW' | 'SOLD';
  createdAt: string;
  views: number;
  likes: number;
}

export interface OrderItem {
  id: string;
  productId: string;
  productTitle: string;
  productImage: string;
  brand: string;
  price: number;
  escrowFee: number;
  shippingFee: number;
  totalAmount: number;
  buyerName: string;
  shippingAddress: string;
  trackingNumber: string;
  status: 'ESCROW_HELD' | 'SHIPPED' | 'IN_INSPECTION_WINDOW' | 'COMPLETED' | 'REFUNDED';
  purchasedAt: string;
  estimatedDelivery: string;
  escrowReleaseCountdownHours: number;
  escrowReceipt?: EscrowAuditReceipt;
}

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
  mcp_servers?: Record<string, McpServerBinding>;
  local_site_actions?: Record<LocalSiteActionId, LocalSiteActionSpec>;
  extensions?: {
    policy_bound_negotiation?: {
      id: string;
      version: string;
      buyer_agent: AgentId;
      seller_agent: AgentId;
      max_rounds: number;
      require_final_user_approval_before_lock: boolean;
      enforce_buyer_max_price: boolean;
      enforce_seller_floor_price: boolean;
      sly_data_blocked_during_negotiation: SlyDataFieldKey[];
    };
    auditable_escrow_settlement?: {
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

export interface ActiveAgentMeta<TId extends string = AgentId> {
  id: TId;
  displayName: string;
  role: string;
}

export type SlyDataFieldKey =
  | 'shippingAddress'
  | 'walletBalance'
  | 'walletAccountLast4'
  | 'buyerEmail'
  | 'buyerPhone';

export interface SlyDataPolicyAudit {
  targetOrigin: string;
  policyMode: 'deny_by_default';
  allowedKeys: SlyDataFieldKey[];
  blockedKeys: SlyDataFieldKey[];
  sharedSnapshot: Partial<Record<SlyDataFieldKey, string>>;
}

export interface PeerLinkEntry {
  name: string;
  display_name: string;
  description: string;
  origin: string;
  manifest_url: string;
  network_url: string;
  network_hocon_url?: string;
  gateway_fallback_url?: string;
  trust_tier: 'external_peer';
  requires_explicit_consent: boolean;
  requested_sly_data_keys: SlyDataFieldKey[];
}

export interface LinksManifest {
  schema_version: string;
  publisher: string;
  publisher_origin: string;
  cross_origin_policy: {
    require_explicit_user_consent: boolean;
    sly_data_default: 'deny_all_by_default';
    local_site_actions_cross_origin: 'disabled';
  };
  peers: PeerLinkEntry[];
}

export interface GenericAgentNodeSpec {
  id: string;
  display_name: string;
  role: string;
  tier: 'router' | 'specialist';
  description: string;
  model: string;
  instructions: string;
  downstreams: string[];
  mcp_server?: string;
  tools: AgentToolSpec[];
}

export interface PeerAgentNetworkSpec {
  network: {
    id: string;
    name: string;
    version: string;
    execution_mode: 'static_graph';
    execution_runtime: 'browser_js';
    entry_agent: string;
    max_delegation_depth: number;
    cors_enabled: boolean;
    peer_origin?: string;
  };
  llm_config?: {
    provider: string;
    default_model: string;
    default_router_endpoint?: string;
    fallback_mode?: string;
  };
  agents: Record<string, GenericAgentNodeSpec>;
}

export interface LoadedPeerNetwork {
  name: string;
  displayName: string;
  origin: string;
  networkUrl: string;
  manifestUrl?: string;
  consentedAt: string;
  transportUsed: 'direct_cross_origin_cors' | 'pinned_local_peer_gateway';
  spec: PeerAgentNetworkSpec;
  manifest?: Record<string, any> | null;
  archives?: any[];
}

export interface PeerChecklistStep {
  id: string;
  criterion: string;
  observedMeasurement: string;
  referenceStandard: string;
  status: 'PASSED' | 'WARNING' | 'FAILED';
  confidenceContribution: number;
}

export interface PeerVerificationReport {
  peerNetworkId: string;
  peerDisplayName: string;
  peerOrigin: string;
  specialistAgentId: string;
  specialistDisplayName: string;
  transportUsed: 'direct_cross_origin_cors' | 'pinned_local_peer_gateway';
  itemId: string;
  itemTitle: string;
  brand: string;
  category: string;
  verdict: 'INDEPENDENTLY_VERIFIED' | 'REVIEW_RECOMMENDED';
  specialistScore: number;
  verifiedAt: string;
  checklistSteps: PeerChecklistStep[];
  slyDataAudit: SlyDataPolicyAudit;
  summary: string;
}

export interface NegotiationPolicyRules {
  buyerMaxBudget: number;
  openingOffer: number;
  sellerFloorPrice: number;
  maxRounds: number;
}

export interface NegotiationRound {
  round: number;
  buyerOffer: number;
  sellerCounter: number;
  buyerAgentNote: string;
  sellerAgentNote: string;
  accepted: boolean;
}

export interface NegotiationSessionResult {
  specExtensionId: 'policy_bound_negotiation';
  status: 'PROPOSAL_AGREED' | 'NO_DEAL_WITHIN_POLICY';
  itemId: string;
  itemTitle: string;
  askingPrice: number;
  rules: NegotiationPolicyRules;
  rounds: NegotiationRound[];
  finalAgreedPrice: number | null;
  policyCompliant: boolean;
  requiresUserApprovalBeforeLock: true;
  summary: string;
}

export interface EscrowAuditReceipt {
  receiptId: string;
  orderId: string;
  actionId: LocalSiteActionId;
  idempotencyKey: string;
  specExtensionId: 'auditable_escrow_settlement';
  issuedAt: string;
  amountUsd: number;
  escrowFeeUsd: number;
  remainingVaultBalanceUsd: number;
  approvalProof: {
    confirmationOwner: 'browser_runtime';
    userApprovedHeader: 'runtime_confirmed';
  };
  negotiationPolicyProof?: {
    specExtensionId: 'policy_bound_negotiation';
    buyerAgent: string;
    sellerAgent: string;
    buyerMaxBudget: number;
    sellerFloorPrice: number;
    openingOffer: number;
    finalAgreedPrice: number;
    roundsExchanged: number;
    policyCompliant: boolean;
  };
  peerVerificationAttested?: {
    peerOrigin: string;
    specialistAgentId: string;
    verdict: string;
    specialistScore: number;
    verifiedAt: string;
  };
  payloadHash: string;
  verificationStatus: 'VERIFIED_SHA256';
}

export type ViewMode =
  | 'MARKETPLACE'
  | 'ITEM_DETAIL'
  | 'SELL_WITH_AI'
  | 'ORDERS'
  | 'TRUST_SAFETY'
  | 'AGENT_NETWORK';
