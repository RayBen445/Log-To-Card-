import React, { useState } from 'react';
import {
  BookOpen,
  Layers,
  LayoutDashboard,
  Globe,
  LayoutTemplate,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Sparkles,
  Sun,
  Tag,
  User,
  X,
  UserPlus,
} from 'lucide-react';
import { AppPage } from '../types/routes';

interface NavbarProps {
  isDark: boolean;
  currentPage: AppPage;
  isSignedIn: boolean;
  userLabel: string | null;
  providerLabel: string | null;
  savedCount: number;
  onToggleTheme: () => void;
  onNavigateHomeSection: (sectionId?: string) => void;
  onNavigatePage: (page: AppPage) => void;
  onOpenDocs: () => void;
  onSignOut: () => Promise<void>;
}

export const Navbar: React.FC<NavbarProps> = ({
  isDark,
  currentPage,
  isSignedIn,
  userLabel,
  providerLabel,
  savedCount,
  onToggleTheme,
  onNavigateHomeSection,
  onNavigatePage,
  onOpenDocs,
  onSignOut,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navigateMobile = (page: AppPage) => {
    setMobileMenuOpen(false);
    onNavigatePage(page);
  };

  const BrandLogo = (
    <button
      type="button"
      onClick={() => onNavigateHomeSection('top')}
      className="flex items-baseline gap-2 min-w-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-white rounded cursor-pointer"
    >
      <span className="inline-flex items-center gap-2 text-base font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="text-zinc-950 dark:text-white shrink-0"
        >
          <rect
            x="3"
            y="4"
            width="18"
            height="16"
            rx="3.5"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M7.5 9.5H16.5M7.5 13.5H12.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
        LogToCard
      </span>
      <span className="text-[11px] font-normal text-zinc-500">by Kontyra</span>
    </button>
  );

  const ThemeButton = (
    <button
      type="button"
      onClick={onToggleTheme}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Light mode' : 'Dark mode'}
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700 transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-950 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white cursor-pointer"
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );

  return (
    <>
      {/* Desktop Static Left Sidebar */}
      <aside
        aria-label="Primary sidebar navigation"
        className="hidden md:flex md:w-64 lg:w-68 shrink-0 flex-col justify-between md:sticky md:top-0 md:h-screen border-r border-zinc-200 bg-white dark:border-[#27272A] dark:bg-[#09090B] transition-colors duration-200"
      >
        <div className="flex flex-col min-h-0 overflow-y-auto p-5 space-y-6">
          {/* Brand + Theme Switch */}
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-zinc-200 dark:border-[#27272A]">
            {BrandLogo}
            {ThemeButton}
          </div>

          {/* Primary Workspace Pages */}
          <div>
            <div className="px-2.5 mb-2 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
              Workspace
            </div>
            <nav className="space-y-1">
              <button
                type="button"
                onClick={() => onNavigateHomeSection('top')}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
                  currentPage === 'home'
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-[#121215] dark:hover:text-white'
                }`}
              >
                <LayoutTemplate className="h-4 w-4 shrink-0" />
                <span className="truncate">Card Studio</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigatePage('explore')}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
                  currentPage === 'explore'
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-[#121215] dark:hover:text-white'
                }`}
              >
                <Globe className="h-4 w-4 shrink-0" />
                <span className="truncate">Explore</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigatePage('dashboard')}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
                  currentPage === 'dashboard'
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-[#121215] dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <LayoutDashboard className="h-4 w-4 shrink-0" />
                  <span className="truncate">Dashboard</span>
                </span>
                {isSignedIn && (
                  <span
                    className={`font-mono text-[11px] tabular-nums shrink-0 ${
                      currentPage === 'dashboard' ? 'opacity-80' : 'text-zinc-400'
                    }`}
                  >
                    {savedCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onNavigatePage('account')}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
                  currentPage === 'account'
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-[#121215] dark:hover:text-white'
                }`}
              >
                <User className="h-4 w-4 shrink-0" />
                <span className="truncate">Account</span>
              </button>

              <button
                type="button"
                onClick={onOpenDocs}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
                  currentPage === 'docs'
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-[#121215] dark:hover:text-white'
                }`}
              >
                <BookOpen className="h-4 w-4 shrink-0" />
                <span className="truncate">Docs &amp; Legal</span>
              </button>
            </nav>
          </div>

          {/* Studio Sections */}
          <div>
            <div className="px-2.5 mb-2 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
              Sections
            </div>
            <nav className="space-y-1">
              <button
                type="button"
                onClick={() => onNavigateHomeSection('how-it-works')}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-[#121215] dark:hover:text-white cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">How It Works</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateHomeSection('styles')}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-[#121215] dark:hover:text-white cursor-pointer"
              >
                <Layers className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Card Styles</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateHomeSection('pricing')}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-[#121215] dark:hover:text-white cursor-pointer"
              >
                <Tag className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Pricing</span>
              </button>
            </nav>
          </div>
        </div>

        {/* Sidebar Bottom User / Auth Footer */}
        <div className="border-t border-zinc-200 p-4 dark:border-[#27272A]">
          {isSignedIn ? (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => onNavigatePage('account')}
                className="flex w-full items-center gap-2.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-left transition-colors hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#121215] dark:hover:bg-zinc-800/80 cursor-pointer"
              >
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-zinc-950 text-xs font-bold text-white dark:bg-white dark:text-[#09090B]">
                  {(userLabel || 'U').replace(/^@/, '').charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                    {userLabel}
                  </div>
                  {providerLabel && (
                    <div className="truncate text-[11px] text-zinc-500">
                      {providerLabel}
                    </div>
                  )}
                </div>
              </button>

              <button
                type="button"
                onClick={() => void onSignOut()}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:bg-[#121215] dark:hover:text-white cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => onNavigatePage('signin')}
                className={`flex w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  currentPage === 'signin'
                    ? 'border-zinc-950 bg-zinc-100 text-zinc-950 dark:border-white dark:bg-[#121215] dark:text-white'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-900 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#121215] dark:text-[#FAFAFA] dark:hover:bg-zinc-800'
                }`}
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign in
              </button>
              <button
                type="button"
                onClick={() => onNavigatePage('signup')}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#09090B] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Create Account
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Compact Top Brand Header (Scrolls naturally so only bottom bar stays pinned) */}
      <header className="md:hidden flex items-center justify-between gap-3 border-b border-zinc-200 bg-white px-4 py-2.5 dark:border-[#27272A] dark:bg-[#09090B]">
        {BrandLogo}
        <div className="flex items-center gap-2">
          {ThemeButton}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-navigation-drawer"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-300"
          >
            <Menu className="h-4 w-4" />
          </button>
        </div>
      </header>

      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-50">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside
            id="mobile-navigation-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation"
            className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-zinc-200 bg-white p-5 shadow-xl dark:border-[#27272A] dark:bg-[#09090B]"
          >
            <div className="mb-6 flex items-center justify-between gap-3">
              {BrandLogo}
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 text-zinc-700 dark:border-[#27272A] dark:text-zinc-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav aria-label="Mobile sidebar navigation" className="flex-1 space-y-1">
              {([
                { page: 'home', label: 'Card Studio', icon: LayoutTemplate },
                { page: 'explore', label: 'Explore', icon: Globe },
                { page: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
                { page: 'account', label: 'Account', icon: User },
                { page: 'docs', label: 'Docs & Legal', icon: BookOpen },
              ] as const).map(({ page, label, icon: Icon }) => (
                <button
                  key={page}
                  type="button"
                  onClick={() => navigateMobile(page)}
                  className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium ${
                    currentPage === page
                      ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                      : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-[#121215]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                  {page === 'dashboard' && isSignedIn && (
                    <span className="ml-auto font-mono text-xs">{savedCount}</span>
                  )}
                </button>
              ))}
              {isSignedIn ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void onSignOut();
                  }}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-[#121215]"
                >
                  <LogOut className="h-4 w-4" />
                  Sign out
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => navigateMobile('signin')}
                    className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-[#121215]"
                  >
                    <LogIn className="h-4 w-4" />
                    Sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateMobile('signup')}
                    className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-[#121215]"
                  >
                    <UserPlus className="h-4 w-4" />
                    Create account
                  </button>
                </>
              )}
            </nav>
          </aside>
        </div>
      )}

      {/* Mobile Fixed Bottom Navigation Bar (Single compact pinned bar <= 10% viewport) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-zinc-200 bg-white/95 backdrop-blur-md dark:border-[#27272A] dark:bg-[#09090B]/95 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-4 h-14">
          <button
            type="button"
            onClick={() => onNavigateHomeSection('top')}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-w-0 min-h-[44px] px-1 text-[10px] font-medium transition-colors cursor-pointer ${
              currentPage === 'home'
                ? 'text-zinc-950 dark:text-white font-semibold'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            {currentPage === 'home' && (
              <span className="absolute top-0 inset-x-5 h-0.5 rounded-full bg-zinc-950 dark:bg-white" />
            )}
            <LayoutTemplate className="h-[18px] w-[18px] shrink-0" />
            <span className="truncate">Studio</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigatePage('dashboard')}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-w-0 min-h-[44px] px-1 text-[10px] font-medium transition-colors cursor-pointer ${
              currentPage === 'dashboard'
                ? 'text-zinc-950 dark:text-white font-semibold'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            {currentPage === 'dashboard' && (
              <span className="absolute top-0 inset-x-5 h-0.5 rounded-full bg-zinc-950 dark:bg-white" />
            )}
            <LayoutDashboard className="h-[18px] w-[18px] shrink-0" />
            <span className="truncate">Dashboard</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigatePage('explore')}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-w-0 min-h-[44px] px-1 text-[10px] font-medium transition-colors cursor-pointer ${
              currentPage === 'explore'
                ? 'text-zinc-950 dark:text-white font-semibold'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            {currentPage === 'explore' && (
              <span className="absolute top-0 inset-x-5 h-0.5 rounded-full bg-zinc-950 dark:bg-white" />
            )}
            <Globe className="h-[18px] w-[18px] shrink-0" />
            <span className="truncate">Explore</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigatePage(isSignedIn ? 'account' : 'signin')}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-w-0 min-h-[44px] px-1 text-[10px] font-medium transition-colors cursor-pointer ${
              currentPage === 'account' ||
              currentPage === 'signin' ||
              currentPage === 'signup'
                ? 'text-zinc-950 dark:text-white font-semibold'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            {(currentPage === 'account' ||
              currentPage === 'signin' ||
              currentPage === 'signup') && (
              <span className="absolute top-0 inset-x-5 h-0.5 rounded-full bg-zinc-950 dark:bg-white" />
            )}
            {isSignedIn ? (
              <User className="h-[18px] w-[18px] shrink-0" />
            ) : (
              <LogIn className="h-[18px] w-[18px] shrink-0" />
            )}
            <span className="truncate">{isSignedIn ? 'Account' : 'Sign in'}</span>
          </button>
        </div>
      </nav>
    </>
  );
};
