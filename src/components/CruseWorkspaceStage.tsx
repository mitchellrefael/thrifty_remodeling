import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Send,
  ShieldCheck,
  Lock,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  RefreshCw,
  ArrowUpDown,
  Globe,
  FileCheck2,
  ShieldAlert,
  Play,
} from 'lucide-react';
import {
  EscrowAuditReceipt,
  OrderItem,
  PeerVerificationReport,
  ProductItem,
} from '../types';
import { type RouterMode } from '../services/browserAgentOrchestrator';
import {
  generateCruseSurface,
  type CruseGenerativeSurface,
  type CruseSurfaceType,
} from '../services/cruseGenerativeService';
import {
  fetchLinksManifest,
  requestLoadPeerNetwork,
  runPeerItemVerificationChecklist,
} from '../services/peerAgentLoader';
import { executeProtectedSiteAction } from '../services/siteActionsRuntime';
import { recordTrustTraceEvent } from '../services/trustTraceService';
import { TrustTracePanel } from './TrustTracePanel';
import {
  parsePositiveFiniteAmount,
  sanitizeBoundedText,
  sanitizeImageSrc,
} from '../utils/securityValidation';

interface CruseWorkspaceStageProps {
  items: ProductItem[];
  userWalletBalance: number;
  onSelectItem: (item: ProductItem) => void;
  onOpenCertificate: (item: ProductItem) => void;
  onOpenAgentNetwork: () => void;
  onEscrowSettled: (update: { order?: OrderItem; remainingBalance?: number }) => void;
}

export const CruseWorkspaceStage: React.FC<CruseWorkspaceStageProps> = ({
  items,
  userWalletBalance,
  onSelectItem,
  onOpenCertificate,
  onOpenAgentNetwork,
  onEscrowSettled,
}) => {
  const [promptInput, setPromptInput] = useState(
    'Compare authenticated Kestrel Horology, Maison Varenne, and Veloce 1 listings under $5,000'
  );
  const [routerMode, setRouterMode] = useState<RouterMode>('default_llm_router');
  const [isGenerating, setIsGenerating] = useState(false);
  const [activeSurface, setActiveSurface] = useState<CruseGenerativeSurface | null>(null);

  // Interactive Comparison Table controls
  const [tableSort, setTableSort] = useState<'PRICE_ASC' | 'SCORE_DESC'>('SCORE_DESC');
  const [onlyWithinVault, setOnlyWithinVault] = useState(false);

  // Peer specialist report attached to 4-point VeriCheck surface
  const [isRunningPeerChecklist, setIsRunningPeerChecklist] = useState(false);
  const [peerChecklistReport, setPeerChecklistReport] =
    useState<PeerVerificationReport | null>(null);
  const [peerChecklistNotice, setPeerChecklistNotice] = useState<string | null>(null);

  // Interactive Escrow Approval Form state
  const [escrowItemId, setEscrowItemId] = useState<string>('thrf-item-7');
  const [escrowAmountInput, setEscrowAmountInput] = useState<number>(2980);
  const [escrowMaxBudgetInput, setEscrowMaxBudgetInput] = useState<number>(3250);
  const [escrowReasonInput, setEscrowReasonInput] = useState<string>(
    'CRUSE Settlement Hold — 1988 Vintage Kestrel Horology Meridian 36'
  );
  const [simulateTimeoutTest, setSimulateTimeoutTest] = useState(false);
  const [isLockingEscrow, setIsLockingEscrow] = useState(false);
  const [escrowFormError, setEscrowFormError] = useState<string | null>(null);
  const [settledReceipt, setSettledReceipt] = useState<EscrowAuditReceipt | null>(null);

  // Populate initial CRUSE comparison table automatically as soon as catalog items load
  useEffect(() => {
    if (!activeSurface && items.length > 0) {
      generateCruseSurface({
        prompt: 'Compare authenticated Kestrel Horology, Maison Varenne, and Veloce 1 listings',
        items,
        userWalletBalance,
        routerMode,
        forcedSurface: 'COMPARISON_TABLE',
      }).then((surface) => {
        setActiveSurface(surface);
      });
    }
  }, [items.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync form defaults whenever a new ESCROW_APPROVAL_FORM surface renders
  useEffect(() => {
    if (activeSurface?.surfaceType === 'ESCROW_APPROVAL_FORM') {
      if (activeSurface.item) {
        setEscrowItemId(activeSurface.item.id);
      }
      setEscrowAmountInput(activeSurface.proposedAmountUsd);
      setEscrowMaxBudgetInput(activeSurface.buyerMaxBudgetUsd);
      setEscrowReasonInput(activeSurface.reason);
      setEscrowFormError(null);
      setSettledReceipt(null);
    }
    if (activeSurface?.surfaceType === 'VERICHECK_4POINT') {
      setPeerChecklistReport(null);
      setPeerChecklistNotice(null);
    }
  }, [activeSurface?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const runCruseCommand = async (
    customPrompt?: string,
    forcedSurface?: CruseSurfaceType,
    targetItemId?: string
  ) => {
    const query = (customPrompt ?? promptInput).trim();
    if (!query || isGenerating || items.length === 0) return;
    if (customPrompt) setPromptInput(customPrompt);

    setIsGenerating(true);
    try {
      const surface = await generateCruseSurface({
        prompt: query,
        items,
        userWalletBalance,
        routerMode,
        forcedSurface,
        targetItemId,
      });
      setActiveSurface(surface);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRunPeerVerificationOnStage = async (item: ProductItem) => {
    setIsRunningPeerChecklist(true);
    setPeerChecklistNotice(null);
    try {
      const outcome = await runPeerItemVerificationChecklist({
        item,
        liveWalletBalance: userWalletBalance,
      });
      if (outcome.status === 'VERIFIED' && outcome.report) {
        setPeerChecklistReport(outcome.report);
      } else {
        setPeerChecklistNotice(outcome.message);
      }
    } finally {
      setIsRunningPeerChecklist(false);
    }
  };

  const handleTestPeerConsentGate = async () => {
    const links = await fetchLinksManifest().catch(() => null);
    const primaryPeer = links?.peers?.[0];
    if (!primaryPeer) return;
    await requestLoadPeerNetwork(primaryPeer);
  };

  const handleEscrowItemChange = (nextItemId: string) => {
    setEscrowItemId(nextItemId);
    const chosen = items.find((i) => i.id === nextItemId);
    if (chosen) {
      const floor = chosen.authenticity.marketValuation.min;
      const suggested = Math.min(chosen.price, Math.round((chosen.price + floor) / 2));
      setEscrowAmountInput(suggested);
      setEscrowReasonInput(`CRUSE Settlement Hold — ${chosen.title}`);
    }
  };

  const handleSubmitEscrowForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setEscrowFormError(null);
    setSettledReceipt(null);

    const amount = parsePositiveFiniteAmount(escrowAmountInput, 1_000_000);
    const maxBudget = parsePositiveFiniteAmount(escrowMaxBudgetInput, 1_000_000);
    const chosenItem = items.find((i) => i.id === escrowItemId) || null;
    const cleanReason = sanitizeBoundedText(escrowReasonInput, 240, 'CRUSE Escrow Hold');

    // Fail-closed policy check BEFORE opening confirmation gate when exceeding budget/vault
    if (amount === null || maxBudget === null) {
      setEscrowFormError('Enter a positive USD amount and max budget to lock into escrow.');
      return;
    }
    if (amount > maxBudget || amount > userWalletBalance) {
      const errMsg =
        amount > userWalletBalance
          ? `Fail-closed block: $${amount.toLocaleString()} exceeds your $${userWalletBalance.toLocaleString()} Escrow Vault balance. Zero funds locked.`
          : `Fail-closed block: $${amount.toLocaleString()} exceeds your $${maxBudget.toLocaleString()} policy max budget. Zero funds locked.`;
      setEscrowFormError(errMsg);
      recordTrustTraceEvent({
        category: 'FAIL_CLOSED',
        outcome: 'FAIL_CLOSED',
        title: `Over-Budget Escrow Hold Blocked ($${amount.toLocaleString()})`,
        detail: errMsg,
        activeRouter: `${routerMode} (escrow_policy_guard)`,
        activeAgent: 'escrow',
        origin: typeof window !== 'undefined' ? window.location.origin : undefined,
        errorCode: 'ERR_OVER_BUDGET_FAIL_CLOSED',
      });
      return;
    }

    setIsLockingEscrow(true);
    try {
      const sellerFloor = chosenItem
        ? chosenItem.authenticity.marketValuation.min
        : Math.round(amount * 0.9);
      const outcome = await executeProtectedSiteAction('lock_escrow_balance', {
        summary: `Approve and lock $${amount.toLocaleString()} from your $${userWalletBalance.toLocaleString()} Escrow Balance${
          chosenItem ? ` for ${chosenItem.title}` : ''
        }.`,
        targetLabel: `$${userWalletBalance.toLocaleString()} Escrow Balance`,
        amountUsd: amount,
        currentBalanceUsd: userWalletBalance,
        initiatedBy: 'browser_agent',
        payload: {
          amount,
          reason: cleanReason,
          productId: chosenItem?.id,
          ...(chosenItem
            ? {
                negotiationAudit: {
                  specExtensionId: 'policy_bound_negotiation',
                  buyerAgent: 'thrifty_concierge',
                  sellerAgent: 'valuation_negotiator',
                  buyerMaxBudget: maxBudget,
                  sellerFloorPrice: sellerFloor,
                  openingOffer: Math.min(amount, sellerFloor),
                  finalAgreedPrice: amount,
                  roundsExchanged: 1,
                  policyCompliant: amount <= maxBudget && amount >= sellerFloor,
                },
              }
            : {}),
          ...(simulateTimeoutTest ? { simulateTimeout: true } : {}),
        },
      });

      if (outcome.status === 'SUCCEEDED' && outcome.data) {
        if (outcome.data.receipt) {
          setSettledReceipt(outcome.data.receipt);
        }
        onEscrowSettled({
          order: outcome.data.order,
          remainingBalance: outcome.data.remainingEscrowBalance,
        });
      } else if (outcome.status === 'FAILED' || outcome.status === 'CANCELLED_BY_USER') {
        setEscrowFormError(outcome.message);
      }
    } finally {
      setIsLockingEscrow(false);
    }
  };

  return (
    <section
      id="cruse-stage"
      aria-label="Generative Agent Workspace and Live Trust Trace"
      className="min-w-0 max-w-full space-y-4"
    >
      {/* Stage Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-zinc-900 dark:text-white tracking-tight">
            Interactive Agent Stage &amp; Live Trust Trace
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Agents render live comparison tables, 4-point AI VeriCheck inspections, and escrow approval forms directly on stage.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenAgentNetwork}
          className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-emerald-500 text-xs font-semibold text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          Inspect Published Graph &amp; Specs
        </button>
      </div>

      {/* 12-Column On-Stage Workspace: CRUSE Surface (left) + Trust & Trace (right) */}
      <div className="min-w-0 max-w-full grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left/Primary: CRUSE Command Bar + Rendered Generative Surface */}
        <div className="min-w-0 lg:col-span-7 xl:col-span-8 bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
          {/* Command & Quick Intent Strip */}
          <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 space-y-3 bg-zinc-50/70 dark:bg-zinc-950/50">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runCruseCommand();
              }}
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
            >
              <div className="min-w-0 flex-1 flex items-center gap-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 focus-within:ring-2 focus-within:ring-emerald-500">
                <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <input
                  type="text"
                  maxLength={800}
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  placeholder="Ask to compare items, run 4-point VeriCheck, prepare escrow approval, or test an origin..."
                  className="w-full text-base sm:text-sm bg-transparent text-zinc-900 dark:text-white placeholder-zinc-400 focus:outline-none"
                />
              </div>

              <div className="min-w-0 flex flex-wrap items-center gap-2">
                <select
                  value={routerMode}
                  onChange={(e) => setRouterMode(e.target.value as RouterMode)}
                  aria-label="Select Stage Router Mode"
                  className="min-w-0 flex-1 text-base sm:text-sm font-mono-code bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 rounded-xl px-2.5 py-2 focus:outline-none cursor-pointer"
                >
                  <option value="default_llm_router">Default LLM Router (Server / Demo)</option>
                  <option value="browser_static_router">Browser Static Router</option>
                </select>

                <button
                  type="submit"
                  disabled={isGenerating || !promptInput.trim()}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isGenerating ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>Generate View</span>
                </button>
              </div>
            </form>

            {/* Quick CRUSE Surface Switchers */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  runCruseCommand(
                    'Compare authenticated Kestrel Horology, Maison Varenne, and Veloce 1 listings side by side',
                    'COMPARISON_TABLE'
                  )
                }
                className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:border-emerald-500 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                Comparison Table
              </button>
              <button
                type="button"
                onClick={() =>
                  runCruseCommand(
                    'Run 4-point AI VeriCheck on 1988 Vintage Kestrel Horology Meridian 36',
                    'VERICHECK_4POINT',
                    'thrf-item-7'
                  )
                }
                className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:border-emerald-500 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                4-Point AI VeriCheck (Kestrel)
              </button>
              <button
                type="button"
                onClick={() =>
                  runCruseCommand(
                    'Prepare escrow approval form for $2,980 on Vintage Kestrel Meridian 36',
                    'ESCROW_APPROVAL_FORM',
                    'thrf-item-7'
                  )
                }
                className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:border-emerald-500 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                Escrow Approval Form
              </button>
              <button
                type="button"
                onClick={() =>
                  runCruseCommand(
                    'Lock $4,800 from my Escrow Balance (over-budget test)'
                  )
                }
                className="px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/40 hover:bg-amber-100 text-[11px] font-semibold text-amber-900 dark:text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
              >
                Over-Budget Fail-Closed
              </button>
              <button
                type="button"
                onClick={() =>
                  runCruseCommand(
                    'Load untrusted origin https://unverified-broker.invalid/agent-network.json',
                    'FAIL_CLOSED_ERROR'
                  )
                }
                className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/40 hover:bg-rose-100 text-[11px] font-semibold text-rose-800 dark:text-rose-300 transition-colors cursor-pointer whitespace-nowrap"
              >
                Denied Origin Check
              </button>
            </div>
          </div>

          {/* Active Surface Body */}
          {!activeSurface ? (
            <div className="p-10 text-center space-y-2">
              <RefreshCw className="w-6 h-6 animate-spin text-emerald-600 mx-auto" />
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Preparing generative workspace...
              </p>
            </div>
          ) : (
            <div className="p-5 space-y-4">
              {/* Surface Provenance Header (clean unboxed metadata) */}
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-zinc-200 dark:border-zinc-800">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400 font-mono-code">
                    <span className="font-bold text-emerald-700 dark:text-emerald-400">
                      {activeSurface.activeAgent.id}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{activeSurface.hops.join(' → ')}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{activeSurface.durationMs}ms</span>
                  </div>
                  <h3 className="text-base font-extrabold text-zinc-900 dark:text-white">
                    {activeSurface.title}
                  </h3>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    {activeSurface.subtitle}
                  </p>
                </div>
              </div>

              {/* SURFACE 1: Interactive Comparison Table */}
              {activeSurface.surfaceType === 'COMPARISON_TABLE' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setOnlyWithinVault((prev) => !prev)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                          onlyWithinVault
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-800 dark:text-emerald-300'
                            : 'bg-zinc-50 dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                        }`}
                      >
                        Fits ${userWalletBalance.toLocaleString()} Vault Only
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setTableSort((prev) =>
                          prev === 'SCORE_DESC' ? 'PRICE_ASC' : 'SCORE_DESC'
                        )
                      }
                      className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowUpDown className="w-3 h-3" />
                      <span>
                        Sort: {tableSort === 'SCORE_DESC' ? 'Highest AI Score' : 'Lowest Price'}
                      </span>
                    </button>
                  </div>

                  <div className="min-w-0 max-w-full overflow-x-auto border border-zinc-200 dark:border-zinc-800 rounded-xl">
                    <table className="w-full min-w-[680px] text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-zinc-50 dark:bg-zinc-950 border-b border-zinc-200 dark:border-zinc-800 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                          <th className="py-2.5 px-3">Listing</th>
                          <th className="py-2.5 px-3 text-right">Asking</th>
                          <th className="py-2.5 px-3 text-right">Market Band</th>
                          <th className="py-2.5 px-3 text-right">VeriCheck</th>
                          <th className="py-2.5 px-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                        {[...activeSurface.items]
                          .filter((it) => !onlyWithinVault || it.price <= userWalletBalance)
                          .sort((a, b) =>
                            tableSort === 'PRICE_ASC'
                              ? a.price - b.price
                              : b.authenticity.authenticityScore - a.authenticity.authenticityScore
                          )
                          .map((it) => {
                            const fitsVault = it.price <= userWalletBalance;
                            return (
                              <tr
                                key={it.id}
                                className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors"
                              >
                                <td className="py-2.5 px-3">
                                  <div className="flex items-center gap-2.5">
                                    <img
                                      src={sanitizeImageSrc(it.images[0])}
                                      alt={it.title}
                                      referrerPolicy="no-referrer"
                                      className="w-10 h-10 rounded-lg object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                                    />
                                    <div className="min-w-0">
                                      <p className="font-bold text-zinc-900 dark:text-white truncate max-w-[200px]">
                                        {it.title}
                                      </p>
                                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                        {it.brand} · {it.condition}
                                      </p>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono-code tabular-nums whitespace-nowrap">
                                  <span className="font-bold text-zinc-900 dark:text-white block">
                                    ${it.price.toLocaleString()}
                                  </span>
                                  <span
                                    className={`text-[10px] ${
                                      fitsVault
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : 'text-amber-700 dark:text-amber-300'
                                    }`}
                                  >
                                    {fitsVault ? 'Vault Covered' : 'Over Vault'}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono-code tabular-nums whitespace-nowrap text-[11px] text-zinc-600 dark:text-zinc-300">
                                  ${it.authenticity.marketValuation.min.toLocaleString()}–$
                                  {it.authenticity.marketValuation.max.toLocaleString()}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono-code tabular-nums whitespace-nowrap">
                                  <span className="font-bold text-emerald-700 dark:text-emerald-400 block">
                                    {it.authenticity.authenticityScore}%
                                  </span>
                                  <span className="text-[10px] text-zinc-500 dark:text-zinc-400">
                                    Verified
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        runCruseCommand(
                                          `Run 4-point AI VeriCheck on ${it.title}`,
                                          'VERICHECK_4POINT',
                                          it.id
                                        )
                                      }
                                      className="px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:border-emerald-500 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer whitespace-nowrap"
                                    >
                                      4-Pt Check
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        runCruseCommand(
                                          `Prepare escrow approval form for ${it.title}`,
                                          'ESCROW_APPROVAL_FORM',
                                          it.id
                                        )
                                      }
                                      className="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-[11px] font-bold text-white cursor-pointer whitespace-nowrap"
                                    >
                                      Escrow Form
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onSelectItem(it)}
                                      aria-label={`Open ${it.title}`}
                                      className="p-1 rounded-md border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 cursor-pointer"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* SURFACE 2: 4-Point AI VeriCheck Card */}
              {activeSurface.surfaceType === 'VERICHECK_4POINT' && (
                <div className="space-y-4">
                  {/* Top Summary Strip */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
                    <div className="flex items-center gap-3">
                      <img
                        src={sanitizeImageSrc(activeSurface.item.images[0])}
                        alt={activeSurface.item.title}
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 rounded-xl object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                      />
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-code text-zinc-500 dark:text-zinc-400">
                          <span>Cert {activeSurface.item.authenticity.certificateNumber}</span>
                          <span aria-hidden="true">·</span>
                          <span>Grade {activeSurface.item.authenticity.conditionGrade}</span>
                          {activeSurface.mcpVerification && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                MCP: {activeSurface.mcpVerification.endpoint}
                              </span>
                            </>
                          )}
                        </div>
                        <p className="text-sm font-bold text-zinc-900 dark:text-white">
                          ${activeSurface.item.price.toLocaleString()} USD
                          <span className="ml-2 text-xs font-normal text-zinc-500 dark:text-zinc-400">
                            (Market ${activeSurface.item.authenticity.marketValuation.min.toLocaleString()}–$
                            {activeSurface.item.authenticity.marketValuation.max.toLocaleString()})
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="text-left sm:text-right shrink-0">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 block">
                        VeriCheck Score
                      </span>
                      <span className="text-2xl font-extrabold font-mono-code tabular-nums text-emerald-700 dark:text-emerald-400">
                        {activeSurface.item.authenticity.authenticityScore}%
                      </span>
                    </div>
                  </div>

                  {/* 4-Point Inspection Matrix (2x2) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {activeSurface.item.authenticity.inspectionChecks.slice(0, 4).map((chk, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/40 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-zinc-900 dark:text-white">
                            {idx + 1}. {chk.aspect}
                          </span>
                          <span
                            className={`font-mono-code text-[10px] font-bold px-2 py-0.5 rounded border ${
                              chk.status === 'PASSED'
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                                : chk.status === 'WARNING'
                                ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                                : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {chk.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                          {chk.notes}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Action Bar inside 4-Point VeriCheck Card */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isRunningPeerChecklist}
                        onClick={() => handleRunPeerVerificationOnStage(activeSurface.item)}
                        className="px-3.5 py-2 rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-sky-900 dark:text-sky-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {isRunningPeerChecklist ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Globe className="w-3.5 h-3.5" />
                        )}
                        <span>Run Peer Partner Verification</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          runCruseCommand(
                            `Prepare escrow approval form for ${activeSurface.item.title}`,
                            'ESCROW_APPROVAL_FORM',
                            activeSurface.item.id
                          )
                        }
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Open Escrow Approval Form</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenCertificate(activeSurface.item)}
                      className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer whitespace-nowrap"
                    >
                      Full Certificate Modal
                    </button>
                  </div>

                  {/* Inline Second-Origin Peer Specialist Checklist Output */}
                  {peerChecklistNotice && (
                    <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200">
                      {peerChecklistNotice}
                    </div>
                  )}

                  {peerChecklistReport && (
                    <div className="p-4 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/60 dark:bg-sky-950/30 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-sky-900 dark:text-sky-200 flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                          {peerChecklistReport.specialistDisplayName} ({peerChecklistReport.peerOrigin})
                        </span>
                        <span className="font-mono-code tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                          {peerChecklistReport.specialistScore}/100 · {peerChecklistReport.verdict}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {peerChecklistReport.checklistSteps.map((step) => (
                          <div
                            key={step.id}
                            className="p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-[11px] space-y-0.5"
                          >
                            <div className="flex items-center justify-between gap-2 font-bold text-zinc-900 dark:text-white">
                              <span>{step.criterion}</span>
                              <span className="font-mono-code text-[10px] text-emerald-700 dark:text-emerald-400">
                                {step.status}
                              </span>
                            </div>
                            <p className="text-zinc-600 dark:text-zinc-400">{step.observedMeasurement}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* SURFACE 3: Interactive Escrow Approval Form */}
              {activeSurface.surfaceType === 'ESCROW_APPROVAL_FORM' && (
                <form onSubmit={handleSubmitEscrowForm} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                        Target Authenticated Listing
                      </label>
                      <select
                        value={escrowItemId}
                        onChange={(e) => handleEscrowItemChange(e.target.value)}
                        className="w-full text-base sm:text-sm bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                      >
                        {items.map((it) => (
                          <option key={it.id} value={it.id}>
                            {it.brand} — ${it.price.toLocaleString()} ({it.authenticity.authenticityScore}% Auth)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                        Available Escrow Vault Balance
                      </label>
                      <div className="text-xs font-mono-code tabular-nums font-bold bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-emerald-700 dark:text-emerald-400">
                        ${userWalletBalance.toLocaleString()} USD
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                        Escrow Hold Amount (USD)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={escrowAmountInput}
                        onChange={(e) => setEscrowAmountInput(Number(e.target.value))}
                        className="w-full text-base sm:text-sm font-mono-code tabular-nums bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                        Buyer Policy Max Budget (USD)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={escrowMaxBudgetInput}
                        onChange={(e) => setEscrowMaxBudgetInput(Number(e.target.value))}
                        className="w-full text-base sm:text-sm font-mono-code tabular-nums bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                      Escrow Settlement Note
                    </label>
                    <input
                      type="text"
                      maxLength={240}
                      value={escrowReasonInput}
                      onChange={(e) => setEscrowReasonInput(e.target.value)}
                      className="w-full text-base sm:text-sm bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <label className="inline-flex items-center gap-2 text-[11px] text-zinc-600 dark:text-zinc-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={simulateTimeoutTest}
                        onChange={(e) => setSimulateTimeoutTest(e.target.checked)}
                        className="rounded border-zinc-300 dark:border-zinc-700 text-amber-600 focus:ring-amber-500"
                      />
                      <span>Simulate post-dispatch timeout (Unknown Outcome, No Auto-Retry)</span>
                    </label>

                    <button
                      type="submit"
                      disabled={isLockingEscrow}
                      className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {isLockingEscrow ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Lock className="w-3.5 h-3.5" />
                      )}
                      <span>
                        Approve &amp; Lock ${Number(escrowAmountInput || 0).toLocaleString()} Escrow
                      </span>
                    </button>
                  </div>

                  {escrowFormError && (
                    <div className="p-3 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                      <span>{escrowFormError}</span>
                    </div>
                  )}

                  {settledReceipt && (
                    <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between font-bold text-emerald-800 dark:text-emerald-300">
                        <span className="flex items-center gap-1.5">
                          <FileCheck2 className="w-4 h-4" />
                          <span>Escrow Locked — Signed SHA-256 Receipt Issued</span>
                        </span>
                        <span className="font-mono-code text-[11px]">{settledReceipt.receiptId}</span>
                      </div>
                      <p className="font-mono-code text-[10px] text-zinc-700 dark:text-zinc-300 break-all">
                        SHA-256: {settledReceipt.payloadHash}
                      </p>
                    </div>
                  )}
                </form>
              )}

              {/* SURFACE 4: Explicit Fail-Closed Error Card */}
              {activeSurface.surfaceType === 'FAIL_CLOSED_ERROR' && (
                <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <span className="font-mono-code text-[11px] font-bold text-rose-700 dark:text-rose-300">
                          {activeSurface.errorCode}
                        </span>
                        <p className="text-xs font-semibold text-zinc-900 dark:text-white leading-relaxed">
                          {activeSurface.message}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-rose-200/80 dark:border-rose-800/80 text-[11px] font-mono-code">
                    <div>
                      <span className="text-zinc-500 dark:text-zinc-400 block">Policy Guardrail</span>
                      <span className="text-zinc-900 dark:text-zinc-100">{activeSurface.policyRule}</span>
                    </div>
                    <div>
                      <span className="text-zinc-500 dark:text-zinc-400 block">Blocked Target</span>
                      <span className="text-rose-700 dark:text-rose-300 break-all">
                        {activeSurface.targetOriginOrResource}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        runCruseCommand(
                          'Compare authenticated Kestrel Horology, Maison Varenne, and Veloce 1 listings',
                          'COMPARISON_TABLE'
                        )
                      }
                      className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-800 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      <span>Return to Comparison Table</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        runCruseCommand(
                          'Prepare escrow approval form for Vintage Kestrel Meridian 36',
                          'ESCROW_APPROVAL_FORM',
                          'thrf-item-7'
                        )
                      }
                      className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer"
                    >
                      Open Valid Escrow Form
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Panel: Live Trust & Trace */}
        <div className="min-w-0 lg:col-span-5 xl:col-span-4">
          <TrustTracePanel
            onTestPeerConsent={handleTestPeerConsentGate}
            onTestDeniedOrigin={() =>
              runCruseCommand(
                'Load untrusted origin https://unverified-broker.invalid/agent-network.json',
                'FAIL_CLOSED_ERROR'
              )
            }
            onTestOverBudget={() =>
              runCruseCommand('Lock $4,800 from my Escrow Balance (over-budget test)')
            }
          />
        </div>
      </div>
    </section>
  );
};
