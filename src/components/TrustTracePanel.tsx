import React, { useEffect, useState } from 'react';
import {
  Activity,
  ShieldAlert,
  ShieldCheck,
  Globe,
  EyeOff,
  Lock,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Ban,
} from 'lucide-react';
import {
  clearTrustTraceLog,
  subscribeToTrustTrace,
  type TrustTraceSnapshot,
} from '../services/trustTraceService';

interface TrustTracePanelProps {
  onTestDeniedOrigin: () => void;
  onTestOverBudget: () => void;
  onTestPeerConsent: () => void;
}

const OUTCOME_STYLES: Record<
  string,
  { badgeClass: string; icon: React.ComponentType<{ className?: string }> }
> = {
  OK: {
    badgeClass:
      'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800',
    icon: CheckCircle2,
  },
  ALLOWED: {
    badgeClass:
      'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800',
    icon: ShieldCheck,
  },
  BLOCKED: {
    badgeClass:
      'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800',
    icon: EyeOff,
  },
  DENIED: {
    badgeClass:
      'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800',
    icon: Ban,
  },
  FAIL_CLOSED: {
    badgeClass:
      'text-rose-800 dark:text-rose-200 bg-rose-100 dark:bg-rose-950/80 border-rose-300 dark:border-rose-700',
    icon: ShieldAlert,
  },
  UNKNOWN_OUTCOME: {
    badgeClass:
      'text-amber-900 dark:text-amber-200 bg-amber-100 dark:bg-amber-950/80 border-amber-300 dark:border-amber-700',
    icon: AlertTriangle,
  },
};

export const TrustTracePanel: React.FC<TrustTracePanelProps> = ({
  onTestDeniedOrigin,
  onTestOverBudget,
  onTestPeerConsent,
}) => {
  const [trace, setTrace] = useState<TrustTraceSnapshot | null>(null);

  useEffect(() => {
    return subscribeToTrustTrace(setTrace);
  }, []);

  if (!trace) return null;

  return (
    <aside
      aria-label="Live Trust and Trace Panel"
      className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden flex flex-col"
    >
      {/* Panel Header */}
      <div className="px-4 py-3.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-950 text-white flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Activity className="w-4 h-4 text-emerald-400 shrink-0" />
          <div className="min-w-0">
            <h3 className="text-xs font-bold tracking-tight text-white truncate">
              Trust &amp; Trace (Live Runtime)
            </h3>
            <p className="text-[10px] text-zinc-400 truncate">
              Router, origins, consent, sly_data &amp; fail-closed guards
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {trace.failClosedCount > 0 && (
            <span className="font-mono-code tabular-nums text-[10px] font-bold px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 whitespace-nowrap">
              {trace.failClosedCount} fail-closed
            </span>
          )}
          <button
            type="button"
            onClick={clearTrustTraceLog}
            title="Clear Trust & Trace events"
            className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white transition-colors cursor-pointer"
            aria-label="Clear Trust and Trace log"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Real-Time Policy Telemetry Grid */}
      <div className="p-4 space-y-3 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 text-[11px]">
        {/* Active Router + Agent Hops */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
            <span>Active Router &amp; Specialist</span>
            <span className="font-mono-code text-emerald-700 dark:text-emerald-400">
              {trace.lastHops.join(' → ')}
            </span>
          </div>
          <p className="font-mono-code text-[11px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
            {trace.activeRouter}
          </p>
        </div>

        {/* Contacted Origins + Consent Verdict */}
        <div className="pt-2 border-t border-zinc-200/80 dark:border-zinc-800 space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
            <span className="flex items-center gap-1">
              <Globe className="w-3 h-3" />
              <span>Contacted Origins ({trace.contactedOrigins.length})</span>
            </span>
            <span className="font-mono-code text-zinc-700 dark:text-zinc-300">
              Consent: {trace.latestConsentDecision.decision}
            </span>
          </div>

          <div className="space-y-1">
            {trace.contactedOrigins.slice(0, 4).map((orig) => {
              const statusTone =
                orig.status === 'BLOCKED_FAIL_CLOSED' || orig.status === 'DENIED'
                  ? 'text-rose-700 dark:text-rose-300'
                  : orig.status === 'CONSENTED'
                  ? 'text-sky-700 dark:text-sky-300'
                  : 'text-emerald-700 dark:text-emerald-400';

              return (
                <div
                  key={orig.origin}
                  className="flex items-center justify-between gap-2 font-mono-code text-[10px] bg-white dark:bg-zinc-900 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800"
                >
                  <span className="truncate text-zinc-800 dark:text-zinc-200" title={orig.origin}>
                    {orig.origin}
                  </span>
                  <span className={`font-bold shrink-0 ${statusTone}`}>{orig.status}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Blocked sly_data Fields */}
        <div className="pt-2 border-t border-zinc-200/80 dark:border-zinc-800 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
            <span className="flex items-center gap-1">
              <EyeOff className="w-3 h-3 text-amber-600 dark:text-amber-400" />
              <span>Cross-Origin sly_data</span>
            </span>
            <span className="font-mono-code tabular-nums text-amber-700 dark:text-amber-300">
              {trace.blockedSlyFields.length} blocked · {trace.allowedSlyFields.length} allowed
            </span>
          </div>
          <p className="font-mono-code text-[10px] text-zinc-700 dark:text-zinc-300 leading-relaxed">
            <span className="text-amber-700 dark:text-amber-300 font-semibold">Blocked: </span>
            {trace.blockedSlyFields.length > 0 ? trace.blockedSlyFields.join(' · ') : 'none'}
          </p>
          {trace.allowedSlyFields.length > 0 && (
            <p className="font-mono-code text-[10px] text-emerald-700 dark:text-emerald-400 leading-relaxed">
              <span className="font-semibold">Allowed: </span>
              {trace.allowedSlyFields.join(' · ')}
            </p>
          )}
        </div>

        {/* Judge Verification Controls (Consent & Fail-Closed Triggers) */}
        <div className="pt-2 border-t border-zinc-200/80 dark:border-zinc-800 space-y-1.5">
          <span className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 block">
            Verify Guardrails Live
          </span>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={onTestPeerConsent}
              className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:border-sky-500 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              Peer Consent Gate
            </button>
            <button
              type="button"
              onClick={onTestDeniedOrigin}
              className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950 text-[11px] font-semibold text-rose-800 dark:text-rose-300 transition-colors cursor-pointer whitespace-nowrap"
            >
              Test Denied Origin
            </button>
            <button
              type="button"
              onClick={onTestOverBudget}
              className="px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950 text-[11px] font-semibold text-amber-900 dark:text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
            >
              Test Over-Budget
            </button>
          </div>
        </div>
      </div>

      {/* Live Trace Event Stream */}
      <div className="p-3 space-y-2 max-h-[340px] overflow-y-auto">
        {trace.events.map((ev) => {
          const style = OUTCOME_STYLES[ev.outcome] || OUTCOME_STYLES.OK;
          const Icon = style.icon;
          return (
            <div
              key={ev.id}
              className="p-2.5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-mono-code font-bold px-1.5 py-0.5 rounded border ${style.badgeClass}`}
                >
                  <Icon className="w-3 h-3 shrink-0" />
                  <span>{ev.outcome}</span>
                </span>
                <span className="font-mono-code tabular-nums text-[10px] text-zinc-400 dark:text-zinc-500">
                  {new Date(ev.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
              </div>

              <p className="text-[11px] font-bold text-zinc-900 dark:text-zinc-100 leading-snug">
                {ev.title}
              </p>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                {ev.detail}
              </p>

              {(ev.origin || ev.errorCode) && (
                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 font-mono-code text-[10px] text-zinc-500 dark:text-zinc-400">
                  {ev.origin && <span className="truncate max-w-[60%]">{ev.origin}</span>}
                  {ev.errorCode && (
                    <span className="text-rose-700 dark:text-rose-300 font-semibold flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" />
                      {ev.errorCode}
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
};
