import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ShieldCheck,
  Sparkles,
  Package,
  Search,
  Award,
  HelpCircle,
  Wallet,
  Sun,
  Moon,
  Network,
  UserRound,
  X,
} from 'lucide-react';
import { UserAccount, ViewMode } from '../types';

interface NavbarProps {
  currentView: ViewMode;
  onNavigate: (view: ViewMode) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  ordersCount: number;
  onOpenSell: () => void;
  userWalletBalance: number;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  user: UserAccount | null;
  onOpenAuth: () => void;
  onLogout: () => void;
  onDeleteAccount: () => Promise<{ success: boolean; message?: string }>;
  authNotice: string | null;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentView,
  onNavigate,
  searchQuery,
  onSearchChange,
  ordersCount,
  onOpenSell,
  userWalletBalance,
  isDarkMode,
  onToggleDarkMode,
  user,
  onOpenAuth,
  onLogout,
  onDeleteAccount,
  authNotice,
}) => {
  const userMenuRef = useRef<HTMLDetailsElement>(null);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  const handleDeleteSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (deleteConfirmation !== 'DELETE' || isDeletingAccount) return;

    setIsDeletingAccount(true);
    setDeleteError(null);
    try {
      const result = await onDeleteAccount();
      if (!result.success) {
        setDeleteError(result.message || 'Could not delete the account. Please try again.');
        return;
      }
      setIsDeleteDialogOpen(false);
      setDeleteConfirmation('');
    } finally {
      setIsDeletingAccount(false);
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800 transition-colors shadow-xs">
      {/* Top Trust Guarantee Announcement Bar */}
      <div className="bg-zinc-900 dark:bg-zinc-900/95 text-zinc-100 text-xs py-1.5 px-4 border-b border-zinc-800">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3 flex-nowrap">
          <div className="flex items-center gap-2 text-zinc-300 min-w-0">
            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 whitespace-nowrap shrink-0">
              <ShieldCheck className="w-3 h-3 mr-1 text-emerald-400 shrink-0" />
              100% ESCROW PROTECTED
            </span>
            <span className="hidden lg:inline truncate text-zinc-300">
              Simulated AI check · Demo data
            </span>
          </div>

          <div className="flex items-center gap-3 sm:gap-4 text-xs shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('TRUST_SAFETY')}
              className="hover:text-emerald-400 flex items-center gap-1 transition-colors text-zinc-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">How VeriCheck Works</span>
              <span className="sm:hidden">How It Works</span>
            </button>
            <span className="text-zinc-700 hidden sm:inline shrink-0" aria-hidden="true">|</span>
            <div className="flex items-center gap-1.5 text-zinc-300 whitespace-nowrap shrink-0">
              <Wallet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="text-zinc-400 hidden sm:inline">Escrow Balance:</span>
              <span className="font-semibold text-white font-mono-code tabular-nums">
                ${userWalletBalance.toLocaleString()}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Navbar */}
      <div className="max-w-7xl mx-auto px-2.5 sm:px-4 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-3 flex-nowrap">
          {/* Logo + Desktop Nav (nav shows at lg+ so nothing ever collides) */}
          <div className="flex items-center gap-4 xl:gap-6 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('MARKETPLACE')}
              className="flex items-center gap-2.5 group text-left cursor-pointer shrink-0"
            >
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-zinc-900 dark:bg-emerald-950/80 border border-zinc-800 dark:border-emerald-500/40 flex items-center justify-center text-white shadow-md group-hover:scale-105 transition-transform duration-200 relative overflow-hidden shrink-0">
                <div className="absolute inset-0 bg-linear-to-br from-emerald-500/30 to-transparent pointer-events-none" />
                <ShieldCheck className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-400" />
              </div>
              <div className="shrink-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xl sm:text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white leading-none">
                    thrifty
                  </span>
                  <span className="hidden sm:inline-flex text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 whitespace-nowrap shrink-0">
                    AI Verified
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 font-medium hidden sm:block whitespace-nowrap leading-tight mt-0.5">
                  High-Trust Pre-Loved Goods
                </p>
              </div>
            </button>

            <nav className="hidden 2xl:flex items-center space-x-1 shrink-0" aria-label="Main navigation">
              <button
                type="button"
                onClick={() => onNavigate('MARKETPLACE')}
                className={`px-3 py-2 text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  currentView === 'MARKETPLACE'
                    ? 'text-zinc-900 dark:text-white bg-zinc-100 dark:bg-zinc-800/80'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-50 dark:hover:bg-zinc-900'
                }`}
              >
                Marketplace
              </button>
              <button
                type="button"
                onClick={() => onNavigate('AGENT_NETWORK')}
                className={`px-3 py-2 text-sm font-semibold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                  currentView === 'AGENT_NETWORK'
                    ? 'text-zinc-900 dark:text-white bg-zinc-100 dark:bg-zinc-800/80'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-50 dark:hover:bg-zinc-900'
                }`}
              >
                <Network className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Agent Network</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('TRUST_SAFETY')}
                className={`px-3 py-2 text-sm font-semibold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                  currentView === 'TRUST_SAFETY'
                    ? 'text-zinc-900 dark:text-white bg-zinc-100 dark:bg-zinc-800/80'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-50 dark:hover:bg-zinc-900'
                }`}
              >
                <Award className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Authenticity</span>
              </button>
            </nav>
          </div>

          {/* Inline Search Bar — 2xl+ only so it always has plenty of room */}
          <div className="hidden 2xl:block flex-1 max-w-md min-w-[240px] mx-2">
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-400 dark:text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Search Vintage Books, Designer Clothes, Toys, Shoes..."
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                className={`w-full bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100/70 dark:hover:bg-zinc-800/60 focus:bg-white dark:focus:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 text-sm pl-10 ${searchQuery ? 'pr-16' : 'pr-4'} py-2 rounded-full border border-zinc-200 dark:border-zinc-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition-all`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 text-xs px-2 py-0.5 rounded-md hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Right Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleDarkMode}
              className="relative p-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100/80 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:border-zinc-300 dark:hover:border-zinc-700 flex items-center gap-1.5 text-xs font-semibold transition-all cursor-pointer shadow-2xs shrink-0"
              title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              <div className="relative w-11 h-6 rounded-full bg-zinc-200 dark:bg-zinc-800 p-0.5 flex items-center justify-between transition-colors">
                <Sun className={`w-3.5 h-3.5 ml-1 transition-opacity ${!isDarkMode ? 'text-amber-500 opacity-100' : 'text-zinc-500 opacity-40'}`} />
                <Moon className={`w-3.5 h-3.5 mr-1 transition-opacity ${isDarkMode ? 'text-indigo-400 opacity-100' : 'text-zinc-400 opacity-40'}`} />
                <div
                  className={`absolute top-0.5 w-5 h-5 rounded-full bg-white dark:bg-zinc-950 shadow-md flex items-center justify-center transition-transform duration-200 ease-in-out ${
                    isDarkMode ? 'translate-x-5' : 'translate-x-0'
                  }`}
                >
                  {isDarkMode ? (
                    <Moon className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Sun className="w-3 h-3 text-amber-500" />
                  )}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('ORDERS')}
              className={`relative p-2 sm:px-3 sm:py-2 rounded-xl border transition-all flex items-center gap-1.5 text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                currentView === 'ORDERS'
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-300'
                  : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900'
              }`}
              title="Escrow Protected Orders"
            >
              <Package className="w-4 h-4 text-zinc-600 dark:text-zinc-400 shrink-0" />
              <span className="hidden md:inline text-xs">Orders</span>
              {ordersCount > 0 && (
                <span className="bg-emerald-600 text-white text-[11px] font-bold w-5 h-5 rounded-full flex items-center justify-center shrink-0">
                  {ordersCount}
                </span>
              )}
            </button>

            {user ? (
              <details ref={userMenuRef} className="relative z-50">
                <summary className="list-none flex items-center gap-1.5 px-2 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 cursor-pointer">
                  <UserRound className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline max-w-24 truncate text-xs font-semibold">{user.name}</span>
                  <span
                    className={`hidden sm:inline-flex text-[9px] uppercase font-bold px-1.5 py-0.5 rounded-full ${
                      user.status === 'BANNED'
                        ? 'bg-red-100 dark:bg-red-950 text-red-800 dark:text-red-300'
                        : user.status === 'FLAGGED'
                          ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                          : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                    }`}
                  >
                    {user.status === 'ACTIVE' ? 'Active' : user.status === 'FLAGGED' ? 'Flagged' : 'Banned'}
                  </span>
                </summary>
                <div className="absolute right-0 top-full z-[60] mt-2 w-56 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-3 shadow-xl">
                  <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">{user.name}</p>
                  <p className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">{user.email}</p>
                  <span
                    className={`mt-2 inline-flex text-[9px] uppercase font-bold px-1.5 py-0.5 rounded-full ${
                      user.status === 'BANNED'
                        ? 'bg-red-100 dark:bg-red-950 text-red-800 dark:text-red-300'
                        : user.status === 'FLAGGED'
                          ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                          : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                    }`}
                  >
                    {user.status === 'ACTIVE' ? 'Active' : user.status === 'FLAGGED' ? 'Flagged' : 'Banned'}
                  </span>
                  {user.status === 'BANNED' && user.banReason && (
                    <p className="mt-2 text-[10px] text-red-700 dark:text-red-300">{user.banReason}</p>
                  )}
                  {authNotice && (
                    <p role="status" className="mt-2 text-[10px] text-amber-700 dark:text-amber-300">
                      {authNotice}
                    </p>
                  )}
                  {user.role !== 'admin' && (
                    <button
                      type="button"
                      onClick={() => {
                        userMenuRef.current?.removeAttribute('open');
                        setDeleteConfirmation('');
                        setDeleteError(null);
                        setIsDeleteDialogOpen(true);
                      }}
                      className="mt-3 w-full rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/60"
                    >
                      Delete Account
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      userMenuRef.current?.removeAttribute('open');
                      onLogout();
                    }}
                    className="mt-1 w-full rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    Log out
                  </button>
                </div>
              </details>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900"
              >
                Sign In
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSell}
              className="flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-600 active:scale-98 text-white px-3 sm:px-4 py-2 rounded-xl font-bold text-xs sm:text-sm shadow-sm transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-4 h-4 text-emerald-200 shrink-0" />
              <span className="hidden sm:inline">Sell with AI</span>
              <span className="sm:hidden">Sell</span>
            </button>
          </div>
        </div>

        {/* Clean Secondary Row: Nav tabs and full-width search below 2xl */}
        <div className="2xl:hidden pb-3 pt-1 space-y-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
            <button
              type="button"
              onClick={() => onNavigate('MARKETPLACE')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                currentView === 'MARKETPLACE'
                  ? 'bg-zinc-900 dark:bg-zinc-800 text-white'
                  : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400'
              }`}
            >
              Marketplace
            </button>
            <button
              type="button"
              onClick={() => onNavigate('AGENT_NETWORK')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer ${
                currentView === 'AGENT_NETWORK'
                  ? 'bg-zinc-900 dark:bg-zinc-800 text-emerald-300'
                  : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <Network className="w-3.5 h-3.5 shrink-0" />
              <span>Agent Network</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('TRUST_SAFETY')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                currentView === 'TRUST_SAFETY'
                  ? 'bg-zinc-900 dark:bg-zinc-800 text-white'
                  : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400'
              }`}
            >
              Authenticity
            </button>
          </div>

          <div className="relative w-full">
            <Search className="w-4 h-4 text-zinc-400 dark:text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search Vintage Books, Designer Clothes, Toys, Shoes..."
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              className={`w-full bg-zinc-50 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 text-sm pl-10 ${searchQuery ? 'pr-16' : 'pr-4'} py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600`}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 text-xs px-2 py-0.5 rounded-md hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </div>
      {isDeleteDialogOpen &&
        createPortal(
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
            <form
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-account-title"
              onSubmit={handleDeleteSubmit}
              className="w-full max-w-sm rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-5 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 id="delete-account-title" className="text-base font-bold text-zinc-900 dark:text-white">
                    Delete your account?
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                    This permanently removes your account and seller listings from this demo.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsDeleteDialogOpen(false)}
                  aria-label="Close delete account dialog"
                  className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <label htmlFor="delete-account-confirmation" className="mt-4 block text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                Type DELETE to confirm
              </label>
              <input
                id="delete-account-confirmation"
                autoComplete="off"
                value={deleteConfirmation}
                onChange={(event) => setDeleteConfirmation(event.target.value)}
                className="mt-1.5 w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/30"
              />
              {deleteError && (
                <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-300">
                  {deleteError}
                </p>
              )}
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsDeleteDialogOpen(false)}
                  className="rounded-lg border border-zinc-200 dark:border-zinc-700 px-3 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deleteConfirmation !== 'DELETE' || isDeletingAccount}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3 py-2 text-xs font-bold text-white hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {isDeletingAccount ? 'Deleting…' : 'Delete Account'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </header>
  );
};
