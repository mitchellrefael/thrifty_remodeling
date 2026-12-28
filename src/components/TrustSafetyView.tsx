import React from 'react';
import { 
  ShieldCheck, 
  Sparkles, 
  Lock, 
  CheckCircle2, 
  Award, 
  Cpu, 
  ArrowRight,
  Network,
} from 'lucide-react';

interface TrustSafetyViewProps {
  onStartSell: () => void;
  onExploreMarket: () => void;
  onOpenAgentNetwork: () => void;
}

export const TrustSafetyView: React.FC<TrustSafetyViewProps> = ({
  onStartSell,
  onOpenAgentNetwork,
}) => {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-12 transition-colors">
      {/* Hero Section */}
      <div className="text-center max-w-3xl mx-auto space-y-4">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 text-xs font-bold border border-emerald-200 dark:border-emerald-800">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          The New Standard in Secondhand Trust
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-zinc-900 dark:text-white tracking-tight">
          How Thrifty Eliminates Counterfeits & Protects Every Transaction
        </h1>
        <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-300 leading-relaxed">
          Online thrift marketplaces used to be fraught with replica risks and flaky sellers. 
          Thrifty combines Gemini multimodal AI forensics with bank-grade escrow to create the safest secondhand economy.
        </p>
      </div>

      {/* 3 Pillars Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Pillar 1 */}
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-6 space-y-3 shadow-xs hover:border-emerald-300 dark:hover:border-emerald-600/60 transition-all">
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 dark:bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
            <Cpu className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-zinc-900 dark:text-white">
            1. AI Multimodal Forensic Analysis
          </h3>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Sellers upload detailed photos of tags, serial stamps, and stitching. Our vision AI compares microscopic patterns against millions of authentic reference pieces.
          </p>
          <ul className="text-xs text-zinc-500 dark:text-zinc-400 space-y-1.5 pt-2 border-t border-zinc-100 dark:border-zinc-800">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Laser-level font kerning checks</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Stitch per inch (SPI) count validation</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Hardware plating & hallmark inspection</span>
            </li>
          </ul>
        </div>

        {/* Pillar 2 */}
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-6 space-y-3 shadow-xs hover:border-emerald-300 dark:hover:border-emerald-600/60 transition-all">
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 dark:bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
            <Lock className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-zinc-900 dark:text-white">
            2. Thrifty Safe Escrow Vault
          </h3>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
            When you purchase on Thrifty, the seller doesn't get your money immediately. Funds are securely locked in neutral escrow until you receive and approve the item.
          </p>
          <ul className="text-xs text-zinc-500 dark:text-zinc-400 space-y-1.5 pt-2 border-t border-zinc-100 dark:border-zinc-800">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Zero direct wire or sketchy cash transfers</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>48-Hour physical inspection window</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Full refund if item is not as certified</span>
            </li>
          </ul>
        </div>

        {/* Pillar 3 */}
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-6 space-y-3 shadow-xs hover:border-emerald-300 dark:hover:border-emerald-600/60 transition-all">
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 dark:bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
            <Award className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-zinc-900 dark:text-white">
            3. Digital Authenticity Certificate
          </h3>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Every passed item receives a cryptographic-style digital certificate with a unique code, condition grading, and permanent forensic inspection log.
          </p>
          <ul className="text-xs text-zinc-500 dark:text-zinc-400 space-y-1.5 pt-2 border-t border-zinc-100 dark:border-zinc-800">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Boosts seller conversion by 3.8x</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Transferable provenance if you re-sell</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Guaranteed secondary market valuation</span>
            </li>
          </ul>
        </div>
      </div>

      {/* Deep Dive: The 4-Point Inspection Process */}
      <div className="bg-zinc-900 dark:bg-zinc-900/90 text-white rounded-3xl p-8 sm:p-10 border border-zinc-800 space-y-8 shadow-xl">
        <div className="max-w-2xl">
          <span className="text-xs font-bold uppercase tracking-widest text-emerald-400">
            Inside the AI VeriCheck Engine
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold mt-1 text-white">
            How Our Computer Vision Catches What Humans Miss
          </h2>
          <p className="text-xs sm:text-sm text-zinc-400 mt-2 leading-relaxed">
            High-tier replicas often replicate outer shape well, but fail under macro-texture and typography scrutiny.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="bg-zinc-800/60 dark:bg-zinc-800/80 p-5 rounded-2xl border border-zinc-700/60 space-y-2">
            <span className="text-xs font-mono-code font-bold text-emerald-400">01 / STITCHING</span>
            <h4 className="text-sm font-bold text-white">Angle & Tension</h4>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Authentic luxury houses hand-saddle stitch with specific thread weights and slant angles that machines cannot replicate.
            </p>
          </div>

          <div className="bg-zinc-800/60 dark:bg-zinc-800/80 p-5 rounded-2xl border border-zinc-700/60 space-y-2">
            <span className="text-xs font-mono-code font-bold text-emerald-400">02 / HARDWARE</span>
            <h4 className="text-sm font-bold text-white">Chisel & Depth</h4>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Genuine zips (Lampo, Raccagni, YKK) and CC turnlocks feature pantograph bevels rather than cheap chemical etching.
            </p>
          </div>

          <div className="bg-zinc-800/60 dark:bg-zinc-800/80 p-5 rounded-2xl border border-zinc-700/60 space-y-2">
            <span className="text-xs font-mono-code font-bold text-emerald-400">03 / TYPOGRAPHY</span>
            <h4 className="text-sm font-bold text-white">Kerning & Serifs</h4>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Date stamps and inner heat stamps are matched pixel-by-pixel with official manufacturer type specimens for that vintage era.
            </p>
          </div>

          <div className="bg-zinc-800/60 dark:bg-zinc-800/80 p-5 rounded-2xl border border-zinc-700/60 space-y-2">
            <span className="text-xs font-mono-code font-bold text-emerald-400">04 / GRAIN PATINA</span>
            <h4 className="text-sm font-bold text-white">Natural Leather vs PU</h4>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Calculates organic grain variability and light reflectance to distinguish natural hides from synthetic polymer coats.
            </p>
          </div>
        </div>

        {/* CTA banner inside */}
        <div className="pt-6 border-t border-zinc-800 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-white">Have an item in your closet to verify?</p>
              <p className="text-xs text-zinc-400">Upload a photo to see your item's authenticity score in under 5 seconds.</p>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 shrink-0">
            <button
              onClick={onStartSell}
              className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-5 py-3 rounded-xl transition-colors shadow-md flex items-center gap-2 cursor-pointer"
            >
              <span>Scan My Item with AI</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenAgentNetwork}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-600 bg-zinc-800/60 px-3 py-2 text-xs font-semibold text-zinc-200 hover:border-emerald-500 hover:text-white transition-colors cursor-pointer"
            >
              <Network className="w-3.5 h-3.5 text-emerald-400" />
              Agent Network (Developer)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
