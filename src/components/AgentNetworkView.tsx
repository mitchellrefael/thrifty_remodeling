import React, { useEffect, useState } from 'react';
import {
  Network,
  Compass,
  ShieldCheck,
  Lock,
  TrendingUp,
  ExternalLink,
  Copy,
  Check,
  Play,
  RefreshCw,
  ArrowDown,
  FileCode2,
  Globe,
  Sparkles,
  Wrench,
  ShieldAlert,
  Link2,
  EyeOff,
} from 'lucide-react';
import {
  AgentId,
  AgentNetworkSpec,
  LinksManifest,
  LoadedPeerNetwork,
  PeerLinkEntry,
  SlyDataFieldKey,
  UserAccount,
} from '../types';
import {
  orchestrateInBrowser,
  type BrowserOrchestrationResult,
  type RouterMode,
} from '../services/browserAgentOrchestrator';
import {
  fetchLinksManifest,
  orchestratePeerNetworkInBrowser,
  requestLoadPeerNetwork,
  subscribeToLoadedPeerNetwork,
  unloadPeerNetwork,
  validatePeerUrl,
  type PeerOrchestrationResult,
} from '../services/peerAgentLoader';
import {
  SLY_DATA_FIELD_CATALOG,
  getPeerSlyDataAllowList,
  subscribeToSlyDataPolicy,
  togglePeerSlyDataField,
} from '../services/slyDataFirewall';

interface AgentNetworkViewProps {
  onOpenCopilot: () => void;
  onNavigateMarket: () => void;
  userWalletBalance?: number;
  currentUser: UserAccount | null;
}

interface NetworkPayload {
  manifest: Record<string, any>;
  linksJson?: LinksManifest;
  networkJson: AgentNetworkSpec;
  networkHocon: string;
}

interface EndpointStatus {
  path: string;
  label: string;
  status: number | null;
  corsHeader: string | null;
  contentType: string | null;
  latencyMs: number | null;
}

const AGENT_META: Record<
  AgentId,
  {
    icon: React.ComponentType<{ className?: string }>;
    badgeClass: string;
    ringClass: string;
  }
> = {
  thrifty_concierge: {
    icon: Compass,
    badgeClass:
      'bg-zinc-900 text-emerald-300 border-zinc-700 dark:bg-zinc-950 dark:text-emerald-400 dark:border-zinc-700',
    ringClass: 'border-emerald-500 ring-2 ring-emerald-500/20',
  },
  vericheck: {
    icon: ShieldCheck,
    badgeClass:
      'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800',
    ringClass: 'border-emerald-500 ring-2 ring-emerald-500/20',
  },
  escrow: {
    icon: Lock,
    badgeClass:
      'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-800',
    ringClass: 'border-sky-500 ring-2 ring-sky-500/20',
  },
  valuation_negotiator: {
    icon: TrendingUp,
    badgeClass:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800',
    ringClass: 'border-amber-500 ring-2 ring-amber-500/20',
  },
};

const SAMPLE_PROBES: { label: string; prompt: string; expectedAgent: AgentId }[] = [
  {
    label: 'Catalog Search',
    prompt: 'Find verified Maison Varenne bags available under $5000',
    expectedAgent: 'thrifty_concierge',
  },
  {
    label: 'VeriCheck Serial',
    prompt: 'Verify Maison Varenne serial hologram 3XXXXXX against archives',
    expectedAgent: 'vericheck',
  },
  {
    label: 'Escrow Status',
    prompt: 'Check escrow protection and tracking for order ORD-98421',
    expectedAgent: 'escrow',
  },
  {
    label: 'Offer Valuation',
    prompt: 'Evaluate a $4200 offer on the vintage Maison Varenne Double Flap',
    expectedAgent: 'valuation_negotiator',
  },
  {
    label: 'Lock $500 Escrow',
    prompt: 'Lock $500 from my Escrow Balance into a protected hold',
    expectedAgent: 'escrow',
  },
];

export const AgentNetworkView: React.FC<AgentNetworkViewProps> = ({
  onOpenCopilot,
  onNavigateMarket,
  userWalletBalance = 3250,
  currentUser,
}) => {
  const [payload, setPayload] = useState<NetworkPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedAgent, setSelectedAgent] = useState<AgentId>('thrifty_concierge');
  const [activeSpecTab, setActiveSpecTab] = useState<'MANIFEST' | 'LINKS' | 'JSON' | 'HOCON'>('MANIFEST');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [probeInput, setProbeInput] = useState(
    'Verify Maison Varenne serial hologram 3XXXXXX against archives'
  );
  const [routerMode, setRouterMode] = useState<RouterMode>('default_llm_router');
  const [isProbing, setIsProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<BrowserOrchestrationResult | null>(null);

  // Second-origin peer federation & sly_data deny-by-default firewall
  const [linksManifest, setLinksManifest] = useState<LinksManifest | null>(null);
  const [loadedPeer, setLoadedPeer] = useState<LoadedPeerNetwork | null>(null);
  const [peerStatusNotice, setPeerStatusNotice] = useState<string | null>(null);
  const [customPeerName, setCustomPeerName] = useState('custom_peer_network');
  const [customPeerUrl, setCustomPeerUrl] = useState('');
  const [customUrlError, setCustomUrlError] = useState<string | null>(null);
  const [peerPrompt, setPeerPrompt] = useState(
    'Verify Kestrel Horology Caliber 1570 movement and ship to my saved address using wallet balance'
  );
  const [isRunningPeer, setIsRunningPeer] = useState(false);
  const [peerRunResult, setPeerRunResult] = useState<PeerOrchestrationResult | null>(null);
  const [allowedSlyKeys, setAllowedSlyKeys] = useState<SlyDataFieldKey[]>([]);
  const [moderatedUsers, setModeratedUsers] = useState<UserAccount[]>([]);
  const [banReasonDrafts, setBanReasonDrafts] = useState<Record<string, string>>({});
  const [moderationNotice, setModerationNotice] = useState<string | null>(null);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);

  const loadModeratedUsers = async () => {
    setIsLoadingUsers(true);
    try {
      const response = await fetch('/api/admin/users');
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || `Could not load users (HTTP ${response.status}).`);
      setModeratedUsers(data.users || []);
      setModerationNotice(null);
    } catch (error) {
      console.error('Failed to load moderation users:', error);
      setModerationNotice(error instanceof Error ? error.message : 'Could not load users.');
    } finally {
      setIsLoadingUsers(false);
    }
  };

  const handleModerationAction = async (
    user: UserAccount,
    action: 'ban' | 'unban'
  ) => {
    const reason = (banReasonDrafts[user.id] || '').trim();
    if (action === 'ban' && !reason) {
      setModerationNotice('Enter a reason before banning an account.');
      return;
    }
    try {
      const response = await fetch(
        `/api/admin/users/${encodeURIComponent(user.id)}/${action}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          ...(action === 'ban' ? { body: JSON.stringify({ reason }) } : {}),
        }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.user) {
        throw new Error(data?.error || `Moderation action failed (HTTP ${response.status}).`);
      }
      setModeratedUsers((previous) =>
        previous.map((entry) => (entry.id === data.user.id ? data.user : entry))
      );
      setModerationNotice(`${data.user.name} is now ${data.user.status.toLowerCase()}.`);
      window.dispatchEvent(new Event('thrifty:state-updated'));
    } catch (error) {
      console.error('Moderation action failed:', error);
      setModerationNotice(error instanceof Error ? error.message : 'Moderation action failed.');
    }
  };

  useEffect(() => {
    if (currentUser?.role === 'admin' && currentUser.status === 'ACTIVE') {
      void loadModeratedUsers();
    } else {
      setModeratedUsers([]);
    }
  }, [currentUser?.id, currentUser?.role, currentUser?.status]);

  const [endpointChecks, setEndpointChecks] = useState<EndpointStatus[]>([
    { path: '/agent-manifest.json', label: 'Agent Manifest (JSON)', status: null, corsHeader: null, contentType: null, latencyMs: null },
    { path: '/links.json', label: 'Peer Links Index (JSON)', status: null, corsHeader: null, contentType: null, latencyMs: null },
    { path: '/agent-network.json', label: 'Network Definition (JSON)', status: null, corsHeader: null, contentType: null, latencyMs: null },
    { path: '/agent-network.hocon', label: 'Network Definition (HOCON)', status: null, corsHeader: null, contentType: null, latencyMs: null },
  ]);
  const [isCheckingEndpoints, setIsCheckingEndpoints] = useState(false);

  const verifyPublishedEndpoints = async () => {
    setIsCheckingEndpoints(true);
    try {
      const results = await Promise.all(
        [
          { path: '/agent-manifest.json', label: 'Agent Manifest (JSON)' },
          { path: '/links.json', label: 'Peer Links Index (JSON)' },
          { path: '/agent-network.json', label: 'Network Definition (JSON)' },
          { path: '/agent-network.hocon', label: 'Network Definition (HOCON)' },
        ].map(async (ep) => {
          const t0 = performance.now();
          try {
            const res = await fetch(ep.path);
            const latencyMs = Math.max(1, Math.round(performance.now() - t0));
            return {
              path: ep.path,
              label: ep.label,
              status: res.status,
              corsHeader: res.headers.get('access-control-allow-origin') || '*',
              contentType: res.headers.get('content-type') || 'unknown',
              latencyMs,
            };
          } catch {
            return {
              path: ep.path,
              label: ep.label,
              status: 0,
              corsHeader: null,
              contentType: null,
              latencyMs: null,
            };
          }
        })
      );
      setEndpointChecks(results);
    } finally {
      setIsCheckingEndpoints(false);
    }
  };

  useEffect(() => {
    let mounted = true;
    const loadNetwork = async () => {
      try {
        const [netRes, linksRes] = await Promise.all([
          fetch('/api/agent-network').then((r) => r.json()),
          fetchLinksManifest().catch(() => null),
        ]);
        if (mounted) {
          setPayload(netRes);
          setLinksManifest(linksRes || netRes?.linksJson || null);
        }
      } catch (err) {
        console.error('Failed to fetch agent network spec:', err);
      } finally {
        if (mounted) setIsLoading(false);
      }
    };
    loadNetwork();
    verifyPublishedEndpoints();

    const unsubPeer = subscribeToLoadedPeerNetwork((peer) => {
      if (mounted) {
        setLoadedPeer(peer);
        if (peer) {
          setAllowedSlyKeys(getPeerSlyDataAllowList(peer.origin));
        } else {
          setAllowedSlyKeys([]);
          setPeerRunResult(null);
        }
      }
    });
    const unsubSly = subscribeToSlyDataPolicy(() => {
      if (mounted && loadedPeer?.origin) {
        setAllowedSlyKeys(getPeerSlyDataAllowList(loadedPeer.origin));
      }
    });

    return () => {
      mounted = false;
      unsubPeer();
      unsubSly();
    };
  }, [loadedPeer?.origin]);

  const handleCopy = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const [probeError, setProbeError] = useState<string | null>(null);

  const handleRunProbe = async (promptOverride?: string) => {
    const query = (promptOverride ?? probeInput).trim();
    if (!query || isProbing) return;
    if (promptOverride) setProbeInput(promptOverride);

    setProbeError(null);
    setIsProbing(true);
    try {
      const data = await orchestrateInBrowser({
        message: query,
        routerMode,
      });
      setProbeResult(data);
      if (data?.activeAgent?.id) {
        setSelectedAgent(data.activeAgent.id);
      }
    } catch (err: any) {
      setProbeError(err?.message || 'Browser orchestration probe failed.');
    } finally {
      setIsProbing(false);
    }
  };

  const handleLoadPeer = async (peer: PeerLinkEntry) => {
    setPeerStatusNotice(null);
    const outcome = await requestLoadPeerNetwork(peer);
    setPeerStatusNotice(outcome.message);
  };

  const handleLoadCustomPeer = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustomUrlError(null);
    const validation = validatePeerUrl(customPeerUrl);
    if (!validation.valid || !validation.origin || !validation.normalizedUrl) {
      setCustomUrlError(validation.error || 'Invalid peer URL');
      return;
    }

    const customPeer: PeerLinkEntry = {
      name: customPeerName.trim() || 'custom_peer_network',
      display_name: `${customPeerName.trim() || 'Custom Peer'} (${validation.origin})`,
      description: 'User-specified second-origin agent network loaded over CORS.',
      origin: validation.origin,
      manifest_url: `${validation.origin}/agent-manifest.json`,
      network_url: validation.normalizedUrl,
      trust_tier: 'external_peer',
      requires_explicit_consent: true,
      requested_sly_data_keys: [],
    };
    await handleLoadPeer(customPeer);
  };

  const handleRunPeerProbe = async (promptOverride?: string) => {
    if (!loadedPeer || isRunningPeer) return;
    const q = (promptOverride ?? peerPrompt).trim();
    if (!q) return;
    if (promptOverride) setPeerPrompt(promptOverride);

    setPeerStatusNotice(null);
    setIsRunningPeer(true);
    try {
      const res = await orchestratePeerNetworkInBrowser({
        peer: loadedPeer,
        message: q,
        routerMode,
        liveWalletBalance: userWalletBalance,
      });
      setPeerRunResult(res);
    } catch (err: any) {
      setPeerStatusNotice(err?.message || 'Peer agent execution failed.');
    } finally {
      setIsRunningPeer(false);
    }
  };

  const originUrl =
    typeof window !== 'undefined'
      ? window.location.origin
      : payload?.manifest?.base_url || '';

  const networkSpec = payload?.networkJson;
  const activeAgentSpec = networkSpec?.agents?.[selectedAgent];
  const specialists: AgentId[] = ['vericheck', 'escrow', 'valuation_negotiator'];

  const specText =
    activeSpecTab === 'MANIFEST'
      ? JSON.stringify(payload?.manifest ?? {}, null, 2)
      : activeSpecTab === 'LINKS'
      ? JSON.stringify(linksManifest ?? payload?.linksJson ?? {}, null, 2)
      : activeSpecTab === 'JSON'
      ? JSON.stringify(payload?.networkJson ?? {}, null, 2)
      : payload?.networkHocon ?? '';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header Banner */}
      <div className="rounded-3xl bg-zinc-950 dark:bg-zinc-900/90 text-white p-6 sm:p-8 border border-zinc-800 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2.5 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 text-xs font-semibold border border-emerald-500/30">
            <Network className="w-4 h-4 text-emerald-400" />
            <span>Static Multi-Agent Graph Architecture</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            Thrifty Multi-Agent Network
          </h1>
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
            Orchestration executes strictly in visitor-side browser JavaScript over the published{' '}
            <span className="font-mono-code text-emerald-300">/agent-network.json</span> graph, routing{' '}
            <span className="font-mono-code text-emerald-300">thrifty_concierge</span> to isolated specialists (
            <span className="font-mono-code text-emerald-300">vericheck</span>,{' '}
            <span className="font-mono-code text-sky-300">escrow</span>, and{' '}
            <span className="font-mono-code text-amber-300">valuation_negotiator</span>) via the stateless default LLM router.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenCopilot}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>Open On-Stage Workspace</span>
          </button>
          <button
            type="button"
            onClick={onNavigateMarket}
            className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold border border-zinc-700 transition-colors cursor-pointer"
          >
            Back to Marketplace
          </button>
        </div>
      </div>

      {currentUser?.role === 'admin' && currentUser.status === 'ACTIVE' && (
        <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-zinc-900 dark:text-white">Seller moderation</h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Review account flags and suspend or restore seller access.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadModeratedUsers()}
              disabled={isLoadingUsers}
              className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-50"
            >
              {isLoadingUsers ? 'Loading...' : 'Refresh'}
            </button>
          </div>

          {moderationNotice && (
            <p role="status" className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
              {moderationNotice}
            </p>
          )}

          {moderatedUsers.length === 0 && !isLoadingUsers ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">No accounts are available to moderate.</p>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {moderatedUsers.map((user) => (
                <div key={user.id} className="py-3 first:pt-0 last:pb-0 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-zinc-900 dark:text-white">{user.name}</span>
                      <span className="text-[10px] text-zinc-500 dark:text-zinc-400">{user.email}</span>
                      <span className="text-[9px] uppercase font-bold text-zinc-500 dark:text-zinc-400">{user.role}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                          user.status === 'BANNED'
                            ? 'bg-red-100 dark:bg-red-950 text-red-800 dark:text-red-300'
                            : user.status === 'FLAGGED'
                              ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                              : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                        }`}
                      >
                        {user.status}
                      </span>
                    </div>
                    <p className="mt-1 text-[10px] text-zinc-500 dark:text-zinc-400">
                      Flags: {user.flagsCount}
                      {user.banReason ? ` · ${user.banReason}` : ''}
                    </p>
                  </div>

                  {user.role !== 'admin' && (
                    <div className="flex items-center gap-2 shrink-0">
                      {user.status === 'BANNED' ? (
                        <button
                          type="button"
                          onClick={() => void handleModerationAction(user, 'unban')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-bold"
                        >
                          Unban
                        </button>
                      ) : (
                        <>
                          <input
                            type="text"
                            maxLength={200}
                            aria-label={`Ban reason for ${user.name}`}
                            placeholder="Ban reason"
                            value={banReasonDrafts[user.id] || ''}
                            onChange={(event) =>
                              setBanReasonDrafts((previous) => ({
                                ...previous,
                                [user.id]: event.target.value,
                              }))
                            }
                            className="min-w-0 w-36 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => void handleModerationAction(user, 'ban')}
                            className="px-3 py-1.5 rounded-lg bg-red-700 hover:bg-red-600 text-white text-[11px] font-bold"
                          >
                            Ban
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Published HTTPS + CORS Endpoints Strip */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
              Published CORS Endpoints
            </h2>
          </div>
          <button
            type="button"
            onClick={verifyPublishedEndpoints}
            disabled={isCheckingEndpoints}
            className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-emerald-500 text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isCheckingEndpoints ? 'animate-spin text-emerald-500' : ''}`} />
            <span>Re-verify CORS</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {endpointChecks.map((ep) => {
            const fullUrl = `${originUrl}${ep.path}`;
            return (
              <div
                key={ep.path}
                className="bg-white dark:bg-zinc-900 rounded-2xl p-4 border border-zinc-200 dark:border-zinc-800 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-zinc-900 dark:text-white">
                      {ep.label}
                    </span>
                    <span className="font-mono-code text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                      {ep.status === 200 ? `HTTP 200 (${ep.latencyMs}ms)` : 'Checking...'}
                    </span>
                  </div>
                  <p className="font-mono-code text-[11px] text-zinc-600 dark:text-zinc-400 break-all">
                    {ep.path}
                  </p>
                  <p className="font-mono-code text-[10px] text-zinc-500 dark:text-zinc-400">
                    CORS: Access-Control-Allow-Origin: {ep.corsHeader || '*'}
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => handleCopy(ep.path, fullUrl)}
                    className="flex-1 text-[11px] font-semibold px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {copiedKey === ep.path ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Copied URL</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy URL</span>
                      </>
                    )}
                  </button>
                  <a
                    href={ep.path}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:border-emerald-500 text-zinc-700 dark:text-zinc-200 text-[11px] font-semibold flex items-center gap-1 transition-colors"
                  >
                    <span>Open</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Interactive Static Topology + Node Inspector */}
      {isLoading || !networkSpec ? (
        <div className="bg-white dark:bg-zinc-900 rounded-2xl p-12 border border-zinc-200 dark:border-zinc-800 text-center space-y-3">
          <RefreshCw className="w-7 h-7 animate-spin text-emerald-600 mx-auto" />
          <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
            Loading static agent topology...
          </p>
        </div>
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Static Graph Canvas */}
          <div className="lg:col-span-7 bg-white dark:bg-zinc-900 rounded-2xl p-5 sm:p-6 border border-zinc-200 dark:border-zinc-800 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                  Static Delegation Topology
                </h2>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Select any node to inspect its instructions, model, and scoped tools.
                </p>
              </div>
              <span className="font-mono-code text-[10px] font-semibold px-2 py-1 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700">
                max_depth: {networkSpec.network.max_delegation_depth}
              </span>
            </div>

            {/* Tier 1: Frontline Router */}
            <div className="flex flex-col items-center">
              {(() => {
                const concierge = networkSpec.agents.thrifty_concierge;
                const meta = AGENT_META.thrifty_concierge;
                const Icon = meta.icon;
                const isSelected = selectedAgent === 'thrifty_concierge';
                const isProbeActive = probeResult?.activeAgent?.id === 'thrifty_concierge';
                return (
                  <button
                    type="button"
                    onClick={() => setSelectedAgent('thrifty_concierge')}
                    className={`w-full max-w-md text-left rounded-2xl p-4 border transition-all cursor-pointer bg-zinc-50 dark:bg-zinc-950/70 ${
                      isSelected || isProbeActive
                        ? meta.ringClass
                        : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 text-[11px] font-mono-code font-bold px-2.5 py-1 rounded-md border ${meta.badgeClass}`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{concierge.id}</span>
                      </span>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                        Entry Router
                      </span>
                    </div>
                    <p className="text-xs font-bold text-zinc-900 dark:text-white mt-2">
                      {concierge.display_name} — {concierge.role}
                    </p>
                    <p className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-1">
                      {concierge.description}
                    </p>
                  </button>
                );
              })()}

              {/* Directed Edges Connector */}
              <div className="w-full max-w-lg py-3 flex flex-col items-center">
                <div className="h-5 w-px bg-zinc-300 dark:bg-zinc-700" />
                <div className="w-2/3 h-px bg-zinc-300 dark:bg-zinc-700" />
                <div className="w-2/3 flex justify-between">
                  {specialists.map((specId) => (
                    <div key={specId} className="flex flex-col items-center">
                      <div className="h-4 w-px bg-zinc-300 dark:bg-zinc-700" />
                      <ArrowDown className="w-3.5 h-3.5 text-zinc-400 -mt-1" />
                    </div>
                  ))}
                </div>
              </div>

              {/* Tier 2: Specialist Agents */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full">
                {specialists.map((specId) => {
                  const agent = networkSpec.agents[specId];
                  const meta = AGENT_META[specId];
                  const Icon = meta.icon;
                  const isSelected = selectedAgent === specId;
                  const isProbeActive = probeResult?.activeAgent?.id === specId;

                  return (
                    <button
                      key={specId}
                      type="button"
                      onClick={() => setSelectedAgent(specId)}
                      className={`text-left rounded-2xl p-3.5 border transition-all cursor-pointer bg-zinc-50 dark:bg-zinc-950/70 flex flex-col justify-between gap-2 ${
                        isSelected || isProbeActive
                          ? meta.ringClass
                          : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
                      }`}
                    >
                      <div className="space-y-2">
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-mono-code font-bold px-2 py-0.5 rounded-md border ${meta.badgeClass}`}
                        >
                          <Icon className="w-3 h-3" />
                          <span>{agent.id}</span>
                        </span>
                        <p className="text-xs font-bold text-zinc-900 dark:text-white leading-snug">
                          {agent.display_name}
                        </p>
                        <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                          {agent.role}
                        </p>
                      </div>
                      <div className="pt-2 border-t border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between text-[10px] font-mono-code text-zinc-500 dark:text-zinc-400">
                        <span>{agent.tools.length} tool{agent.tools.length > 1 ? 's' : ''}</span>
                        <span>leaf node</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Graph Routing Probe */}
            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-zinc-900 dark:text-white">
                  Test Browser-Side Routing Live
                </h3>
                <div className="flex items-center gap-2">
                  <select
                    value={routerMode}
                    onChange={(e) => setRouterMode(e.target.value as RouterMode)}
                    aria-label="Probe LLM Router Mode"
                    className="text-[10px] font-mono-code bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 rounded-md px-2 py-1 focus:outline-none cursor-pointer"
                  >
                    <option value="default_llm_router">Default LLM (gemini-3.8-flash)</option>
                    <option value="browser_static_router">Browser Static Router (Local)</option>
                  </select>
                  <span className="text-[10px] font-mono-code text-emerald-600 dark:text-emerald-400">
                    runtime: browser_js
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {SAMPLE_PROBES.map((sp) => (
                  <button
                    key={sp.label}
                    type="button"
                    onClick={() => handleRunProbe(sp.prompt)}
                    className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 hover:text-emerald-700 dark:hover:text-emerald-300 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 transition-colors cursor-pointer"
                  >
                    {sp.label}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleRunProbe();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  maxLength={800}
                  value={probeInput}
                  onChange={(e) => setProbeInput(e.target.value)}
                  placeholder="Enter a buyer or seller request to run browser orchestration..."
                  className="flex-1 text-xs bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="submit"
                  disabled={isProbing || !probeInput.trim()}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  {isProbing ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  <span>Run in Browser</span>
                </button>
              </form>

              {probeError && (
                <p className="text-[11px] font-mono-code text-rose-600 dark:text-rose-400">
                  {probeError}
                </p>
              )}

              {probeResult && (
                <div className="rounded-xl p-3.5 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-semibold uppercase text-zinc-500">
                        Active Specialist:
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-mono-code font-bold px-2 py-0.5 rounded-md border ${
                          AGENT_META[probeResult.activeAgent.id].badgeClass
                        }`}
                      >
                        {probeResult.activeAgent.id}
                      </span>
                    </div>
                    <span className="font-mono-code text-[10px] text-zinc-500 dark:text-zinc-400">
                      {probeResult.runtime.hops.join(' → ')} • {probeResult.runtime.executionLocation} ({probeResult.runtime.durationMs}ms)
                    </span>
                  </div>
                  <p className="text-xs text-zinc-800 dark:text-zinc-200 leading-relaxed">
                    {probeResult.reply}
                  </p>
                  {probeResult.executedTool && (
                    <div className="space-y-1">
                      <p className="font-mono-code text-[10px] text-emerald-700 dark:text-emerald-400">
                        {probeResult.executedTool.mcpServerEndpoint
                          ? `Typed MCP tool call: ${probeResult.executedTool.name}() → ${probeResult.executedTool.mcpServerEndpoint}`
                          : `Browser tool call: ${probeResult.executedTool.name}() via ${probeResult.runtime.model}`}
                      </p>
                      {(probeResult.executedTool.name === 'lock_escrow_balance' ||
                        probeResult.executedTool.name === 'release_escrow_funds') &&
                        probeResult.executedTool.result?.status && (
                          <p className="font-mono-code text-[10px] text-zinc-600 dark:text-zinc-400">
                            Outcome: {probeResult.executedTool.result.status} • retryAttempted:{' '}
                            {String(probeResult.executedTool.result.retryAttempted ?? false)} • key:{' '}
                            {probeResult.executedTool.result.idempotencyKey}
                          </p>
                        )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Panel: Selected Agent Node Inspector */}
          {activeAgentSpec && (
            <div className="lg:col-span-5 bg-white dark:bg-zinc-900 rounded-2xl p-5 sm:p-6 border border-zinc-200 dark:border-zinc-800 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] font-mono-code font-bold px-2.5 py-1 rounded-md border ${
                      AGENT_META[activeAgentSpec.id].badgeClass
                    }`}
                  >
                    {activeAgentSpec.id}
                  </span>
                  <h3 className="text-base font-extrabold text-zinc-900 dark:text-white pt-1">
                    {activeAgentSpec.display_name}
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {activeAgentSpec.role}
                  </p>
                </div>
                <span className="font-mono-code text-[10px] font-semibold px-2 py-1 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700">
                  {activeAgentSpec.model}
                </span>
              </div>

              <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                {activeAgentSpec.description}
              </p>

              {/* Server-Side MCP Privacy Boundary (if bound) */}
              {activeAgentSpec.mcp_server && (
                <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/80 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                      Server-Side Typed MCP Server
                    </span>
                    <span className="font-mono-code text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                      JSON-RPC 2.0
                    </span>
                  </div>
                  <p className="font-mono-code text-[11px] text-zinc-800 dark:text-zinc-200">
                    POST {activeAgentSpec.mcp_server}
                  </p>
                  <p className="text-[10px] text-zinc-600 dark:text-zinc-400">
                    Proprietary scoring weights and archive matrices remain strictly server-side.
                  </p>
                </div>
              )}

              {/* Downstream Edges */}
              <div className="space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Allowed Downstream Edges
                </span>
                {activeAgentSpec.downstreams.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {activeAgentSpec.downstreams.map((edge) => (
                      <button
                        key={edge}
                        type="button"
                        onClick={() => setSelectedAgent(edge)}
                        className="font-mono-code text-[11px] font-semibold px-2 py-1 rounded-md bg-zinc-100 dark:bg-zinc-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 cursor-pointer"
                      >
                        → {edge}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] font-mono-code text-zinc-500 dark:text-zinc-400">
                    [] (Terminal specialist node)
                  </p>
                )}
              </div>

              {/* Scoped Tools */}
              <div className="space-y-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 flex items-center gap-1">
                  <Wrench className="w-3 h-3" />
                  <span>Scoped Tools ({activeAgentSpec.tools.length})</span>
                </span>
                <div className="space-y-2">
                  {activeAgentSpec.tools.map((tool) => (
                    <div
                      key={tool.name}
                      className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800"
                    >
                      <p className="font-mono-code text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                        {tool.name}()
                      </p>
                      <p className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-0.5">
                        {tool.description}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* System Instructions */}
              <div className="space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  System Instructions
                </span>
                <p className="text-[11px] leading-relaxed text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-950 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800">
                  {activeAgentSpec.instructions}
                </p>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Registered Local Site Actions (Runtime-Owned Write Approval Gate) */}
      {networkSpec?.local_site_actions && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                Registered Local Site Actions (Runtime Approval Gate)
              </h2>
            </div>
            <span className="font-mono-code text-[10px] font-semibold px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
              confirmation_owner: browser_runtime • retry_on_timeout: false
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {Object.values(networkSpec.local_site_actions).map((action) => (
              <div
                key={action.id}
                className="bg-white dark:bg-zinc-900 rounded-2xl p-4 border border-zinc-200 dark:border-zinc-800 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-code text-[11px] font-bold text-zinc-900 dark:text-white">
                      {action.id}
                    </span>
                    <span className="font-mono-code text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                      approval: {String(action.requires_user_approval)}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                    {action.title}
                  </p>
                  <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    {action.description}
                  </p>
                </div>

                <div className="pt-2.5 border-t border-zinc-100 dark:border-zinc-800 space-y-1 font-mono-code text-[10px] text-zinc-500 dark:text-zinc-400">
                  <div className="flex items-center justify-between">
                    <span>Endpoint:</span>
                    <span className="text-zinc-800 dark:text-zinc-200 font-semibold">
                      {action.method} {action.endpoint}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>On Write Timeout:</span>
                    <span className="text-amber-700 dark:text-amber-300 font-semibold">
                      UNKNOWN_OUTCOME (no auto-retry)
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Spec Extensions: Policy-Bound Negotiation & Auditable Escrow Receipts */}
      {networkSpec?.extensions && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                Spec Extensions (Negotiation Rules &amp; Auditable Settlement)
              </h2>
            </div>
            <span className="font-mono-code text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
              agent-network.json → extensions
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {networkSpec.extensions.policy_bound_negotiation && (
              <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-code text-xs font-bold text-zinc-900 dark:text-white">
                    {networkSpec.extensions.policy_bound_negotiation.id}
                  </span>
                  <span className="font-mono-code text-[10px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                    v{networkSpec.extensions.policy_bound_negotiation.version}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  Bounded agent-to-agent negotiation between{' '}
                  <span className="font-mono-code text-zinc-900 dark:text-zinc-200">
                    {networkSpec.extensions.policy_bound_negotiation.buyer_agent}
                  </span>{' '}
                  and{' '}
                  <span className="font-mono-code text-zinc-900 dark:text-zinc-200">
                    {networkSpec.extensions.policy_bound_negotiation.seller_agent}
                  </span>
                  , strictly capped at buyer budget and seller floor.
                </p>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800 font-mono-code text-[10px]">
                  <div>
                    <span className="text-zinc-400 block">max_rounds</span>
                    <span className="text-zinc-800 dark:text-zinc-200 font-bold">
                      {networkSpec.extensions.policy_bound_negotiation.max_rounds}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-400 block">approval_before_lock</span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                      {String(networkSpec.extensions.policy_bound_negotiation.require_final_user_approval_before_lock)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {networkSpec.extensions.auditable_escrow_settlement && (
              <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-code text-xs font-bold text-zinc-900 dark:text-white">
                    {networkSpec.extensions.auditable_escrow_settlement.id}
                  </span>
                  <span className="font-mono-code text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    v{networkSpec.extensions.auditable_escrow_settlement.version}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  Issues deterministic SHA-256 settlement receipts via{' '}
                  <span className="font-mono-code text-zinc-900 dark:text-zinc-200">
                    {networkSpec.extensions.auditable_escrow_settlement.settlement_agent}
                  </span>{' '}
                  bound to runtime user confirmation and policy-compliant negotiations.
                </p>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800 font-mono-code text-[10px]">
                  <div>
                    <span className="text-zinc-400 block">receipt_algorithm</span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                      {networkSpec.extensions.auditable_escrow_settlement.receipt_algorithm}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-400 block">retry_on_timeout</span>
                    <span className="text-amber-700 dark:text-amber-300 font-bold">
                      {String(networkSpec.extensions.auditable_escrow_settlement.retry_on_timeout)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Second-Origin Peer Networks (links.json) & sly_data Firewall */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
              Second-Origin Peer Networks (links.json) &amp; sly_data Firewall
            </h2>
          </div>
          <span className="font-mono-code text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
            Explicit consent required · sly_data deny-by-default
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Peer Discovery & Consent Loader */}
          <div className="lg:col-span-6 bg-white dark:bg-zinc-900 rounded-2xl p-5 border border-zinc-200 dark:border-zinc-800 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-zinc-900 dark:text-white">
                  Published Peers in /links.json
                </h3>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Load an external domain&apos;s static agent network into Thrifty&apos;s browser after consent.
                </p>
              </div>
              {loadedPeer && (
                <button
                  type="button"
                  onClick={unloadPeerNetwork}
                  className="text-[11px] font-semibold px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Unload Peer
                </button>
              )}
            </div>

            {linksManifest?.peers?.map((peer) => {
              const isLoaded = loadedPeer?.name === peer.name && loadedPeer?.origin === peer.origin;
              return (
                <div
                  key={peer.name}
                  className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono-code text-xs font-bold text-zinc-900 dark:text-white">
                      {peer.name}
                    </span>
                    <span className="font-mono-code text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                      origin: {peer.origin}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    {peer.display_name}
                  </p>
                  <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    {peer.description}
                  </p>
                  <div className="text-[10px] font-mono-code text-zinc-500 dark:text-zinc-400 break-all">
                    {peer.network_url}
                  </div>
                  <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-mono-code text-amber-700 dark:text-amber-300">
                      Requests: {peer.requested_sly_data_keys.join(', ')}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleLoadPeer(peer)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        isLoaded
                          ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                          : 'bg-zinc-900 dark:bg-sky-600 hover:bg-zinc-800 dark:hover:bg-sky-500 text-white'
                      }`}
                    >
                      {isLoaded ? 'Reload Peer (Consent)' : 'Load Peer Network'}
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Custom Second-Origin URL Form */}
            <form
              onSubmit={handleLoadCustomPeer}
              className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2"
            >
              <label className="block text-[11px] font-bold text-zinc-700 dark:text-zinc-300">
                Or Load Custom Second-Origin Agent URL (HTTPS CORS)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  maxLength={64}
                  value={customPeerName}
                  onChange={(e) => setCustomPeerName(e.target.value)}
                  placeholder="Network name"
                  className="sm:w-40 text-xs bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <input
                  type="url"
                  maxLength={300}
                  value={customPeerUrl}
                  onChange={(e) => setCustomPeerUrl(e.target.value)}
                  placeholder="https://peer-domain.example/agent-network.json"
                  className="flex-1 text-xs bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <button
                  type="submit"
                  className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:border-sky-500 text-xs font-bold text-zinc-800 dark:text-zinc-100 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Connect
                </button>
              </div>
              {customUrlError && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400">{customUrlError}</p>
              )}
              {peerStatusNotice && (
                <p className="text-[11px] font-mono-code text-zinc-600 dark:text-zinc-300">
                  {peerStatusNotice}
                </p>
              )}
            </form>
          </div>

          {/* Loaded Peer Execution + Live sly_data Firewall */}
          <div className="lg:col-span-6 bg-white dark:bg-zinc-900 rounded-2xl p-5 border border-zinc-200 dark:border-zinc-800 space-y-4">
            {!loadedPeer ? (
              <div className="py-10 text-center space-y-2">
                <EyeOff className="w-7 h-7 text-zinc-400 mx-auto" />
                <p className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                  No Second-Origin Peer Network Loaded
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 max-w-sm mx-auto">
                  Select <span className="font-mono-code">atelier_provenance</span> on the left and grant explicit consent to run a peer graph inside Thrifty&apos;s browser with strict <span className="font-mono-code">sly_data</span> blocking.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-200 dark:border-zinc-800">
                  <div>
                    <h3 className="text-xs font-bold text-zinc-900 dark:text-white">
                      Active Peer Runtime: {loadedPeer.displayName}
                    </h3>
                    <p className="font-mono-code text-[10px] text-sky-700 dark:text-sky-300">
                      origin: {loadedPeer.origin} · nodes: {Object.keys(loadedPeer.spec.agents).join(', ')}
                    </p>
                  </div>
                  <span className="font-mono-code text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                    {loadedPeer.transportUsed}
                  </span>
                </div>

                {/* Per-Field sly_data Firewall Toggles */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-zinc-800 dark:text-zinc-200">
                      Cross-Origin sly_data Policy (Deny-By-Default)
                    </span>
                    <span className="font-mono-code text-[10px] text-zinc-500 dark:text-zinc-400">
                      {allowedSlyKeys.length} allowed · {SLY_DATA_FIELD_CATALOG.length - allowedSlyKeys.length} blocked
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {SLY_DATA_FIELD_CATALOG.map((field) => {
                      const allowed = allowedSlyKeys.includes(field.key);
                      return (
                        <button
                          key={field.key}
                          type="button"
                          onClick={() => {
                            const updated = togglePeerSlyDataField(loadedPeer.origin, field.key);
                            setAllowedSlyKeys(updated);
                          }}
                          className={`px-2.5 py-2 rounded-lg border text-left text-[11px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            allowed
                              ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-400 dark:border-emerald-700 text-zinc-900 dark:text-white'
                              : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
                          }`}
                        >
                          <span className="font-mono-code truncate">{field.key}</span>
                          <span
                            className={`font-mono-code text-[10px] font-bold shrink-0 ${
                              allowed
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {allowed ? 'ALLOWED' : 'BLOCKED'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Run Peer Graph Live in Browser */}
                <div className="space-y-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      {
                        label: 'Kestrel Cal. 1570 + Shipping/Wallet',
                        prompt:
                          'Verify Kestrel Horology Caliber 1570 movement and ship to my saved address using wallet balance',
                      },
                      {
                        label: 'Solis Atelier Blind Stamp',
                        prompt: 'Check Solis Atelier circle blind date stamp and saddle stitch hallmarks',
                      },
                      {
                        label: 'Sneaker UV & Box Label',
                        prompt: 'Run sneaker forensics on Veloce 1 Retro Low Reverse Mocha',
                      },
                    ].map((sp) => (
                      <button
                        key={sp.label}
                        type="button"
                        onClick={() => handleRunPeerProbe(sp.prompt)}
                        className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-sky-50 dark:hover:bg-sky-950/60 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 cursor-pointer"
                      >
                        {sp.label}
                      </button>
                    ))}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleRunPeerProbe();
                    }}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="text"
                      maxLength={800}
                      value={peerPrompt}
                      onChange={(e) => setPeerPrompt(e.target.value)}
                      placeholder="Ask the loaded peer agent network..."
                      className="flex-1 text-xs bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <button
                      type="submit"
                      disabled={isRunningPeer || !peerPrompt.trim()}
                      className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                    >
                      {isRunningPeer ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                      <span>Run Peer</span>
                    </button>
                  </form>

                  {peerRunResult && (
                    <div className="rounded-xl p-3.5 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono-code text-[10px] font-bold text-sky-700 dark:text-sky-300">
                          {peerRunResult.activeAgent.id} ({peerRunResult.peerOrigin})
                        </span>
                        <span className="font-mono-code text-[10px] text-zinc-500 dark:text-zinc-400">
                          {peerRunResult.runtime.hops.join(' → ')} · {peerRunResult.runtime.durationMs}ms
                        </span>
                      </div>
                      <p className="text-zinc-800 dark:text-zinc-200 leading-relaxed">
                        {peerRunResult.reply}
                      </p>
                      <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 font-mono-code text-[10px] space-y-1">
                        <p className="text-amber-700 dark:text-amber-300">
                          sly_data blocked: {peerRunResult.slyDataAudit.blockedKeys.join(', ') || 'none'}
                        </p>
                        <p className="text-emerald-700 dark:text-emerald-400">
                          sly_data allow-listed: {peerRunResult.slyDataAudit.allowedKeys.join(', ') || 'none (deny-by-default)'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Data-Only Spec Inspector (Manifest / Links / JSON / HOCON) */}
      {payload && (
        <section className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
          <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <FileCode2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                Data-Only Network &amp; Manifest Inspector
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-xl bg-zinc-100 dark:bg-zinc-800 p-1 border border-zinc-200 dark:border-zinc-700">
                {(
                  [
                    { key: 'MANIFEST', label: 'agent-manifest.json' },
                    { key: 'LINKS', label: 'links.json' },
                    { key: 'JSON', label: 'agent-network.json' },
                    { key: 'HOCON', label: 'agent-network.hocon' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveSpecTab(tab.key)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-mono-code font-semibold transition-colors cursor-pointer ${
                      activeSpecTab === tab.key
                        ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white shadow-2xs'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => handleCopy(`spec-${activeSpecTab}`, specText)}
                className="px-3 py-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-800 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {copiedKey === `spec-${activeSpecTab}` ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-300" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Spec</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <pre className="p-4 sm:p-5 bg-zinc-950 text-zinc-200 text-[11px] leading-relaxed font-mono-code overflow-x-auto max-h-[420px]">
            {specText}
          </pre>
        </section>
      )}
    </div>
  );
};
