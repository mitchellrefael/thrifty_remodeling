import React, { useState } from 'react';
import { 
  X, 
  Lock, 
  ShieldCheck, 
  CreditCard, 
  CheckCircle2, 
  Clock, 
  RotateCcw
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { ProductItem, OrderItem } from '../types';
import { executeProtectedSiteAction } from '../services/siteActionsRuntime';
import { sanitizeBoundedText, sanitizeImageSrc } from '../utils/securityValidation';

interface CheckoutModalProps {
  item: ProductItem | null;
  isOpen: boolean;
  onClose: () => void;
  onOrderCompleted: (newOrder: OrderItem) => void;
  userWalletBalance: number;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  item,
  isOpen,
  onClose,
  onOrderCompleted,
  userWalletBalance,
}) => {
  const [courierSpeed, setCourierSpeed] = useState<'STANDARD' | 'EXPRESS'>('STANDARD');
  const [buyerName, setBuyerName] = useState('Alex Vance');
  const [shippingAddress, setShippingAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CARD' | 'APPLE_PAY' | 'WALLET'>('CARD');
  const [cardNumber, setCardNumber] = useState('•••• •••• •••• 4242');
  const [isProcessing, setIsProcessing] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  if (!isOpen || !item) return null;

  const shippingFee = courierSpeed === 'EXPRESS' ? 24 : 12;
  const escrowFee = 0; // Thrifty $0 buyer protection guarantee
  const totalAmount = item.price + shippingFee + escrowFee;

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanBuyerName = sanitizeBoundedText(buyerName, 120);
    const cleanAddress = sanitizeBoundedText(shippingAddress, 240);
    if (!cleanBuyerName || cleanAddress.length < 5) {
      setActionNotice('Please provide a valid recipient name and street address (min 5 characters).');
      return;
    }
    setIsProcessing(true);
    setActionNotice(null);

    try {
      const outcome = await executeProtectedSiteAction('lock_escrow_balance', {
        summary: `Authorize Escrow Deposit & lock $${totalAmount.toLocaleString()} for "${item.title}" (${paymentMethod}).`,
        targetLabel: item.title,
        amountUsd: totalAmount,
        currentBalanceUsd: userWalletBalance,
        endpointOverride: '/api/orders/checkout',
        initiatedBy: 'user_ui',
        payload: {
          productId: item.id,
          buyerName: cleanBuyerName,
          shippingAddress: cleanAddress,
          paymentMethod,
          courierSpeed,
        },
      });

      if (outcome.status === 'SUCCEEDED' && outcome.data?.order) {
        confetti({
          particleCount: 100,
          spread: 70,
          origin: { y: 0.6 },
        });
        onOrderCompleted(outcome.data.order);
        onClose();
      } else {
        setActionNotice(outcome.message);
      }
    } catch (err) {
      console.error('Checkout error:', err);
      setActionNotice('Unexpected error during escrow checkout.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-zinc-950/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div 
        className="bg-white dark:bg-zinc-900 rounded-2xl max-w-2xl w-full max-h-[94vh] overflow-y-auto shadow-2xl border border-zinc-200 dark:border-zinc-800 relative text-zinc-900 dark:text-zinc-100 transition-colors"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-xs">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-zinc-900 dark:text-white">
                Thrifty Safe Escrow Checkout
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Payment is held in neutral escrow until you inspect and approve the item.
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

        <form onSubmit={handleCheckout} className="p-6 space-y-6">
          {/* Item Mini Card */}
          <div className="flex items-center gap-3 p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700">
            <img
              src={sanitizeImageSrc(item.images[0])}
              alt={item.title}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-lg object-cover shrink-0 border border-zinc-200 dark:border-zinc-700"
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 mb-0.5">
                <span className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">
                  {item.brand}
                </span>
                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  AI Verified ({item.authenticity.authenticityScore}%)
                </span>
              </div>
              <p className="text-xs font-bold text-zinc-900 dark:text-white truncate">{item.title}</p>
              <p className="text-xs font-mono-code font-bold text-zinc-900 dark:text-emerald-400 mt-0.5">
                ${item.price.toLocaleString()}
              </p>
            </div>
          </div>

          {/* Shipping Address */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-zinc-800 dark:text-zinc-200 uppercase tracking-wider">
              1. Delivery Address (Tracked & Insured)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block mb-1">Recipient Name</span>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  className="w-full text-xs font-semibold px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block mb-1">Street Address, City, State, Zip</span>
                <input
                  type="text"
                  required
                  maxLength={240}
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  className="w-full text-xs font-semibold px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>
          </div>

          {/* Courier Selection */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-zinc-800 dark:text-zinc-200 uppercase tracking-wider">
              2. Shipping Speed & Authentication Handling
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label 
                className={`p-3 rounded-xl border cursor-pointer flex items-start gap-3 transition-all ${
                  courierSpeed === 'STANDARD'
                    ? 'border-emerald-600 bg-emerald-50/50 dark:bg-emerald-950/40 ring-1 ring-emerald-500'
                    : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600 bg-white dark:bg-zinc-850'
                }`}
              >
                <input
                  type="radio"
                  name="speed"
                  checked={courierSpeed === 'STANDARD'}
                  onChange={() => setCourierSpeed('STANDARD')}
                  className="mt-0.5 text-emerald-600 cursor-pointer"
                />
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-zinc-900 dark:text-white">Standard Insured Courier</span>
                    <span className="text-xs font-bold text-zinc-900 dark:text-white">$12</span>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">3-5 business days with live GPS tracking.</p>
                </div>
              </label>

              <label 
                className={`p-3 rounded-xl border cursor-pointer flex items-start gap-3 transition-all ${
                  courierSpeed === 'EXPRESS'
                    ? 'border-emerald-600 bg-emerald-50/50 dark:bg-emerald-950/40 ring-1 ring-emerald-500'
                    : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600 bg-white dark:bg-zinc-850'
                }`}
              >
                <input
                  type="radio"
                  name="speed"
                  checked={courierSpeed === 'EXPRESS'}
                  onChange={() => setCourierSpeed('EXPRESS')}
                  className="mt-0.5 text-emerald-600 cursor-pointer"
                />
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-zinc-900 dark:text-white">Priority Express Dispatch</span>
                    <span className="text-xs font-bold text-zinc-900 dark:text-white">$24</span>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">1-2 business days with signature confirmation.</p>
                </div>
              </label>
            </div>
          </div>

          {/* Payment Method */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-zinc-800 dark:text-zinc-200 uppercase tracking-wider">
              3. Payment Method (Held in Neutral Escrow)
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setPaymentMethod('CARD')}
                className={`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                  paymentMethod === 'CARD'
                    ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-300 ring-1 ring-emerald-500'
                    : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600 text-zinc-700 dark:text-zinc-300 bg-white dark:bg-zinc-850'
                }`}
              >
                <CreditCard className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Credit Card</span>
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod('APPLE_PAY')}
                className={`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                  paymentMethod === 'APPLE_PAY'
                    ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-300 ring-1 ring-emerald-500'
                    : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600 text-zinc-700 dark:text-zinc-300 bg-white dark:bg-zinc-850'
                }`}
              >
                <span className="font-extrabold text-sm"> Pay</span>
                <span>Digital Wallet</span>
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod('WALLET')}
                className={`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                  paymentMethod === 'WALLET'
                    ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-300 ring-1 ring-emerald-500'
                    : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600 text-zinc-700 dark:text-zinc-300 bg-white dark:bg-zinc-850'
                }`}
              >
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Thrifty Wallet</span>
              </button>
            </div>

            {paymentMethod === 'CARD' && (
              <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-xl border border-zinc-200 dark:border-zinc-700 mt-2 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-600 dark:text-zinc-400">Simulated Test Card</span>
                  <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-bold">Safe Sandbox Mode</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={cardNumber}
                    onChange={(e) => setCardNumber(e.target.value)}
                    className="flex-1 text-xs font-mono-code px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                  />
                  <input
                    type="text"
                    defaultValue="12/28"
                    className="w-16 text-xs font-mono-code px-2 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-center"
                  />
                  <input
                    type="text"
                    defaultValue="888"
                    className="w-14 text-xs font-mono-code px-2 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-center"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Escrow Trust Breakdown */}
          <div className="bg-emerald-950 text-emerald-50 rounded-xl p-4 text-xs space-y-2 border border-emerald-900/60">
            <div className="flex items-center gap-2 text-emerald-400 font-bold">
              <ShieldCheck className="w-4 h-4" />
              <span>How Your Money is Protected:</span>
            </div>
            <ul className="space-y-1.5 text-[11px] text-zinc-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0" />
                <span><strong>No direct seller payout:</strong> Payment is vaulted in a licensed Escrow depository.</span>
              </li>
              <li className="flex items-start gap-2">
                <Clock className="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0" />
                <span><strong>48-Hour Inspection Window:</strong> After courier marks delivered, you have 48 hours to inspect stitching, hardware, and authenticity.</span>
              </li>
              <li className="flex items-start gap-2">
                <RotateCcw className="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0" />
                <span><strong>100% Instant Refund:</strong> If item doesn't match the AI Certificate or condition, funds return to you immediately.</span>
              </li>
            </ul>
          </div>

          {/* Price Breakdown */}
          <div className="border-t border-zinc-200 dark:border-zinc-800 pt-3 space-y-1.5 text-xs">
            <div className="flex items-center justify-between text-zinc-600 dark:text-zinc-400">
              <span>Item Subtotal</span>
              <span className="font-mono-code font-bold">${item.price.toLocaleString()}</span>
            </div>
            <div className="flex items-center justify-between text-zinc-600 dark:text-zinc-400">
              <span>Insured Shipping</span>
              <span className="font-mono-code">${shippingFee}</span>
            </div>
            <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400 font-bold">
              <span className="flex items-center gap-1">
                Thrifty Buyer Escrow Protection
              </span>
              <span>FREE ($0.00)</span>
            </div>
            <div className="flex items-center justify-between text-sm font-extrabold text-zinc-900 dark:text-white pt-2 border-t border-zinc-100 dark:border-zinc-800">
              <span>Total Escrow Deposit</span>
              <span className="text-base font-mono-code text-zinc-900 dark:text-emerald-400">${totalAmount.toLocaleString()}</span>
            </div>
          </div>

          {actionNotice && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
              {actionNotice}
            </div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isProcessing}
            className="w-full bg-emerald-600 hover:bg-emerald-700 active:scale-98 disabled:opacity-50 text-white py-3.5 rounded-xl font-bold text-sm shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <Lock className="w-4 h-4 text-emerald-200" />
            <span>
              {isProcessing
                ? 'Awaiting Approval & Locking Escrow...'
                : `Authorize Escrow Deposit ($${totalAmount.toLocaleString()})`}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
};
