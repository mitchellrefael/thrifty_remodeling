import React from 'react';
import { 
  X, 
  ShieldCheck, 
  CheckCircle2, 
  AlertTriangle, 
  XCircle, 
  QrCode, 
  Award, 
  TrendingUp, 
  Calendar, 
  Check, 
  Printer
} from 'lucide-react';
import { AuthenticityReport, ProductItem } from '../types';

interface AuthenticityModalProps {
  isOpen: boolean;
  onClose: () => void;
  report: AuthenticityReport | null;
  item?: ProductItem | null;
}

export const AuthenticityModal: React.FC<AuthenticityModalProps> = ({
  isOpen,
  onClose,
  report,
  item,
}) => {
  if (!isOpen || !report) return null;

  const isAuthentic = report.authenticityStatus === 'AUTHENTIC' || report.authenticityStatus === 'LIKELY_AUTHENTIC';

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div 
        className="bg-white dark:bg-zinc-900 rounded-2xl max-w-2xl w-full max-h-[92dvh] overflow-y-auto shadow-2xl border border-zinc-200 dark:border-zinc-800 relative text-zinc-900 dark:text-zinc-100 transition-colors"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Certificate Header Banner */}
        <div className="relative bg-zinc-950 text-white p-6 rounded-t-2xl overflow-hidden border-b border-zinc-800">
          {/* Subtle Guilloche / Hologram Background Texture */}
          <div className="absolute inset-0 opacity-15 bg-[radial-gradient(#10b981_1px,transparent_1px)] [background-size:16px_16px] pointer-events-none" />
          <div className="absolute -right-16 -top-16 w-56 h-56 rounded-full bg-emerald-500/10 blur-2xl pointer-events-none" />

          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 rounded-full bg-zinc-800/80 hover:bg-zinc-700 text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-widest text-emerald-400">
                Thrifty VeriCheck™ Protocol
              </span>
              <h2 className="text-xl font-bold tracking-tight text-white">
                Certificate of Authenticity & Condition
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 mt-4 pt-4 border-t border-zinc-800/80 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-zinc-400">Certificate ID:</span>
              <span className="font-mono-code font-bold text-emerald-300 bg-zinc-900 px-2 py-0.5 rounded border border-zinc-700">
                {report.certificateNumber}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-zinc-400">
              <Calendar className="w-3.5 h-3.5 text-zinc-500" />
              <span>Verified: {report.verifiedAt || 'Recent'}</span>
            </div>
          </div>
        </div>

        {/* Certificate Body */}
        <div className="p-6 space-y-6">
          {/* Main Authenticity Score Card */}
          <div className={`p-4 rounded-xl border flex flex-col sm:flex-row items-center justify-between gap-4 ${
            isAuthentic 
              ? 'bg-emerald-50/60 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800' 
              : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800'
          }`}>
            <div className="flex items-center gap-3">
              <div className={`w-14 h-14 rounded-full flex items-center justify-center text-xl font-extrabold shadow-sm ${
                isAuthentic 
                  ? 'bg-emerald-600 text-white' 
                  : 'bg-amber-600 text-white'
              }`}>
                {report.authenticityScore}%
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-zinc-900 dark:text-white">
                    {report.authenticityStatus === 'AUTHENTIC' ? '100% Verified Authentic' : report.authenticityStatus}
                  </h3>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    High Confidence
                  </span>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                  Conforms with genuine manufacturer specs, font kerning, hardware hallmarks, and material standards.
                </p>
              </div>
            </div>

            {/* Condition grade pill */}
            <div className="text-center sm:text-right bg-white dark:bg-zinc-800 px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 shrink-0 shadow-xs">
              <span className="text-[10px] uppercase font-bold text-zinc-400 dark:text-zinc-500 tracking-wider block">
                Condition Rating
              </span>
              <span className="text-sm font-bold text-zinc-900 dark:text-white">
                {report.conditionGrade}
              </span>
            </div>
          </div>

          {/* Identified Model & Details */}
          <div className="bg-zinc-50 dark:bg-zinc-800/60 rounded-xl p-4 border border-zinc-200 dark:border-zinc-700">
            <h4 className="text-xs font-bold uppercase text-zinc-500 dark:text-zinc-400 tracking-wider mb-1">
              Verified Item Model
            </h4>
            <p className="text-sm font-semibold text-zinc-900 dark:text-white">
              {report.identifiedModel || item?.title}
            </p>
            {item?.brand && (
              <span className="inline-block mt-2 text-xs font-semibold px-2 py-0.5 rounded bg-zinc-200 dark:bg-zinc-700 text-zinc-800 dark:text-zinc-200">
                Brand: {item.brand}
              </span>
            )}
          </div>

          {/* Forensic Inspection Checks Breakdown */}
          <div>
            <h4 className="text-sm font-bold text-zinc-900 dark:text-white mb-3 flex items-center gap-2">
              <Award className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Forensic 4-Point Inspection Breakdown
            </h4>
            <div className="space-y-2.5">
              {report.inspectionChecks.map((check, index) => (
                <div 
                  key={index}
                  className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-750 bg-white dark:bg-zinc-850 hover:border-zinc-300 dark:hover:border-zinc-650 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-2">
                      {check.status === 'PASSED' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : check.status === 'WARNING' ? (
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                      ) : (
                        <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                      )}
                      <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                        {check.aspect}
                      </span>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                      check.status === 'PASSED'
                        ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                        : check.status === 'WARNING'
                        ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                        : 'bg-red-100 dark:bg-red-950 text-red-800 dark:text-red-300'
                    }`}>
                      {check.status}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 pl-6 leading-relaxed">
                    {check.notes}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Key Observations */}
          {report.keyObservations && report.keyObservations.length > 0 && (
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-2">
                Curator Observations
              </h4>
              <ul className="space-y-1.5 text-xs text-zinc-700 dark:text-zinc-300">
                {report.keyObservations.map((obs, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                    <span>{obs}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Market Valuation Card */}
          {report.marketValuation && (
            <div className="p-4 rounded-xl bg-zinc-900 dark:bg-zinc-850 text-zinc-100 border border-zinc-800 dark:border-zinc-700">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-zinc-400 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                  Secondary Resale Valuation
                </span>
                <span className="text-xs text-emerald-400 font-bold">
                  Recommended: ${report.marketValuation.recommendedPrice}
                </span>
              </div>
              <div className="text-lg font-bold font-mono-code text-white">
                ${report.marketValuation.min} - ${report.marketValuation.max}
              </div>
              <p className="text-xs text-zinc-400 mt-1">
                {report.marketValuation.reasoning}
              </p>
            </div>
          )}

          {/* Guarantee Seal Footer */}
          <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500 dark:text-zinc-400">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-lg bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 flex items-center justify-center p-1">
                <QrCode className="w-10 h-10 text-zinc-700 dark:text-zinc-300" />
              </div>
              <div>
                <p className="font-bold text-zinc-800 dark:text-zinc-200">Thrifty 100% Escrow Guarantee</p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Backed by $0 Fraud Protection and 48-Hour Inspection Escrow.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handlePrint}
                className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / PDF
              </button>
              <button
                onClick={onClose}
                className="px-4 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-800 hover:bg-zinc-800 dark:hover:bg-zinc-700 text-white font-semibold transition-colors cursor-pointer"
              >
                Close Certificate
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
