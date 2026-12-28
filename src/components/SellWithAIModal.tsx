import React, { useState } from 'react';
import { 
  X, 
  Upload, 
  Sparkles, 
  ShieldCheck, 
  CheckCircle2, 
  Camera, 
  RefreshCw, 
  DollarSign, 
  ArrowRight
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { AuthenticityReport, ProductItem, UserAccount } from '../types';
import { executeProtectedSiteAction } from '../services/siteActionsRuntime';
import {
  parsePositiveFiniteAmount,
  sanitizeBoundedText,
  sanitizeImageSrc,
} from '../utils/securityValidation';

const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);
const MAX_UPLOAD_BYTES = 2_500_000;

const formatVariantDetails = (details: Record<string, string>) =>
  Object.entries(details)
    .map(([key, value]) => `${key}: ${value}`)
    .join('\n');

const parseVariantDetails = (input: string): Record<string, string> =>
  Object.fromEntries(
    input
      .split('\n')
      .map((line) => {
        const separatorIndex = line.indexOf(':');
        if (separatorIndex < 1) return null;
        const key = line.slice(0, separatorIndex).trim();
        const value = line.slice(separatorIndex + 1).trim();
        return key && value ? [key, value] : null;
      })
      .filter((entry): entry is [string, string] => entry !== null)
      .slice(0, 8)
  );

interface SellWithAIModalProps {
  isOpen: boolean;
  onClose: () => void;
  onItemPublished: (newItem: ProductItem) => void;
  currentUser: UserAccount | null;
  onAccountUpdated: (user: UserAccount) => void;
}

const SAMPLE_PRESETS: Array<{
  name: string;
  brand: string;
  category: string;
  title: string;
  askingPrice: number;
  conditionClaimed: string;
  notes: string;
  targetAudience: string[];
  bestForTag: string;
  variantDetails: Record<string, string>;
  imageUrl: string;
}> = [
  {
    name: 'Illustrated First Edition',
    brand: 'Alder & Press',
    category: 'Vintage Books',
    title: 'The Glass Orchard: 1952 Illustrated First Edition',
    askingPrice: 145,
    conditionClaimed: 'Very Good',
    notes: 'Intact dust jacket with light shelf wear.',
    targetAudience: ['Book collectors', 'Readers', 'Gift shoppers'],
    bestForTag: 'Illustrated first editions',
    variantDetails: { Edition: 'First edition', Year: '1952', Format: 'Hardcover' },
    imageUrl: '/images/books-vintage.jpg'
  },
  {
    name: 'Tailored Wool Coat',
    brand: 'Maison Varenne',
    category: 'Designer Clothes',
    title: 'Maison Varenne Tailored Wool Coat',
    askingPrice: 620,
    conditionClaimed: 'Excellent',
    notes: 'Structured charcoal coat with clean lining and spare buttons.',
    targetAudience: ['Style seekers', 'Vintage fashion collectors', 'Gift shoppers'],
    bestForTag: 'Timeless cold-weather layers',
    variantDetails: { Size: 'EU 38', Color: 'Charcoal', Material: 'Wool blend' },
    imageUrl: '/images/coat-gray.jpg'
  },
  {
    name: 'Wind-Up Woodland Train',
    brand: 'TinCraft Workshop',
    category: 'Toys',
    title: 'TinCraft Workshop Wind-Up Woodland Train',
    askingPrice: 88,
    conditionClaimed: 'Good',
    notes: 'Working key with gentle age-related patina; collectible display piece.',
    targetAudience: ['Toy collectors', 'Gift shoppers', 'Families'],
    bestForTag: 'Retro display and collecting',
    variantDetails: { Type: 'Wind-up train', Material: 'Tin', Age: 'Collectible; display recommended' },
    imageUrl: '/images/toy-train.jpg'
  },
  {
    name: 'Everyday Court Shoes',
    brand: 'Veloce Kicks',
    category: 'Shoes',
    title: 'Veloce Kicks Everyday Court Shoes',
    askingPrice: 112,
    conditionClaimed: 'Near Mint',
    notes: 'Lightly worn with clean uppers, cushioned insoles, and spare laces.',
    targetAudience: ['Everyday wear', 'Shoe collectors', 'Gift shoppers'],
    bestForTag: 'Comfortable daily wear',
    variantDetails: { Size: 'US 9 / EU 42', Color: 'Soft rose', Fit: 'Unisex' },
    imageUrl: '/images/sneakers-casual.jpg'
  }
];

export const SellWithAIModal: React.FC<SellWithAIModalProps> = ({
  isOpen,
  onClose,
  onItemPublished,
  currentUser,
  onAccountUpdated,
}) => {
  // Form State
  const [selectedImage, setSelectedImage] = useState<string>(SAMPLE_PRESETS[0].imageUrl);
  const [title, setTitle] = useState(SAMPLE_PRESETS[0].title);
  const [brand, setBrand] = useState(SAMPLE_PRESETS[0].brand);
  const [category, setCategory] = useState(SAMPLE_PRESETS[0].category);
  const [targetAudienceInput, setTargetAudienceInput] = useState(
    SAMPLE_PRESETS[0].targetAudience.join(', ')
  );
  const [bestForTag, setBestForTag] = useState(SAMPLE_PRESETS[0].bestForTag);
  const [variantDetailsInput, setVariantDetailsInput] = useState(
    formatVariantDetails(SAMPLE_PRESETS[0].variantDetails)
  );
  const [askingPrice, setAskingPrice] = useState<number>(SAMPLE_PRESETS[0].askingPrice);
  const [conditionClaimed, setConditionClaimed] = useState(SAMPLE_PRESETS[0].conditionClaimed);
  const [sellerNotes, setSellerNotes] = useState(SAMPLE_PRESETS[0].notes);

  // AI Verification State
  const [isScanning, setIsScanning] = useState(false);
  const [scanStepMessage, setScanStepMessage] = useState('');
  const [aiReport, setAiReport] = useState<AuthenticityReport | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const [formNotice, setFormNotice] = useState<string | null>(null);

  if (!isOpen || !currentUser) return null;

  const handleSelectPreset = (preset: typeof SAMPLE_PRESETS[0]) => {
    setSelectedImage(preset.imageUrl);
    setTitle(preset.title);
    setBrand(preset.brand);
    setCategory(preset.category);
    setTargetAudienceInput(preset.targetAudience.join(', '));
    setBestForTag(preset.bestForTag);
    setVariantDetailsInput(formatVariantDetails(preset.variantDetails));
    setAskingPrice(preset.askingPrice);
    setConditionClaimed(preset.conditionClaimed);
    setSellerNotes(preset.notes);
    setAiReport(null);
    setFormNotice(null);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_UPLOAD_MIME_TYPES.has(file.type.toLowerCase())) {
      setFormNotice('Unsupported image format. Upload a PNG, JPEG, WEBP, or GIF image.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setFormNotice('Image file exceeds the 2.5 MB upload limit.');
      return;
    }
    setFormNotice(null);
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        setSelectedImage(sanitizeImageSrc(reader.result));
        setAiReport(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRunAiScan = async () => {
    const validTitle = sanitizeBoundedText(title, 140);
    const validBrand = sanitizeBoundedText(brand, 80);
    const validPrice = parsePositiveFiniteAmount(askingPrice, 500_000);
    if (!validTitle || !validBrand || validPrice === null) {
      setFormNotice('Provide a valid title, brand, and positive asking price before scanning.');
      return;
    }

    setFormNotice(null);
    setIsScanning(true);
    setScanStepMessage('Analyzing image optical clarity & stitch density...');

    const timer1 = setTimeout(() => {
      setScanStepMessage('Evaluating hardware hallmarks, stamps & font kerning...');
    }, 700);

    const timer2 = setTimeout(() => {
      setScanStepMessage('Cross-referencing counterfeit database & serial registries...');
    }, 1500);

    const timer3 = setTimeout(() => {
      setScanStepMessage('Calculating fair secondary market resale index...');
    }, 2200);

    try {
      const response = await fetch('/api/verify-item', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: sanitizeImageSrc(selectedImage),
          title: validTitle,
          brand: validBrand,
          category,
          askingPrice: validPrice,
          conditionClaimed: sanitizeBoundedText(conditionClaimed, 80, 'Good'),
          sellerNotes: sanitizeBoundedText(sellerNotes, 800, ''),
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.report) {
        setFormNotice(data?.error || `Verification scan failed (HTTP ${response.status}).`);
        return;
      }
      setAiReport(data.report);
    } catch (err) {
      console.error('Scan error:', err);
      setFormNotice('Could not complete verification scan right now.');
    } finally {
      clearTimeout(timer1);
      clearTimeout(timer2);
      clearTimeout(timer3);
      setIsScanning(false);
    }
  };

  const handlePublish = async () => {
    if (currentUser?.status === 'BANNED') {
      setFormNotice(currentUser.banReason || 'Your account is banned and cannot publish listings.');
      return;
    }
    if (!aiReport) return;
    const validPrice = parsePositiveFiniteAmount(askingPrice, 500_000);
    const validBrand = sanitizeBoundedText(brand, 80);
    if (!validPrice || !validBrand) {
      setFormNotice('Provide a valid brand and positive asking price before publishing.');
      return;
    }
    setFormNotice(null);
    setIsPublishing(true);

    try {
      const listingTitle = sanitizeBoundedText(
        aiReport.optimizedListingTitle || title || `${validBrand} Item`,
        140,
        `${validBrand} Item`
      );
      const outcome = await executeProtectedSiteAction('publish_verified_listing', {
        summary: `Publish AI-verified listing "${listingTitle}" to the live marketplace at $${validPrice.toLocaleString()}.`,
        targetLabel: listingTitle,
        amountUsd: validPrice,
        initiatedBy: 'user_ui',
        payload: {
          title: listingTitle,
          brand: validBrand,
          category,
          targetAudience: targetAudienceInput
            .split(',')
            .map((audience) => audience.trim())
            .filter(Boolean)
            .slice(0, 8),
          bestForTag: bestForTag.trim(),
          variantDetails: parseVariantDetails(variantDetailsInput),
          price: validPrice,
          originalRetailPrice: Math.round(validPrice * 1.6),
          condition: sanitizeBoundedText(aiReport.conditionGrade || conditionClaimed, 80, 'Good'),
          description: sanitizeBoundedText(aiReport.optimizedDescription || sellerNotes, 800, 'Verified listing.'),
          images: [sanitizeImageSrc(selectedImage)],
          authenticity: aiReport,
        },
      });

      if (outcome.status === 'SUCCEEDED' && outcome.data?.item) {
        confetti({
          particleCount: 80,
          spread: 60,
          origin: { y: 0.6 },
        });
        onItemPublished(outcome.data.item);
        onClose();
      } else {
        if (outcome.data?.user) {
          onAccountUpdated(outcome.data.user as UserAccount);
        }
        setFormNotice(outcome.message);
      }
    } catch (err) {
      console.error('Publish error:', err);
      setFormNotice('Failed to publish verified listing.');
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-zinc-950/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div 
        className="bg-white dark:bg-zinc-900 rounded-2xl max-w-4xl w-full max-h-[92dvh] overflow-y-auto shadow-2xl border border-zinc-200 dark:border-zinc-800 relative text-zinc-900 dark:text-zinc-100 transition-colors"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-20 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center text-white shadow-sm">
              <Sparkles className="w-5 h-5 text-emerald-100" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                Sell with AI VeriCheck™
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  Forensic Authenticity
                </span>
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Upload your item photo. AI certifies authenticity, grades condition, and generates high-trust listings.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {currentUser.status === 'BANNED' && (
            <p role="status" className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-900 dark:text-red-200">
              Your seller account is banned. {currentUser.banReason || 'You cannot publish listings.'}
            </p>
          )}

          {/* Preset Sample Quick Selector */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-2">
              Instant Test Samples (Or upload your own below):
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {SAMPLE_PRESETS.map((preset, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSelectPreset(preset)}
                  className={`text-left p-2 rounded-xl border text-xs transition-all flex items-center gap-2 cursor-pointer ${
                    title === preset.title
                      ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/60 text-emerald-950 dark:text-emerald-200 ring-1 ring-emerald-500'
                      : 'border-zinc-200 dark:border-zinc-750 hover:border-zinc-300 dark:hover:border-zinc-650 bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  <img
                    src={preset.imageUrl}
                    alt={preset.name}
                    className="w-10 h-10 rounded-lg object-cover shrink-0"
                  />
                  <div className="truncate">
                    <p className="font-bold truncate text-[11px]">{preset.brand}</p>
                    <p className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">{preset.name.split('(')[0]}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Main Grid: Upload & Photo Preview + Item Details */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            {/* Left Column: Image & AI Scanner HUD */}
            <div className="md:col-span-5 space-y-4">
              <div className="relative rounded-2xl overflow-hidden border-2 border-zinc-200 dark:border-zinc-750 bg-zinc-950 aspect-4/3 sm:aspect-square flex items-center justify-center group shadow-inner">
                {selectedImage ? (
                  <img
                    src={sanitizeImageSrc(selectedImage)}
                    alt="Item inspection target"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-102"
                  />
                ) : (
                  <div className="text-center p-6 text-zinc-400">
                    <Camera className="w-12 h-12 mx-auto mb-2 text-zinc-600" />
                    <p className="text-xs">No photo uploaded yet</p>
                  </div>
                )}

                {/* AI Laser Scan Overlay when scanning */}
                {isScanning && (
                  <div className="absolute inset-0 bg-emerald-950/40 backdrop-blur-xs flex flex-col items-center justify-center p-4">
                    <div className="absolute w-full h-1 bg-linear-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_15px_#34d399] animate-scanline" />
                    <div className="bg-zinc-900/90 border border-emerald-500/50 rounded-xl p-4 text-center text-white max-w-xs shadow-xl">
                      <RefreshCw className="w-6 h-6 mx-auto mb-2 text-emerald-400 animate-spin" />
                      <p className="text-xs font-bold text-emerald-300 uppercase tracking-widest">
                        AI VeriCheck In Progress
                      </p>
                      <p className="text-[11px] text-zinc-300 mt-1.5 animate-pulse">
                        {scanStepMessage}
                      </p>
                    </div>
                  </div>
                )}

                {/* Verified Badge Overlay if report is authentic */}
                {!isScanning && aiReport && (
                  <div className="absolute bottom-3 left-3 right-3 bg-zinc-950/90 backdrop-blur-md border border-zinc-700 rounded-xl p-2.5 text-white flex items-center justify-between shadow-lg">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-full bg-emerald-500/20 border border-emerald-400 flex items-center justify-center text-emerald-400">
                        <ShieldCheck className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-bold">
                          {aiReport.authenticityStatus === 'AUTHENTIC' ? '100% Verified Authentic' : aiReport.authenticityStatus}
                        </p>
                        <p className="text-[10px] text-emerald-400 font-mono-code">
                          Score: {aiReport.authenticityScore}% • {aiReport.conditionGrade}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Upload Input Button */}
              <div>
                <label className="flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 hover:border-emerald-500 dark:hover:border-emerald-500 bg-zinc-50 dark:bg-zinc-800 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30 cursor-pointer text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:text-emerald-800 dark:hover:text-emerald-300 transition-all">
                  <Upload className="w-4 h-4" />
                  <span>Upload High-Res Photo (Front / Serial / Tag)</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
                <p className="text-[10px] text-zinc-400 dark:text-zinc-500 text-center mt-1">
                  Tip: Clear close-ups of labels, stitching, and hardware produce higher authenticity confidence.
                </p>
              </div>
            </div>

            {/* Right Column: Listing Details & Trigger */}
            <div className="md:col-span-7 space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                  Item Title
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Alder & Press Illustrated First Edition"
                  className="w-full text-xs font-semibold px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Brand
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder="Alder & Press, Maison Varenne, TinCraft Workshop, Veloce Kicks"
                    className="w-full text-xs px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full text-xs px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                  >
                    <option value="Designer Bags">Designer Bags</option>
                    <option value="Sneakers">Sneakers</option>
                    <option value="Vintage Streetwear">Vintage Streetwear</option>
                    <option value="Watches & Jewelry">Watches & Jewelry</option>
                    <option value="Collectibles & Cameras">Collectibles & Cameras</option>
                    <option value="Electronics & Audio">Electronics & Audio</option>
                    <option value="Vintage Books">Vintage Books</option>
                    <option value="Designer Clothes">Designer Clothes</option>
                    <option value="Toys">Toys</option>
                    <option value="Shoes">Shoes</option>
                  </select>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Who is this for? <span className="font-normal text-zinc-500 dark:text-zinc-400">(optional, comma-separated)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={400}
                    value={targetAudienceInput}
                    onChange={(e) => setTargetAudienceInput(e.target.value)}
                    placeholder="Readers, collectors, gift shoppers"
                    className="w-full text-xs px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                      Best for tag <span className="font-normal text-zinc-500 dark:text-zinc-400">(optional)</span>
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={bestForTag}
                      onChange={(e) => setBestForTag(e.target.value)}
                      placeholder="Illustrated first editions"
                      className="w-full text-xs px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                      Variant details <span className="font-normal text-zinc-500 dark:text-zinc-400">(optional, one Key: Value per line)</span>
                    </label>
                    <textarea
                      rows={2}
                      maxLength={1000}
                      value={variantDetailsInput}
                      onChange={(e) => setVariantDetailsInput(e.target.value)}
                      placeholder={'Edition: First edition\nFormat: Hardcover'}
                      className="w-full text-xs px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Your Asking Price ($ USD)
                  </label>
                  <div className="relative">
                    <DollarSign className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="number"
                      min={1}
                      max={500000}
                      value={askingPrice}
                      onChange={(e) => setAskingPrice(Number(e.target.value))}
                      className="w-full text-xs font-bold pl-7 pr-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Condition Claimed
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={conditionClaimed}
                    onChange={(e) => setConditionClaimed(e.target.value)}
                    placeholder="e.g. Near Mint, Excellent 8.5/10"
                    className="w-full text-xs px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                  Provenance & Seller Notes
                </label>
                <textarea
                  rows={2}
                  maxLength={800}
                  value={sellerNotes}
                  onChange={(e) => setSellerNotes(e.target.value)}
                  placeholder="Detail any flaws, original packaging, serial tags, or purchase provenance..."
                  className="w-full text-xs px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {formNotice && (
                <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                  {formNotice}
                </div>
              )}

              {/* Action Button: Run Scan */}
              <div className="pt-2">
                <button
                  type="button"
                  disabled={isScanning}
                  onClick={handleRunAiScan}
                  className="w-full flex items-center justify-center gap-2 bg-zinc-900 dark:bg-emerald-600 hover:bg-zinc-800 dark:hover:bg-emerald-700 text-white py-3 rounded-xl font-bold text-xs shadow-md transition-all cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-4 h-4 text-emerald-400 dark:text-white" />
                  <span>{aiReport ? 'Re-Run AI Authenticity & Valuation Scan' : 'Run AI Authenticity & Valuation Scan'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* AI Inspection Results Card */}
          {aiReport && (
            <div className="border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/40 dark:bg-emerald-950/30 rounded-2xl p-5 space-y-4 animate-in fade-in duration-300">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-emerald-200/80 dark:border-emerald-800/60 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-extrabold text-lg shadow-sm">
                    {aiReport.authenticityScore}%
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-extrabold text-zinc-900 dark:text-white">
                        Verdict: {aiReport.authenticityStatus}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-200 dark:bg-emerald-900 text-emerald-900 dark:text-emerald-200 uppercase">
                        AI Certified
                      </span>
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">
                      Identified: <span className="font-semibold text-zinc-800 dark:text-zinc-200">{aiReport.identifiedModel}</span>
                    </p>
                  </div>
                </div>

                <div className="bg-white dark:bg-zinc-900 px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 text-right">
                  <span className="text-[10px] uppercase font-bold text-zinc-400 dark:text-zinc-500 block">
                    Certificate Code
                  </span>
                  <span className="text-xs font-mono-code font-bold text-emerald-700 dark:text-emerald-400">
                    {aiReport.certificateNumber}
                  </span>
                </div>
              </div>

              {/* 4 Inspection Points */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {aiReport.inspectionChecks.map((check, i) => (
                  <div key={i} className="bg-white dark:bg-zinc-900 p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-750 text-xs">
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        {check.aspect}
                      </span>
                      <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">
                        {check.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-snug">{check.notes}</p>
                  </div>
                ))}
              </div>

              {/* AI Valuation Recommendation */}
              {aiReport.marketValuation && (
                <div className="bg-zinc-900 dark:bg-zinc-850 text-white p-3.5 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs border border-zinc-800 dark:border-zinc-700">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                      AI Market Resale Guidance
                    </span>
                    <p className="text-sm font-bold mt-0.5">
                      Estimated Range: ${aiReport.marketValuation.min} - ${aiReport.marketValuation.max}
                    </p>
                    <p className="text-[11px] text-zinc-400 mt-0.5">{aiReport.marketValuation.reasoning}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAskingPrice(aiReport.marketValuation.recommendedPrice)}
                    className="shrink-0 bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                  >
                    Set to Recommended (${aiReport.marketValuation.recommendedPrice})
                  </button>
                </div>
              )}

              {/* Publish Action */}
              <div className="pt-2 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Item will feature the <strong>Verified Authentic Digital Seal</strong> & Escrow Guarantee.</span>
                </div>

                <button
                  type="button"
                  disabled={isPublishing || currentUser.status === 'BANNED'}
                  onClick={handlePublish}
                  className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white px-6 py-2.5 rounded-xl font-bold text-xs shadow-md flex items-center gap-2 transition-all cursor-pointer"
                >
                  <span>{isPublishing ? 'Publishing...' : 'Publish to Thrifty Marketplace'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
