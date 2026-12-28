import React, { useState, useEffect } from 'react';
import { 
  Sparkles, 
  ShieldCheck, 
  Lock, 
  Search, 
  SlidersHorizontal,
  Award,
  RefreshCw,
  ArrowRight
} from 'lucide-react';
import { ProductItem, OrderItem, AuthenticityReport, UserAccount, ViewMode } from './types';
import { fallbackItems } from './data/fallbackItems';
import { Navbar } from './components/Navbar';
import { ItemCard } from './components/ItemCard';
import { ItemDetailModal } from './components/ItemDetailModal';
import { AuthModal } from './components/AuthModal';
import { AuthenticityModal } from './components/AuthenticityModal';
import { SellWithAIModal } from './components/SellWithAIModal';
import { CheckoutModal } from './components/CheckoutModal';
import { OrdersView } from './components/OrdersView';
import { TrustSafetyView } from './components/TrustSafetyView';
import { CruseWorkspaceStage } from './components/CruseWorkspaceStage';
import { AgentNetworkView } from './components/AgentNetworkView';
import { WriteApprovalModal } from './components/WriteApprovalModal';
import { PeerConsentModal } from './components/PeerConsentModal';
import { executeProtectedSiteAction } from './services/siteActionsRuntime';
import { AssistantSection } from './components/AssistantSection';

const CATEGORIES = [
  'All Categories',
  'Designer Bags',
  'Sneakers',
  'Vintage Streetwear',
  'Watches & Jewelry',
  'Collectibles & Cameras',
  'Electronics & Audio',
  'Vintage Books',
  'Designer Clothes',
  'Toys',
  'Shoes',
];

export default function App() {
  // Dark mode state
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('thrifty_theme');
      if (saved) return saved === 'dark';
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  });

  // Apply dark mode class to html element
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('thrifty_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('thrifty_theme', 'light');
    }
  }, [isDarkMode]);

  const handleToggleDarkMode = () => {
    setIsDarkMode((prev) => !prev);
  };

  // Navigation & View state
  // Deep link: "?view=admin" (or "#admin") opens the operator control panel
  // (the Agent Network console with runtime approval gates & site actions).
  const initialView = (): ViewMode => {
    const params = new URLSearchParams(window.location.search);
    const q = (params.get('view') || '').toLowerCase();
    const hash = window.location.hash.replace(/^#/, '').toLowerCase();
    const requested = q || hash;
    if (requested === 'admin' || requested === 'agent-network' || requested === 'network') return 'AGENT_NETWORK';
    if (requested === 'orders') return 'ORDERS';
    if (requested === 'trust' || requested === 'trust-safety') return 'TRUST_SAFETY';
    return 'MARKETPLACE';
  };
  const [currentView, setCurrentView] = useState<ViewMode>(initialView);

  // Marketplace Data
  const [items, setItems] = useState<ProductItem[]>([]);
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isUsingFallback, setIsUsingFallback] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalNotice, setAuthModalNotice] = useState<string | undefined>();
  const [openSellAfterAuth, setOpenSellAfterAuth] = useState(false);
  const [authActionNotice, setAuthActionNotice] = useState<string | null>(null);
  const [accountNotice, setAccountNotice] = useState<string | null>(null);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All Categories');
  const [selectedTargetAudience, setSelectedTargetAudience] = useState<string | null>(null);
  const [filterVerifiedOnly, setFilterVerifiedOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'POPULAR' | 'NEWEST' | 'PRICE_ASC' | 'PRICE_DESC' | 'AUTH_SCORE'>('POPULAR');
  const targetAudiences = Array.from(new Set(items.flatMap((item) => item.targetAudience ?? []))).sort();

  // Modals state
  const [selectedItemForDetail, setSelectedItemForDetail] = useState<ProductItem | null>(null);
  const [activeCertificateReport, setActiveCertificateReport] = useState<AuthenticityReport | null>(null);
  const [certificateItemContext, setCertificateItemContext] = useState<ProductItem | null>(null);
  const [isSellModalOpen, setIsSellModalOpen] = useState(false);
  const [checkoutItem, setCheckoutItem] = useState<ProductItem | null>(null);

  // Simulated Escrow Wallet Balance (buyer's protected balance)
  const [userWalletBalance, setUserWalletBalance] = useState<number>(3250);

  // Fetch initial items, orders, and sync on runtime write updates
  useEffect(() => {
    fetchItems();
    fetchOrders();
    fetch('/api/auth/me')
      .then(async (response) => {
        const data = await response.json();
        if (response.ok && data.user) setCurrentUser(data.user);
      })
      .catch((error) => console.error('Failed to restore account session:', error));
    const handleSync = () => {
      fetchItems();
      fetchOrders();
    };
    window.addEventListener('thrifty:state-updated', handleSync);
    return () => {
      window.removeEventListener('thrifty:state-updated', handleSync);
    };
  }, []);

  useEffect(() => {
    if (!accountNotice) return;
    const timeout = window.setTimeout(() => setAccountNotice(null), 3500);
    return () => window.clearTimeout(timeout);
  }, [accountNotice]);

  const fetchItems = async () => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);
    setIsLoading(true);
    try {
      const res = await fetch('/api/items', { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`/api/items returned HTTP ${res.status}`);
      }

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.toLowerCase().includes('application/json')) {
        throw new Error('/api/items returned a non-JSON response');
      }

      const data: unknown = await res.json();
      if (!data || typeof data !== 'object' || !('items' in data) || !Array.isArray(data.items)) {
        throw new Error('/api/items returned an invalid items payload');
      }

      setItems(data.items as ProductItem[]);
      setIsUsingFallback(false);
    } catch (error) {
      console.error('Failed to load marketplace items; showing the offline demo preview:', error);
      setItems(fallbackItems);
      setIsUsingFallback(true);
    } finally {
      window.clearTimeout(timeoutId);
      setIsLoading(false);
    }
  };

  const fetchOrders = async () => {
    try {
      const res = await fetch('/api/orders');
      const data = await res.json();
      if (data.orders) {
        setOrders(data.orders);
      }
      if (typeof data.escrowBalance === 'number') {
        setUserWalletBalance(data.escrowBalance);
      }
    } catch (err) {
      console.error('Failed to load orders:', err);
    }
  };

  // Callback when a seller successfully lists a new AI-verified item
  const handleItemPublished = (newItem: ProductItem) => {
    setItems((prev) => [newItem, ...prev]);
    setSelectedItemForDetail(newItem);
  };

  const requestSignIn = (notice: string, openSellAfterLogin = false) => {
    setAuthModalNotice(notice);
    setOpenSellAfterAuth(openSellAfterLogin);
    setIsAuthModalOpen(true);
  };

  const handleOpenSell = () => {
    if (!currentUser) {
      requestSignIn('Sign in to sell.', true);
      return;
    }
    setIsSellModalOpen(true);
  };

  const handleAuthenticated = (user: UserAccount) => {
    setCurrentUser(user);
    setIsAuthModalOpen(false);
    setAuthModalNotice(undefined);
    if (openSellAfterAuth && user.status !== 'BANNED') {
      setIsSellModalOpen(true);
    }
    setOpenSellAfterAuth(false);
  };

  const handleLogout = async () => {
    setAuthActionNotice(null);
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) throw new Error(`Logout failed (HTTP ${response.status}).`);
      setCurrentUser(null);
      setIsSellModalOpen(false);
    } catch (error) {
      console.error('Logout request failed:', error);
      setAuthActionNotice('Could not sign out. Please try again.');
    }
  };

  const handleDeleteAccount = async (): Promise<{
    success: boolean;
    message?: string;
  }> => {
    try {
      const response = await fetch('/api/auth/me', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'DELETE' }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        return {
          success: false,
          message: data?.error || `Could not delete the account (HTTP ${response.status}).`,
        };
      }

      setCurrentUser(null);
      setIsSellModalOpen(false);
      setIsAuthModalOpen(false);
      setSelectedItemForDetail(null);
      setCheckoutItem(null);
      setCurrentView('MARKETPLACE');
      setAuthActionNotice(null);
      setAccountNotice('Your account and seller listings were deleted.');
      fetchItems();

      const url = new URL(window.location.href);
      url.searchParams.delete('view');
      if (['#admin', '#agent-network', '#network'].includes(url.hash.toLowerCase())) {
        url.hash = '';
      }
      window.history.replaceState({}, '', url.toString());
      return { success: true };
    } catch (error) {
      console.error('Account deletion failed:', error);
      return {
        success: false,
        message: 'Could not delete the account. Please try again.',
      };
    }
  };

  const handleReportItem = async (
    item: ProductItem
  ): Promise<{ ok: boolean; message: string; sellerStatus?: UserAccount['status'] }> => {
    if (!currentUser) {
      requestSignIn('Sign in to report this listing.');
      return { ok: false, message: 'Sign in to report this listing.' };
    }
    try {
      const response = await fetch(`/api/items/${encodeURIComponent(item.id)}/report`, {
        method: 'POST',
      });
      const data = await response.json().catch(() => ({}));
      if (data.user) setCurrentUser(data.user);
      if (!response.ok) {
        return {
          ok: false,
          message: data?.error || `Report failed (HTTP ${response.status}).`,
        };
      }

      const sellerStatus = data.seller?.status as UserAccount['status'] | undefined;
      if (sellerStatus) {
        setItems((previous) =>
          previous.map((listing) =>
            listing.id === item.id ||
              (data.seller?.id &&
                (listing.sellerUserId === data.seller.id ||
                  listing.seller.id === data.seller.id))
              ? { ...listing, sellerAccountStatus: sellerStatus }
              : listing
          )
        );
        setSelectedItemForDetail((previous) =>
          previous?.id === item.id
            ? { ...previous, sellerAccountStatus: sellerStatus }
            : previous
        );
      }
      if (sellerStatus === 'BANNED') await fetchItems();
      return { ok: true, message: data.message || 'Report received.', sellerStatus };
    } catch (error) {
      console.error('Listing report failed:', error);
      return { ok: false, message: 'Could not submit the report. Please try again.' };
    }
  };

  const handleAccountUpdated = (user: UserAccount) => {
    setCurrentUser(user);
    if (user.status === 'BANNED') setIsSellModalOpen(true);
  };

  // Open Authenticity Certificate Modal
  const handleOpenCertificate = (item: ProductItem) => {
    setCertificateItemContext(item);
    setActiveCertificateReport(item.authenticity);
  };

  // Handle Checkout Start
  const handleStartCheckout = (item: ProductItem) => {
    setSelectedItemForDetail(null);
    setCheckoutItem(item);
  };

  // Callback after successful transaction checkout
  const handleOrderCompleted = (newOrder: OrderItem) => {
    setOrders((prev) => [newOrder, ...prev]);
    setItems((prev) =>
      prev.map((i) => (i.id === newOrder.productId ? { ...i, status: 'IN_ESCROW' } : i))
    );
    setUserWalletBalance((prev) => Math.max(0, prev - newOrder.totalAmount));
    setCurrentView('ORDERS');
  };

  // Callback when buyer releases funds to seller (runtime-approved local site action)
  const handleReleaseFunds = async (orderId: string): Promise<boolean> => {
    const order = orders.find((o) => o.id === orderId);
    const outcome = await executeProtectedSiteAction('release_escrow_funds', {
      summary: `Confirm inspection complete and release $${(order?.totalAmount ?? 0).toLocaleString()} vaulted escrow funds for order ${orderId} to the seller.`,
      targetLabel: orderId,
      amountUsd: order?.totalAmount,
      endpointOverride: `/api/orders/${orderId}/release-funds`,
      initiatedBy: 'user_ui',
      payload: { orderId },
    });

    if (outcome.status === 'SUCCEEDED' && outcome.data?.order) {
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId ? { ...o, status: 'COMPLETED', escrowReleaseCountdownHours: 0 } : o
        )
      );
      return true;
    }
    return false;
  };

  // Callback when buyer locks funds from the $3,250 Escrow Balance
  const handleLockEscrowBalance = async (amount: number, reason: string) => {
    const outcome = await executeProtectedSiteAction('lock_escrow_balance', {
      summary: `Lock $${amount.toLocaleString()} from your $${userWalletBalance.toLocaleString()} Escrow Balance into a protected neutral escrow hold.`,
      targetLabel: `$${userWalletBalance.toLocaleString()} Escrow Balance`,
      amountUsd: amount,
      currentBalanceUsd: userWalletBalance,
      initiatedBy: 'user_ui',
      payload: { amount, reason },
    });

    if (outcome.status === 'SUCCEEDED') {
      if (typeof outcome.data?.remainingEscrowBalance === 'number') {
        setUserWalletBalance(outcome.data.remainingEscrowBalance);
      }
      if (outcome.data?.order) {
        setOrders((prev) => [outcome.data.order, ...prev]);
      }
    }
  };

  // Filtered & Sorted items
  const filteredItems = items.filter((item) => {
    const matchesSearch =
      item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.brand.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.category.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.bestForTag?.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesCategory =
      selectedCategory === 'All Categories' || item.category === selectedCategory;

    const matchesVerified =
      !filterVerifiedOnly || item.authenticity.authenticityScore >= 95;

    const matchesTargetAudience =
      !selectedTargetAudience || item.targetAudience?.includes(selectedTargetAudience);

    return matchesSearch && matchesCategory && matchesVerified && matchesTargetAudience;
  }).sort((a, b) => {
    if (sortBy === 'PRICE_ASC') return a.price - b.price;
    if (sortBy === 'PRICE_DESC') return b.price - a.price;
    if (sortBy === 'AUTH_SCORE') return b.authenticity.authenticityScore - a.authenticity.authenticityScore;
    if (sortBy === 'NEWEST') return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    return b.views - a.views;
  });

  return (
    <div className="min-h-dvh overflow-x-clip flex flex-col bg-[#faf9f6] dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 antialiased selection:bg-emerald-200 dark:selection:bg-emerald-900 transition-colors duration-200">
      {/* Navigation */}
      <Navbar
        currentView={currentView}
        onNavigate={setCurrentView}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        ordersCount={orders.filter((o) => o.status !== 'COMPLETED').length}
        onOpenSell={handleOpenSell}
        user={currentUser}
        onOpenAuth={() => requestSignIn('Sign in to your account.')}
        onLogout={handleLogout}
        onDeleteAccount={handleDeleteAccount}
        authNotice={authActionNotice}
        userWalletBalance={userWalletBalance}
        isDarkMode={isDarkMode}
        onToggleDarkMode={handleToggleDarkMode}
      />
      {accountNotice && (
        <div
          role="status"
          className="fixed right-4 top-4 z-[80] max-w-sm rounded-xl border border-emerald-200 bg-white px-4 py-3 text-xs font-semibold text-emerald-800 shadow-xl dark:border-emerald-800 dark:bg-zinc-900 dark:text-emerald-300"
        >
          {accountNotice}
        </div>
      )}

      {/* Main Content Area */}
      <main className="min-w-0 flex-1">
        {currentView === 'MARKETPLACE' && (
          <div className="w-full min-w-0 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
            {/* Hero Trust Banner */}
            <div className="relative rounded-3xl bg-zinc-950 dark:bg-zinc-900/90 text-white p-6 sm:p-10 overflow-hidden shadow-xl border border-zinc-800 dark:border-zinc-800/80">
              {/* Background ambient lighting */}
              <div className="absolute -right-20 -bottom-20 w-96 h-96 rounded-full bg-emerald-500/15 blur-3xl pointer-events-none" />
              <div className="absolute top-0 right-1/4 w-64 h-64 rounded-full bg-emerald-600/10 blur-2xl pointer-events-none" />

              <div className="relative z-10 max-w-3xl space-y-4">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-400 text-xs font-bold border border-emerald-500/30">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  AI-Verified Marketplace
                </div>

                <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight text-white leading-tight">
                  Pre-Loved Goods. <br />
                  <span className="text-emerald-400">Checked Before You Buy.</span>
                </h1>

                <p className="text-sm sm:text-base text-zinc-300 leading-relaxed max-w-xl">
                  AI checks every listing before it goes live. Escrow holds your payment until you inspect and approve the item.
                </p>

                {/* Hero Feature Pills */}
                <div className="pt-2 flex flex-wrap items-center gap-3 text-xs">
                  <button
                    onClick={handleOpenSell}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-5 py-3 rounded-xl transition-all shadow-md flex items-center gap-2 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Sell & Verify an Item (AI)</span>
                  </button>

                  <button
                    onClick={() => setCurrentView('TRUST_SAFETY')}
                    className="bg-zinc-800/80 hover:bg-zinc-800 text-zinc-200 font-bold px-4 py-3 rounded-xl transition-all border border-zinc-700 flex items-center gap-2 cursor-pointer"
                  >
                    <Award className="w-4 h-4 text-emerald-400" />
                    <span>How AI VeriCheck Works</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      document.getElementById('agent-stage')?.scrollIntoView({ behavior: 'smooth' })
                    }
                    className="text-zinc-300 hover:text-white font-semibold px-3 py-2 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Try AI Agent Stage</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* 4 Metric Mini Badges */}
              <div className="mt-8 pt-6 border-t border-zinc-800/80 grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6 text-xs">
                <div>
                  <span className="text-zinc-400 block text-[10px] uppercase font-bold tracking-wide">Inspection</span>
                  <span className="text-sm font-bold text-white flex items-start gap-1.5 mt-1 leading-snug">
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>4-Point Forensic AI</span>
                  </span>
                </div>
                <div>
                  <span className="text-zinc-400 block text-[10px] uppercase font-bold tracking-wide">Buyer Protection</span>
                  <span className="text-sm font-bold text-white flex items-start gap-1.5 mt-1 leading-snug">
                    <Lock className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>100% Escrow Vault</span>
                  </span>
                </div>
                <div>
                  <span className="text-zinc-400 block text-[10px] uppercase font-bold tracking-wide">Return Guarantee</span>
                  <span className="text-sm font-bold text-white flex items-start gap-1.5 mt-1 leading-snug">
                    <Award className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>48h Inspection Window</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Filter & Category Bar */}
            <div className="space-y-4">
              {/* Category Pills */}
              <div className="min-w-0 max-w-full flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                      selectedCategory === cat
                        ? 'bg-zinc-900 dark:bg-emerald-600 text-white shadow-xs'
                        : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {targetAudiences.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-zinc-600 dark:text-zinc-300">Who is this for?</p>
                  <div className="min-w-0 max-w-full flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
                    {['All audiences', ...targetAudiences].map((audience) => {
                      const isSelected =
                        audience === 'All audiences'
                          ? selectedTargetAudience === null
                          : selectedTargetAudience === audience;
                      return (
                        <button
                          key={audience}
                          type="button"
                          onClick={() =>
                            setSelectedTargetAudience(
                              audience === 'All audiences' ? null : audience
                            )
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-emerald-700 dark:bg-emerald-600 border-emerald-700 dark:border-emerald-600 text-white'
                              : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800'
                          }`}
                        >
                          {audience}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Secondary Controls Bar */}
              <div className="bg-white dark:bg-zinc-900 rounded-2xl p-3.5 border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 text-xs transition-colors">
                <div className="flex items-center gap-3">
                  <span className="font-bold text-zinc-500 dark:text-zinc-400">
                    Showing <strong className="text-zinc-900 dark:text-white">{filteredItems.length}</strong> items
                  </span>

                  {/* Toggle Verified Only */}
                  <button
                    onClick={() => setFilterVerifiedOnly(!filterVerifiedOnly)}
                    className={`px-3 py-1.5 rounded-lg border font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      filterVerifiedOnly
                        ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-300'
                        : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>95%+ Authenticity Score Only</span>
                  </button>
                </div>

                {/* Sort selector */}
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500" />
                  <span className="text-zinc-500 dark:text-zinc-400 font-semibold">Sort:</span>
                  <select
                    value={sortBy}
                    onChange={(e: any) => setSortBy(e.target.value)}
                    className="text-base sm:text-sm font-bold text-zinc-800 dark:text-zinc-200 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg px-2.5 py-1 focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer"
                  >
                    <option value="POPULAR">Most Popular</option>
                    <option value="NEWEST">Newest Listings</option>
                    <option value="AUTH_SCORE">Highest AI Score</option>
                    <option value="PRICE_ASC">Price: Low to High</option>
                    <option value="PRICE_DESC">Price: High to Low</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Product Grid */}
            {isUsingFallback && (
              <div role="status" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/80 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-950 dark:text-amber-100">
                <p>
                  Showing offline demo preview — live API is currently unreachable. Checkout, orders, and sign-in require the backend.
                </p>
                <button
                  type="button"
                  onClick={() => void fetchItems()}
                  className="inline-flex items-center justify-center gap-1.5 self-start sm:self-auto shrink-0 rounded-lg border border-amber-300 dark:border-amber-800 bg-white/70 dark:bg-zinc-900/70 px-3 py-1.5 font-bold hover:bg-white dark:hover:bg-zinc-900 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry
                </button>
              </div>
            )}
            {isLoading ? (
              <div
                role="status"
                aria-label="Loading marketplace listings"
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5"
              >
                {Array.from({ length: 8 }, (_, index) => (
                  <div
                    key={index}
                    aria-hidden="true"
                    className="overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 animate-pulse"
                  >
                    <div className="aspect-[4/3] bg-zinc-200 dark:bg-zinc-800" />
                    <div className="space-y-3 p-4">
                      <div className="h-3 w-1/3 rounded bg-zinc-200 dark:bg-zinc-800" />
                      <div className="h-4 w-4/5 rounded bg-zinc-200 dark:bg-zinc-800" />
                      <div className="h-3 w-2/3 rounded bg-zinc-200 dark:bg-zinc-800" />
                      <div className="mt-5 h-9 rounded-lg bg-zinc-100 dark:bg-zinc-800" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="text-center py-16 bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 p-8 space-y-3">
                <Search className="w-12 h-12 text-zinc-300 dark:text-zinc-600 mx-auto" />
                <h3 className="text-base font-bold text-zinc-800 dark:text-zinc-200">No matching items found</h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-sm mx-auto">
                  Try adjusting your search keywords or clear your filters to explore all pre-loved verified listings.
                </p>
                <button
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('All Categories');
                    setSelectedTargetAudience(null);
                    setFilterVerifiedOnly(false);
                  }}
                  className="bg-zinc-900 dark:bg-zinc-800 hover:bg-zinc-800 dark:hover:bg-zinc-700 text-white text-xs font-bold px-4 py-2 rounded-xl transition-colors cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                {filteredItems.map((item) => (
                  <ItemCard
                    key={item.id}
                    item={item}
                    onSelect={setSelectedItemForDetail}
                    onOpenCertificate={handleOpenCertificate}
                    onQuickBuy={handleStartCheckout}
                  />
                ))}
              </div>
            )}

            {/* On-Stage CRUSE Generative UI Workspace & Live Trust & Trace */}
            <section id="agent-stage" className="scroll-mt-24">
              <CruseWorkspaceStage
                items={items}
                userWalletBalance={userWalletBalance}
                onSelectItem={setSelectedItemForDetail}
                onOpenCertificate={handleOpenCertificate}
                onOpenAgentNetwork={() => setCurrentView('AGENT_NETWORK')}
                onEscrowSettled={({ order, remainingBalance }) => {
                  if (typeof remainingBalance === 'number') {
                    setUserWalletBalance(remainingBalance);
                  }
                  if (order) {
                    setOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)]);
                    setItems((prev) =>
                      prev.map((it) =>
                        it.id === order.productId ? { ...it, status: 'IN_ESCROW' } : it
                      )
                    );
                  }
                }}
              />
            </section>
          </div>
        )}

        {/* Orders & Escrow View */}
        {currentView === 'ORDERS' && (
          <OrdersView
            orders={orders}
            onReleaseFunds={handleReleaseFunds}
            onLockEscrowBalance={handleLockEscrowBalance}
            onExplore={() => setCurrentView('MARKETPLACE')}
            userWalletBalance={userWalletBalance}
          />
        )}

        {/* Trust & Safety View */}
        {currentView === 'TRUST_SAFETY' && (
          <TrustSafetyView
            onStartSell={handleOpenSell}
            onExploreMarket={() => setCurrentView('MARKETPLACE')}
            onOpenAgentNetwork={() => {
              setCurrentView('AGENT_NETWORK');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {/* Static Multi-Agent Network View */}
        {currentView === 'AGENT_NETWORK' && (
          <AgentNetworkView
            onOpenCopilot={() => {
              setCurrentView('MARKETPLACE');
              setTimeout(() => {
                document.getElementById('cruse-stage')?.scrollIntoView({ behavior: 'smooth' });
              }, 80);
            }}
            onNavigateMarket={() => setCurrentView('MARKETPLACE')}
            userWalletBalance={userWalletBalance}
            currentUser={currentUser}
          />
        )}
      </main>

      {/* Runtime-Owned User Approval Gate for Sensitive Site Writes */}
      <WriteApprovalModal onInspectOrders={() => setCurrentView('ORDERS')} />

      {/* Explicit Cross-Origin Consent Gate for Peer Agent Networks */}
      <PeerConsentModal />

      {/* Modals */}
      <ItemDetailModal
        item={selectedItemForDetail}
        isOpen={!!selectedItemForDetail}
        onClose={() => setSelectedItemForDetail(null)}
        onOpenCertificate={handleOpenCertificate}
        onStartCheckout={handleStartCheckout}
        onReportItem={handleReportItem}
        userWalletBalance={userWalletBalance}
        onEscrowSettled={({ order, remainingBalance }) => {
          if (typeof remainingBalance === 'number') {
            setUserWalletBalance(remainingBalance);
          }
          if (order) {
            setOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)]);
            setItems((prev) =>
              prev.map((it) =>
                it.id === order.productId ? { ...it, status: 'IN_ESCROW' } : it
              )
            );
            setSelectedItemForDetail((prev) =>
              prev && prev.id === order.productId ? { ...prev, status: 'IN_ESCROW' } : prev
            );
          }
        }}
      />

      <AuthenticityModal
        isOpen={!!activeCertificateReport}
        report={activeCertificateReport}
        item={certificateItemContext}
        onClose={() => {
          setActiveCertificateReport(null);
          setCertificateItemContext(null);
        }}
      />

      <SellWithAIModal
        isOpen={isSellModalOpen}
        onClose={() => setIsSellModalOpen(false)}
        onItemPublished={handleItemPublished}
        currentUser={currentUser}
        onAccountUpdated={handleAccountUpdated}
      />

      <AuthModal
        isOpen={isAuthModalOpen}
        initialNotice={authModalNotice}
        onClose={() => {
          setIsAuthModalOpen(false);
          setOpenSellAfterAuth(false);
        }}
        onAuthenticated={handleAuthenticated}
      />

      <CheckoutModal
        item={checkoutItem}
        isOpen={!!checkoutItem}
        onClose={() => setCheckoutItem(null)}
        onOrderCompleted={handleOrderCompleted}
        userWalletBalance={userWalletBalance}
      />

      {/* Official Open Agentic Web Assistant (bounded above footer) */}
      <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-6 pb-2">
        <AssistantSection />
      </div>

      <button
        type="button"
        aria-label="Jump to Ask Thrifty assistant"
        onClick={() => {
          document.getElementById('assistant')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          window.setTimeout(() => {
            const input = document.querySelector<HTMLInputElement>('#ns-input');
            if (input) {
              input.focus({ preventScroll: true });
              return;
            }

            const root = document.getElementById('agent-app');
            if (!root) return;
            const observer = new MutationObserver(() => {
              const mountedInput = root.querySelector<HTMLInputElement>('#ns-input');
              if (mountedInput) {
                observer.disconnect();
                mountedInput.focus({ preventScroll: true });
              }
            });
            observer.observe(root, { childList: true, subtree: true });
            window.setTimeout(() => observer.disconnect(), 5000);
          }, 450);
        }}
        className="fixed bottom-5 right-5 z-30 inline-flex items-center gap-2 rounded-full bg-emerald-700 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-emerald-950/25 transition-colors hover:bg-emerald-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 cursor-pointer"
      >
        <Sparkles className="h-4 w-4" />
        Ask Thrifty
      </button>

      {/* Footer */}
      <footer className="bg-white dark:bg-zinc-950 border-t border-zinc-200 dark:border-zinc-800 mt-16 pt-8 pb-20 sm:pb-12 text-xs text-zinc-500 dark:text-zinc-400 transition-colors">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md bg-zinc-900 dark:bg-emerald-950 border dark:border-emerald-500/40 flex items-center justify-center text-white">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
            </div>
            <span className="font-extrabold text-zinc-900 dark:text-white">thrifty</span>
            <span>— The AI-Verified Pre-Loved Marketplace</span>
          </div>

          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-3 sm:gap-6">
            <button
              onClick={() => {
                setCurrentView('AGENT_NETWORK');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="hover:text-zinc-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              Agent Network (Developer)
            </button>
            <button onClick={() => setCurrentView('TRUST_SAFETY')} className="hover:text-zinc-900 dark:hover:text-white transition-colors cursor-pointer">
              Authenticity Protocol
            </button>
            <button onClick={() => setCurrentView('ORDERS')} className="hover:text-zinc-900 dark:hover:text-white transition-colors cursor-pointer">
              Escrow Protection
            </button>
            <button onClick={handleOpenSell} className="hover:text-zinc-900 dark:hover:text-white transition-colors text-emerald-700 dark:text-emerald-400 font-bold cursor-pointer">
              Sell with AI
            </button>
          </div>
        </div>
      </footer>


    </div>
  );
}
