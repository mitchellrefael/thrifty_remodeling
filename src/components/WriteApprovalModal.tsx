import React, { useEffect, useState } from 'react';
import {
  ShieldAlert,
  Lock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import {
  dismissSiteActionOutcomeModal,
  PendingApprovalState,
  submitUserApprovalDecision,
  subscribeToSiteActionRuntime,
} from '../services/siteActionsRuntime';

interface WriteApprovalModalProps {
  onInspectOrders: () => void;
}

export const WriteApprovalModal: React.FC<WriteApprovalModalProps> = ({
  onInspectOrders,
}) => {
  const [pending, setPending] = useState<PendingApprovalState | null>(null);
  const [simulateTimeout, setSimulateTimeout] = useState(false);

  useEffect(() => {
    return subscribeToSiteActionRuntime((next) => {
      setPending(next);
      if (!next) {
        setSimulateTimeout(false);
      }
    });
  }, []);

  if (!pending) return null;

  const { action, request, idempotencyKey, phase, outcomeMessage } = pending;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-zinc-950/75 backdrop-blur-xs">
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden text-zinc-900 dark:text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-3 ${
            phase === 'UNKNOWN_OUTCOME'
              ? 'bg-amber-950 text-amber-50 border-amber-800'
              : 'bg-zinc-950 text-white border-zinc-800'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center border ${
                phase === 'UNKNOWN_OUTCOME'
                  ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                  : 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
              }`}
            >
              {phase === 'UNKNOWN_OUTCOME' ? (
                <AlertTriangle className="w-4 h-4" />
              ) : (
                <ShieldAlert className="w-4 h-4" />
              )}
            </div>
            <div>
              <h3 className="text-sm font-extrabold">
                {phase === 'UNKNOWN_OUTCOME'
                  ? 'Unknown Write Outcome (Timed Out)'
                  : 'User Approval Required Before Write'}
              </h3>
              <p className="text-[11px] text-zinc-300">
                Runtime-Owned Confirmation Gate • No Auto-Retry on Timeout
              </p>
            </div>
          </div>
          <span className="font-mono-code text-[10px] font-bold px-2 py-0.5 rounded bg-white/10 border border-white/15">
            {action.id}
          </span>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {phase === 'UNKNOWN_OUTCOME' ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 space-y-2">
                <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 text-xs font-bold">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Write Timed Out After Dispatch — Not Automatically Retried</span>
                </div>
                <p className="text-xs text-amber-900/90 dark:text-amber-100 leading-relaxed">
                  {outcomeMessage}
                </p>
              </div>

              <div className="rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-3 text-[11px] space-y-1 font-mono-code">
                <div className="flex justify-between">
                  <span className="text-zinc-500">Action:</span>
                  <span className="font-bold text-zinc-900 dark:text-white">{action.id}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Endpoint:</span>
                  <span className="text-zinc-700 dark:text-zinc-300">
                    POST {request.endpointOverride || action.endpoint}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Idempotency Key:</span>
                  <span className="text-emerald-600 dark:text-emerald-400">{idempotencyKey}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Auto Retries Attempted:</span>
                  <span className="font-bold text-amber-600 dark:text-amber-400">0 (Disabled)</span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    dismissSiteActionOutcomeModal();
                    onInspectOrders();
                  }}
                  className="px-4 py-2 rounded-xl bg-zinc-900 dark:bg-emerald-600 hover:bg-zinc-800 dark:hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                >
                  Check My Orders & Vault State
                </button>
                <button
                  type="button"
                  onClick={dismissSiteActionOutcomeModal}
                  className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-zinc-900 dark:text-white">
                    {action.title}
                  </span>
                  <span className="font-mono-code text-[10px] px-2 py-0.5 rounded bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                    {request.initiatedBy === 'browser_agent'
                      ? 'Initiated by Browser Agent'
                      : 'Initiated by Local Action'}
                  </span>
                </div>
                <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                  {request.summary}
                </p>
              </div>

              {request.amountUsd !== undefined && (
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
                    <span className="text-[10px] font-bold uppercase text-emerald-800 dark:text-emerald-300 block">
                      Write Amount
                    </span>
                    <span className="font-mono-code text-base font-extrabold text-zinc-900 dark:text-white">
                      ${request.amountUsd.toLocaleString()} USD
                    </span>
                  </div>
                  {request.currentBalanceUsd !== undefined && (
                    <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                      <span className="text-[10px] font-bold uppercase text-zinc-500 block">
                        Available Escrow Balance
                      </span>
                      <span className="font-mono-code text-base font-extrabold text-zinc-900 dark:text-white">
                        ${request.currentBalanceUsd.toLocaleString()} USD
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-xl bg-zinc-950 text-zinc-200 p-3 text-[11px] font-mono-code space-y-1 border border-zinc-800">
                <div className="text-zinc-400">
                  POST {request.endpointOverride || action.endpoint}
                </div>
                <div className="text-emerald-400">
                  target: {request.targetLabel} • idempotency: {idempotencyKey}
                </div>
              </div>

              {/* Timeout Verification Option */}
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={simulateTimeout}
                  disabled={phase === 'EXECUTING'}
                  onChange={(e) => setSimulateTimeout(e.target.checked)}
                  className="mt-0.5 rounded border-amber-400 text-amber-600 cursor-pointer"
                />
                <div>
                  <span className="font-bold text-amber-900 dark:text-amber-200 block">
                    Simulate post-write network timeout
                  </span>
                  <span className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
                    Tests AbortController timeout after write dispatch — verifies Unknown Outcome reporting with zero auto-retry.
                  </span>
                </div>
              </label>

              {/* Footer Actions */}
              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  disabled={phase === 'EXECUTING'}
                  onClick={() => submitUserApprovalDecision(false)}
                  className="px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <XCircle className="w-4 h-4" />
                  <span>Decline</span>
                </button>
                <button
                  type="button"
                  disabled={phase === 'EXECUTING'}
                  onClick={() => submitUserApprovalDecision(true, { simulateTimeout })}
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer disabled:opacity-60"
                >
                  {phase === 'EXECUTING' ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Executing Single Write...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        <Lock className="w-3 h-3 inline mr-1" />
                        Approve & Execute Write
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
