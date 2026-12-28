import React, { useEffect, useState } from 'react';
import {
  X,
  ShieldCheck,
  CheckCircle2,
  Award,
  Lock,
  Truck,
  RotateCcw,
  DollarSign,
  ExternalLink,
  ChevronRight,
  UserCheck,
  Clock,
  Globe,
  RefreshCw,
  Handshake,
  FileCheck2,
  EyeOff,
  Flag,
} from 'lucide-react';
import {
  EscrowAuditReceipt,
  NegotiationSessionResult,
  OrderItem,
  PeerVerificationReport,
  ProductItem,
  UserAccount,
} from '../types';
import { runPeerItemVerificationChecklist } from '../services/peerAgentLoader';
import { runPolicyBoundNegotiation } from '../services/negotiationEngine';
import { executeProtectedSiteAction } from '../services/siteActionsRuntime';
import {
  parsePositiveFiniteAmount,
  sanitizeImageSrc,
} from '../utils/securityValidation';

interface ItemDetailModalProps {
  item: ProductItem | null;
  isOpen: boolean;
  onClose: () => void;
  onOpenCertificate: (item: ProductItem) => void;
  onStartCheckout: (item: ProductItem) => void;
  onReportItem: (
    item: ProductItem
  ) => Promise<{ ok: boolean; message: string; sellerStatus?: UserAccount['status'] }>;
  userWalletBalance?: number;
  onEscrowSettled?: (payload: { order?: OrderItem; remainingBalance?: number }) => void;
}

export const ItemDetailModal: React.FC<ItemDetailModalProps> = ({
  item,
  isOpen,
  onClose,
  onOpenCertificate,
  onStartCheckout,
  onReportItem,
  userWalletBalance = 3250,
  onEscrowSettled,
}) => {
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [buyerMaxBudget, setBuyerMaxBudget] = useState<number>(3050);
  const [openingOffer, setOpeningOffer] = useState<number>(2850);
  const [maxRounds, setMaxRounds] = useState<number>(4);

  const [isNegotiating, setIsNegotiating] = useState(false);
  const [negotiationSession, setNegotiationSession] =
    useState<NegotiationSessionResult | null>(null);
  const [isLockingProposal, setIsLockingProposal] = useState(false);
  const [settlementReceipt, setSettlementReceipt] =
    useState<EscrowAuditReceipt | null>(null);
  const [settlementNotice, setSettlementNotice] = useState<string | null>(null);

  const [isVerifyingPeer, setIsVerifyingPeer] = useState(false);
  const [peerReport, setPeerReport] = useState<PeerVerificationReport | null>(null);
  const [peerNotice, setPeerNotice] = useState<string | null>(null);
  const [isReporting, setIsReporting] = useState(false);
  const [reportNotice, setReportNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setActiveImageIdx(0);
    const floor = item.authenticity?.marketValuation?.min || Math.round(item.price * 0.88);
    const defaultCap = Math.min(
      item.price,
      Math.max(floor, Math.round(item.price * 0.95))
    );
    const defaultOpen = Math.max(100, Math.round(item.price * 0.87));
    setBuyerMaxBudget(defaultCap);
    setOpeningOffer(Math.min(defaultCap, defaultOpen));
    setMaxRounds(4);
    setNegotiationSession(null);
    setSettlementReceipt(null);
    setSettlementNotice(null);
    setPeerReport(null);
    setPeerNotice(null);
    setReportNotice(null);
  }, [item?.id]);

  if (!isOpen || !item) return null;

  const discountPercent = Math.round(
    ((item.originalRetailPrice - item.price) / item.originalRetailPrice) * 100
  );

  const handleReportItem = async () => {
    setIsReporting(true);
    setReportNotice(null);
    try {
      const result = await onReportItem(item);
      setReportNotice(result.message);
    } finally {
      setIsReporting(false);
    }
  };

  const handleRunPeerVerification = async () => {
    setIsVerifyingPeer(true);
    setPeerNotice(null);
    try {
      const outcome = await runPeerItemVerificationChecklist({
        item,
        liveWalletBalance: userWalletBalance,
      });
      if (outcome.status === 'VERIFIED' && outcome.report) {
        setPeerReport(outcome.report);
      } else {
        setPeerNotice(outcome.message);
      }
    } finally {
      setIsVerifyingPeer(false);
    }
  };

  const handleStartNegotiation = async () => {
    const cleanMax = parsePositiveFiniteAmount(buyerMaxBudget, 500_000);
    const cleanOpen = parsePositiveFiniteAmount(openingOffer, 500_000);
    if (cleanMax === null || cleanOpen === null) {
      setSettlementNotice('Enter positive USD values for Max Budget and Opening Offer.');
      return;
    }
    setIsNegotiating(true);
    setSettlementNotice(null);
    setSettlementReceipt(null);
    try {
      const result = await runPolicyBoundNegotiation({
        item,
        buyerMaxBudget: cleanMax,
        openingOffer: cleanOpen,
        maxRounds,
      });
      setNegotiationSession(result);
    } finally {
      setIsNegotiating(false);
    }
  };

  const handleApproveAndLockNegotiatedProposal = async () => {
    if (!negotiationSession || negotiationSession.finalAgreedPrice === null) return;
    const agreed = negotiationSession.finalAgreedPrice;
    setIsLockingProposal(true);
    setSettlementNotice(null);

    try {
      const outcome = await executeProtectedSiteAction('lock_escrow_balance', {
        summary: `Lock $${agreed.toLocaleString()} for "${item.title}" after policy-bound negotiation (User Max $${negotiationSession.rules.buyerMaxBudget.toLocaleString()}, ${negotiationSession.rounds.length} rounds).`,
        targetLabel: item.title,
        amountUsd: agreed,
        currentBalanceUsd: userWalletBalance,
        initiatedBy: 'browser_agent',
        payload: {
          amount: agreed,
          productId: item.id,
          reason: `Policy-bound negotiated settlement (${item.brand})`,
          negotiationAudit: {
            buyerMaxBudget: negotiationSession.rules.buyerMaxBudget,
            sellerFloorPrice: negotiationSession.rules.sellerFloorPrice,
            openingOffer: negotiationSession.rules.openingOffer,
            finalAgreedPrice: agreed,
            roundsExchanged: negotiationSession.rounds.length,
            policyCompliant: negotiationSession.policyCompliant,
          },
          ...(peerReport
            ? {
                peerVerificationAttested: {
                  peerOrigin: peerReport.peerOrigin,
                  specialistAgentId: peerReport.specialistAgentId,
                  verdict: peerReport.verdict,
                  specialistScore: peerReport.specialistScore,
                  verifiedAt: peerReport.verifiedAt,
                },
              }
            : {}),
        },
      });

      if (outcome.status === 'SUCCEEDED' && outcome.data) {
        if (outcome.data.receipt) {
          setSettlementReceipt(outcome.data.receipt);
        }
        setSettlementNotice(outcome.message);
        if (onEscrowSettled) {
          onEscrowSettled({
            order: outcome.data.order,
            remainingBalance: outcome.data.remainingEscrowBalance,
          });
        }
      } else {
        setSettlementNotice(outcome.message);
      }
    } finally {
      setIsLockingProposal(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-zinc-950/70 backdrop-blur-sm">
      <div
        className="bg-white dark:bg-zinc-900 rounded-2xl max-w-6xl w-full max-h-[92dvh] overflow-y-auto shadow-2xl border border-zinc-200 dark:border-zinc-800 relative text-zinc-900 dark:text-zinc-100 transition-colors"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 z-20 p-2 rounded-full bg-white/90 dark:bg-zinc-800/90 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-500 dark:text-zinc-300 hover:text-zinc-800 dark:hover:text-white transition-colors shadow-sm border border-zinc-200 dark:border-zinc-700 cursor-pointer"
          aria-label="Close item detail"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-0">
          {/* Left Column: Image Gallery, AI Forensics & Second-Origin Specialist Authenticator */}
          <div className="lg:col-span-6 p-4 sm:p-6 bg-zinc-50/70 dark:bg-zinc-950/60 border-b lg:border-b-0 lg:border-r border-zinc-200 dark:border-zinc-800 space-y-4">
            <div className="relative aspect-4/3 rounded-2xl overflow-hidden bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-sm flex items-center justify-center">
              <img
                src={sanitizeImageSrc(item.images[activeImageIdx] || item.images[0])}
                alt={item.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => onOpenCertificate(item)}
                className="absolute top-4 left-4 bg-zinc-950/90 hover:bg-zinc-900 text-white text-xs font-semibold px-3 py-1.5 rounded-lg backdrop-blur-md border border-emerald-500/50 flex items-center gap-2 shadow-lg cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>AI Certified ({item.authenticity.authenticityScore}%)</span>
                <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
              </button>
            </div>

            {item.images.length > 1 && (
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {item.images.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    className={`w-16 h-16 rounded-xl overflow-hidden border-2 shrink-0 transition-all cursor-pointer ${
                      activeImageIdx === idx
                        ? 'border-emerald-600 ring-2 ring-emerald-500/30'
                        : 'border-zinc-200 dark:border-zinc-700 opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img src={sanitizeImageSrc(img)} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}

            {/* Thrifty First-Origin Forensic Summary */}
            <div className="bg-white dark:bg-zinc-900 rounded-xl p-4 border border-zinc-200 dark:border-zinc-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <h4 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    Thrifty VeriCheck Points
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenCertificate(item)}
                  className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>Certificate</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {item.authenticity.inspectionChecks.slice(0, 4).map((chk, i) => (
                  <div
                    key={i}
                    className="p-2 rounded-lg bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/80 dark:border-zinc-700/60"
                  >
                    <div className="flex items-center justify-between gap-1 mb-0.5">
                      <span className="font-bold text-zinc-800 dark:text-zinc-200 text-[11px] truncate">
                        {chk.aspect}
                      </span>
                      <span className="text-[10px] font-mono-code font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                        {chk.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-1">
                      {chk.notes}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Independent Second-Origin Specialist Verification Partner */}
            <div className="bg-white dark:bg-zinc-900 rounded-xl p-4 border border-zinc-200 dark:border-zinc-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Globe className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <div className="min-w-0">
                    <h4 className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                      Independent Peer Verification Partner
                    </h4>
                    <p className="text-[10px] font-mono-code text-zinc-500 dark:text-zinc-400 truncate">
                      atelier_provenance (configured peer origin) · consent &amp; sly_data gated
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isVerifyingPeer}
                  onClick={handleRunPeerVerification}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isVerifyingPeer ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Verifying...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>{peerReport ? 'Re-run Peer Audit' : 'Verify via Peer Specialist'}</span>
                    </>
                  )}
                </button>
              </div>

              {peerNotice && !peerReport && (
                <p className="text-[11px] font-mono-code text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
                  {peerNotice}
                </p>
              )}

              {peerReport && (
                <div className="space-y-2.5 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono-code font-bold text-sky-700 dark:text-sky-300">
                      {peerReport.specialistAgentId} · {peerReport.specialistScore}% Confidence
                    </span>
                    <span className="font-mono-code text-[10px] text-emerald-700 dark:text-emerald-400">
                      {peerReport.verdict} ({peerReport.transportUsed})
                    </span>
                  </div>

                  {/* Step-by-step Transparent Checklist */}
                  <div className="space-y-1.5">
                    {peerReport.checklistSteps.map((step) => (
                      <div
                        key={step.id}
                        className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-[11px] space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-zinc-900 dark:text-white">
                            {step.criterion}
                          </span>
                          <span className="font-mono-code text-[10px] font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                            {step.status} (+{step.confidenceContribution}%)
                          </span>
                        </div>
                        <p className="text-zinc-700 dark:text-zinc-300">
                          Observed: {step.observedMeasurement}
                        </p>
                        <p className="text-[10px] font-mono-code text-zinc-500 dark:text-zinc-400">
                          Standard: {step.referenceStandard}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Cross-Origin Privacy Isolation Confirmation */}
                  <div className="p-2.5 rounded-lg bg-zinc-900 text-zinc-200 border border-zinc-800 text-[10px] font-mono-code flex items-start gap-2">
                    <EyeOff className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-amber-300 font-bold">
                        Cross-Origin sly_data Blocked: {peerReport.slyDataAudit.blockedKeys.join(', ') || 'none'}
                      </p>
                      <p className="text-zinc-400">
                        Only public catalog attributes were inspected by {peerReport.peerOrigin}.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Pricing, Policy-Bound Negotiation & Escrow Settlement */}
          <div className="lg:col-span-6 p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              {/* Brand & Category */}
              <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                <span className="font-bold text-zinc-900 dark:text-white">
                  {item.brand} · {item.category}
                </span>
                <span className="font-mono-code text-[11px] tabular-nums">
                  {item.condition}
                </span>
              </div>

              <h1 className="text-xl font-extrabold text-zinc-900 dark:text-white leading-tight">
                {item.title}
              </h1>

              {/* Price & Escrow Balance Context */}
              <div className="bg-zinc-50 dark:bg-zinc-800/60 rounded-xl p-3.5 border border-zinc-200/80 dark:border-zinc-700/80 flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <span className="text-2xl font-black text-zinc-900 dark:text-white font-mono-code tabular-nums">
                    ${item.price.toLocaleString()}
                  </span>
                  {item.originalRetailPrice > item.price && (
                    <span className="ml-2 text-xs text-zinc-400 dark:text-zinc-500 line-through tabular-nums">
                      Retail ${item.originalRetailPrice.toLocaleString()}
                    </span>
                  )}
                </div>
                <div className="text-right font-mono-code text-[11px]">
                  {discountPercent > 0 && (
                    <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                      {discountPercent}% Below Retail
                    </span>
                  )}
                  <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
                    Escrow Balance: ${userWalletBalance.toLocaleString()}
                  </p>
                </div>
              </div>

              {/* Description */}
              <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                {item.description}
              </p>

              {/* Seller Trust Row */}
              <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex items-center justify-between gap-3 bg-white dark:bg-zinc-900">
                <div className="flex items-center gap-3">
                  <img
                    src={sanitizeImageSrc(item.seller.avatar)}
                    alt={item.seller.name}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-full object-cover border border-zinc-200 dark:border-zinc-700"
                  />
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-900 dark:text-zinc-100">
                      <span>{item.seller.name}</span>
                      {item.seller.verified && (
                        <span className="text-[10px] font-mono-code text-emerald-700 dark:text-emerald-400 flex items-center gap-0.5">
                          <UserCheck className="w-3 h-3" />
                          Verified
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {item.sellerAccountStatus
                        ? `Account status: ${item.sellerAccountStatus.toLowerCase()}`
                        : 'Demo seller'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isReporting}
                  onClick={handleReportItem}
                  className="shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 text-[11px] font-semibold"
                >
                  <Flag className="w-3.5 h-3.5" />
                  {isReporting ? 'Reporting...' : 'Report'}
                </button>
              </div>
              {reportNotice && (
                <p role="status" className="text-[11px] text-zinc-600 dark:text-zinc-300">
                  {reportNotice}
                </p>
              )}

              {/* Policy-Bound Agent Negotiation & Settlement (Spec Extension) */}
              <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3 bg-zinc-50/70 dark:bg-zinc-950/60">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Handshake className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <h4 className="text-xs font-bold text-zinc-900 dark:text-white">
                      Policy-Bound Agent Negotiation
                    </h4>
                  </div>
                  <span className="text-[10px] font-mono-code text-zinc-500 dark:text-zinc-400">
                    spec ext: policy_bound_negotiation
                  </span>
                </div>

                <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  Buyer agent (<span className="font-mono-code">thrifty_concierge</span>) and Seller agent (<span className="font-mono-code">valuation_negotiator</span>) exchange offers within strict policy caps. Escrow locks only after you approve the final proposal.
                </p>

                {/* User Negotiation Rules */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <div>
                    <label className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">
                      Max Budget ($)
                    </label>
                    <div className="relative">
                      <DollarSign className="w-3 h-3 text-zinc-400 absolute left-2 top-1/2 -translate-y-1/2" />
                      <input
                        type="number"
                        min={1}
                        max={500000}
                        value={buyerMaxBudget}
                        onChange={(e) => setBuyerMaxBudget(Number(e.target.value))}
                        className="w-full text-xs font-mono-code font-bold pl-6 pr-2 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">
                      Opening Offer ($)
                    </label>
                    <div className="relative">
                      <DollarSign className="w-3 h-3 text-zinc-400 absolute left-2 top-1/2 -translate-y-1/2" />
                      <input
                        type="number"
                        min={1}
                        max={500000}
                        value={openingOffer}
                        onChange={(e) => setOpeningOffer(Number(e.target.value))}
                        className="w-full text-xs font-mono-code font-bold pl-6 pr-2 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">
                      Max Rounds
                    </label>
                    <select
                      value={maxRounds}
                      onChange={(e) => setMaxRounds(Number(e.target.value))}
                      className="w-full text-xs font-mono-code font-bold px-2 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 cursor-pointer"
                    >
                      <option value={2}>2 Rounds</option>
                      <option value={3}>3 Rounds</option>
                      <option value={4}>4 Rounds</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono-code text-zinc-500 dark:text-zinc-400">
                  <span>
                    Seller Valuation Floor: ${item.authenticity.marketValuation.min.toLocaleString()}
                  </span>
                  <button
                    type="button"
                    disabled={isNegotiating || item.status !== 'AVAILABLE'}
                    onClick={handleStartNegotiation}
                    className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-800 hover:bg-emerald-600 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isNegotiating ? 'Exchanging Offers...' : 'Run Agent Negotiation'}
                  </button>
                </div>

                {/* Round-by-Round Offer Transcript */}
                {negotiationSession && (
                  <div className="space-y-2.5 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                      {negotiationSession.rounds.map((r) => (
                        <div
                          key={r.round}
                          className="p-2 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-[11px] space-y-0.5"
                        >
                          <div className="flex items-center justify-between font-mono-code font-bold">
                            <span>Round {r.round}</span>
                            <span
                              className={
                                r.accepted
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-zinc-500 dark:text-zinc-400'
                              }
                            >
                              Buyer ${r.buyerOffer.toLocaleString()} ↔ Seller ${r.sellerCounter.toLocaleString()}
                            </span>
                          </div>
                          <p className="text-[10px] text-zinc-600 dark:text-zinc-400">
                            {r.buyerAgentNote}
                          </p>
                          <p className="text-[10px] text-zinc-600 dark:text-zinc-400">
                            {r.sellerAgentNote}
                          </p>
                        </div>
                      ))}
                    </div>

                    {/* Proposal Summary + Explicit Approval Gate */}
                    <div
                      className={`p-3 rounded-xl border text-xs space-y-2 ${
                        negotiationSession.status === 'PROPOSAL_AGREED'
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800'
                          : 'bg-amber-50/70 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800'
                      }`}
                    >
                      <p className="text-[11px] font-semibold text-zinc-900 dark:text-white">
                        {negotiationSession.summary}
                      </p>

                      {negotiationSession.status === 'PROPOSAL_AGREED' &&
                        negotiationSession.finalAgreedPrice !== null &&
                        !settlementReceipt && (
                          <button
                            type="button"
                            disabled={
                              isLockingProposal ||
                              negotiationSession.finalAgreedPrice > userWalletBalance ||
                              item.status !== 'AVAILABLE'
                            }
                            onClick={handleApproveAndLockNegotiatedProposal}
                            className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            <span>
                              {negotiationSession.finalAgreedPrice > userWalletBalance
                                ? `Agreed $${negotiationSession.finalAgreedPrice.toLocaleString()} exceeds Escrow Balance ($${userWalletBalance.toLocaleString()})`
                                : isLockingProposal
                                ? 'Awaiting User Approval...'
                                : `Approve Final Proposal & Lock Escrow ($${negotiationSession.finalAgreedPrice.toLocaleString()})`}
                            </span>
                          </button>
                        )}
                    </div>
                  </div>
                )}

                {settlementNotice && (
                  <p className="text-[11px] font-mono-code text-zinc-700 dark:text-zinc-300">
                    {settlementNotice}
                  </p>
                )}

                {/* Signed Auditable SHA-256 Receipt Preview */}
                {settlementReceipt && (
                  <div className="p-3 rounded-xl bg-zinc-900 text-zinc-100 border border-emerald-700/70 text-[11px] space-y-1.5">
                    <div className="flex items-center justify-between font-bold text-emerald-400">
                      <span className="flex items-center gap-1.5">
                        <FileCheck2 className="w-4 h-4" />
                        <span>Auditable Escrow Receipt Issued</span>
                      </span>
                      <span className="font-mono-code">{settlementReceipt.receiptId}</span>
                    </div>
                    <p className="font-mono-code text-[10px] text-zinc-300 break-all">
                      SHA-256: {settlementReceipt.payloadHash}
                    </p>
                    <p className="font-mono-code text-[10px] text-zinc-400">
                      Order {settlementReceipt.orderId} · Locked ${settlementReceipt.amountUsd.toLocaleString()} · Remaining Balance ${settlementReceipt.remainingVaultBalanceUsd.toLocaleString()}
                    </p>
                  </div>
                )}
              </div>

              {/* Escrow Guarantee Compact Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-zinc-600 dark:text-zinc-400 pt-1">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>0% Escrow Fee</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>48h Inspection</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Insured Courier</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <RotateCcw className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Free Dispute Return</span>
                </div>
              </div>
            </div>

            {/* Bottom Purchase Bar */}
            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 flex items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenCertificate(item)}
                className="px-4 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                Certificate
              </button>

              <button
                type="button"
                disabled={item.status !== 'AVAILABLE'}
                onClick={() => onStartCheckout(item)}
                className="flex-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white py-2.5 px-4 rounded-xl font-bold text-sm shadow-md flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Lock className="w-4 h-4 text-emerald-100" />
                <span>
                  {item.status === 'AVAILABLE'
                    ? `Buy at Asking ($${item.price.toLocaleString()})`
                    : 'Currently In Escrow'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
