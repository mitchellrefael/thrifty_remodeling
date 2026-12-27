import React, { useState } from 'react';
import { 
  Package, 
  ShieldCheck, 
  CheckCircle2, 
  Clock, 
  Truck, 
  DollarSign, 
  Check,
  Lock,
  FileCheck2,
  Fingerprint,
  RefreshCw,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { OrderItem } from '../types';

interface OrdersViewProps {
  orders: OrderItem[];
  onReleaseFunds: (orderId: string) => Promise<boolean> | void;
  onLockEscrowBalance: (amount: number, reason: string) => Promise<void>;
  onExplore: () => void;
  userWalletBalance: number;
}

interface ReceiptVerificationResult {
  valid: boolean;
  algorithm?: string;
  actualHash?: string;
  verifiedAt?: string;
  error?: string;
}

export const OrdersView: React.FC<OrdersViewProps> = ({
  orders,
  onReleaseFunds,
  onLockEscrowBalance,
  onExplore,
  userWalletBalance,
}) => {
  const [activeTab, setActiveTab] = useState<'PURCHASES' | 'SELLER_ESCROW'>('PURCHASES');
  const [releasingId, setReleasingId] = useState<string | null>(null);
  const [verifyingReceiptId, setVerifyingReceiptId] = useState<string | null>(null);
  const [verifiedReceipts, setVerifiedReceipts] = useState<
    Record<string, ReceiptVerificationResult>
  >({});

  const handleConfirmAndRelease = async (orderId: string) => {
    setReleasingId(orderId);
    try {
      const released = await onReleaseFunds(orderId);
      if (released) {
        confetti({
          particleCount: 80,
          spread: 60,
          origin: { y: 0.6 },
        });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setReleasingId(null);
    }
  };

  const handleVerifyReceipt = async (receiptId: string) => {
    setVerifyingReceiptId(receiptId);
    try {
      const res = await fetch(`/api/escrow/receipts/${encodeURIComponent(receiptId)}/verify`);
      const data = await res.json();
      if (!res.ok) {
        setVerifiedReceipts((prev) => ({
          ...prev,
          [receiptId]: {
            valid: false,
            error: data?.error || `HTTP ${res.status}`,
          },
        }));
      } else {
        setVerifiedReceipts((prev) => ({
          ...prev,
          [receiptId]: {
            valid: Boolean(data.valid),
            algorithm: data.algorithm,
            actualHash: data.actualHash,
            verifiedAt: data.verifiedAt,
          },
        }));
      }
    } catch (err: any) {
      setVerifiedReceipts((prev) => ({
        ...prev,
        [receiptId]: {
          valid: false,
          error: err?.message || 'Verification request failed',
        },
      }));
    } finally {
      setVerifyingReceiptId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Page Title & Balance Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 pb-6">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800">
              Escrow Protection Center
            </span>
          </div>
          <h1 className="text-2xl font-extrabold text-zinc-900 dark:text-white">
            My Transactions &amp; Escrow Orders
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Track your purchases, verify auditable SHA-256 escrow receipts, and release funds securely.
          </p>
        </div>

        {/* Escrow Balance Vault & Protected Lock Action */}
        <div className="bg-zinc-950 dark:bg-zinc-900 text-white rounded-2xl p-4 shadow-md flex items-center gap-4 shrink-0 border border-zinc-800 dark:border-zinc-750">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-zinc-400 block tracking-wider">
              Protected Escrow Vault
            </span>
            <span className="text-lg font-bold font-mono-code text-white">
              ${userWalletBalance.toLocaleString()} USD
            </span>
          </div>
          {userWalletBalance > 0 && (
            <button
              type="button"
              onClick={() =>
                onLockEscrowBalance(
                  userWalletBalance,
                  `Reserve Vault Lock ($${userWalletBalance.toLocaleString()})`
                )
              }
              className="ml-2 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Lock Balance</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-zinc-200 dark:border-zinc-800 pb-2">
        <button
          onClick={() => setActiveTab('PURCHASES')}
          className={`px-4 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-2 cursor-pointer ${
            activeTab === 'PURCHASES'
              ? 'bg-zinc-900 dark:bg-emerald-600 text-white shadow-xs'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          <Package className="w-4 h-4" />
          <span>Purchases in Escrow ({orders.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('SELLER_ESCROW')}
          className={`px-4 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-2 cursor-pointer ${
            activeTab === 'SELLER_ESCROW'
              ? 'bg-zinc-900 dark:bg-emerald-600 text-white shadow-xs'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          <DollarSign className="w-4 h-4" />
          <span>Seller Payouts &amp; Escrow Ledger</span>
        </button>
      </div>

      {/* Purchases Tab Content */}
      {activeTab === 'PURCHASES' && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className="text-center py-16 bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-6 space-y-3">
              <Package className="w-12 h-12 text-zinc-300 dark:text-zinc-600 mx-auto" />
              <h3 className="text-base font-bold text-zinc-800 dark:text-zinc-200">No Orders in Escrow Yet</h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-sm mx-auto">
                Explore the marketplace to discover quality pre-loved luxury, sneakers, streetwear, and collectibles verified by AI.
              </p>
              <button
                onClick={onExplore}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2 rounded-xl transition-colors mt-2 cursor-pointer"
              >
                Browse Marketplace
              </button>
            </div>
          ) : (
            orders.map((order) => {
              const isInspectionActive = order.status === 'IN_INSPECTION_WINDOW';
              const isCompleted = order.status === 'COMPLETED';
              const receipt = order.escrowReceipt;
              const receiptVerification = receipt
                ? verifiedReceipts[receipt.receiptId]
                : undefined;

              return (
                <div
                  key={order.id}
                  className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden shadow-xs hover:border-zinc-300 dark:hover:border-zinc-700 transition-all p-5 space-y-4"
                >
                  {/* Order Top Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 dark:border-zinc-800 pb-3 text-xs">
                    <div className="flex items-center gap-3">
                      <span className="font-mono-code font-bold text-zinc-900 dark:text-white bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 rounded">
                        {order.id}
                      </span>
                      <span className="text-zinc-400 dark:text-zinc-600">•</span>
                      <span className="text-zinc-500 dark:text-zinc-400">
                        Placed: {new Date(order.purchasedAt).toLocaleDateString()}
                      </span>
                    </div>

                    {/* Escrow Status Badge */}
                    <div className="flex items-center gap-2">
                      {isCompleted ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          Authenticity Confirmed • Funds Released to Seller
                        </span>
                      ) : isInspectionActive ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                          <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                          Delivered • 48h Inspection Window Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-900 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          Escrow Active • Shipped by Courier
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Order Details Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                    {/* Item Thumbnail & Title */}
                    <div className="md:col-span-6 flex items-center gap-3">
                      <img
                        src={order.productImage}
                        alt={order.productTitle}
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 rounded-xl object-cover shrink-0 border border-zinc-200 dark:border-zinc-700"
                      />
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                          {order.brand}
                        </span>
                        <h4 className="text-xs font-bold text-zinc-900 dark:text-zinc-100 line-clamp-1">
                          {order.productTitle}
                        </h4>
                        <p className="text-xs font-mono-code font-extrabold text-zinc-900 dark:text-emerald-400 mt-0.5">
                          Total: ${order.totalAmount.toLocaleString()} USD
                        </p>
                      </div>
                    </div>

                    {/* Tracking & Delivery */}
                    <div className="md:col-span-3 text-xs space-y-1">
                      <span className="text-[10px] uppercase font-bold text-zinc-400 dark:text-zinc-500 block tracking-wider">
                        Insured Shipping
                      </span>
                      <p className="font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                        <Truck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        {order.estimatedDelivery}
                      </p>
                      <p className="text-[11px] font-mono-code text-zinc-500 dark:text-zinc-400 truncate">
                        Track: {order.trackingNumber}
                      </p>
                    </div>

                    {/* Escrow Release Action */}
                    <div className="md:col-span-3 flex flex-col items-end justify-center gap-2">
                      {!isCompleted ? (
                        <>
                          <button
                            type="button"
                            disabled={releasingId === order.id}
                            onClick={() => handleConfirmAndRelease(order.id)}
                            className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2 rounded-xl shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>
                              {releasingId === order.id
                                ? 'Releasing...'
                                : 'Confirm & Release Funds'}
                            </span>
                          </button>
                          <span className="text-[10px] text-zinc-400 dark:text-zinc-500 text-right">
                            {order.escrowReleaseCountdownHours}h left before auto-release
                          </span>
                        </>
                      ) : (
                        <div className="text-right">
                          <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 block">
                            Transaction Finalized
                          </span>
                          <span className="text-[10px] text-zinc-400 dark:text-zinc-500">
                            Escrow Released
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Escrow Progress Bar */}
                  <div className="bg-zinc-50 dark:bg-zinc-800/60 rounded-xl p-3 border border-zinc-200/80 dark:border-zinc-700/80">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1.5">
                      <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Step 1: Escrow Deposit Locked
                      </span>
                      <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                        <Truck className="w-3.5 h-3.5" />
                        Step 2: Insured Delivery
                      </span>
                      <span className={`flex items-center gap-1 ${isInspectionActive ? 'text-amber-700 dark:text-amber-400 font-bold' : isCompleted ? 'text-emerald-700 dark:text-emerald-400' : 'text-zinc-400 dark:text-zinc-600'}`}>
                        <Clock className="w-3.5 h-3.5" />
                        Step 3: 48h Inspection Window
                      </span>
                      <span className={`flex items-center gap-1 ${isCompleted ? 'text-emerald-700 dark:text-emerald-400 font-bold' : 'text-zinc-400 dark:text-zinc-600'}`}>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Step 4: Seller Paid
                      </span>
                    </div>
                    <div className="w-full bg-zinc-200 dark:bg-zinc-700 h-1.5 rounded-full overflow-hidden">
                      <div 
                        className="bg-emerald-600 h-full transition-all duration-500 rounded-full"
                        style={{
                          width: isCompleted ? '100%' : isInspectionActive ? '75%' : '45%',
                        }}
                      />
                    </div>
                  </div>

                  {/* Auditable SHA-256 Escrow Receipt */}
                  {receipt && (
                    <div className="rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-zinc-50/90 dark:bg-zinc-950/60 p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <FileCheck2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <div>
                            <span className="text-xs font-bold text-zinc-900 dark:text-white">
                              Auditable Escrow Settlement Receipt
                            </span>
                            <span className="ml-2 font-mono-code text-[10px] text-emerald-700 dark:text-emerald-400">
                              ext: {receipt.specExtensionId}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={verifyingReceiptId === receipt.receiptId}
                          onClick={() => handleVerifyReceipt(receipt.receiptId)}
                          className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-800 hover:bg-emerald-600 text-white text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          {verifyingReceiptId === receipt.receiptId ? (
                            <RefreshCw className="w-3 h-3 animate-spin" />
                          ) : (
                            <Fingerprint className="w-3.5 h-3.5 text-emerald-400" />
                          )}
                          <span>Verify SHA-256 Receipt</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
                        <div className="bg-white dark:bg-zinc-900 rounded-lg px-2.5 py-1.5 border border-zinc-200/80 dark:border-zinc-800">
                          <span className="text-[10px] uppercase font-bold text-zinc-400 block">Receipt ID</span>
                          <span className="font-mono-code font-semibold text-zinc-900 dark:text-zinc-100 break-all">
                            {receipt.receiptId}
                          </span>
                        </div>
                        <div className="bg-white dark:bg-zinc-900 rounded-lg px-2.5 py-1.5 border border-zinc-200/80 dark:border-zinc-800">
                          <span className="text-[10px] uppercase font-bold text-zinc-400 block">Approval Proof</span>
                          <span className="font-mono-code font-semibold text-zinc-900 dark:text-zinc-100">
                            {receipt.approvalProof.confirmationOwner} ({receipt.approvalProof.userApprovedHeader})
                          </span>
                        </div>
                        <div className="bg-white dark:bg-zinc-900 rounded-lg px-2.5 py-1.5 border border-zinc-200/80 dark:border-zinc-800 sm:col-span-2">
                          <span className="text-[10px] uppercase font-bold text-zinc-400 block">SHA-256 Payload Hash</span>
                          <span className="font-mono-code text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 break-all">
                            {receipt.payloadHash}
                          </span>
                        </div>
                      </div>

                      {(receipt.negotiationPolicyProof || receipt.peerVerificationAttested) && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                          {receipt.negotiationPolicyProof && (
                            <div className="bg-white dark:bg-zinc-900 rounded-lg px-2.5 py-2 border border-zinc-200/80 dark:border-zinc-800">
                              <span className="text-[10px] uppercase font-bold text-zinc-500 block">
                                Policy-Bound Negotiation Proof
                              </span>
                              <p className="font-mono-code text-[11px] text-zinc-800 dark:text-zinc-200 mt-0.5">
                                {receipt.negotiationPolicyProof.buyerAgent} ↔ {receipt.negotiationPolicyProof.sellerAgent} · Final ${receipt.negotiationPolicyProof.finalAgreedPrice.toLocaleString()} (Floor ${receipt.negotiationPolicyProof.sellerFloorPrice.toLocaleString()} / Max ${receipt.negotiationPolicyProof.buyerMaxBudget.toLocaleString()} · {receipt.negotiationPolicyProof.roundsExchanged} round{receipt.negotiationPolicyProof.roundsExchanged > 1 ? 's' : ''})
                              </p>
                            </div>
                          )}
                          {receipt.peerVerificationAttested && (
                            <div className="bg-white dark:bg-zinc-900 rounded-lg px-2.5 py-2 border border-zinc-200/80 dark:border-zinc-800">
                              <span className="text-[10px] uppercase font-bold text-zinc-500 block">
                                Peer Specialist Attestation
                              </span>
                              <p className="font-mono-code text-[11px] text-sky-700 dark:text-sky-300 mt-0.5">
                                {receipt.peerVerificationAttested.specialistAgentId} ({receipt.peerVerificationAttested.peerOrigin}) · Score {receipt.peerVerificationAttested.specialistScore}/100 ({receipt.peerVerificationAttested.verdict})
                              </p>
                            </div>
                          )}
                        </div>
                      )}

                      {receiptVerification && (
                        <div
                          className={`rounded-lg px-3 py-2 text-[11px] font-mono-code border ${
                            receiptVerification.valid
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
                          }`}
                        >
                          {receiptVerification.valid
                            ? `SHA-256 Integrity Verified (${receiptVerification.algorithm}) at ${new Date(receiptVerification.verifiedAt || '').toLocaleTimeString()} — Digest matches ledger.`
                            : `Verification unavailable: ${receiptVerification.error || 'Hash mismatch'}`}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Seller Escrow Ledger Tab */}
      {activeTab === 'SELLER_ESCROW' && (
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700">
              <span className="text-xs text-zinc-500 dark:text-zinc-400 font-bold uppercase tracking-wider block">
                Available for Payout
              </span>
              <span className="text-2xl font-extrabold text-zinc-900 dark:text-white font-mono-code mt-1 block">
                $4,850.00
              </span>
              <button className="mt-3 w-full bg-zinc-900 dark:bg-emerald-600 hover:bg-zinc-800 dark:hover:bg-emerald-700 text-white text-xs font-bold py-2 rounded-lg transition-colors cursor-pointer">
                Instant Transfer to Bank
              </button>
            </div>

            <div className="p-4 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
              <span className="text-xs text-emerald-800 dark:text-emerald-300 font-bold uppercase tracking-wider block">
                Pending in Escrow
              </span>
              <span className="text-2xl font-extrabold text-emerald-900 dark:text-emerald-400 font-mono-code mt-1 block">
                $920.00
              </span>
              <p className="text-[11px] text-emerald-700 dark:text-emerald-300 mt-2">
                Released automatically once buyer completes their 48h inspection.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700">
              <span className="text-xs text-zinc-500 dark:text-zinc-400 font-bold uppercase tracking-wider block">
                Seller Status
              </span>
              <span className="text-2xl font-extrabold text-zinc-900 dark:text-white font-mono-code mt-1 block">
                Active
              </span>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-2">
                Demo account. Selling stops automatically if flagged or banned.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
