import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  BookOpen,
  Building2,
  Check,
  Code2,
  Coins,
  Globe,
  HelpCircle,
  Home,
  Inbox,
  Layers,
  LayoutDashboard,
  LayoutTemplate,
  Loader2,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Palette,
  ShieldCheck,
  Sparkles,
  Store,
  Sun,
  Tag,
  Ticket,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { AppPage } from '../types/routes';
import { apiGetNotifications, apiMarkNotificationsRead } from '../services/creditsApi';
import { UserNotification, WorkspacePlanTier } from '../types/credits';
import { BrandLogo as BrandLogoLockup } from './BrandLogo';
import { MOTION_EASE, MOTION_FAST, MOTION_SPRING } from './MotionPrimitives';
import {
  BOTTOM_NAV_UPDATED_EVENT,
  BottomNavItemId,
  loadBottomNavItems,
} from '../utils/bottomNav';

interface NavbarProps {
  isDark: boolean;
  currentPage: AppPage;
  isSignedIn: boolean;
  getAuthToken: () => Promise<string | null>;
  plan: WorkspacePlanTier;
  isOwner?: boolean;
  unreadOwnerCount?: number;
  userLabel: string | null;
  providerLabel: string | null;
  savedCount: number;
  creditBalance?: number | null;
  unlimitedCreditsEnabled?: boolean;
  loadingCredits?: boolean;
  onToggleTheme: () => void;
  onNavigateHomeSection: (sectionId?: string) => void;
  onNavigatePage: (page: AppPage) => void;
  onNavigateAccountPassword?: () => void;
  onNavigateSupport?: () => void;
  onOpenDocs: () => void;
  onSignOut: () => Promise<void>;
}

export const Navbar: React.FC<NavbarProps> = ({
  isDark,
  currentPage,
  isSignedIn,
  getAuthToken,
  plan,
  isOwner = false,
  unreadOwnerCount = 0,
  userLabel,
  providerLabel,
  savedCount,
  creditBalance = null,
  unlimitedCreditsEnabled = false,
  loadingCredits = false,
  onToggleTheme,
  onNavigateHomeSection,
  onNavigatePage,
  onNavigateAccountPassword,
  onNavigateSupport,
  onOpenDocs,
  onSignOut,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [bottomNavVisible, setBottomNavVisible] = useState(true);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsError, setNotificationsError] = useState<string | null>(null);
  const [markingNotification, setMarkingNotification] = useState<string | null>(null);
  const notificationsPanelRef = useRef<HTMLDivElement>(null);
  const notificationsRequestRef = useRef(false);
  const notificationsRevisionRef = useRef(0);
  const lastScrollY = useRef(0);
  const [bottomNavItems, setBottomNavItems] = useState<BottomNavItemId[]>(() =>
    loadBottomNavItems(isOwner)
  );

  useEffect(() => {
    setBottomNavItems(loadBottomNavItems(isOwner));
  }, [isOwner]);

  useEffect(() => {
    const sync = () => setBottomNavItems(loadBottomNavItems(isOwner));
    window.addEventListener(BOTTOM_NAV_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(BOTTOM_NAV_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [isOwner]);

  const refreshNotifications = useCallback(async () => {
    if (!isSignedIn || notificationsRequestRef.current) return;
    notificationsRequestRef.current = true;
    const requestRevision = notificationsRevisionRef.current;
    setNotificationsLoading(true);
    setNotificationsError(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Your session could not be verified. Please sign in again.');
      const result = await apiGetNotifications(token);
      if (requestRevision === notificationsRevisionRef.current) {
        setNotifications(result.notifications);
        setUnreadNotificationCount(result.unreadCount);
      }
    } catch (error) {
      if (requestRevision === notificationsRevisionRef.current) {
        setNotificationsError(
          error instanceof Error ? error.message : 'Could not load notifications.'
        );
      }
    } finally {
      notificationsRequestRef.current = false;
      setNotificationsLoading(false);
    }
  }, [getAuthToken, isSignedIn]);

  useEffect(() => {
    if (!isSignedIn) {
      setNotifications([]);
      setUnreadNotificationCount(0);
      setNotificationsError(null);
      setNotificationsOpen(false);
      return;
    }

    let timer: ReturnType<typeof setInterval> | undefined;
    const startPolling = () => {
      if (document.visibilityState !== 'visible' || timer) return;
      void refreshNotifications();
      timer = setInterval(() => {
        if (document.visibilityState === 'visible') void refreshNotifications();
      }, 60_000);
    };
    const stopPolling = () => {
      if (timer) clearInterval(timer);
      timer = undefined;
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') startPolling();
      else stopPolling();
    };

    startPolling();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      stopPolling();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isSignedIn, refreshNotifications]);

  useEffect(() => {
    if (!notificationsOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNotificationsOpen(false);
    };
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        notificationsPanelRef.current &&
        !notificationsPanelRef.current.contains(event.target as Node)
      ) {
        setNotificationsOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleOutsideClick);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [notificationsOpen]);

  const markNotificationRead = async (notificationId?: string) => {
    const key = notificationId || 'all';
    setMarkingNotification(key);
    setNotificationsError(null);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Your session could not be verified. Please sign in again.');
      const result = await apiMarkNotificationsRead(token, notificationId);
      notificationsRevisionRef.current += 1;
      setNotifications(result.notifications);
      setUnreadNotificationCount(result.unreadCount);
    } catch (error) {
      setNotificationsError(
        error instanceof Error ? error.message : 'Could not update notifications.'
      );
    } finally {
      setMarkingNotification(null);
    }
  };

  const NotificationsButton = (
    <button
      type="button"
      onClick={() => setNotificationsOpen((open) => !open)}
      aria-label={`Notifications${unreadNotificationCount ? `, ${unreadNotificationCount} unread` : ''}`}
      aria-haspopup="dialog"
      aria-expanded={notificationsOpen}
      aria-controls="notification-center"
      className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-300 dark:hover:bg-zinc-800"
    >
      <Bell className="h-4 w-4" aria-hidden="true" />
      {unreadNotificationCount > 0 && (
        <span className="absolute -right-1 -top-1 inline-flex min-w-[1.1rem] h-[1.1rem] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white">
          {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
        </span>
      )}
    </button>
  );

  useEffect(() => {
    const handleScroll = () => {
      const currentScrollY = window.scrollY;
      const scrollDelta = currentScrollY - lastScrollY.current;

      if (currentScrollY < 24 || mobileMenuOpen) {
        setBottomNavVisible(true);
      } else if (Math.abs(scrollDelta) > 8) {
        setBottomNavVisible(scrollDelta < 0);
      }

      lastScrollY.current = currentScrollY;
    };

    lastScrollY.current = window.scrollY;
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [mobileMenuOpen]);

  const navigateMobile = (page: AppPage) => {
    setMobileMenuOpen(false);
    onNavigatePage(page);
  };

  const navigateMobileSection = (sectionId?: string) => {
    setMobileMenuOpen(false);
    onNavigateHomeSection(sectionId);
  };

  const BrandLogo = (
    <button
      type="button"
      onClick={() => onNavigateHomeSection('top')}
      className="flex items-center gap-2 min-w-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-white rounded-md cursor-pointer"
    >
      <BrandLogoLockup showSublabel={false} />
    </button>
  );

  const ThemeButton = (
    <button
      type="button"
      onClick={onToggleTheme}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Light mode' : 'Dark mode'}
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700 transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-950 active:scale-95 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white cursor-pointer"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={isDark ? 'sun' : 'moon'}
          initial={{ opacity: 0, rotate: -35, scale: 0.75 }}
          animate={{ opacity: 1, rotate: 0, scale: 1 }}
          exit={{ opacity: 0, rotate: 35, scale: 0.75 }}
          transition={MOTION_FAST}
          className="inline-flex items-center justify-center"
        >
          {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </motion.span>
      </AnimatePresence>
    </button>
  );

  const navBtnClass = (active: boolean) =>
    `relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
      active
        ? 'text-white dark:text-[#09090B]'
        : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-[#121215] dark:hover:text-white'
    }`;

  const ActiveNavPill = ({ active }: { active: boolean }) =>
    active ? (
      <motion.span
        layoutId="desktop-sidebar-active"
        transition={MOTION_SPRING}
        className="absolute inset-0 rounded-lg bg-zinc-950 dark:bg-white"
      />
    ) : null;

  return (
    <>
      {/* Desktop Static Left Sidebar */}
      <aside
        aria-label="Primary sidebar navigation"
        className="hidden md:flex md:w-64 shrink-0 flex-col justify-between md:sticky md:top-0 md:h-screen border-r border-zinc-200/80 liquid-glass-subtle dark:border-white/10 transition-colors duration-200"
      >
        <div className="flex flex-col min-h-0 overflow-y-auto px-4 py-5 space-y-6">
          {/* Brand + Theme Switch */}
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-zinc-200/80 dark:border-[#27272A]">
            {BrandLogo}
            <div className="flex items-center gap-1.5">
              {isSignedIn && NotificationsButton}
              {ThemeButton}
            </div>
          </div>

          {isSignedIn ? (
            <>
              {/* Authenticated Workspace Experience */}
              <div>
                <div className="mb-2 flex items-center justify-between px-2.5">
                  <span className="text-[11px] font-medium tracking-wide text-zinc-400 dark:text-zinc-500">
                    Workspace
                  </span>
                </div>
                <nav className="space-y-1">
                  <button
                    type="button"
                    onClick={() => onNavigatePage('studio')}
                    className={navBtnClass(currentPage === 'studio')}
                  >
                    <ActiveNavPill active={currentPage === 'studio'} />
                    <LayoutTemplate className="relative z-10 h-4 w-4 shrink-0" />
                    <span className="relative z-10 truncate">Studio</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigatePage('scratch')}
                    className={navBtnClass(currentPage === 'scratch')}
                  >
                    <ActiveNavPill active={currentPage === 'scratch'} />
                    <Ticket className="relative z-10 h-4 w-4 shrink-0" />
                    <span className="relative z-10 truncate">Scratch Cards</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigatePage('dashboard')}
                    className={`relative flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
                      currentPage === 'dashboard'
                        ? 'text-white dark:text-[#09090B]'
                        : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-[#121215] dark:hover:text-white'
                    }`}
                  >
                    <ActiveNavPill active={currentPage === 'dashboard'} />
                    <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                      <LayoutDashboard className="h-4 w-4 shrink-0" />
                      <span className="truncate">Dashboard</span>
                    </span>
                    <span
                      className={`relative z-10 font-mono text-[11px] tabular-nums shrink-0 ${
                        currentPage === 'dashboard' ? 'opacity-80' : 'text-zinc-400'
                      }`}
                    >
                      {savedCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigatePage('credits')}
                    aria-label={
                      currentPage === 'dashboard'
                        ? 'Open Credits'
                        : `Credits: ${unlimitedCreditsEnabled ? 'unlimited' : creditBalance ?? (loadingCredits ? 'loading' : 'unavailable')} remaining`
                    }
                    className={`relative flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
                      currentPage === 'credits'
                        ? 'text-white dark:text-[#09090B]'
                        : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-[#121215] dark:hover:text-white'
                    }`}
                  >
                    <ActiveNavPill active={currentPage === 'credits'} />
                    <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                      <Coins className="h-4 w-4 shrink-0" />
                      <span className="truncate">Credits</span>
                    </span>
                    {currentPage !== 'dashboard' && (
                      <span className="relative z-10 shrink-0 font-mono text-[11px] tabular-nums">
                        {unlimitedCreditsEnabled
                          ? '∞'
                          : creditBalance ?? (loadingCredits ? '…' : '—')}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigatePage('pricing')}
                    className={navBtnClass(currentPage === 'pricing')}
                  >
                    <ActiveNavPill active={currentPage === 'pricing'} />
                    <Sparkles className="relative z-10 h-4 w-4 shrink-0 text-amber-500" />
                    <span className="relative z-10 truncate">Pricing &amp; Plans</span>
                  </button>

                  {(plan === 'pro' || plan === 'business') && (
                    <button
                      type="button"
                      onClick={() => onNavigatePage('brand-kit')}
                      className={navBtnClass(currentPage === 'brand-kit')}
                    >
                      <ActiveNavPill active={currentPage === 'brand-kit'} />
                      <Palette className="relative z-10 h-4 w-4 shrink-0" />
                      <span className="relative z-10 truncate">Brand Kit</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onNavigatePage('explore')}
                    className={navBtnClass(currentPage === 'explore' || currentPage === 'profile')}
                  >
                    <ActiveNavPill active={currentPage === 'explore' || currentPage === 'profile'} />
                    <Globe className="relative z-10 h-4 w-4 shrink-0" />
                    <span className="relative z-10 truncate">Explore</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigatePage('close-friends')}
                    className={navBtnClass(currentPage === 'close-friends')}
                  >
                    <ActiveNavPill active={currentPage === 'close-friends'} />
                    <Users className="relative z-10 h-4 w-4 shrink-0" />
                    <span className="relative z-10 truncate">Close Friends</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigatePage('teams')}
                    className={navBtnClass(currentPage === 'teams' || currentPage === 'team-profile')}
                  >
                    <ActiveNavPill active={currentPage === 'teams' || currentPage === 'team-profile'} />
                    <Building2 className="relative z-10 h-4 w-4 shrink-0" />
                    <span className="relative z-10 truncate">Teams</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigatePage('marketplace')}
                    className={navBtnClass(currentPage === 'marketplace')}
                  >
                    <ActiveNavPill active={currentPage === 'marketplace'} />
                    <Store className="relative z-10 h-4 w-4 shrink-0" />
                    <span className="relative z-10 truncate">Marketplace</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigatePage('feedback')}
                    className={navBtnClass(currentPage === 'feedback')}
                  >
                    <ActiveNavPill active={currentPage === 'feedback'} />
                    <MessageSquare className="relative z-10 h-4 w-4 shrink-0" />
                    <span className="relative z-10 truncate">Feedback</span>
                  </button>

                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => onNavigatePage('admin')}
                      className={`relative flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
                        currentPage === 'admin'
                          ? 'text-white dark:text-[#09090B]'
                          : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-[#121215] dark:hover:text-white'
                      }`}
                    >
                      <ActiveNavPill active={currentPage === 'admin'} />
                      <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                        <Inbox className="h-4 w-4 shrink-0" />
                        <span className="truncate">Admin</span>
                      </span>
                      {unreadOwnerCount > 0 && (
                        <span
                          className={`relative z-10 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums shrink-0 ${
                            currentPage === 'admin'
                              ? 'bg-white/20 text-white dark:bg-[#09090B]/15 dark:text-[#09090B]'
                              : 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                          }`}
                        >
                          {unreadOwnerCount}
                        </span>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onNavigatePage('account')}
                    className={navBtnClass(currentPage === 'account')}
                  >
                    <ActiveNavPill active={currentPage === 'account'} />
                    <User className="relative z-10 h-4 w-4 shrink-0" />
                    <span className="relative z-10 truncate">Account</span>
                  </button>
                </nav>
              </div>

              <div>
                <div className="px-2.5 mb-2 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                  Resources
                </div>
                <nav className="space-y-1">
                  <button
                    type="button"
                    onClick={() => onNavigateHomeSection('top')}
                    className={navBtnClass(currentPage === 'home')}
                  >
                    <ActiveNavPill active={currentPage === 'home'} />
                    <Home className="relative z-10 h-4 w-4 shrink-0" />
                    <span className="relative z-10 truncate">Landing Page</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigatePage('developers')}
                    className={navBtnClass(currentPage === 'developers')}
                  >
                    <ActiveNavPill active={currentPage === 'developers'} />
                    <Code2 className="relative z-10 h-4 w-4 shrink-0" />
                    <span className="relative z-10 truncate">Developers</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenDocs}
                    className={navBtnClass(currentPage === 'docs')}
                  >
                    <ActiveNavPill active={currentPage === 'docs'} />
                    <BookOpen className="relative z-10 h-4 w-4 shrink-0" />
                    <span className="relative z-10 truncate">Documentation</span>
                  </button>
                </nav>
              </div>
            </>
          ) : (
            <>
              {/* Signed-Out Public Website Navigation */}
              <div>
                <div className="px-2.5 mb-2 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                  Discover
                </div>
                <nav className="space-y-1">
                  <button
                    type="button"
                    onClick={() => onNavigateHomeSection('top')}
                    className={navBtnClass(currentPage === 'home')}
                  >
                    <ActiveNavPill active={currentPage === 'home'} />
                    <Home className="relative z-10 h-4 w-4 shrink-0" />
                    <span className="relative z-10 truncate">Overview</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigatePage('scratch')}
                    className={navBtnClass(currentPage === 'scratch')}
                  >
                    <ActiveNavPill active={currentPage === 'scratch'} />
                    <Ticket className="relative z-10 h-4 w-4 shrink-0" />
                    <span className="relative z-10 truncate">Scratch Cards</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigatePage('explore')}
                    className={navBtnClass(currentPage === 'explore' || currentPage === 'profile')}
                  >
                    <ActiveNavPill active={currentPage === 'explore' || currentPage === 'profile'} />
                    <Globe className="relative z-10 h-4 w-4 shrink-0" />
                    <span className="relative z-10 truncate">Explore</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigatePage('marketplace')}
                    className={navBtnClass(currentPage === 'marketplace')}
                  >
                    <ActiveNavPill active={currentPage === 'marketplace'} />
                    <Store className="relative z-10 h-4 w-4 shrink-0" />
                    <span className="relative z-10 truncate">Templates</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigatePage('feedback')}
                    className={navBtnClass(currentPage === 'feedback')}
                  >
                    <ActiveNavPill active={currentPage === 'feedback'} />
                    <MessageSquare className="relative z-10 h-4 w-4 shrink-0" />
                    <span className="relative z-10 truncate">Feedback</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigatePage('developers')}
                    className={navBtnClass(currentPage === 'developers')}
                  >
                    <ActiveNavPill active={currentPage === 'developers'} />
                    <Code2 className="relative z-10 h-4 w-4 shrink-0" />
                    <span className="relative z-10 truncate">Developers</span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenDocs}
                    className={navBtnClass(currentPage === 'docs')}
                  >
                    <ActiveNavPill active={currentPage === 'docs'} />
                    <BookOpen className="relative z-10 h-4 w-4 shrink-0" />
                    <span className="relative z-10 truncate">Documentation</span>
                  </button>
                </nav>
              </div>

              <div>
                <div className="px-2.5 mb-2 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                  Product Information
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
                    onClick={() => onNavigateHomeSection('benefits')}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-[#121215] dark:hover:text-white cursor-pointer"
                  >
                    <Layers className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Key Benefits</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateHomeSection('pricing')}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-[#121215] dark:hover:text-white cursor-pointer"
                  >
                    <Tag className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Pricing</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateHomeSection('faq')}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-[#121215] dark:hover:text-white cursor-pointer"
                  >
                    <HelpCircle className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">FAQ</span>
                  </button>
                </nav>
              </div>
            </>
          )}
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

      {/* Mobile Top Brand Header */}
      <header className="md:hidden sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-zinc-200/80 liquid-glass-subtle px-4 py-2.5 dark:border-white/10">
        {BrandLogo}
        <div className="flex items-center gap-2">
          {isSignedIn && NotificationsButton}
          {ThemeButton}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-navigation-drawer"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <Menu className="h-4 w-4" />
          </button>
        </div>
      </header>

      <AnimatePresence>
        {isSignedIn && notificationsOpen && (
          <motion.div
            key="notification-center"
            ref={notificationsPanelRef}
            id="notification-center"
            role="dialog"
            aria-label="Notifications"
            aria-modal="false"
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={MOTION_FAST}
            className="fixed right-3 top-14 z-[60] flex max-h-[min(34rem,calc(100dvh-4.5rem))] w-[min(24rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border liquid-glass shadow-2xl"
          >
          <div className="flex items-center justify-between gap-3 border-b border-zinc-200 px-4 py-3 dark:border-[#27272A]">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold">Notifications</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {unreadNotificationCount
                  ? `${unreadNotificationCount} unread`
                  : 'You’re all caught up'}
              </p>
            </div>
            {unreadNotificationCount > 0 && (
              <button
                type="button"
                onClick={() => void markNotificationRead()}
                disabled={markingNotification !== null}
                className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                {markingNotification === 'all' ? 'Marking…' : 'Mark all read'}
              </button>
            )}
          </div>

          <div className="min-h-0 overflow-y-auto overscroll-contain">
            {notificationsError && (
              <div role="alert" className="m-3 rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-200">
                <p>{notificationsError}</p>
                <button
                  type="button"
                  onClick={() => void refreshNotifications()}
                  className="mt-2 font-semibold underline underline-offset-2"
                >
                  Try again
                </button>
              </div>
            )}
            {notificationsLoading && notifications.length === 0 ? (
              <div className="flex items-center justify-center gap-2 px-4 py-10 text-sm text-zinc-500" role="status">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Loading notifications…
              </div>
            ) : notifications.length === 0 && !notificationsError ? (
              <p className="px-4 py-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
                No notifications yet.
              </p>
            ) : (
              <ul className="divide-y divide-zinc-100 dark:divide-[#27272A]">
                {[...notifications]
                  .sort((a, b) => b.createdAtMs - a.createdAtMs)
                  .slice(0, 10)
                  .map((notification) => (
                    <li
                      key={notification.id}
                      className={`flex min-w-0 items-start gap-3 px-4 py-3 ${
                        notification.read ? '' : 'bg-blue-50/60 dark:bg-blue-950/20'
                      }`}
                    >
                      <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                        notification.read ? 'bg-transparent' : 'bg-blue-600'
                      }`} aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-medium text-zinc-900 dark:text-zinc-100">
                          {notification.title}
                        </p>
                        <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-zinc-600 dark:text-zinc-400">
                          {notification.message}
                        </p>
                        <p className="mt-1 text-xs text-zinc-400 dark:text-zinc-500">
                          {new Date(notification.createdAtMs).toLocaleString()}
                        </p>
                        {(notification.type === 'account_security' ||
                          notification.referenceId === 'set_password_reminder') &&
                          onNavigateAccountPassword && (
                            <button
                              type="button"
                              onClick={() => {
                                if (!notification.read) {
                                  void markNotificationRead(notification.id);
                                }
                                setNotificationsOpen(false);
                                onNavigateAccountPassword();
                              }}
                              className="mt-2 inline-flex min-h-8 items-center rounded-md bg-zinc-950 px-2.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
                            >
                              Set password
                            </button>
                          )}
                        {notification.type === 'support_reply' && onNavigateSupport && (
                          <button
                            type="button"
                            onClick={() => {
                              if (!notification.read) {
                                void markNotificationRead(notification.id);
                              }
                              setNotificationsOpen(false);
                              onNavigateSupport();
                            }}
                            className="mt-2 inline-flex min-h-8 items-center rounded-md border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-900 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                          >
                            View replies
                          </button>
                        )}
                      </div>
                      {!notification.read && (
                        <button
                          type="button"
                          aria-label={`Mark “${notification.title}” as read`}
                          title="Mark as read"
                          disabled={markingNotification !== null}
                          onClick={() => void markNotificationRead(notification.id)}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900 disabled:opacity-50 dark:hover:bg-zinc-700 dark:hover:text-white"
                        >
                          <Check className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </li>
                  ))}
              </ul>
            )}
          </div>
          {notificationsLoading && notifications.length > 0 && (
            <div className="border-t border-zinc-100 px-4 py-2 text-xs text-zinc-500 dark:border-[#27272A]" role="status">
              Updating…
            </div>
          )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div key="mobile-drawer-root" className="md:hidden fixed inset-0 z-50">
            <motion.button
              type="button"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={MOTION_FAST}
              className="absolute inset-0 bg-black/40 backdrop-blur-[1px]"
              aria-label="Close navigation menu"
              onClick={() => setMobileMenuOpen(false)}
            />
            <motion.aside
              id="mobile-navigation-drawer"
              role="dialog"
              aria-modal="true"
              aria-label="Mobile navigation"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.24, ease: MOTION_EASE }}
              className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-zinc-200/80 liquid-glass p-5 shadow-xl dark:border-white/10 overflow-y-auto"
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

            {isSignedIn ? (
              <nav aria-label="Mobile workspace navigation" className="flex-1 space-y-1">
                {([
                  { page: 'studio', label: 'Studio', icon: LayoutTemplate },
                  { page: 'scratch', label: 'Scratch Cards', icon: Ticket },
                  { page: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
                  { page: 'credits', label: 'Credits', icon: Coins },
                  ...(plan === 'pro' || plan === 'business'
                    ? ([{ page: 'brand-kit', label: 'Brand Kit', icon: Palette }] as const)
                    : []),
                  { page: 'explore', label: 'Explore', icon: Globe },
                  { page: 'close-friends', label: 'Close Friends', icon: Users },
                  { page: 'teams', label: 'Teams', icon: Building2 },
                  { page: 'marketplace', label: 'Marketplace', icon: Store },
                  { page: 'feedback', label: 'Feedback', icon: MessageSquare },
                    ...(isOwner
                      ? ([{ page: 'admin', label: 'Admin', icon: ShieldCheck }] as const)
                      : []),
                  { page: 'account', label: 'Account', icon: User },
                  { page: 'home', label: 'Landing Page', icon: Home },
                  { page: 'developers', label: 'Developers', icon: Code2 },
                  { page: 'docs', label: 'Documentation', icon: BookOpen },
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
                    {page === 'dashboard' && (
                      <span className="ml-auto font-mono text-xs tabular-nums">{savedCount}</span>
                    )}
                    {page === 'credits' && currentPage !== 'dashboard' && (
                      <span className="ml-auto font-mono text-xs tabular-nums">
                        {unlimitedCreditsEnabled
                          ? '∞'
                          : creditBalance ?? (loadingCredits ? '…' : '—')}
                      </span>
                    )}
                    {page === 'admin' && unreadOwnerCount > 0 && (
                      <span className="ml-auto font-mono text-xs font-bold tabular-nums">
                        {unreadOwnerCount}
                      </span>
                    )}
                  </button>
                ))}
                <div className="pt-3 mt-3 border-t border-zinc-200 dark:border-[#27272A]">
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
                </div>
              </nav>
            ) : (
              <nav aria-label="Mobile public navigation" className="flex-1 space-y-1">
                <button
                  type="button"
                  onClick={() => navigateMobile('home')}
                  className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium ${
                    currentPage === 'home'
                      ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                      : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-[#121215]'
                  }`}
                >
                  <Home className="h-4 w-4" />
                  Overview
                </button>
                <button
                  type="button"
                  onClick={() => navigateMobile('scratch')}
                  className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium ${
                    currentPage === 'scratch'
                      ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                      : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-[#121215]'
                  }`}
                >
                  <Ticket className="h-4 w-4" />
                  Scratch Cards
                </button>
                <button
                  type="button"
                  onClick={() => navigateMobile('explore')}
                  className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium ${
                    currentPage === 'explore'
                      ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                      : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-[#121215]'
                  }`}
                >
                  <Globe className="h-4 w-4" />
                  Explore
                </button>
                <button
                  type="button"
                  onClick={() => navigateMobileSection('how-it-works')}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-[#121215]"
                >
                  <Sparkles className="h-4 w-4" />
                  Product Information
                </button>
                <button
                  type="button"
                  onClick={() => navigateMobileSection('benefits')}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-[#121215]"
                >
                  <Layers className="h-4 w-4" />
                  Key Benefits
                </button>
                <button
                  type="button"
                  onClick={() => navigateMobileSection('pricing')}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-[#121215]"
                >
                  <Tag className="h-4 w-4" />
                  Pricing
                </button>
                <button
                  type="button"
                  onClick={() => navigateMobile('developers')}
                  className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium ${
                    currentPage === 'developers'
                      ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                      : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-[#121215]'
                  }`}
                >
                  <Code2 className="h-4 w-4" />
                  Developers
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenDocs();
                  }}
                  className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium ${
                    currentPage === 'docs'
                      ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                      : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-[#121215]'
                  }`}
                >
                  <BookOpen className="h-4 w-4" />
                  Documentation
                </button>
                <button
                  type="button"
                  onClick={() => navigateMobileSection('faq')}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-[#121215]"
                >
                  <HelpCircle className="h-4 w-4" />
                  FAQ
                </button>

                <div className="pt-3 mt-3 space-y-2 border-t border-zinc-200 dark:border-[#27272A]">
                  <button
                    type="button"
                    onClick={() => navigateMobile('signin')}
                    className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-zinc-200 px-3 text-sm font-medium text-zinc-800 hover:bg-zinc-100 dark:border-[#27272A] dark:text-zinc-200 dark:hover:bg-[#121215]"
                  >
                    <LogIn className="h-4 w-4" />
                    Sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateMobile('signup')}
                    className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#09090B] px-3 text-sm font-semibold text-white dark:bg-white dark:text-[#09090B]"
                  >
                    <UserPlus className="h-4 w-4" />
                    Create account
                  </button>
                </div>
              </nav>
            )}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Mobile Fixed Bottom Navigation Bar — ONLY for Signed-In Workspace Experience */}
      {isSignedIn && (
        <nav
          aria-label="Mobile bottom navigation"
          aria-hidden={!bottomNavVisible}
          inert={!bottomNavVisible}
          className={`md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-zinc-200/80 liquid-glass-subtle dark:border-white/10 pb-[env(safe-area-inset-bottom)] transition-transform duration-300 ease-out motion-reduce:transition-none ${
            bottomNavVisible || mobileMenuOpen
              ? 'translate-y-0'
              : 'translate-y-full pointer-events-none'
          }`}
        >
          <div
            className={`grid h-14 ${
              bottomNavItems.length === 3
                ? 'grid-cols-3'
                : bottomNavItems.length === 4
                  ? 'grid-cols-4'
                  : 'grid-cols-5'
            }`}
          >
            {bottomNavItems.map((itemId) => {
              const isActive =
                itemId === 'explore'
                  ? currentPage === 'explore' || currentPage === 'profile'
                  : itemId === 'teams'
                    ? currentPage === 'teams' || currentPage === 'team-profile'
                    : itemId === 'admin'
                      ? currentPage === 'admin' ||
                        currentPage === 'inbox' ||
                        currentPage === 'background-admin'
                      : currentPage === itemId;
              const config: Record<
                BottomNavItemId,
                { label: string; ariaLabel?: string; Icon: React.ComponentType<{ className?: string }> }
              > = {
                studio: { label: 'Studio', Icon: LayoutTemplate },
                dashboard: { label: 'Dashboard', Icon: LayoutDashboard },
                explore: { label: 'Explore', Icon: Globe },
                credits: {
                  label:
                    currentPage === 'dashboard'
                      ? 'Credits'
                      : unlimitedCreditsEnabled
                        ? '∞ credits'
                        : creditBalance !== null
                          ? `${creditBalance} cr`
                          : 'Credits',
                  ariaLabel:
                    currentPage === 'dashboard'
                      ? 'Open Credits'
                      : `Credits: ${unlimitedCreditsEnabled ? 'unlimited' : creditBalance ?? (loadingCredits ? 'loading' : 'unavailable')} remaining`,
                  Icon: Coins,
                },
                account: { label: 'Account', Icon: User },
                teams: { label: 'Teams', Icon: Building2 },
                scratch: { label: 'Scratch', Icon: Ticket },
                'close-friends': { label: 'Friends', Icon: Users },
                marketplace: { label: 'Templates', Icon: Store },
                'brand-kit': { label: 'Brand Kit', Icon: Palette },
                feedback: { label: 'Feedback', Icon: MessageSquare },
                changelog: { label: 'Updates', Icon: Sparkles },
                pricing: { label: 'Pricing', Icon: Tag },
                admin: { label: 'Admin', Icon: ShieldCheck },
              };
              const { label, ariaLabel, Icon } = config[itemId];
              return (
                <button
                  key={itemId}
                  type="button"
                  onClick={() => onNavigatePage(itemId)}
                  aria-label={ariaLabel}
                  className={`relative flex flex-col items-center justify-center gap-0.5 min-w-0 min-h-[44px] px-1 text-[10px] font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'text-zinc-950 dark:text-white font-semibold'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="mobile-bottom-active-bar"
                      transition={MOTION_SPRING}
                      className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-zinc-950 dark:bg-white"
                    />
                  )}
                  <span className="relative">
                    <Icon className="h-[18px] w-[18px] shrink-0" />
                    {itemId === 'admin' && unreadOwnerCount > 0 && (
                      <span
                        aria-hidden="true"
                        className="absolute -right-1.5 -top-1 h-2 w-2 rounded-full bg-red-600"
                      />
                    )}
                  </span>
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </>
  );
};
