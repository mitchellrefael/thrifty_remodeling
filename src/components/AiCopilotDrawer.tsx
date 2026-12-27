import React, { useState } from 'react';
import {
  X,
  Sparkles,
  Send,
  CheckCircle2,
  ShieldCheck,
  Lock,
  TrendingUp,
  Compass,
  RefreshCw,
  Network,
  Copy,
  Check,
  ArrowUpRight,
  AlertTriangle,
  Ban,
  Globe,
  EyeOff,
} from 'lucide-react';
import { ActiveAgentMeta, AgentId, LoadedPeerNetwork, SlyDataPolicyAudit } from '../types';
import {
  orchestrateInBrowser,
  type RouterMode,
} from '../services/browserAgentOrchestrator';
import {
  fetchLinksManifest,
  orchestratePeerNetworkInBrowser,
  requestLoadPeerNetwork,
  subscribeToLoadedPeerNetwork,
} from '../services/peerAgentLoader';

interface AiCopilotDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectItem: (item: any) => void;
  onOpenNetwork?: () => void;
  userWalletBalance?: number;
}

interface MessageItem {
  id: string;
  sender: 'USER' | 'AI';
  text: string;
  activeAgent?: ActiveAgentMeta<string>;
  peerOrigin?: string;
  slyDataAudit?: SlyDataPolicyAudit;
  delegation?: {
    from: string;
    to: string;
    reason: string;
  } | null;
  executedTool?: {
    name: string;
    arguments: any;
    result: any;
  } | null;
  timestamp: string;
}

const AGENT_BADGE_STYLES: Record<
  AgentId,
  { label: string; bg: string; icon: React.ComponentType<{ className?: string }> }
> = {
  thrifty_concierge: {
    label: 'thrifty_concierge',
    bg: 'bg-zinc-900 text-emerald-300 border-zinc-700 dark:bg-zinc-950 dark:text-emerald-400 dark:border-zinc-700',
    icon: Compass,
  },
  vericheck: {
    label: 'vericheck',
    bg: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800',
    icon: ShieldCheck,
  },
  escrow: {
    label: 'escrow',
    bg: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-800',
    icon: Lock,
  },
  valuation_negotiator: {
    label: 'valuation_negotiator',
    bg: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800',
    icon: TrendingUp,
  },
};

const QUICK_PROMPTS = [
  {
    label: 'Find Varenne bags under $5k',
    prompt: 'Find verified authentic Maison Varenne bags available under $5000',
  },
  {
    label: 'Verify Varenne serial 3XXXXXX',
    prompt: 'Verify Maison Varenne serial hologram 3XXXXXX against vintage manufacturing archives',
  },
  {
    label: 'Check escrow ORD-98421',
    prompt: 'Check the escrow protection status and tracking for order ORD-98421',
  },
  {
    label: 'Evaluate $4,200 Varenne offer',
    prompt: 'Evaluate a $4200 buyer offer on the vintage Maison Varenne Double Flap bag',
  },
  {
    label: 'Lock $3,250 Escrow Balance',
    prompt: 'Lock $3,250 from my Escrow Balance into a protected escrow hold',
  },
];

const PEER_QUICK_PROMPTS = [
  {
    label: 'Verify Kestrel Cal. 1570',
    prompt: 'Verify Kestrel Horology Caliber 1570 movement hallmarks and ship to my saved address using wallet balance',
  },
  {
    label: 'Check Solis Atelier Blind Stamp',
    prompt: 'Check Solis Atelier circle blind date stamp and saddle stitch hallmarks',
  },
];

export const AiCopilotDrawer: React.FC<AiCopilotDrawerProps> = ({
  isOpen,
  onClose,
  onSelectItem,
  onOpenNetwork,
  userWalletBalance = 3250,
}) => {
  const [messages, setMessages] = useState<MessageItem[]>([
    {
      id: 'welcome-msg',
      sender: 'AI',
      text: 'Hello! I am Thrifty Concierge. I route your requests across our static 4-agent specialist network: VeriCheck for authenticity archives, Escrow Guard for order protection, and Valuation Negotiator for fair pricing.',
      activeAgent: {
        id: 'thrifty_concierge',
        displayName: 'Thrifty Concierge',
        role: 'Frontline Router & Catalog Assistant',
      },
      timestamp: 'Just now',
    },
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [routerMode, setRouterMode] = useState<RouterMode>('default_llm_router');
  const [loadedPeer, setLoadedPeer] = useState<LoadedPeerNetwork | null>(null);
  const [activeGraphTarget, setActiveGraphTarget] = useState<'THRIFTY' | 'PEER'>('THRIFTY');

  React.useEffect(() => {
    return subscribeToLoadedPeerNetwork((peer) => {
      setLoadedPeer(peer);
      if (peer) {
        setActiveGraphTarget('PEER');
      } else {
        setActiveGraphTarget('THRIFTY');
      }
    });
  }, []);

  if (!isOpen) return null;

  const handleLoadDefaultPeerFromLinks = async () => {
    try {
      const links = await fetchLinksManifest();
      const firstPeer = links.peers?.[0];
      if (!firstPeer) return;
      const res = await requestLoadPeerNetwork(firstPeer);
      if (res.status === 'LOADED' && res.peerNetwork) {
        setMessages((prev) => [
          ...prev,
          {
            id: `peer-loaded-${Date.now()}`,
            sender: 'AI',
            text: `Consented & loaded "${res.peerNetwork!.displayName}" from ${res.peerNetwork!.origin}. Private sly_data (shipping address, wallet details) is blocked by default unless explicitly allow-listed.`,
            activeAgent: {
              id: res.peerNetwork!.spec.network.entry_agent,
              displayName: res.peerNetwork!.displayName,
              role: 'Cross-Origin Peer Entry',
            },
            peerOrigin: res.peerNetwork!.origin,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      }
    } catch (err) {
      console.error('Failed to load peer from links.json:', err);
    }
  };

  const handleCopyDraft = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleSendMessage = async (textToSend?: string) => {
    const text = textToSend || inputValue;
    if (!text.trim() || isLoading) return;

    const userMessage: MessageItem = {
      id: `user-${Date.now()}`,
      sender: 'USER',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputValue('');
    setIsLoading(true);

    try {
      if (activeGraphTarget === 'PEER' && loadedPeer) {
        const peerData = await orchestratePeerNetworkInBrowser({
          peer: loadedPeer,
          message: text,
          routerMode,
          liveWalletBalance: userWalletBalance,
        });

        const aiMessage: MessageItem = {
          id: `ai-peer-${Date.now()}`,
          sender: 'AI',
          text: peerData.reply,
          activeAgent: peerData.activeAgent,
          peerOrigin: peerData.peerOrigin,
          slyDataAudit: peerData.slyDataAudit,
          delegation: peerData.delegation,
          executedTool: peerData.executedTool,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages((prev) => [...prev, aiMessage]);
      } else {
        const data = await orchestrateInBrowser({
          message: text,
          routerMode,
        });

        const aiMessage: MessageItem = {
          id: `ai-${Date.now()}`,
          sender: 'AI',
          text: data.reply || 'I could not complete that request right now.',
          activeAgent: data.activeAgent,
          delegation: data.delegation || null,
          executedTool: data.executedTool || null,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };

        setMessages((prev) => [...prev, aiMessage]);
      }
    } catch (err: any) {
      console.error('Error running browser agent orchestrator:', err);
      setMessages((prev) => [
        ...prev,
        {
          id: `ai-err-${Date.now()}`,
          sender: 'AI',
          text: err?.message || 'Could not run the browser multi-agent orchestrator.',
          activeAgent: {
            id: 'thrifty_concierge',
            displayName: 'Thrifty Concierge',
            role: 'Frontline Router & Catalog Assistant',
          },
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-zinc-950/60 backdrop-blur-xs">
      <div
        className="w-full max-w-md bg-white dark:bg-zinc-900 h-full shadow-2xl flex flex-col border-l border-zinc-200 dark:border-zinc-800 relative transition-colors"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-950 text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-400/60 flex items-center justify-center text-emerald-400 shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white truncate">Thrifty AI Copilot</h3>
              <p className="text-[10px] text-zinc-400 truncate">
                Browser JS Orchestrator • 4-Agent Graph
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenNetwork && (
              <button
                type="button"
                onClick={onOpenNetwork}
                className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-emerald-300 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Network className="w-3.5 h-3.5" />
                <span>Agent Graph</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-zinc-800 text-zinc-400 hover:text-white transition-colors cursor-pointer"
              aria-label="Close Copilot drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Graph Runtime Target Switcher (Local vs Second-Origin Peer) */}
        <div className="px-3 py-2 bg-zinc-100 dark:bg-zinc-950 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1 bg-white dark:bg-zinc-900 p-0.5 rounded-lg border border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setActiveGraphTarget('THRIFTY')}
              className={`px-2 py-1 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeGraphTarget === 'THRIFTY'
                  ? 'bg-zinc-900 text-white dark:bg-emerald-600'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              Thrifty Graph
            </button>
            {loadedPeer && (
              <button
                type="button"
                onClick={() => setActiveGraphTarget('PEER')}
                className={`px-2 py-1 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  activeGraphTarget === 'PEER'
                    ? 'bg-sky-600 text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                Peer: {loadedPeer.name}
              </button>
            )}
          </div>

          {!loadedPeer ? (
            <button
              type="button"
              onClick={handleLoadDefaultPeerFromLinks}
              className="px-2 py-1 rounded-md border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 font-semibold flex items-center gap-1 hover:bg-sky-100 dark:hover:bg-sky-900/60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Globe className="w-3 h-3" />
              <span>Load Peer (links.json)</span>
            </button>
          ) : (
            <span className="font-mono-code text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
              {loadedPeer.origin}
            </span>
          )}
        </div>

        {/* Quick Prompts */}
        <div className="p-3 bg-zinc-50 dark:bg-zinc-950/50 border-b border-zinc-200 dark:border-zinc-800 overflow-x-auto whitespace-nowrap space-x-1.5 scrollbar-none">
          {(activeGraphTarget === 'PEER' && loadedPeer ? PEER_QUICK_PROMPTS : QUICK_PROMPTS).map(
            (qp, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleSendMessage(qp.prompt)}
                className="inline-block text-[11px] font-semibold bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:border-emerald-500 dark:hover:border-emerald-500 border border-zinc-200 dark:border-zinc-700 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
              >
                {qp.label}
              </button>
            )
          )}
        </div>

        {/* Message Thread */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((msg) => {
            const rawAgentId = msg.activeAgent?.id || 'thrifty_concierge';
            const knownBadge =
              rawAgentId in AGENT_BADGE_STYLES
                ? AGENT_BADGE_STYLES[rawAgentId as AgentId]
                : {
                    label: rawAgentId,
                    bg: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-800',
                    icon: Globe,
                  };
            const BadgeIcon = knownBadge.icon;

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.sender === 'USER' ? 'items-end' : 'items-start'}`}
              >
                {/* Compact Active Specialist Badge (AI messages only) */}
                {msg.sender === 'AI' && (
                  <div className="mb-1 flex items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-mono-code font-semibold px-2 py-0.5 rounded-md border ${knownBadge.bg}`}
                      title={msg.activeAgent?.role || knownBadge.label}
                    >
                      <BadgeIcon className="w-3 h-3" />
                      <span>{knownBadge.label}</span>
                    </span>
                    {msg.peerOrigin && (
                      <span className="font-mono-code text-[10px] text-sky-700 dark:text-sky-300">
                        · {msg.peerOrigin}
                      </span>
                    )}
                  </div>
                )}

                {/* Message Bubble */}
                <div
                  className={`max-w-[90%] rounded-2xl p-3 text-xs leading-relaxed ${
                    msg.sender === 'USER'
                      ? 'bg-emerald-600 text-white rounded-br-none'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 rounded-bl-none border border-zinc-200 dark:border-zinc-700'
                  }`}
                >
                  <p>{msg.text}</p>

                  {/* Peer Cross-Origin sly_data Audit Box */}
                  {msg.slyDataAudit && (
                    <div className="mt-2 p-2 rounded-lg bg-zinc-900 text-zinc-100 border border-zinc-700 text-[10px] font-mono-code space-y-1">
                      <div className="flex items-center gap-1.5 text-amber-300 font-bold">
                        <EyeOff className="w-3 h-3 shrink-0" />
                        <span>sly_data Cross-Origin Policy: deny_by_default</span>
                      </div>
                      <p className="text-zinc-300">
                        Blocked: {msg.slyDataAudit.blockedKeys.join(', ') || 'none'}
                      </p>
                      <p className="text-emerald-300">
                        Allowed: {msg.slyDataAudit.allowedKeys.join(', ') || 'none'}
                      </p>
                    </div>
                  )}

                  {/* Structured Domain Result Cards */}
                  {msg.executedTool && (
                    <div className="mt-2.5 space-y-2">
                      {/* search_marketplace */}
                      {msg.executedTool.name === 'search_marketplace' &&
                        Array.isArray(msg.executedTool.result?.items) &&
                        msg.executedTool.result.items.length > 0 && (
                          <div className="space-y-1.5 pt-2 border-t border-zinc-200 dark:border-zinc-700">
                            {msg.executedTool.result.items.map((it: any) => (
                              <div
                                key={it.id}
                                className="p-2 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <p className="font-bold text-[11px] text-zinc-900 dark:text-white truncate">
                                    {it.title}
                                  </p>
                                  <span className="text-emerald-700 dark:text-emerald-400 font-bold font-mono-code text-[11px]">
                                    ${Number(it.price).toLocaleString()} • {it.authenticityScore}% Auth
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => onSelectItem(it)}
                                  className="text-[10px] font-bold bg-zinc-900 dark:bg-zinc-800 text-white px-2.5 py-1 rounded-md hover:bg-emerald-600 transition-colors cursor-pointer shrink-0 flex items-center gap-0.5"
                                >
                                  <span>Inspect</span>
                                  <ArrowUpRight className="w-3 h-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                      {/* check_escrow_status */}
                      {msg.executedTool.name === 'check_escrow_status' &&
                        msg.executedTool.result?.found && (
                          <div className="p-2.5 rounded-lg bg-zinc-900 text-zinc-100 border border-zinc-700 text-[11px] space-y-1">
                            <div className="flex items-center justify-between font-bold text-sky-300">
                              <span className="font-mono-code">{msg.executedTool.result.orderId}</span>
                              <span>{msg.executedTool.result.status}</span>
                            </div>
                            <p className="text-zinc-300 text-[10px] truncate">
                              {msg.executedTool.result.productTitle}
                            </p>
                            <div className="flex items-center justify-between text-[10px] text-zinc-400 font-mono-code pt-0.5">
                              <span>Track: {msg.executedTool.result.trackingNumber}</span>
                              <span className="text-emerald-300">
                                {msg.executedTool.result.escrowHoursRemaining}h left
                              </span>
                            </div>
                          </div>
                        )}

                      {/* explain_escrow_policy */}
                      {msg.executedTool.name === 'explain_escrow_policy' &&
                        msg.executedTool.result?.policySummary && (
                          <div className="p-2.5 rounded-lg bg-zinc-900 text-zinc-100 border border-zinc-700 text-[11px] space-y-1">
                            <div className="flex items-center justify-between font-bold text-sky-300">
                              <span>Escrow Fee: {msg.executedTool.result.escrowFeeForBuyers}</span>
                              <span>{msg.executedTool.result.inspectionWindowHours}h Window</span>
                            </div>
                            <p className="text-zinc-300 text-[10px]">
                              {msg.executedTool.result.policySummary}
                            </p>
                          </div>
                        )}

                      {/* verify_serial_archive */}
                      {msg.executedTool.name === 'verify_serial_archive' &&
                        msg.executedTool.result && (
                          <div className="p-2.5 rounded-lg bg-zinc-900 text-zinc-100 border border-zinc-700 text-[11px] space-y-1">
                            <div className="flex items-center justify-between text-emerald-400 font-bold">
                              <span className="flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{msg.executedTool.result.securityCheckStatus}</span>
                              </span>
                              <span className="font-mono-code">
                                {msg.executedTool.result.authenticityConfidence}% Confidence
                              </span>
                            </div>
                            <p className="text-[10px] text-zinc-300">
                              Era: {msg.executedTool.result.manufacturingEra}
                            </p>
                          </div>
                        )}

                      {/* inspect_authenticity_certificate */}
                      {msg.executedTool.name === 'inspect_authenticity_certificate' &&
                        msg.executedTool.result && (
                          <div className="p-2.5 rounded-lg bg-zinc-900 text-zinc-100 border border-zinc-700 text-[11px] space-y-1">
                            <div className="flex items-center justify-between font-bold text-emerald-400">
                              <span className="font-mono-code">
                                {msg.executedTool.result.certificateNumber}
                              </span>
                              <span>{msg.executedTool.result.authenticityScore}% Auth</span>
                            </div>
                            <p className="text-[10px] text-zinc-300 truncate">
                              {msg.executedTool.result.itemTitle}
                            </p>
                            <p className="text-[10px] text-zinc-400">
                              {msg.executedTool.result.checksPassed} forensic checks passed •{' '}
                              {msg.executedTool.result.conditionGrade}
                            </p>
                          </div>
                        )}

                      {/* score_authenticity_signals */}
                      {msg.executedTool.name === 'score_authenticity_signals' &&
                        msg.executedTool.result && (
                          <div className="p-2.5 rounded-lg bg-zinc-900 text-zinc-100 border border-zinc-700 text-[11px] space-y-1">
                            <div className="flex items-center justify-between font-bold text-emerald-400">
                              <span>{msg.executedTool.result.authenticityStatus}</span>
                              <span className="font-mono-code">
                                {msg.executedTool.result.authenticityScore}% Score
                              </span>
                            </div>
                            <p className="text-[10px] text-zinc-300">
                              Confidence: {msg.executedTool.result.confidenceLevel} • Check:{' '}
                              {msg.executedTool.result.securityCheckStatus}
                            </p>
                          </div>
                        )}

                      {/* evaluate_market_offer */}
                      {msg.executedTool.name === 'evaluate_market_offer' &&
                        msg.executedTool.result && (
                          <div className="p-2.5 rounded-lg bg-zinc-900 text-zinc-100 border border-zinc-700 text-[11px] space-y-1.5">
                            <div className="flex items-center justify-between font-bold text-amber-300">
                              <span>
                                Suggested Counter: $
                                {Number(
                                  msg.executedTool.result.suggestedCounterPrice
                                ).toLocaleString()}
                              </span>
                              <span className="font-mono-code text-[10px] text-zinc-400">
                                Comps ${Number(msg.executedTool.result.marketMin).toLocaleString()}–$
                                {Number(msg.executedTool.result.marketMax).toLocaleString()}
                              </span>
                            </div>
                            {msg.executedTool.result.draftReply && (
                              <div className="bg-zinc-950 rounded-md p-2 border border-zinc-800 space-y-1">
                                <p className="text-[10px] text-zinc-300 italic">
                                  "{msg.executedTool.result.draftReply}"
                                </p>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopyDraft(msg.id, msg.executedTool!.result.draftReply)
                                  }
                                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                                >
                                  {copiedId === msg.id ? (
                                    <>
                                      <Check className="w-3 h-3" />
                                      <span>Copied reply</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      <span>Copy counter-offer reply</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      {/* lock_escrow_balance / release_escrow_funds (Protected Local Site Actions) */}
                      {(msg.executedTool.name === 'lock_escrow_balance' ||
                        msg.executedTool.name === 'release_escrow_funds') &&
                        msg.executedTool.result && (
                          <div
                            className={`p-2.5 rounded-lg border text-[11px] space-y-1.5 ${
                              msg.executedTool.result.status === 'SUCCEEDED'
                                ? 'bg-emerald-950/90 text-emerald-100 border-emerald-700'
                                : msg.executedTool.result.status === 'UNKNOWN_OUTCOME'
                                ? 'bg-amber-950/90 text-amber-100 border-amber-700'
                                : 'bg-zinc-900 text-zinc-200 border-zinc-700'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 font-bold">
                              <span className="flex items-center gap-1.5">
                                {msg.executedTool.result.status === 'SUCCEEDED' ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                ) : msg.executedTool.result.status === 'UNKNOWN_OUTCOME' ? (
                                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                ) : (
                                  <Ban className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                                )}
                                <span className="font-mono-code">
                                  {msg.executedTool.result.status}
                                </span>
                              </span>
                              <span className="font-mono-code text-[10px] opacity-80">
                                retryAttempted: {String(msg.executedTool.result.retryAttempted ?? false)}
                              </span>
                            </div>

                            {(msg.executedTool.result.data?.remainingEscrowBalance !== undefined ||
                              msg.executedTool.result.data?.remainingBalance !== undefined) && (
                              <p className="text-[10px] font-mono-code text-emerald-300">
                                Remaining Escrow Balance: $
                                {Number(
                                  msg.executedTool.result.data.remainingEscrowBalance ??
                                    msg.executedTool.result.data.remainingBalance
                                ).toLocaleString()}
                              </p>
                            )}

                            {msg.executedTool.result.data?.order?.id && (
                              <p className="text-[10px] font-mono-code text-sky-300">
                                Order: {msg.executedTool.result.data.order.id} (
                                {msg.executedTool.result.data.order.status})
                              </p>
                            )}

                            {msg.executedTool.result.idempotencyKey && (
                              <p className="text-[10px] font-mono-code opacity-75 truncate">
                                Key: {msg.executedTool.result.idempotencyKey}
                              </p>
                            )}
                          </div>
                        )}

                      {/* Peer archive matches (second-origin peer tool) */}
                      {Array.isArray(msg.executedTool.result?.records) &&
                        msg.executedTool.result.records.length > 0 && (
                          <div className="space-y-1.5 pt-1">
                            {msg.executedTool.result.records.slice(0, 2).map((rec: any) => (
                              <div
                                key={rec.id}
                                className="p-2.5 rounded-lg bg-zinc-900 text-zinc-100 border border-zinc-700 text-[10px] space-y-1"
                              >
                                <div className="flex items-center justify-between font-bold text-sky-300">
                                  <span className="font-mono-code">{rec.referenceCode}</span>
                                  <span>{rec.maison}</span>
                                </div>
                                <p className="text-zinc-200 font-semibold">{rec.title}</p>
                                <p className="text-zinc-400">{rec.era}</p>
                              </div>
                            ))}
                          </div>
                        )}
                    </div>
                  )}
                </div>
                <span className="text-[9px] text-zinc-400 mt-1 px-1">{msg.timestamp}</span>
              </div>
            );
          })}

          {isLoading && (
            <div className="flex items-center gap-2 p-3 bg-zinc-100 dark:bg-zinc-800 rounded-2xl max-w-[85%] border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-600 dark:text-zinc-300">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Routing through Thrifty static specialist network...</span>
            </div>
          )}
        </div>

        {/* Input Footer */}
        <div className="p-3 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              maxLength={1000}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="Ask about listings, serials, escrow, or offers..."
              className="flex-1 text-xs bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2.5 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              type="submit"
              disabled={isLoading || !inputValue.trim()}
              className="p-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white transition-colors cursor-pointer"
              aria-label="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
          <div className="flex items-center justify-between text-[10px] text-zinc-400 mt-2 px-1 gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-zinc-500">Router:</span>
              <select
                value={routerMode}
                onChange={(e) => setRouterMode(e.target.value as RouterMode)}
                aria-label="Select LLM Router Mode"
                className="bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 rounded px-1.5 py-0.5 text-[10px] font-mono-code focus:outline-none cursor-pointer"
              >
                <option value="default_llm_router">Default LLM (gemini-3.8-flash)</option>
                <option value="browser_static_router">Browser Static Router (Offline)</option>
              </select>
            </div>
            {onOpenNetwork && (
              <button
                type="button"
                onClick={onOpenNetwork}
                className="text-emerald-600 dark:text-emerald-400 hover:underline font-semibold cursor-pointer shrink-0"
              >
                Inspect Graph
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
