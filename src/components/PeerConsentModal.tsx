import React, { useEffect, useState } from 'react';
import { Globe, ShieldAlert, Lock, CheckCircle2, RefreshCw, X } from 'lucide-react';
import {
  subscribeToPeerConsent,
  submitPeerConsentDecision,
  type PendingPeerConsentRequest,
} from '../services/peerAgentLoader';
import { SLY_DATA_FIELD_CATALOG } from '../services/slyDataFirewall';
import { SlyDataFieldKey } from '../types';

export const PeerConsentModal: React.FC = () => {
  const [pending, setPending] = useState<PendingPeerConsentRequest | null>(null);
  const [selectedAllowList, setSelectedAllowList] = useState<SlyDataFieldKey[]>([]);

  useEffect(() => {
    return subscribeToPeerConsent((state) => {
      setPending(state);
      if (state?.phase === 'AWAITING_CONSENT') {
        // Strict deny-by-default: always reset checked allow-list to empty []
        setSelectedAllowList([]);
      }
    });
  }, []);

  if (!pending) return null;

  const isLoading = pending.phase === 'LOADING';
  const requestedSet = new Set(pending.peer.requested_sly_data_keys || []);

  const toggleField = (key: SlyDataFieldKey) => {
    setSelectedAllowList((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="peer-consent-title"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-sky-50 dark:bg-sky-950/70 border border-sky-200 dark:border-sky-800 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
              <Globe className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3
                id="peer-consent-title"
                className="text-sm font-bold text-zinc-900 dark:text-white truncate"
              >
                Load Second-Origin Peer Agent Network?
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                Explicit consent is required before loading code or graphs from a peer origin.
              </p>
            </div>
          </div>

          {!isLoading && (
            <button
              type="button"
              onClick={() => submitPeerConsentDecision(false)}
              className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              aria-label="Decline peer consent"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 max-h-[75dvh] overflow-y-auto">
          {/* Origin & Target Summary */}
          <div className="rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-500 dark:text-zinc-400">Peer Network</span>
              <span className="font-mono-code font-bold text-zinc-900 dark:text-white">
                {pending.peer.name}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-500 dark:text-zinc-400">Second Origin</span>
              <span className="font-mono-code font-semibold text-sky-700 dark:text-sky-300">
                {pending.peer.origin}
              </span>
            </div>
            <div className="flex items-start justify-between gap-2">
              <span className="text-zinc-500 dark:text-zinc-400 shrink-0">Graph URL</span>
              <span className="font-mono-code text-[11px] text-zinc-700 dark:text-zinc-300 break-all text-right">
                {pending.peer.network_url}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-200 dark:border-zinc-800">
              <span className="text-zinc-500 dark:text-zinc-400">Thrifty Site Writes</span>
              <span className="font-mono-code text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                Disabled for peer origins
              </span>
            </div>
          </div>

          {/* sly_data Deny-By-Default Firewall */}
          <div className="rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/60 dark:bg-amber-950/30 p-3.5 space-y-2.5">
            <div className="flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-zinc-900 dark:text-white">
                  Private Context (sly_data): Deny-By-Default Across Origins
                </p>
                <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  All shipping addresses, wallet balances, and account details remain blocked from{' '}
                  <span className="font-mono-code">{pending.peer.origin}</span> unless you explicitly
                  allow-list a field below.
                </p>
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              {SLY_DATA_FIELD_CATALOG.map((field) => {
                const isChecked = selectedAllowList.includes(field.key);
                const wasRequested = requestedSet.has(field.key);
                return (
                  <label
                    key={field.key}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-[11px] cursor-pointer transition-colors ${
                      isChecked
                        ? 'bg-white dark:bg-zinc-900 border-emerald-400 dark:border-emerald-700'
                        : 'bg-white/80 dark:bg-zinc-900/70 border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={isLoading}
                        onChange={() => toggleField(field.key)}
                        className="rounded border-zinc-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-zinc-900 dark:text-white truncate">
                          {field.label}
                          {wasRequested && (
                            <span className="ml-1.5 font-mono-code text-[10px] text-amber-700 dark:text-amber-300">
                              (requested by peer)
                            </span>
                          )}
                        </p>
                        <p className="font-mono-code text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                          {field.key}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`font-mono-code text-[10px] font-bold shrink-0 ${
                        isChecked
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {isChecked ? 'ALLOW-LISTED' : 'BLOCKED'}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400 font-mono-code">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>
              {selectedAllowList.length === 0
                ? '0 sly_data keys shared'
                : `${selectedAllowList.length} key(s) allow-listed`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => submitPeerConsentDecision(false)}
              className="px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-50"
            >
              Decline
            </button>
            <button
              type="button"
              disabled={isLoading}
              onClick={() => submitPeerConsentDecision(true, selectedAllowList)}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
            >
              {isLoading ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Loading Peer Graph...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Consent & Load Peer</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
