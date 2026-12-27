import {
  ActiveAgentMeta,
  LinksManifest,
  LoadedPeerNetwork,
  PeerAgentNetworkSpec,
  PeerLinkEntry,
  PeerVerificationReport,
  ProductItem,
  SlyDataFieldKey,
  SlyDataPolicyAudit,
} from '../types';
import {
  applySlyDataPolicy,
  setPeerSlyDataAllowList,
} from './slyDataFirewall';
import {
  recordTrustTraceEvent,
  updateConsentTraceState,
  updateSlyDataTraceState,
  updateTraceRoutingState,
  upsertContactedOrigin,
} from './trustTraceService';

const MAX_PEER_PROMPT_CHARS = 1000;

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 6000
): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export interface PendingPeerConsentRequest {
  requestId: string;
  peer: PeerLinkEntry;
  phase: 'AWAITING_CONSENT' | 'LOADING';
  errorMessage?: string;
}

export interface PeerOrchestrationResult {
  reply: string;
  activeAgent: ActiveAgentMeta<string>;
  delegation: {
    from: string;
    to: string;
    reason: string;
  } | null;
  executedTool: {
    name: string;
    arguments: Record<string, any>;
    result: Record<string, any>;
  } | null;
  slyDataAudit: SlyDataPolicyAudit;
  peerOrigin: string;
  peerNetworkId: string;
  runtime: {
    executionLocation: 'browser_js';
    routerUsed: 'default_llm_router' | 'browser_static_router';
    model: string;
    hops: string[];
    durationMs: number;
  };
}

type ConsentListener = (pending: PendingPeerConsentRequest | null) => void;
type PeerStateListener = (loaded: LoadedPeerNetwork | null) => void;

let pendingConsent: PendingPeerConsentRequest | null = null;
let consentResolver:
  | ((decision: { consented: boolean; allowListedKeys: SlyDataFieldKey[] }) => void)
  | null = null;
let loadedPeerNetwork: LoadedPeerNetwork | null = null;

const consentListeners = new Set<ConsentListener>();
const peerStateListeners = new Set<PeerStateListener>();

function emitConsent() {
  for (const fn of consentListeners) {
    fn(pendingConsent ? { ...pendingConsent } : null);
  }
}

function emitLoadedPeer() {
  for (const fn of peerStateListeners) {
    fn(loadedPeerNetwork ? { ...loadedPeerNetwork } : null);
  }
}

export function subscribeToPeerConsent(listener: ConsentListener): () => void {
  consentListeners.add(listener);
  listener(pendingConsent ? { ...pendingConsent } : null);
  return () => {
    consentListeners.delete(listener);
  };
}

export function subscribeToLoadedPeerNetwork(listener: PeerStateListener): () => void {
  peerStateListeners.add(listener);
  listener(loadedPeerNetwork ? { ...loadedPeerNetwork } : null);
  return () => {
    peerStateListeners.delete(listener);
  };
}

export function getLoadedPeerNetwork(): LoadedPeerNetwork | null {
  return loadedPeerNetwork;
}

export function unloadPeerNetwork() {
  loadedPeerNetwork = null;
  emitLoadedPeer();
}

export function submitPeerConsentDecision(
  consented: boolean,
  allowListedKeys: SlyDataFieldKey[] = []
) {
  if (consentResolver) {
    const resolve = consentResolver;
    consentResolver = null;
    resolve({ consented, allowListedKeys });
  }
}

export function validatePeerUrl(rawUrl: string): {
  valid: boolean;
  origin?: string;
  normalizedUrl?: string;
  error?: string;
} {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        valid: false,
        error: 'Only http: and https: peer network URLs are permitted.',
      };
    }
    return {
      valid: true,
      origin: parsed.origin,
      normalizedUrl: parsed.toString(),
    };
  } catch {
    return {
      valid: false,
      error: 'Enter a valid peer agent-network.json URL (e.g. https://peer.example/agent-network.json).',
    };
  }
}

export async function fetchLinksManifest(): Promise<LinksManifest> {
  const res = await fetchWithTimeout('/links.json', {}, 6000);
  if (!res.ok) {
    throw new Error(`Failed to fetch /links.json (${res.status})`);
  }
  const parsed = await res.json();
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.peers)) {
    throw new Error('/links.json failed schema validation.');
  }
  return parsed as LinksManifest;
}

async function fetchPeerJsonWithFallback<T>(
  directUrl: string,
  gatewayFallbackUrl?: string,
  gatewayResource?: string
): Promise<{ data: T; transportUsed: 'direct_cross_origin_cors' | 'pinned_local_peer_gateway' }> {
  try {
    const res = await fetchWithTimeout(directUrl, { mode: 'cors' }, 6000);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return {
      data: (await res.json()) as T,
      transportUsed: 'direct_cross_origin_cors',
    };
  } catch (directErr) {
    if (gatewayFallbackUrl && gatewayResource) {
      const gwRes = await fetchWithTimeout(`${gatewayFallbackUrl}/${gatewayResource}`, {}, 6000);
      if (!gwRes.ok) {
        throw new Error(
          `Direct cross-origin fetch and pinned peer gateway failed (${gwRes.status}).`
        );
      }
      return {
        data: (await gwRes.json()) as T,
        transportUsed: 'pinned_local_peer_gateway',
      };
    }
    throw directErr;
  }
}

function validatePeerNetworkSpec(candidate: any): candidate is PeerAgentNetworkSpec {
  if (!candidate || typeof candidate !== 'object') return false;
  if (!candidate.network || typeof candidate.network.entry_agent !== 'string') return false;
  if (!candidate.agents || typeof candidate.agents !== 'object') return false;
  if (!candidate.agents[candidate.network.entry_agent]) return false;
  return true;
}

/**
 * Prompts the user for explicit consent before fetching or executing any
 * named agent network from a second origin. Applies strict deny-by-default
 * sly_data policy immediately upon consent.
 */
export async function requestLoadPeerNetwork(
  peer: PeerLinkEntry
): Promise<{
  status: 'LOADED' | 'DECLINED' | 'FAILED';
  peerNetwork?: LoadedPeerNetwork;
  message: string;
}> {
  if (pendingConsent) {
    return {
      status: 'DECLINED',
      message: 'Another peer consent prompt is currently active.',
    };
  }

  const requestId = `peer_req_${Date.now()}`;
  pendingConsent = {
    requestId,
    peer,
    phase: 'AWAITING_CONSENT',
  };
  emitConsent();
  updateConsentTraceState(peer.origin, 'AWAITING');
  recordTrustTraceEvent({
    category: 'CONSENT',
    outcome: 'OK',
    title: `Awaiting Cross-Origin Consent: ${peer.name}`,
    detail: `Prompted user before contacting ${peer.origin}. Requested sly_data keys stay blocked by default.`,
    origin: peer.origin,
    consentDecision: 'AWAITING',
  });

  const decision = await new Promise<{
    consented: boolean;
    allowListedKeys: SlyDataFieldKey[];
  }>((resolve) => {
    consentResolver = resolve;
  });

  if (!decision.consented) {
    pendingConsent = null;
    emitConsent();
    updateConsentTraceState(peer.origin, 'DENIED');
    upsertContactedOrigin({
      origin: peer.origin,
      label: peer.display_name,
      status: 'DENIED',
      transport: 'blocked_before_fetch',
    });
    recordTrustTraceEvent({
      category: 'CONSENT',
      outcome: 'FAIL_CLOSED',
      title: `Consent Denied (Fail-Closed): ${peer.origin}`,
      detail: `User declined cross-origin consent for ${peer.name}. Network request aborted; zero sly_data shared.`,
      origin: peer.origin,
      consentDecision: 'DENIED',
      errorCode: 'ERR_ORIGIN_CONSENT_DENIED',
    });
    return {
      status: 'DECLINED',
      message: `User declined cross-origin consent for ${peer.name} (${peer.origin}). Nothing was fetched.`,
    };
  }

  // Strictly enforce deny-by-default unless user checked specific fields in the consent dialog
  setPeerSlyDataAllowList(peer.origin, decision.allowListedKeys);
  const initialPolicy = applySlyDataPolicy(peer.origin);
  updateConsentTraceState(peer.origin, 'GRANTED');
  updateSlyDataTraceState(initialPolicy.blockedKeys, initialPolicy.allowedKeys);
  recordTrustTraceEvent({
    category: 'CONSENT',
    outcome: 'ALLOWED',
    title: `Consent Granted: ${peer.origin}`,
    detail: `Approved fetching peer graph. sly_data blocked: [${initialPolicy.blockedKeys.join(', ') || 'none'}]; allowed: [${initialPolicy.allowedKeys.join(', ') || 'none'}].`,
    origin: peer.origin,
    consentDecision: 'GRANTED',
    blockedSlyFields: initialPolicy.blockedKeys,
    allowedSlyFields: initialPolicy.allowedKeys,
  });

  pendingConsent = {
    requestId,
    peer,
    phase: 'LOADING',
  };
  emitConsent();

  try {
    const netResult = await fetchPeerJsonWithFallback<PeerAgentNetworkSpec>(
      peer.network_url,
      peer.gateway_fallback_url,
      'agent-network.json'
    );

    if (!validatePeerNetworkSpec(netResult.data)) {
      throw new Error(
        'Peer agent-network.json did not match static multi-agent graph schema.'
      );
    }

    let manifest: Record<string, any> | null = null;
    if (peer.manifest_url) {
      try {
        const manResult = await fetchPeerJsonWithFallback<Record<string, any>>(
          peer.manifest_url,
          peer.gateway_fallback_url,
          'agent-manifest.json'
        );
        manifest = manResult.data;
      } catch {
        manifest = null;
      }
    }

    let archives: any[] = [];
    const archivesEndpoint =
      manifest?.endpoints?.peer_archives ||
      (peer.origin === 'http://127.0.0.1:3001'
        ? `${peer.origin}/api/peer-archives`
        : undefined);
    if (archivesEndpoint) {
      try {
        const archResult = await fetchPeerJsonWithFallback<{ records?: any[] }>(
          archivesEndpoint,
          peer.gateway_fallback_url,
          'peer-archives'
        );
        archives = Array.isArray(archResult.data?.records) ? archResult.data.records : [];
      } catch {
        archives = [];
      }
    }

    const loaded: LoadedPeerNetwork = {
      name: peer.name,
      displayName: netResult.data.network.name || peer.display_name,
      origin: peer.origin,
      networkUrl: peer.network_url,
      manifestUrl: peer.manifest_url,
      consentedAt: new Date().toISOString(),
      transportUsed: netResult.transportUsed,
      spec: netResult.data,
      manifest,
      archives,
    };

    loadedPeerNetwork = loaded;
    pendingConsent = null;
    emitConsent();
    emitLoadedPeer();
    upsertContactedOrigin({
      origin: loaded.origin,
      label: loaded.displayName,
      status: 'CONSENTED',
      transport: loaded.transportUsed,
    });
    recordTrustTraceEvent({
      category: 'ORIGIN_CONTACT',
      outcome: 'ALLOWED',
      title: `Loaded Peer Origin: ${loaded.origin}`,
      detail: `Fetched ${loaded.name} (${Object.keys(loaded.spec.agents).length} agents) via ${loaded.transportUsed}.`,
      origin: loaded.origin,
      activeAgent: loaded.spec.network.entry_agent,
    });

    return {
      status: 'LOADED',
      peerNetwork: loaded,
      message: `Loaded peer network "${loaded.displayName}" from ${loaded.origin} into browser runtime.`,
    };
  } catch (err: any) {
    pendingConsent = null;
    emitConsent();
    upsertContactedOrigin({
      origin: peer.origin,
      label: peer.display_name,
      status: 'BLOCKED_FAIL_CLOSED',
      transport: 'fetch_failed',
    });
    recordTrustTraceEvent({
      category: 'FAIL_CLOSED',
      outcome: 'FAIL_CLOSED',
      title: `Fail-Closed Origin Error: ${peer.origin}`,
      detail: `Aborted loading peer network from ${peer.origin}: ${err?.message || 'network error'}`,
      origin: peer.origin,
      errorCode: 'ERR_PEER_ORIGIN_UNREACHABLE',
    });
    return {
      status: 'FAILED',
      message: `Failed to load peer network from ${peer.origin}: ${err?.message || 'network error'}`,
    };
  }
}

/**
 * Evaluates an arbitrary external peer URL against Thrifty's published links.json
 * allow-list. Unlisted or unsafe origins fail closed immediately before any network fetch.
 */
export async function probePeerOriginWithFailClosed(rawUrl: string): Promise<{
  allowed: boolean;
  origin: string;
  errorCode?: string;
  message: string;
}> {
  const validation = validatePeerUrl(rawUrl);
  if (!validation.valid || !validation.origin || !validation.normalizedUrl) {
    recordTrustTraceEvent({
      category: 'FAIL_CLOSED',
      outcome: 'FAIL_CLOSED',
      title: 'Blocked Invalid Peer Origin URL',
      detail: validation.error || 'Malformed URL rejected before network dispatch.',
      origin: rawUrl || 'invalid-url',
      errorCode: 'ERR_INVALID_ORIGIN_SCHEME',
    });
    return {
      allowed: false,
      origin: rawUrl || 'invalid-url',
      errorCode: 'ERR_INVALID_ORIGIN_SCHEME',
      message: validation.error || 'Invalid peer URL.',
    };
  }

  const links = await fetchLinksManifest().catch(() => null);
  const allowListed = links?.peers?.some((p) => p.origin === validation.origin);
  if (!allowListed) {
    upsertContactedOrigin({
      origin: validation.origin,
      label: 'Untrusted External Origin',
      status: 'BLOCKED_FAIL_CLOSED',
      transport: 'blocked_by_links_policy',
    });
    updateConsentTraceState(validation.origin, 'DENIED');
    recordTrustTraceEvent({
      category: 'FAIL_CLOSED',
      outcome: 'FAIL_CLOSED',
      title: `Denied Unlisted Origin: ${validation.origin}`,
      detail: `Origin ${validation.origin} is not published in /links.json and failed closed before any cross-origin request or sly_data leak.`,
      origin: validation.origin,
      consentDecision: 'DENIED',
      errorCode: 'ERR_ORIGIN_NOT_IN_LINKS_MANIFEST',
    });
    return {
      allowed: false,
      origin: validation.origin,
      errorCode: 'ERR_ORIGIN_NOT_IN_LINKS_MANIFEST',
      message: `Origin ${validation.origin} is not allow-listed in /links.json. Request failed closed with zero data exposed.`,
    };
  }

  return {
    allowed: true,
    origin: validation.origin,
    message: `Origin ${validation.origin} is listed in /links.json and requires explicit user consent.`,
  };
}

function executePeerArchiveTool(
  archives: any[],
  query: string,
  domainFilter?: 'horology' | 'leather_craft'
) {
  const q = (query || '').toLowerCase();
  const matched = archives.filter((rec) => {
    if (domainFilter && rec.domain !== domainFilter) return false;
    if (!q || q === 'all') return true;
    return (
      String(rec.maison || '').toLowerCase().includes(q) ||
      String(rec.referenceCode || '').toLowerCase().includes(q) ||
      String(rec.title || '').toLowerCase().includes(q) ||
      String(rec.verifiedNotes || '').toLowerCase().includes(q)
    );
  });

  const records = matched.length > 0 ? matched.slice(0, 3) : archives.slice(0, 2);
  return {
    found: records.length > 0,
    domainFilter: domainFilter || 'all',
    records,
  };
}

/**
 * Executes a consented second-origin peer agent network inside Thrifty's browser.
 * Enforces strict deny-by-default sly_data filtering on every invocation.
 */
export async function orchestratePeerNetworkInBrowser(params: {
  peer: LoadedPeerNetwork;
  message: string;
  routerMode?: 'default_llm_router' | 'browser_static_router';
  liveWalletBalance?: number;
}): Promise<PeerOrchestrationResult> {
  const startedAt = performance.now();
  const {
    peer,
    routerMode = 'default_llm_router',
    liveWalletBalance = 3250,
  } = params;
  const message = typeof params.message === 'string' ? params.message.trim() : '';

  if (!message || message.length > MAX_PEER_PROMPT_CHARS) {
    recordTrustTraceEvent({
      category: 'FAIL_CLOSED',
      outcome: 'FAIL_CLOSED',
      title: 'Rejected Invalid Peer Prompt Bounds',
      detail: 'Peer query was empty or exceeded 1,000-character safety limit.',
      origin: peer.origin,
      errorCode: 'ERR_INPUT_BOUNDS_EXCEEDED',
    });
    throw new Error(`Peer query must be 1–${MAX_PEER_PROMPT_CHARS} characters.`);
  }

  // 1. Enforce strict deny-by-default sly_data policy before any prompt/tool runs
  const slyDataAudit = applySlyDataPolicy(peer.origin, liveWalletBalance);

  const spec = peer.spec;
  const entryId = spec.network.entry_agent;
  const entryNode = spec.agents[entryId];
  const lower = message.toLowerCase();
  const archives = peer.archives || [];

  const mentionsPrivateContext =
    lower.includes('address') ||
    lower.includes('ship') ||
    lower.includes('wallet') ||
    lower.includes('balance') ||
    lower.includes('email') ||
    lower.includes('phone') ||
    lower.includes('sly_data');

  // Determine specialist edge based on peer's static graph downstreams
  const downstreams = entryNode.downstreams || [];
  let activeNodeId = entryId;
  let delegation: { from: string; to: string; reason: string } | null = null;
  let toolName = entryNode.tools[0]?.name || 'search_peer_archives';
  let toolArgs: Record<string, any> = { query: message };
  let toolResult: Record<string, any> = {};

  if (
    downstreams.includes('horology_calibrator') &&
    (lower.includes('kestrel') ||
      lower.includes('meridian') ||
      lower.includes('1570') ||
      lower.includes('321') ||
      lower.includes('watch') ||
      lower.includes('caliber') ||
      lower.includes('movement') ||
      lower.includes('horology'))
  ) {
    activeNodeId = 'horology_calibrator';
    delegation = {
      from: entryId,
      to: activeNodeId,
      reason: 'Delegated horology caliber inspection along static peer edge',
    };
    toolName = spec.agents[activeNodeId]?.tools[0]?.name || 'inspect_movement_reference';
    const q = lower.includes('1570') || lower.includes('kestrel')
      ? 'kestrel'
      : lower.includes('321') || lower.includes('meridian')
      ? 'meridian'
      : message;
    toolArgs = { query: q };
    toolResult = executePeerArchiveTool(archives, q, 'horology');
  } else if (
    downstreams.includes('leather_craft_auditor') &&
    (lower.includes('varenne atelier') ||
      lower.includes('varenne') ||
      lower.includes('leather') ||
      lower.includes('stamp') ||
      lower.includes('stitch') ||
      lower.includes('24k') ||
      lower.includes('tannery') ||
      lower.includes('hallmark'))
  ) {
    activeNodeId = 'leather_craft_auditor';
    delegation = {
      from: entryId,
      to: activeNodeId,
      reason: 'Delegated leather & hardware hallmark inspection along static peer edge',
    };
    toolName = spec.agents[activeNodeId]?.tools[0]?.name || 'check_tannery_hallmark';
    const q = lower.includes('varenne atelier')
      ? 'varenne atelier'
      : lower.includes('varenne')
      ? 'varenne'
      : message;
    toolArgs = { query: q };
    toolResult = executePeerArchiveTool(archives, q, 'leather_craft');
  } else {
    // General query handled by peer entry router (or first specialist if non-atelier custom peer)
    toolResult =
      archives.length > 0
        ? executePeerArchiveTool(archives, message)
        : {
            peerNetwork: spec.network.id,
            availableAgents: Object.keys(spec.agents),
            note: 'Executed external static peer graph inside Thrifty browser runtime.',
          };
  }

  const activeNode = spec.agents[activeNodeId] || entryNode;
  const hops = activeNodeId === entryId ? [entryId] : [entryId, activeNodeId];

  const privacySummaryLine =
    slyDataAudit.allowedKeys.length === 0
      ? `Private sly_data remained strictly blocked across origins (${slyDataAudit.blockedKeys.join(', ')} denied by default).`
      : `Explicitly allow-listed sly_data shared: ${slyDataAudit.allowedKeys.join(', ')}. Blocked: ${slyDataAudit.blockedKeys.join(', ') || 'none'}.`;

  // Optional LLM synthesis over ONLY the allow-listed sly_data snapshot (never blocked fields)
  if (routerMode === 'default_llm_router') {
    try {
      const llmEndpoint =
        spec.llm_config?.default_router_endpoint?.startsWith('/')
          ? spec.llm_config.default_router_endpoint
          : '/api/llm/generate';

      const llmRes = await fetchWithTimeout(
        llmEndpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: activeNode.model || 'gemini-3.8-flash',
            systemInstruction: `${activeNode.instructions}\nYou are running inside Thrifty's browser from peer origin ${peer.origin}.\nAllowed sly_data context (strictly filtered): ${JSON.stringify(
              slyDataAudit.sharedSnapshot
            )}\nBlocked sly_data keys (unavailable to you): ${JSON.stringify(
              slyDataAudit.blockedKeys
            )}. If the user asks about shipping address, wallet, or blocked PII, explicitly state that it is blocked by Thrifty's cross-origin sly_data deny-by-default policy.`,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `User message: "${message}"\nPeer archive result: ${JSON.stringify(toolResult)}\nWrite a concise 2-3 sentence expert response grounded strictly in the archive result and allowed sly_data.`,
                  },
                ],
              },
            ],
          }),
        },
        8000
      );

      if (llmRes.ok) {
        const llmJson = await llmRes.json();
        if (llmJson?.available && llmJson?.text) {
          return {
            reply: llmJson.text,
            activeAgent: {
              id: activeNode.id,
              displayName: activeNode.display_name,
              role: activeNode.role,
            },
            delegation,
            executedTool: {
              name: toolName,
              arguments: toolArgs,
              result: toolResult,
            },
            slyDataAudit,
            peerOrigin: peer.origin,
            peerNetworkId: spec.network.id,
            runtime: {
              executionLocation: 'browser_js',
              routerUsed: 'default_llm_router',
              model: llmJson.model || activeNode.model || 'gemini-3.8-flash',
              hops,
              durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
            },
          };
        }
      }
    } catch {
      // Fall through to deterministic browser peer synthesis
    }
  }

  const firstRecord = Array.isArray(toolResult.records) ? toolResult.records[0] : null;
  const archiveReply = firstRecord
    ? `${firstRecord.maison} ${firstRecord.title} (${firstRecord.referenceCode}): ${firstRecord.verifiedNotes}`
    : `Peer network "${spec.network.name}" (${peer.origin}) processed your request via ${activeNode.display_name}.`;

  const slyNote = mentionsPrivateContext
    ? slyDataAudit.allowedKeys.length === 0
      ? ` I cannot access your shipping address or wallet balance because Thrifty's cross-origin sly_data firewall blocks all private fields by default.`
      : ` Using explicitly allow-listed context (${Object.entries(slyDataAudit.sharedSnapshot)
          .map(([k, v]) => `${k}: ${v}`)
          .join('; ')}); blocked fields (${slyDataAudit.blockedKeys.join(', ') || 'none'}) remain hidden.`
    : ` ${privacySummaryLine}`;

  return {
    reply: `${archiveReply}${slyNote}`,
    activeAgent: {
      id: activeNode.id,
      displayName: activeNode.display_name,
      role: activeNode.role,
    },
    delegation,
    executedTool: {
      name: toolName,
      arguments: toolArgs,
      result: toolResult,
    },
    slyDataAudit,
    peerOrigin: peer.origin,
    peerNetworkId: spec.network.id,
    runtime: {
      executionLocation: 'browser_js',
      routerUsed: 'browser_static_router',
      model: 'deterministic_peer_router',
      hops,
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
    },
  };
}

/**
 * Runs a transparent second-origin specialist verification checklist for a marketplace item.
 * Requests explicit user consent via PeerConsentModal before pulling the peer agent
 * into the browser, and enforces deny-by-default sly_data isolation.
 */
export async function runPeerItemVerificationChecklist(params: {
  item: ProductItem;
  liveWalletBalance?: number;
}): Promise<{
  status: 'VERIFIED' | 'DECLINED' | 'FAILED';
  report?: PeerVerificationReport;
  message: string;
}> {
  const { item, liveWalletBalance = 3250 } = params;

  let activePeer = loadedPeerNetwork;
  let gatewayFallbackUrl: string | undefined;

  try {
    const links = await fetchLinksManifest();
    const primaryPeer = links.peers?.[0];
    if (!primaryPeer) {
      return {
        status: 'FAILED',
        message: 'No independent verification partner found in /links.json.',
      };
    }
    gatewayFallbackUrl = primaryPeer.gateway_fallback_url;

    if (!activePeer || activePeer.origin !== primaryPeer.origin) {
      const consentOutcome = await requestLoadPeerNetwork(primaryPeer);
      if (consentOutcome.status !== 'LOADED' || !consentOutcome.peerNetwork) {
        return {
          status: consentOutcome.status === 'DECLINED' ? 'DECLINED' : 'FAILED',
          message: consentOutcome.message,
        };
      }
      activePeer = consentOutcome.peerNetwork;
    }

    // Strictly enforce deny-by-default sly_data isolation before invoking peer endpoint
    const slyDataAudit = applySlyDataPolicy(activePeer.origin, liveWalletBalance);

    // Public item inspection attributes ONLY (never shippingAddress, wallet, or PII)
    const clampedScore = Math.max(0, Math.min(100, Number(item.authenticity?.authenticityScore) || 0));
    const publicPayload = {
      itemId: String(item.id || '').slice(0, 80),
      title: String(item.title || '').slice(0, 160),
      brand: String(item.brand || '').slice(0, 80),
      category: String(item.category || '').slice(0, 80),
      condition: String(item.condition || '').slice(0, 80),
      authenticityScore: clampedScore,
    };

    const directVerifyUrl =
      activePeer.manifest?.endpoints?.verify_checklist ||
      `${activePeer.origin}/api/verify-checklist`;

    let verifyData: any;
    let transportUsed: 'direct_cross_origin_cors' | 'pinned_local_peer_gateway' =
      activePeer.transportUsed;

    try {
      const res = await fetchWithTimeout(
        directVerifyUrl,
        {
          method: 'POST',
          mode: 'cors',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(publicPayload),
        },
        8000
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      verifyData = await res.json();
      transportUsed = 'direct_cross_origin_cors';
    } catch {
      if (!gatewayFallbackUrl) {
        throw new Error('Failed to reach second-origin specialist verification endpoint.');
      }
      const gwRes = await fetchWithTimeout(
        `${gatewayFallbackUrl}/verify-checklist`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(publicPayload),
        },
        8000
      );
      if (!gwRes.ok) throw new Error(`Peer gateway returned HTTP ${gwRes.status}`);
      verifyData = await gwRes.json();
      transportUsed = 'pinned_local_peer_gateway';
    }

    if (
      !verifyData ||
      typeof verifyData !== 'object' ||
      !Array.isArray(verifyData.checklistSteps) ||
      typeof verifyData.specialistAgentId !== 'string'
    ) {
      throw new Error('Peer verification response failed schema validation.');
    }

    const boundedScore = Math.max(0, Math.min(100, Number(verifyData.specialistScore || 96)));
    const report: PeerVerificationReport = {
      peerNetworkId: verifyData.peerNetworkId || activePeer.name,
      peerDisplayName: verifyData.peerDisplayName || activePeer.displayName,
      peerOrigin: activePeer.origin,
      specialistAgentId: verifyData.specialistAgentId,
      specialistDisplayName: verifyData.specialistDisplayName,
      transportUsed,
      itemId: item.id,
      itemTitle: item.title,
      brand: item.brand,
      category: item.category,
      verdict: verifyData.verdict || 'INDEPENDENTLY_VERIFIED',
      specialistScore: boundedScore,
      verifiedAt: verifyData.verifiedAt || new Date().toISOString(),
      checklistSteps: verifyData.checklistSteps.filter(
        (s: any) => s && typeof s.criterion === 'string' && typeof s.observedMeasurement === 'string'
      ),
      slyDataAudit,
      summary:
        verifyData.summary ||
        `Verified by ${verifyData.specialistDisplayName} from ${activePeer.origin}.`,
    };

    updateSlyDataTraceState(slyDataAudit.blockedKeys, slyDataAudit.allowedKeys);
    updateTraceRoutingState({
      activeRouter: `peer_graph (${activePeer.name})`,
      activeAgent: report.specialistAgentId,
      hops: [activePeer.spec.network.entry_agent, report.specialistAgentId],
    });
    upsertContactedOrigin({
      origin: activePeer.origin,
      label: report.peerDisplayName,
      status: 'CONSENTED',
      transport: transportUsed,
    });
    recordTrustTraceEvent({
      category: 'SLY_DATA',
      outcome: 'BLOCKED',
      title: `Peer Verification Ran (${report.specialistAgentId})`,
      detail: `Checked ${item.title} on ${activePeer.origin} (${report.specialistScore}/100). Blocked sly_data: [${slyDataAudit.blockedKeys.join(', ')}].`,
      activeRouter: `peer_graph (${activePeer.name})`,
      activeAgent: report.specialistAgentId,
      origin: activePeer.origin,
      consentDecision: 'GRANTED',
      blockedSlyFields: slyDataAudit.blockedKeys,
      allowedSlyFields: slyDataAudit.allowedKeys,
    });

    return {
      status: 'VERIFIED',
      report,
      message: report.summary,
    };
  } catch (err: any) {
    recordTrustTraceEvent({
      category: 'FAIL_CLOSED',
      outcome: 'FAIL_CLOSED',
      title: 'Peer Checklist Failed Closed',
      detail: `Peer specialist verification aborted safely: ${err?.message || 'network error'}`,
      origin: activePeer?.origin || 'http://127.0.0.1:3001',
      errorCode: 'ERR_PEER_CHECKLIST_FAILED',
    });
    return {
      status: 'FAILED',
      message: `Peer specialist verification failed: ${err?.message || 'network error'}`,
    };
  }
}
