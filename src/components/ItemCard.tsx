import React from 'react';
import { ShieldCheck, Heart, ArrowUpRight, Lock } from 'lucide-react';
import { ProductItem } from '../types';
import { sanitizeImageSrc } from '../utils/securityValidation';

interface ItemCardProps {
  item: ProductItem;
  onSelect: (item: ProductItem) => void;
  onOpenCertificate: (item: ProductItem) => void;
  onQuickBuy: (item: ProductItem) => void;
}

export const ItemCard: React.FC<ItemCardProps> = ({
  item,
  onSelect,
  onOpenCertificate,
}) => {
  const discountPercent = Math.round(
    ((item.originalRetailPrice - item.price) / item.originalRetailPrice) * 100
  );

  return (
    <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden hover:shadow-xl hover:border-zinc-300 dark:hover:border-zinc-700 transition-all duration-300 flex flex-col group">
      {/* Image & Badges Container */}
      <div 
        className="relative aspect-4/3 sm:aspect-square overflow-hidden bg-zinc-100 dark:bg-zinc-800 cursor-pointer"
        onClick={() => onSelect(item)}
      >
        <img
          src={sanitizeImageSrc(item.images[0])}
          alt={item.title}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
        />

        {/* Condition Badge */}
        <div className="absolute top-3 left-3 flex flex-col gap-1.5 items-start">
          <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-white/95 dark:bg-zinc-900/95 backdrop-blur-xs text-zinc-900 dark:text-zinc-100 shadow-xs border border-zinc-200/80 dark:border-zinc-700">
            {item.condition}
          </span>
          {discountPercent > 0 && (
            <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-emerald-600 text-white shadow-xs">
              Save {discountPercent}%
            </span>
          )}
        </div>

        {/* Status Badge (if in escrow or sold) */}
        {item.status !== 'AVAILABLE' && (
          <div className="absolute inset-0 bg-zinc-950/70 backdrop-blur-xs flex items-center justify-center p-4">
            <span className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 font-extrabold text-xs px-3 py-1 rounded-full uppercase tracking-wider shadow-lg flex items-center gap-1.5 border border-zinc-200 dark:border-zinc-700">
              <Lock className="w-3.5 h-3.5 text-emerald-500" />
              {item.status === 'IN_ESCROW' ? 'Under Buyer Escrow' : 'Sold'}
            </span>
          </div>
        )}

        {/* AI Authenticity Pill Trigger */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenCertificate(item);
          }}
          className="absolute bottom-3 left-3 bg-zinc-950/90 dark:bg-zinc-900/95 hover:bg-zinc-900 text-white text-[11px] font-semibold px-2.5 py-1 rounded-full backdrop-blur-md border border-emerald-500/40 flex items-center gap-1.5 shadow-md transition-all hover:scale-102 cursor-pointer"
        >
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span>AI {item.authenticity.authenticityScore}% Authentic</span>
        </button>

        {/* Likes Count */}
        <div className="absolute top-3 right-3 p-1.5 rounded-full bg-white/90 dark:bg-zinc-900/90 backdrop-blur-xs text-zinc-600 dark:text-zinc-300 hover:text-red-500 transition-colors shadow-xs">
          <Heart className="w-3.5 h-3.5" />
        </div>
      </div>

      {/* Card Body */}
      <div className="p-4 flex-1 flex flex-col justify-between">
        <div>
          {/* Brand & Category */}
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 mb-1">
            <span className="font-bold text-zinc-800 dark:text-zinc-200 uppercase tracking-wide text-[11px]">
              {item.brand}
            </span>
            <span className="text-[11px] text-zinc-400 dark:text-zinc-500">{item.category}</span>
          </div>

          {/* Title */}
          <h3 
            onClick={() => onSelect(item)}
            className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-2 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer transition-colors mb-2 leading-snug"
          >
            {item.title}
          </h3>
          {(item.bestForTag || item.targetAudience?.length || item.variantDetails) && (
            <div className="space-y-1.5 mb-3">
              {item.bestForTag && (
                <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                  Best for: {item.bestForTag}
                </p>
              )}
              {item.targetAudience && item.targetAudience.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {item.targetAudience.map((audience) => (
                    <span
                      key={audience}
                      className="px-1.5 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-[10px] text-zinc-600 dark:text-zinc-300"
                    >
                      {audience}
                    </span>
                  ))}
                </div>
              )}
              {item.variantDetails && Object.keys(item.variantDetails).length > 0 && (
                <p className="text-[10px] text-zinc-500 dark:text-zinc-400 line-clamp-1">
                  {Object.entries(item.variantDetails)
                    .map(([label, value]) => `${label}: ${value}`)
                    .join(' · ')}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Pricing & Escrow Protection */}
        <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800">
          <div className="flex items-baseline justify-between mb-2">
            <div>
              <span className="text-lg font-extrabold text-zinc-900 dark:text-white font-mono-code">
                ${item.price.toLocaleString()}
              </span>
              {item.originalRetailPrice > item.price && (
                <span className="ml-1.5 text-xs text-zinc-400 dark:text-zinc-500 line-through">
                  ${item.originalRetailPrice.toLocaleString()}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md border border-emerald-200/50 dark:border-emerald-800/50">
              <ShieldCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              <span>Escrow Safe</span>
            </div>
          </div>

          {/* Seller line & Action */}
          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
              <img
                src={sanitizeImageSrc(item.seller.avatar)}
                alt={item.seller.name}
                referrerPolicy="no-referrer"
                className="w-4 h-4 rounded-full object-cover"
              />
              <span className="truncate max-w-[100px] text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
                {item.seller.name}
              </span>
              <span
                className={`text-[10px] font-semibold ${
                  item.sellerAccountStatus === 'BANNED'
                    ? 'text-red-600 dark:text-red-400'
                    : item.sellerAccountStatus === 'FLAGGED'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {item.sellerAccountStatus
                  ? item.sellerAccountStatus === 'ACTIVE'
                    ? 'Active seller'
                    : item.sellerAccountStatus === 'FLAGGED'
                      ? 'Flagged seller'
                      : 'Banned seller'
                  : 'Demo seller'}
              </span>
            </div>

            <button
              onClick={() => onSelect(item)}
              className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 flex items-center gap-0.5 hover:underline cursor-pointer"
            >
              Inspect
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
