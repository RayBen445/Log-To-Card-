import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig } from 'motion/react';
import {
  browserLocalPersistence,
  onAuthStateChanged,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { LayoutTemplate } from 'lucide-react';
import { hasStaffAccess, resolveEffectiveRole } from './types/roles';
import { CookieBanner } from './components/CookieBanner';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FeedbackNudge } from './components/FeedbackNudge';
import { PageTransition } from './components/MotionPrimitives';
import { ProAccessNotice } from './components/ProAccessNotice';
import { FaqSection } from './components/FaqSection';
import { Footer } from './components/Footer';
import { HeroPlayground } from './components/HeroPlayground';
import { LandingCtaBanner, LandingHeroSection } from './components/LandingHeroSection';
import { Navbar } from './components/Navbar';
import { PlanTier, PricingSection } from './components/PricingSection';
import { QuickClipModal } from './components/QuickClipModal';
import { RestrictedAccountGate } from './components/RestrictedAccountGate';
import { StylesAndFeaturesSection } from './components/StylesAndFeaturesSection';
import { WallOfCardsSection } from './components/WallOfCardsSection';
import { WorkflowSection } from './components/WorkflowSection';
import { auth, googleProvider } from './lib/firebase';
import { AccountPage } from './pages/AccountPage';
import { AdminPage } from './pages/AdminPage';
import { AuthPage } from './pages/AuthPage';
import { BrandKitPage } from './pages/BrandKitPage';
import { DevelopersPage } from './pages/DevelopersPage';
import { ChangelogPage } from './pages/ChangelogPage';
import { CreatorProfilePage } from './pages/CreatorProfilePage';
import { CreditsPage } from './pages/CreditsPage';
import { CloseFriendsPage } from './pages/CloseFriendsPage';
import { TeamProfilePage } from './pages/TeamProfilePage';
import { TeamsPage } from './pages/TeamsPage';
import { DashboardPage } from './pages/DashboardPage';
import { DocsPage } from './pages/DocsPage';
import { EmbedCardPage } from './pages/EmbedCardPage';
import { ExplorePage } from './pages/ExplorePage';
import { FeedbackPage } from './pages/FeedbackPage';
import { MarketplacePage } from './pages/MarketplacePage';
import { PricingPage } from './pages/PricingPage';
import { ScratchCardPage } from './pages/ScratchCardPage';
import { SharedCardPage } from './pages/SharedCardPage';
import {
  apiChangePassword,
  apiCreateFolder,
  apiDeleteCard,
  apiDeleteFolder,
  apiDeleteMedia,
  apiDuplicateCardWithCredits,
  apiGetCards,
  apiGetFolders,
  apiGetKontyraStatus,
  apiGetOwnerMessages,
  apiGetServerSession,
  apiGetStorageStatus,
  apiGetTeams,
  apiKontyraLogout,
  apiPatchCard,
  apiRenewCardRetention,
  apiRestoreCardVersion,
  apiSaveCardWithCredits,
  apiSignIn,
  apiSignUp,
  apiSyncOAuthProfile,
  apiTrackCardEvent,
  apiUpdateAccount,
  apiUpdateCard,
  apiUploadCardPng,
  attachFirestoreCardImage,
  CreatorSocialLinks,
  deleteSavedCard,
  ensureUserWorkspace,
  saveCardToLibrary,
  SavedCardRecord,
  ServerCard,
  ServerUser,
  setFirestoreCardArchived,
  setFirestoreCardVisibility,
  StorageStatus,
  subscribeSavedCards,
  updateFirebasePrivateProfile,
  updateWorkspacePreferences,
  apiSaveTeamBrandKitPreset,
  apiDeleteTeamBrandKitPreset,
} from './services/cardRepository';
import {
  apiGetCreditSummary,
  apiVerifyPaystackTransaction,
  createIdempotencyKey,
} from './services/creditsApi';
import {
  BUSINESS_SAVED_CARD_LIMIT,
  CreditSummary,
  PRO_SAVED_CARD_LIMIT,
  STARTER_SAVED_CARD_LIMIT,
} from './types/credits';
import {
  BrandKitConfig,
  CARD_THEMES,
  CardBadgePreference,
  CardMode,
  CardOwnerBadge,
  CardState,
  CardThemeId,
  CardVisibility,
  DEFAULT_BRAND_KIT,
  FolderRecord,
  resolveCardLayout,
  stripAttributionAt,
  TeamMemberRole,
  TeamWorkspace,
} from './types/card';
import { AdminTab, AppPage, ClipQueryParams, DocPageId, ParsedRoute, parsePathname } from './types/routes';
import {
  BOTTOM_NAV_STORAGE_KEY,
  BottomNavItemId,
  loadBottomNavItems,
  saveBottomNavItems,
} from './utils/bottomNav';
import { registerAllStoredCustomFonts } from './utils/customFonts';
import { renderCardPngForUpload, renderCardToDataUrl } from './utils/exportCardPng';

const INITIAL_CARD_STATE: CardState = {
  quote: 'Running a milestone beats jogging a few steps',
  author: '',
  theme: 'midnight-dark',
  font: 'sans',
  aspectRatio: '1:1',
  showWatermark: true,
  visibility: 'private',
  mode: 'quote',
  shapes: [],
};

function MainApp() {
  const quoteInputRef = useRef<HTMLTextAreaElement | null>(null);
  const localThemePreferenceRef = useRef(true);
  const themeSyncSequenceRef = useRef(0);
  const bottomNavSyncSequenceRef = useRef(0);

  const [route, setRoute] = useState<ParsedRoute>(() => {
    if (typeof window === 'undefined') return { page: 'home', docSection: 'docs' };
    return parsePathname(window.location.pathname, window.location.search);
  });

  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = window.localStorage.getItem('logtocard_theme');
    return saved ? saved === 'dark' : true;
  });
  localThemePreferenceRef.current = isDark;

  const [showCookieBanner, setShowCookieBanner] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.localStorage.getItem('logtocard_cookie_notice') !== 'dismissed';
  });

  const [card, setCard] = useState<CardState>(INITIAL_CARD_STATE);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [quickClipOpen, setQuickClipOpen] = useState(false);
  const [clipBanner, setClipBanner] = useState<string | null>(null);
  const [pendingClip, setPendingClip] = useState<ClipQueryParams | null>(() => {
    if (typeof window === 'undefined') return null;
    const initial = parsePathname(window.location.pathname, window.location.search);
    if (initial.clipQuery) return initial.clipQuery;
    try {
      const raw = window.sessionStorage.getItem('logtocard_pending_clip');
      return raw ? (JSON.parse(raw) as ClipQueryParams) : null;
    } catch {
      return null;
    }
  });

  // Firebase Auth & Workspace state
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [fbWorkspace, setFbWorkspace] = useState<{
    plan: PlanTier;
    customWatermark: string;
    brandKit?: BrandKitConfig;
  }>({ plan: 'starter', customWatermark: '', brandKit: DEFAULT_BRAND_KIT });
  const [authReady, setAuthReady] = useState(false);

  // Server bearer auth state
  const [serverToken, setServerToken] = useState<string | null>(null);
  const [serverUser, setServerUser] = useState<ServerUser | null>(null);
  const [serverAuthReady, setServerAuthReady] = useState(false);

  // Workspace Libraries, Folders & Teams
  const [savedCards, setSavedCards] = useState<SavedCardRecord[]>([]);
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [teams, setTeams] = useState<TeamWorkspace[]>([]);
  const [activeTeamId, setActiveTeamId] = useState<string | null>(null);
  const [storageStatus, setStorageStatus] = useState<StorageStatus>({
    r2Configured: false,
    publicUrlConfigured: false,
    bucketName: 'kontyra-media',
    folderPrefix: 'logtocard',
  });
  const [creditSummary, setCreditSummary] = useState<CreditSummary | null>(null);
  const [loadingCredits, setLoadingCredits] = useState(false);
  const [showFeedbackNudge, setShowFeedbackNudge] = useState(false);
  const [showProAccessNotice, setShowProAccessNotice] = useState(false);
  const [upgradeTargetPlan, setUpgradeTargetPlan] = useState<'pro' | 'business'>('pro');
  const [upgradeBusinessSeats, setUpgradeBusinessSeats] = useState<number>(5);
  const [upgradeLimitContext, setUpgradeLimitContext] = useState<{
    kind: 'storage' | 'credits' | 'general';
    message?: string;
  } | undefined>(undefined);
  const [billingVerifyBanner, setBillingVerifyBanner] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);
  const [passwordBannerDismissed, setPasswordBannerDismissed] = useState(false);
  const verifiedPaystackRefsRef = useRef<Set<string>>(new Set());
  const oauthAutoSyncAttemptedRef = useRef<Set<string>>(new Set());

  const promptForFeedback = useCallback(() => {
    setShowProAccessNotice(false);
    const now = Date.now();
    try {
      const lastPromptAt = Number(
        window.localStorage.getItem('logtocard_feedback_prompt_last_shown')
      );
      if (Number.isFinite(lastPromptAt) && lastPromptAt > 0 && now - lastPromptAt < 7 * 24 * 60 * 60 * 1000) {
        return;
      }
      window.localStorage.setItem(
        'logtocard_feedback_prompt_last_shown',
        String(now)
      );
    } catch {
      // Continue if local storage is unavailable.
    }
    setShowFeedbackNudge(true);
  }, []);
  const handleRequestProAccess = useCallback(
    (
      targetPlan: 'pro' | 'business' = 'pro',
      limitCtx?: { kind: 'storage' | 'credits' | 'general'; message?: string },
      businessSeats?: number
    ) => {
      setShowFeedbackNudge(false);
      setUpgradeTargetPlan(targetPlan);
      setUpgradeLimitContext(limitCtx);
      setUpgradeBusinessSeats(
        typeof businessSeats === 'number' && Number.isFinite(businessSeats)
          ? Math.min(100, Math.max(5, Math.round(businessSeats)))
          : 5
      );
      setShowProAccessNotice(true);
    },
    []
  );

  useEffect(() => {
    setShowFeedbackNudge(false);
    setShowProAccessNotice(false);
  }, [route.page, route.docSection]);

  useEffect(() => {
    setPasswordBannerDismissed(false);
  }, [serverUser?.id]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    window.localStorage.setItem('logtocard_theme', isDark ? 'dark' : 'light');
  }, [isDark]);

  useEffect(() => {
    if (!serverUser) return;
    if (serverUser.themePreference) {
      setIsDark(serverUser.themePreference === 'dark');
      return;
    }
    if (!serverToken) return;

    const sequence = ++themeSyncSequenceRef.current;
    const themePreference = localThemePreferenceRef.current ? 'dark' : 'light';
    void apiUpdateAccount(serverToken, { themePreference })
      .then((updatedUser) => {
        if (sequence !== themeSyncSequenceRef.current) return;
        setServerUser((current) =>
          current?.id === updatedUser.id ? updatedUser : current
        );
      })
      .catch(() => {
        // Keep the local theme if account preference sync is temporarily unavailable.
      });
  }, [serverToken, serverUser?.id, serverUser?.themePreference]);

  useEffect(() => {
    if (!serverUser) return;
    const canUseAdminShortcut = hasStaffAccess(resolveEffectiveRole(serverUser));
    if (Array.isArray(serverUser.bottomNavItems) && serverUser.bottomNavItems.length > 0) {
      saveBottomNavItems(serverUser.bottomNavItems, canUseAdminShortcut);
      return;
    }
    if (!serverToken || typeof window === 'undefined') return;
    if (!window.localStorage.getItem(BOTTOM_NAV_STORAGE_KEY)) return;

    const sequence = ++bottomNavSyncSequenceRef.current;
    const localItems = loadBottomNavItems(canUseAdminShortcut);
    void apiUpdateAccount(serverToken, { bottomNavItems: localItems })
      .then((updatedUser) => {
        if (sequence !== bottomNavSyncSequenceRef.current) return;
        setServerUser((current) =>
          current?.id === updatedUser.id ? updatedUser : current
        );
      })
      .catch(() => {
        // Keep the local bottom bar if account preference sync is temporarily unavailable.
      });
  }, [serverToken, serverUser?.id, serverUser?.bottomNavItems]);

  useEffect(() => {
    void registerAllStoredCustomFonts();
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      setRoute(parsePathname(window.location.pathname, window.location.search));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback(
    (
      page: AppPage,
      options?: {
        adminTab?: AdminTab;
        changelogVersion?: string;
        docSection?: DocPageId;
        scrollToId?: string;
        username?: string;
        teamSlug?: string;
        scratchCardId?: string;
        redeemCode?: string;
        redeemReward?: number;
        creditsCode?: string;
        shareCardId?: string;
        exploreFilter?: 'recent' | 'scratch' | 'releases' | 'liked' | 'remixed' | 'bookmarks';
        focusPassword?: boolean;
      }
    ) => {
      let targetPath = '/';
      if (page === 'studio') targetPath = '/studio';
      else if (page === 'signin') targetPath = '/signin';
      else if (page === 'signup') targetPath = '/signup';
      else if (page === 'recover') targetPath = '/recover';
      else if (page === 'explore') {
        targetPath = options?.exploreFilter
          ? `/explore?tab=${options.exploreFilter}`
          : '/explore';
      }
      else if (page === 'marketplace') targetPath = '/marketplace';
      else if (page === 'scratch') {
        if (options?.scratchCardId) {
          targetPath = `/scratch/${encodeURIComponent(options.scratchCardId)}`;
        } else if (options?.redeemCode) {
          const sp = new URLSearchParams();
          sp.set('redeemCode', options.redeemCode);
          if (options.redeemReward && options.redeemReward > 0) {
            sp.set('reward', String(options.redeemReward));
          }
          targetPath = `/scratch?${sp.toString()}`;
        } else {
          targetPath = '/scratch';
        }
      } else if (page === 'shared-card' && options?.shareCardId) {
        targetPath = `/c/${encodeURIComponent(options.shareCardId)}`;
      }
      else if (page === 'feedback') targetPath = '/feedback';
      else if (page === 'inbox') targetPath = '/admin?tab=inbox';
      else if (page === 'admin') {
        targetPath =
          options?.adminTab && options.adminTab !== 'inbox'
            ? `/admin?tab=${encodeURIComponent(options.adminTab)}`
            : '/admin';
      } else if (page === 'background-admin') targetPath = '/admin?tab=backgrounds';
      else if (page === 'dashboard') targetPath = '/dashboard';
      else if (page === 'account') {
        targetPath = options?.focusPassword ? '/account?focus=password' : '/account';
      }
      else if (page === 'credits') {
        targetPath = options?.creditsCode
          ? `/credits?code=${encodeURIComponent(options.creditsCode)}`
          : '/credits';
      }
      else if (page === 'close-friends') targetPath = '/close-friends';
      else if (page === 'teams') targetPath = '/teams';
      else if (page === 'team-profile' && options?.teamSlug) {
        targetPath = `/team/${encodeURIComponent(options.teamSlug.replace(/^@/, '').toLowerCase())}`;
      }
      else if (page === 'brand-kit') targetPath = '/brand-kit';
      else if (page === 'developers') targetPath = '/developers';
      else if (page === 'changelog') {
        targetPath = options?.changelogVersion
          ? `/changelog/${encodeURIComponent(options.changelogVersion)}`
          : '/changelog';
      }
      else if (page === 'profile' && options?.username) {
        targetPath = `/@${options.username.replace(/^@/, '').toLowerCase()}`;
      } else if (page === 'docs') {
        const sec = options?.docSection || 'docs';
        targetPath = sec === 'docs' ? '/docs' : `/docs?section=${sec}`;
      }

      if (window.location.pathname + window.location.search !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }

      setRoute({
        page:
          page === 'inbox' || page === 'background-admin'
            ? 'admin'
            : page,
        docSection: options?.docSection || 'docs',
        adminTab:
          page === 'background-admin'
            ? 'backgrounds'
            : page === 'inbox'
              ? 'inbox'
              : options?.adminTab,
        profileUsername: options?.username?.replace(/^@/, '').toLowerCase(),
        teamSlug: options?.teamSlug?.replace(/^@/, '').toLowerCase(),
        changelogVersion: page === 'changelog' ? options?.changelogVersion : undefined,
        scratchCardId: page === 'scratch' ? options?.scratchCardId : undefined,
        scratchRedeemCode: page === 'scratch' ? options?.redeemCode : undefined,
        scratchRedeemReward: page === 'scratch' ? options?.redeemReward : undefined,
        creditsCode: page === 'credits' ? options?.creditsCode : undefined,
        shareCardId: page === 'shared-card' ? options?.shareCardId : undefined,
        focusPassword: page === 'account' ? options?.focusPassword : undefined,
      });

      if (options?.scrollToId) {
        setTimeout(() => {
          document
            .getElementById(options.scrollToId!)
            ?.scrollIntoView({ behavior: 'smooth' });
        }, 60);
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    []
  );

  // Restore server sessions
  useEffect(() => {
    let active = true;
    const savedToken = window.localStorage.getItem('logtocard_server_token');

    const restoreKontyraSession = apiGetKontyraStatus()
      .then((res) =>
        res.connected && res.token && res.user
          ? { token: res.token, user: res.user }
          : null
      )
      .catch(() => null);

    const restoreBearerSession = savedToken
      ? apiGetServerSession(savedToken)
          .then((user) => ({ token: savedToken, user }))
          .catch(() => {
            try {
              window.localStorage.removeItem('logtocard_server_token');
            } catch {
              // Ignore unavailable storage
            }
            return null;
          })
      : Promise.resolve(null);

    void Promise.all([restoreKontyraSession, restoreBearerSession]).then(
      ([kontyraSession, bearerSession]) => {
        if (!active) return;
        const session = kontyraSession || bearerSession;
        if (session) {
          setServerToken(session.token);
          setServerUser(session.user);
          try {
            window.localStorage.setItem('logtocard_server_token', session.token);
          } catch {
            // Ignore unavailable storage
          }
        }
        setServerAuthReady(true);
      }
    );

    void apiGetStorageStatus()
      .then((status) => setStorageStatus(status))
      .catch(() => {
        // Ignore
      });

    return () => {
      active = false;
    };
  }, []);

  // Firebase Auth readiness gate
  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let active = true;
    const subscribeToAuthState = () => {
      if (!active) return;
      unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
        setFbUser(firebaseUser);
        setAuthReady(true);
        if (firebaseUser && firebaseUser.emailVerified) {
          void ensureUserWorkspace(firebaseUser)
            .then((ws) => {
              setFbWorkspace({ plan: ws.plan, customWatermark: ws.customWatermark });
            })
            .catch((err) => {
              console.error('Failed to initialize workspace:', err);
            });
        }
      });
    };
    void setPersistence(auth, browserLocalPersistence)
      .then(subscribeToAuthState)
      .catch((err) => {
        console.error('Failed to initialize Firebase Auth persistence:', err);
        subscribeToAuthState();
      });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  // Automatically restore server session for verified Google/Firebase users on reload or token expiration
  useEffect(() => {
    if (!serverAuthReady || !authReady || serverToken || !fbUser || !fbUser.emailVerified) {
      return;
    }
    if (oauthAutoSyncAttemptedRef.current.has(fbUser.uid)) {
      return;
    }
    oauthAutoSyncAttemptedRef.current.add(fbUser.uid);

    let active = true;
    void (async () => {
      try {
        const idToken = await fbUser.getIdToken();
        const sync = await apiSyncOAuthProfile({
          idToken,
          fullName: fbUser.displayName || 'Google User',
        });
        if (!active || !sync.token || !sync.user) return;
        setServerToken(sync.token);
        setServerUser(sync.user);
        try {
          window.localStorage.setItem('logtocard_server_token', sync.token);
        } catch {
          // Ignore unavailable storage
        }
      } catch {
        // User may not have accepted legal terms on the server yet; Firestore fallback handles saves safely.
      }
    })();

    return () => {
      active = false;
    };
  }, [serverAuthReady, authReady, serverToken, fbUser]);

  const refreshTeams = useCallback(async () => {
    if (!serverToken || !serverUser) {
      setTeams([]);
      return;
    }
    try {
      const list = await apiGetTeams(serverToken);
      setTeams(list);
    } catch {
      setTeams([]);
    }
  }, [serverToken, serverUser]);

  useEffect(() => {
    void refreshTeams();
  }, [refreshTeams]);

  const applyCreditSummary = useCallback((nextSummary: CreditSummary) => {
    setCreditSummary(nextSummary);
    setServerUser((prev) =>
      prev
        ? {
            ...prev,
            creditsBalance: nextSummary.balance,
            totalCreditsReceived: nextSummary.totalReceived,
            totalCreditsSpent: nextSummary.totalSpent,
          }
        : prev
    );
  }, []);

  const refreshCreditSummary = useCallback(async () => {
    if (!serverToken || !serverUser) {
      setCreditSummary(null);
      return;
    }
    setLoadingCredits(true);
    try {
      const next = await apiGetCreditSummary(serverToken);
      applyCreditSummary(next);
    } catch (err) {
      console.error('Failed to load credit summary:', err);
    } finally {
      setLoadingCredits(false);
    }
  }, [serverToken, serverUser?.id, applyCreditSummary]);

  useEffect(() => {
    void refreshCreditSummary();
  }, [refreshCreditSummary]);

  useEffect(() => {
    if (
      (route.page !== 'account' && route.page !== 'teams') ||
      !serverToken ||
      !serverUser ||
      typeof window === 'undefined'
    ) {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const ref = (params.get('reference') || params.get('trxref') || '').trim();
    if (!ref || verifiedPaystackRefsRef.current.has(ref)) {
      return;
    }
    verifiedPaystackRefsRef.current.add(ref);
    const targetPath = route.page === 'teams' ? '/teams' : '/account';
    let active = true;
    void apiVerifyPaystackTransaction(serverToken, ref)
      .then(async (result) => {
        if (!active) return;
        applyCreditSummary(result.summary);
        try {
          const updatedUser = await apiGetServerSession(serverToken);
          if (active) setServerUser(updatedUser);
        } catch {
          // Summary already synced; ignore transient session fetch failure
        }
        if (result.purchaseType === 'team_seats' || route.page === 'teams') {
          await refreshTeams();
        }
        window.history.replaceState({}, '', targetPath);
        if (result.purchaseType === 'team_seats') {
          const added = result.addedSeats ?? 1;
          setBillingVerifyBanner({
            tone: 'success',
            message: `Payment verified — added +${added} team seat${added === 1 ? '' : 's'} (now ${
              result.newSeatLimit ?? 'expanded'
            } total seats).`,
          });
          return;
        }
        const label =
          result.plan === 'business'
            ? 'Business'
            : result.plan === 'pro'
              ? 'Pro'
              : 'updated';
        setBillingVerifyBanner({
          tone: 'success',
          message: `Payment verified — your LogToCard ${label} plan is active.`,
        });
      })
      .catch((err) => {
        if (!active) return;
        window.history.replaceState({}, '', targetPath);
        setBillingVerifyBanner({
          tone: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Unable to verify Paystack payment reference.',
        });
      });
    return () => {
      active = false;
    };
  }, [route.page, serverToken, serverUser?.id, applyCreditSummary, refreshTeams]);

  // Load saved cards & folders from server or Firestore
  const fbUid = fbUser?.emailVerified ? fbUser.uid : null;
  useEffect(() => {
    if (serverToken && serverUser) {
      let active = true;
      void Promise.all([
        apiGetCards(serverToken, activeTeamId),
        apiGetFolders(serverToken, activeTeamId),
      ])
        .then(([loadedCards, loadedFolders]) => {
          if (!active) return;
          setSavedCards(loadedCards);
          setFolders(loadedFolders);
        })
        .catch((err) => {
          console.error('Failed to load workspace library:', err);
        });
      return () => {
        active = false;
      };
    }

    setFolders([]);
    if (!authReady || !fbUid) {
      setSavedCards([]);
      return;
    }

    const unsubscribe = subscribeSavedCards(
      fbUid,
      (cards) => setSavedCards(cards),
      (err) => console.error('Saved cards listener error:', err)
    );
    return unsubscribe;
  }, [authReady, fbUid, serverToken, serverUser, activeTeamId]);

  const isSignedIn = Boolean((serverToken && serverUser) || fbUser);
  const accessReady = authReady && serverAuthReady;
  const isPrimaryOwnerEmail =
    serverUser?.email?.trim().toLowerCase() === 'oladoyeheritage445@gmail.com' ||
    Boolean(
      fbUser?.emailVerified &&
        fbUser.email?.trim().toLowerCase() === 'oladoyeheritage445@gmail.com'
    );
  const currentRole = resolveEffectiveRole({
    role: serverUser?.role,
    isPrimaryOwner: Boolean(serverUser?.isPrimaryOwner || isPrimaryOwnerEmail),
    isAdmin: serverUser?.isAdmin,
  });
  const isOwner = currentRole === 'owner' || currentRole === 'admin';
  const hasConsoleAccess = hasStaffAccess(currentRole);
  const [unreadOwnerCount, setUnreadOwnerCount] = useState(0);

  useEffect(() => {
    if (accessReady && route.page === 'admin' && !hasConsoleAccess) {
      navigate(isSignedIn ? 'studio' : 'home');
    }
  }, [accessReady, hasConsoleAccess, isSignedIn, navigate, route.page]);

  const userLabel = serverUser
    ? `@${serverUser.username}`
    : fbUser?.displayName || fbUser?.email || null;

  const providerLabel = serverUser
    ? serverUser.provider === 'kontyra'
      ? 'Kontyra ID'
      : serverUser.provider === 'google'
        ? 'Google'
        : 'Account'
    : fbUser
      ? 'Google · Firestore'
      : null;

  const activeTeam = teams.find((t) => t.id === activeTeamId) || null;
  const activeTeamRole: TeamMemberRole | null =
    activeTeam && serverUser
      ? activeTeam.ownerId === serverUser.id
        ? 'owner'
        : activeTeam.members.find((m) => m.userId === serverUser.id)?.role || null
      : null;
  const resolvedBasePlan: PlanTier =
    serverUser?.basePlan === 'business' ||
    (serverUser?.basePlan === undefined && serverUser?.plan === 'business')
      ? 'business'
      : serverUser?.basePlan === 'pro' ||
          (serverUser?.basePlan === undefined && serverUser?.plan === 'pro')
        ? 'pro'
        : 'starter';
  const activePlan: PlanTier = serverUser
    ? resolvedBasePlan === 'starter' && (serverUser.proTrialExpiresAtMs ?? 0) > Date.now()
      ? 'pro'
      : resolvedBasePlan
    : fbWorkspace.plan;
  const isPaidPlan = activePlan === 'pro' || activePlan === 'business';
  const activeWatermark = activeTeam
    ? activeTeam.brandKit.watermarkText
    : serverUser
      ? serverUser.customWatermark
      : fbWorkspace.customWatermark;
  const activeBrandKit: BrandKitConfig = activeTeam
    ? activeTeam.brandKit
    : serverUser?.brandKit || fbWorkspace.brandKit || DEFAULT_BRAND_KIT;
  const activeStorageLimit =
    activePlan === 'business'
      ? serverUser?.storageLimit || BUSINESS_SAVED_CARD_LIMIT
      : activePlan === 'pro'
        ? serverUser?.storageLimit || PRO_SAVED_CARD_LIMIT
        : STARTER_SAVED_CARD_LIMIT;

  useEffect(() => {
    if (accessReady && route.page === 'brand-kit' && !isPaidPlan) {
      navigate(isSignedIn ? 'account' : 'home');
    }
  }, [accessReady, isPaidPlan, isSignedIn, navigate, route.page]);

  useEffect(() => {
    const expiresAtMs = serverUser?.proTrialExpiresAtMs;
    if (typeof expiresAtMs !== 'number' || expiresAtMs <= Date.now()) return;
    const timer = window.setTimeout(
      () =>
        setServerUser((current) =>
          current
            ? { ...current, plan: current.basePlan ?? 'starter' }
            : current
        ),
      expiresAtMs - Date.now() + 1
    );
    return () => window.clearTimeout(timer);
  }, [serverUser?.basePlan, serverUser?.proTrialExpiresAtMs]);

  const defaultAuthorHandle = serverUser?.username
    ? serverUser.username
    : fbUser?.email
      ? fbUser.email.split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '_')
      : fbUser?.displayName
        ? fbUser.displayName.toLowerCase().replace(/[^a-z0-9_]/g, '_')
        : '';

  const studioOwnerBadge: CardOwnerBadge | undefined = serverUser
    ? {
        username: serverUser.username,
        isVerified: Boolean(serverUser.isVerified),
        isPro: activePlan === 'pro' || activePlan === 'business',
        isOfficial: serverUser.username.toLowerCase() === 'logtocard',
        preferredBadge: serverUser.preferredCardBadge ?? undefined,
      }
    : fbUser && defaultAuthorHandle
      ? {
          username: defaultAuthorHandle,
          isPro: activePlan === 'pro' || activePlan === 'business',
        }
      : undefined;

  useEffect(() => {
    if (!defaultAuthorHandle) return;
    setCard((prev) => {
      const current = prev.author.trim();
      if (!current || current === '@alexrivera') {
        return { ...prev, author: defaultAuthorHandle };
      }
      const withoutAt = stripAttributionAt(current);
      if (withoutAt !== current) {
        return { ...prev, author: withoutAt };
      }
      return prev;
    });
  }, [defaultAuthorHandle]);

  const getMediaToken = useCallback(async (): Promise<string | null> => {
    if (serverToken) return serverToken;
    if (fbUser) return fbUser.getIdToken();
    return null;
  }, [serverToken, fbUser]);

  const refreshOwnerAccount = useCallback(async () => {
    const token = await getMediaToken();
    if (!token) throw new Error('Admin session token unavailable.');
    if (serverToken) {
      const updatedUser = await apiGetServerSession(serverToken);
      setServerUser(updatedUser);
      await refreshCreditSummary();
      return;
    }
    if (!fbUser) throw new Error('Could not refresh the owner account session.');
    const synced = await apiSyncOAuthProfile({
      idToken: await fbUser.getIdToken(),
      fullName: fbUser.displayName || 'Founder',
    });
    if (!synced.user || !synced.token) {
      throw new Error('Could not refresh the owner account session.');
    }
    setServerToken(synced.token);
    setServerUser(synced.user);
    try {
      window.localStorage.setItem('logtocard_server_token', synced.token);
    } catch {
      // Ignore unavailable storage
    }
  }, [fbUser, getMediaToken, refreshCreditSummary, serverToken]);

  const refreshOwnerUnreadCount = useCallback(async () => {
    if (!isOwner || !isSignedIn) {
      setUnreadOwnerCount(0);
      return;
    }
    try {
      const token = await getMediaToken();
      if (!token) return;
      const res = await apiGetOwnerMessages(token);
      setUnreadOwnerCount(
        res.messages.filter((m) => m.status === 'unread').length
      );
    } catch {
      // Ignore transient poll errors
    }
  }, [getMediaToken, isOwner, isSignedIn]);

  useEffect(() => {
    void refreshOwnerUnreadCount();
  }, [refreshOwnerUnreadCount]);

  const applyClipToStudio = useCallback(
    (clip: ClipQueryParams) => {
      const clippedQuote = (clip.quote || '').trim().slice(0, 2400);
      const safeTheme: CardThemeId | undefined =
        clip.theme && clip.theme in CARD_THEMES
          ? (clip.theme as CardThemeId)
          : undefined;
      const validModes: CardMode[] = ['quote', 'greeting', 'announcement', 'qotd'];
      const safeMode: CardMode | undefined =
        clip.mode && validModes.includes(clip.mode as CardMode)
          ? (clip.mode as CardMode)
          : undefined;

      setEditingCardId(null);
      setCard((prev) => ({
        ...prev,
        quote: clippedQuote || prev.quote,
  author: clip.author
    ? stripAttributionAt(clip.author).slice(0, 48)
    : defaultAuthorHandle || prev.author,
        theme: safeTheme || prev.theme,
        mode: safeMode || (clip.badge || clip.cta ? 'announcement' : prev.mode),
        modeMeta:
          clip.badge || clip.cta
            ? {
                ...prev.modeMeta,
                badge: clip.badge || prev.modeMeta?.badge,
                ctaText: clip.cta || prev.modeMeta?.ctaText,
              }
            : prev.modeMeta,
      }));
      setClipBanner(
        clippedQuote.length > 220
          ? 'Clipped passage loaded into Card Studio and auto-split into numbered cards.'
          : 'Clipped passage loaded into Card Studio — style, export PNG, or share URL.'
      );
    },
    [defaultAuthorHandle]
  );

  useEffect(() => {
    if (!route.clipQuery) return;
    setPendingClip(route.clipQuery);
    try {
      window.sessionStorage.setItem(
        'logtocard_pending_clip',
        JSON.stringify(route.clipQuery)
      );
    } catch {
      // Ignore storage failures
    }
  }, [route.clipQuery]);

  useEffect(() => {
    if (!accessReady || !isSignedIn || !pendingClip) return;
    applyClipToStudio(pendingClip);
    setPendingClip(null);
    try {
      window.sessionStorage.removeItem('logtocard_pending_clip');
    } catch {
      // Ignore storage failures
    }
    if (route.page !== 'studio' || window.location.search.includes('quote=')) {
      navigate('studio');
    }
  }, [accessReady, isSignedIn, pendingClip, applyClipToStudio, route.page, navigate]);

  // Global in-app Web-to-Card shortcut: ⌘⇧L / Ctrl+Shift+L
  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        const selection = window.getSelection?.()?.toString().trim() || '';
        if (selection) {
          const clip: ClipQueryParams = {
            quote: selection.slice(0, 2400),
            author: defaultAuthorHandle || 'LogToCard Clip',
            isClip: true,
          };
          if (isSignedIn) {
            applyClipToStudio(clip);
            navigate('studio');
          } else {
            setPendingClip(clip);
            try {
              window.sessionStorage.setItem('logtocard_pending_clip', JSON.stringify(clip));
            } catch {
              // Ignore
            }
            navigate('signup');
          }
          return;
        }
        setQuickClipOpen(true);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [applyClipToStudio, defaultAuthorHandle, isSignedIn, navigate]);

  const handleCardChange = (patch: Partial<CardState>) => {
    setCard((prev) => ({ ...prev, ...patch }));
  };

  const handleLoadSampleCard = (sample: Partial<CardState>) => {
    setEditingCardId(null);
    setCard((prev) => ({ ...prev, ...sample, shapes: sample.shapes || [] }));
    if (isSignedIn) {
      navigate('studio');
    } else {
      navigate('signup');
    }
  };

  const handleEditCardInStudio = (item: SavedCardRecord) => {
    setEditingCardId(item.id);
    setCard({
  quote: item.quote,
  author: stripAttributionAt(item.author),
      theme: item.theme,
      font: item.font,
      customFontFamily: item.customFontFamily,
      aspectRatio: item.aspectRatio,
      customDimensions: item.customDimensions,
      mode: item.mode || 'quote',
      modeMeta: item.modeMeta,
      imageMedia: item.imageMedia,
      textLayers: item.textLayers,
      shapes: item.shapes,
      showWatermark: true,
      visibility: item.visibility || 'private',
      layout: item.layout,
      folderId: item.folderId,
      teamId: item.teamId,
    });
    navigate('studio');
  };

  const handleRemixCard = (source: ServerCard) => {
    setEditingCardId(null);
    setCard({
  quote: source.quote,
  author: defaultAuthorHandle || stripAttributionAt(source.author),
      theme: source.theme,
      font: source.font,
      customFontFamily: source.customFontFamily,
      aspectRatio: source.aspectRatio,
      customDimensions: source.customDimensions,
      mode: source.mode || 'quote',
      modeMeta: source.modeMeta,
      imageMedia: source.imageMedia,
      textLayers: source.textLayers,
      shapes: source.shapes,
      showWatermark: true,
      visibility: 'private',
      layout: source.layout,
      remixedFrom: source.id,
    });
    navigate('studio');
  };

  const handleUseMarketplaceTemplate = (tplCard: Partial<CardState>) => {
    setEditingCardId(null);
    setCard((prev) => ({
      ...INITIAL_CARD_STATE,
      author: defaultAuthorHandle || prev.author,
      ...tplCard,
      showWatermark: true,
    }));
    navigate('studio');
  };

  const handleDismissCookieBanner = () => {
    setShowCookieBanner(false);
    window.localStorage.setItem('logtocard_cookie_notice', 'dismissed');
  };

  const handleToggleTheme = () => {
    const nextThemePreference = isDark ? 'light' : 'dark';
    setIsDark(nextThemePreference === 'dark');
    if (!serverToken || !serverUser) return;

    const sequence = ++themeSyncSequenceRef.current;
    void apiUpdateAccount(serverToken, { themePreference: nextThemePreference })
      .then((updatedUser) => {
        if (sequence !== themeSyncSequenceRef.current) return;
        setServerUser((current) =>
          current?.id === updatedUser.id ? updatedUser : current
        );
      })
      .catch(() => {
        // Keep the selected local theme if account preference sync is temporarily unavailable.
      });
  };

  const handleGoogleSignIn = async (acceptedLegalDocuments = false) => {
    const cred = await signInWithPopup(auth, googleProvider);
    window.localStorage.removeItem('logtocard_server_token');
    setServerToken(null);
    setServerUser(null);
    if (cred.user.emailVerified) {
      const ws = await ensureUserWorkspace(cred.user);
      setFbWorkspace({ plan: ws.plan, customWatermark: ws.customWatermark });
    }
    if (cred.user.email) {
      try {
        const idToken = await cred.user.getIdToken();
        const sync = await apiSyncOAuthProfile({
          idToken,
          fullName: cred.user.displayName || 'Google User',
          acceptedLegalDocuments,
        });
        if (sync.token && sync.user) {
          setServerToken(sync.token);
          setServerUser(sync.user);
          try {
            window.localStorage.setItem('logtocard_server_token', sync.token);
          } catch {
            // Ignore storage errors
          }
        }
      } catch (err) {
        console.warn('OAuth profile sync skipped:', err);
      }
    }
  };

  const handleEmailFirebaseFallbackSignIn = async (
    email: string,
    password: string
  ) => {
    window.localStorage.removeItem('logtocard_server_token');
    setServerToken(null);
    setServerUser(null);
    await signInWithEmailAndPassword(auth, email, password);
  };

  const handleServerAuthSuccess = (token: string, user: ServerUser) => {
    if (fbUser) {
      void signOut(auth);
    }
    window.localStorage.setItem('logtocard_server_token', token);
    setServerToken(token);
    setServerUser(user);
  };

  const handleSignOut = async () => {
    if (serverUser?.provider === 'kontyra') {
      try {
        await apiKontyraLogout();
      } catch {
        // Best-effort cookie clear
      }
    }
    oauthAutoSyncAttemptedRef.current.clear();
    window.localStorage.removeItem('logtocard_server_token');
    setServerToken(null);
    setServerUser(null);
    setSavedCards([]);
    setFolders([]);
    setTeams([]);
    setCreditSummary(null);
    setActiveTeamId(null);
    setEditingCardId(null);
    setCard(INITIAL_CARD_STATE);
    if (fbUser) {
      await signOut(auth);
    }
    navigate('home');
  };

  const handleSaveCardAndPng = async (options?: {
    saveAsNew?: boolean;
    idempotencyKey?: string;
  }) => {
    let activeServerToken = serverToken;
    let activeServerUser = serverUser;

    if ((!activeServerToken || !activeServerUser) && fbUser?.emailVerified) {
      try {
        const idToken = await fbUser.getIdToken();
        const sync = await apiSyncOAuthProfile({
          idToken,
          fullName: fbUser.displayName || 'Google User',
        });
        if (sync.token && sync.user) {
          activeServerToken = sync.token;
          activeServerUser = sync.user;
          setServerToken(sync.token);
          setServerUser(sync.user);
          try {
            window.localStorage.setItem('logtocard_server_token', sync.token);
          } catch {
            // Ignore unavailable storage
          }
        }
      } catch {
        // Fall through to Firestore if server profile is not provisioned yet
      }
    }

    const mediaToken = activeServerToken || (await getMediaToken());
    if (!mediaToken) {
      navigate('signin');
      return;
    }

    const cardToSave: CardState = {
      ...card,
      teamId: activeTeamId || card.teamId || undefined,
    };

    let uploadedMedia: { imageKey: string; imageUrl: string } | undefined;
    try {
  const pngBase64 = await renderCardPngForUpload(cardToSave, {
    ownerBadge: studioOwnerBadge,
    customWatermark: isPaidPlan
      ? activeBrandKit.watermarkText || activeWatermark
      : undefined,
        brandName: isPaidPlan ? activeBrandKit.brandName : undefined,
        brandAccentColor: isPaidPlan ? activeBrandKit.accentColor : undefined,
        brandLogoUrl: isPaidPlan ? activeBrandKit.logoUrl : undefined,
      });
      const uploaded = await apiUploadCardPng(mediaToken, pngBase64);
      uploadedMedia = { imageKey: uploaded.imageKey, imageUrl: uploaded.imageUrl };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err || '');
      if (
        /banned|suspended|unauthorized|authentication required|session expired/i.test(
          message
        )
      ) {
        throw err;
      }
      console.warn('Card PNG snapshot skipped during save:', err);
    }

    if (activeServerToken && activeServerUser) {
      if (editingCardId && !options?.saveAsNew) {
        const updated = await apiUpdateCard(
          activeServerToken,
          editingCardId,
          cardToSave,
          uploadedMedia
        );
        setSavedCards((prev) =>
          prev.map((c) => (c.id === editingCardId ? updated : c))
        );
        return;
      }

      const saved = await apiSaveCardWithCredits(activeServerToken, cardToSave, {
        imageKey: uploadedMedia?.imageKey,
        imageUrl: uploadedMedia?.imageUrl,
        idempotencyKey: options?.idempotencyKey,
      });
      setSavedCards((prev) => {
        if (prev.some((c) => c.id === saved.card.id)) return prev;
        return [saved.card, ...prev];
      });
      setEditingCardId(saved.card.id);
      if (saved.creditSummary) {
        applyCreditSummary(saved.creditSummary);
      } else {
        void refreshCreditSummary();
      }
      return;
    }

    if (!fbUser) return;
    if (!fbUser.emailVerified) {
      throw new Error('Please verify your email address before saving cards.');
    }
    await ensureUserWorkspace(fbUser);
    await saveCardToLibrary(fbUser.uid, cardToSave, {
      imageKey: uploadedMedia?.imageKey || '',
      imageUrl: uploadedMedia?.imageUrl || '',
    });
  };

  const handleUploadCardImage = async (item: SavedCardRecord) => {
    const mediaToken = await getMediaToken();
    if (!mediaToken) return;

  const pngBase64 = await renderCardToDataUrl(item, {
    ownerBadge: studioOwnerBadge,
    customWatermark: isPaidPlan
      ? activeBrandKit.watermarkText || activeWatermark
      : undefined,
      brandName: isPaidPlan ? activeBrandKit.brandName : undefined,
      brandAccentColor: isPaidPlan ? activeBrandKit.accentColor : undefined,
      brandLogoUrl: isPaidPlan ? activeBrandKit.logoUrl : undefined,
    });
    const uploaded = await apiUploadCardPng(mediaToken, pngBase64);

    if (serverToken && serverUser) {
      const updated = await apiPatchCard(serverToken, item.id, {
        imageKey: uploaded.imageKey,
        imageUrl: uploaded.imageUrl,
      });
      setSavedCards((prev) => prev.map((c) => (c.id === item.id ? updated : c)));
      return;
    }

    if (!fbUid) return;
    await attachFirestoreCardImage(
      fbUid,
      item.id,
      uploaded.imageKey,
      uploaded.imageUrl
    );
  };

  const handleToggleArchive = async (cardId: string, nextArchived: boolean) => {
    if (serverToken && serverUser) {
      const updated = await apiPatchCard(serverToken, cardId, {
        archived: nextArchived,
      });
      setSavedCards((prev) => prev.map((c) => (c.id === cardId ? updated : c)));
      return;
    }
    if (!fbUid) return;
    await setFirestoreCardArchived(fbUid, cardId, nextArchived);
  };

  const handleSetVisibility = async (
    cardId: string,
    visibility: CardVisibility
  ) => {
    const safeVisibility = visibility;
    if (serverToken && serverUser) {
      const updated = await apiPatchCard(serverToken, cardId, {
        visibility: safeVisibility,
      });
      setSavedCards((prev) => prev.map((c) => (c.id === cardId ? updated : c)));
      return;
    }
    if (!fbUid) return;
    await setFirestoreCardVisibility(fbUid, cardId, safeVisibility);
    setSavedCards((prev) =>
      prev.map((c) =>
        c.id === cardId ? { ...c, visibility: safeVisibility } : c
      )
    );
  };

  const handleDeleteSavedCard = async (item: SavedCardRecord) => {
    if (serverToken && serverUser) {
      await apiDeleteCard(serverToken, item.id);
      setSavedCards((prev) => prev.filter((c) => c.id !== item.id));
      if (editingCardId === item.id) setEditingCardId(null);
      return;
    }
    if (!fbUid) return;
    if (item.imageKey) {
      const mediaToken = await getMediaToken();
      if (mediaToken) {
        await apiDeleteMedia(mediaToken, item.imageKey).catch(() => {});
      }
    }
    await deleteSavedCard(fbUid, item.id);
    setSavedCards((prev) => prev.filter((c) => c.id !== item.id));
  };

  const handleCreateFolder = async (name: string) => {
    if (!serverToken || !serverUser) return;
    const created = await apiCreateFolder(serverToken, name, activeTeamId);
    setFolders((prev) => [...prev, created]);
  };

  const handleDeleteFolder = async (folderId: string) => {
    if (!serverToken || !serverUser) return;
    await apiDeleteFolder(serverToken, folderId);
    setFolders((prev) => prev.filter((f) => f.id !== folderId));
    setSavedCards((prev) =>
      prev.map((c) => (c.folderId === folderId ? { ...c, folderId: undefined } : c))
    );
  };

  const handleAssignFolder = async (cardId: string, folderId: string | null) => {
    if (!serverToken || !serverUser) return;
    const updated = await apiPatchCard(serverToken, cardId, { folderId });
    setSavedCards((prev) => prev.map((c) => (c.id === cardId ? updated : c)));
  };

  const handleDuplicateCard = async (cardId: string) => {
    if (!serverToken || !serverUser) return;
    const duplicated = await apiDuplicateCardWithCredits(
      serverToken,
      cardId,
      createIdempotencyKey('dup')
    );
    setSavedCards((prev) => {
      if (prev.some((c) => c.id === duplicated.card.id)) return prev;
      return [duplicated.card, ...prev];
    });
    if (duplicated.creditSummary) {
      applyCreditSummary(duplicated.creditSummary);
    } else {
      void refreshCreditSummary();
    }
  };

  const handleRestoreVersion = async (cardId: string, versionId: string) => {
    if (!serverToken || !serverUser) return;
    const restored = await apiRestoreCardVersion(serverToken, cardId, versionId);
    setSavedCards((prev) => prev.map((c) => (c.id === cardId ? restored : c)));
  };

  const handleRenewCardRetention = async (cardId: string) => {
    if (!serverToken || !serverUser) return;
    const renewed = await apiRenewCardRetention(
      serverToken,
      cardId,
      createIdempotencyKey('rnw')
    );
    setSavedCards((prev) =>
      prev.map((c) => (c.id === cardId ? renewed.card : c))
    );
    if (renewed.creditSummary) {
      applyCreditSummary(renewed.creditSummary);
    } else {
      void refreshCreditSummary();
    }
  };

  const handleTrackExport = (cardId: string) => {
    setSavedCards((prev) =>
      prev.map((c) =>
        c.id === cardId
          ? {
              ...c,
              exportCount: (c.exportCount || 0) + 1,
              lastExportedAtMs: Date.now(),
            }
          : c
      )
    );
    void apiTrackCardEvent(cardId, 'export', serverToken);
  };

  const handleSaveProfileAndWorkspace = async (patch: {
    fullName: string;
    username?: string;
    bio?: string;
    profilePhotoUrl?: string;
    coverPhotoUrl?: string;
    coverPhotoPosition?: 'top' | 'center' | 'bottom';
    socialLinks?: CreatorSocialLinks;
    featuredCardIds?: string[];
    preferredCardBadge?: CardBadgePreference | null;
    affiliatedTeamId?: string | null;
    affiliatedTeamIds?: string[];
    plan: PlanTier;
    customWatermark: string;
    brandKit: BrandKitConfig;
  }) => {
    if (serverToken && serverUser) {
      const prevUsername = serverUser.username;
      const prevHandle = `@${prevUsername}`;
      const updated = await apiUpdateAccount(serverToken, patch);
      setServerUser(updated);
      const nextHandle = updated.username;
      if (prevUsername !== nextHandle) {
        setCard((prev) => {
          const trimmed = prev.author.trim();
          return !trimmed || trimmed === prevHandle || trimmed === prevUsername
            ? { ...prev, author: nextHandle }
            : prev;
        });
      }
      void refreshCreditSummary();
      void apiGetCards(serverToken, activeTeamId)
        .then((nextCards) => setSavedCards(nextCards))
        .catch(() => {});
      return;
    }
    if (!fbUser) return;
    if (!fbUser.emailVerified) {
      throw new Error('Please verify your email address before saving settings.');
    }
    await ensureUserWorkspace(fbUser);
    await updateWorkspacePreferences(fbUser.uid, {
      plan: patch.plan,
      customWatermark: patch.customWatermark,
    });
    if (patch.fullName) {
      await updateProfile(fbUser, { displayName: patch.fullName });
      await updateFirebasePrivateProfile(fbUser.uid, patch.fullName);
    }
    setFbWorkspace({
      plan: patch.plan,
      customWatermark: patch.customWatermark,
      brandKit: patch.brandKit,
    });
  };

  const handleQuickSaveProfileMedia = async (patch: {
    profilePhotoUrl?: string;
    coverPhotoUrl?: string;
    coverPhotoPosition?: 'top' | 'center' | 'bottom';
  }) => {
    if (!serverToken || !serverUser) {
      throw new Error('Please sign in again to save your profile media.');
    }
    const updated = await apiUpdateAccount(serverToken, patch);
    setServerUser(updated);
  };

  const handleSaveBottomNavItems = async (items: BottomNavItemId[]) => {
    const normalized = saveBottomNavItems(items, hasConsoleAccess);
    if (!serverToken || !serverUser) return;
    const sequence = ++bottomNavSyncSequenceRef.current;
    const updated = await apiUpdateAccount(serverToken, {
      bottomNavItems: normalized,
    });
    if (sequence !== bottomNavSyncSequenceRef.current) return;
    setServerUser((current) =>
      current?.id === updated.id ? updated : current
    );
  };

  const handleSaveBrandKit = async (patch: {
    customWatermark: string;
    brandKit: BrandKitConfig;
  }) => {
    await handleSaveProfileAndWorkspace({
      fullName: serverUser?.fullName || fbUser?.displayName || 'Creator',
      username: serverUser?.username,
      bio: serverUser?.bio || '',
      plan: activePlan,
      customWatermark: patch.customWatermark,
      brandKit: patch.brandKit,
    });
  };

  const handleSaveTeamBrandKitPreset = async (
    teamId: string,
    name: string,
    kit: BrandKitConfig
  ) => {
    if (!serverToken) throw new Error('Sign in to save team Brand Kit presets.');
    const updatedTeam = await apiSaveTeamBrandKitPreset(serverToken, teamId, name, kit);
    setTeams((prev) => prev.map((t) => (t.id === updatedTeam.id ? updatedTeam : t)));
  };

  const handleDeleteTeamBrandKitPreset = async (teamId: string, presetId: string) => {
    if (!serverToken) throw new Error('Sign in to update team Brand Kit presets.');
    const updatedTeam = await apiDeleteTeamBrandKitPreset(serverToken, teamId, presetId);
    setTeams((prev) => prev.map((t) => (t.id === updatedTeam.id ? updatedTeam : t)));
  };

  const handleChangePassword = async (payload: {
    currentPassword?: string;
    newPassword: string;
    confirmPassword: string;
  }) => {
    if (!serverToken || !serverUser) {
      throw new Error('Password management requires an account session.');
    }
    const updated = await apiChangePassword(serverToken, payload);
    setServerUser(updated);
  };

  const handleSelectPlanFromPricing = async (
    plan: PlanTier,
    options?: { businessSeats?: number }
  ) => {
    if (plan === 'pro' || plan === 'business') {
      handleRequestProAccess(plan, undefined, options?.businessSeats);
      return;
    }
    if (!isSignedIn) {
      navigate('signup');
      return;
    }
    if (serverToken && serverUser) {
      const updated = await apiUpdateAccount(serverToken, { plan });
      setServerUser(updated);
      void refreshCreditSummary();
      void apiGetCards(serverToken, activeTeamId)
        .then((nextCards) => setSavedCards(nextCards))
        .catch(() => {});
    } else if (fbUid) {
      await updateWorkspacePreferences(fbUid, { plan });
      setFbWorkspace((prev) => ({ ...prev, plan }));
    }
    navigate('account');
  };

  const routeViewKey = [
    route.page,
    route.profileUsername || '',
    route.shareCardId || '',
    route.scratchCardId || '',
    route.changelogVersion || '',
  ].join(':');

  if (route.page === 'embed' && route.embedId) {
    return (
      <MotionConfig reducedMotion="user">
        <EmbedCardPage
          embedType={route.embedType || 'card'}
          embedId={route.embedId}
          embedTheme={route.embedTheme}
        />
      </MotionConfig>
    );
  }

  if (
    serverToken &&
    serverUser &&
    (serverUser.accountStatus === 'suspended' || serverUser.accountStatus === 'banned') &&
    currentRole !== 'owner'
  ) {
    return (
      <MotionConfig reducedMotion="user">
        <RestrictedAccountGate
          user={serverUser}
          token={serverToken}
          onRefreshAccount={refreshOwnerAccount}
          onSignOut={handleSignOut}
        />
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen w-full overflow-x-clip flex flex-col md:flex-row bg-white text-zinc-950 dark:bg-[#09090B] dark:text-[#FAFAFA] transition-colors duration-200">
      <Navbar
        isDark={isDark}
        currentPage={route.page}
        isSignedIn={isSignedIn}
        getAuthToken={getMediaToken}
        plan={activePlan}
        isOwner={hasConsoleAccess}
        unreadOwnerCount={unreadOwnerCount}
        userLabel={userLabel}
        providerLabel={providerLabel}
        savedCount={savedCards.length}
        creditBalance={creditSummary?.balance ?? serverUser?.creditsBalance ?? null}
        unlimitedCreditsEnabled={creditSummary?.unlimitedCreditsEnabled ?? false}
        loadingCredits={loadingCredits}
        onToggleTheme={handleToggleTheme}
        onNavigateHomeSection={(sec) => navigate('home', { scrollToId: sec })}
        onNavigatePage={(p) => navigate(p)}
        onNavigateAccountPassword={() => navigate('account', { focusPassword: true })}
        onNavigateSupport={() => navigate('docs', { docSection: 'support' })}
        onOpenDocs={() => navigate('docs', { docSection: 'docs' })}
        onSignOut={handleSignOut}
      />

      <div
        className={`flex-1 min-w-0 flex flex-col ${
          isSignedIn ? 'pb-16 md:pb-0' : ''
        }`}
      >
        <main className="relative flex-1 w-full min-w-0 liquid-ambient-canvas">
          {isSignedIn &&
            serverToken &&
            serverUser &&
            serverUser.hasPassword === false &&
            !passwordBannerDismissed &&
            route.page !== 'account' &&
            route.page !== 'signin' &&
            route.page !== 'signup' &&
            route.page !== 'recover' && (
              <div className="mx-auto w-full max-w-6xl px-4 pt-3 sm:px-6">
                <div
                  role="status"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300/70 bg-amber-50/85 px-4 py-2.5 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-100"
                >
                  <p className="min-w-0 flex-1 leading-relaxed">
                    Signed in without a backup password — set a password in Account so you can also sign in with{' '}
                    <span className="font-mono font-semibold">@{serverUser.username}</span>.
                  </p>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigate('account', { focusPassword: true })}
                      className="inline-flex min-h-8 items-center rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
                    >
                      Set Password
                    </button>
                    <button
                      type="button"
                      onClick={() => setPasswordBannerDismissed(true)}
                      className="inline-flex min-h-8 items-center rounded-lg px-2 text-xs font-medium text-amber-900/75 hover:text-amber-950 dark:text-amber-200/80 dark:hover:text-white cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              </div>
            )}
          <PageTransition key={routeViewKey}>
          {/* Public Landing Page — Accessible Signed Out & Signed In */}
          {route.page === 'home' && (
            <>
              <LandingHeroSection
                isSignedIn={isSignedIn}
                onNavigateStudio={() => navigate('studio')}
                onNavigateDashboard={() => navigate('dashboard')}
                onNavigateExplore={() => navigate('explore')}
                onNavigateScratch={() => navigate('scratch')}
                onNavigateSignUp={() => navigate('signup')}
                onNavigateSignIn={() => navigate('signin')}
              />
              <WorkflowSection />
              <StylesAndFeaturesSection />
              <WallOfCardsSection onLoadSample={handleLoadSampleCard} />
              <PricingSection
                onSelectPlan={(p, opts) => void handleSelectPlanFromPricing(p, opts)}
              />
              <FaqSection />
              <LandingCtaBanner
                isSignedIn={isSignedIn}
                onNavigateStudio={() => navigate('studio')}
                onNavigateSignUp={() => navigate('signup')}
                onNavigateSignIn={() => navigate('signin')}
              />
            </>
          )}

          {route.page === 'scratch' && (
            <ScratchCardPage
              scratchCardId={route.scratchCardId}
              initialRedeemCode={isOwner ? route.scratchRedeemCode : undefined}
              initialRedeemReward={isOwner ? route.scratchRedeemReward : undefined}
              isOwner={isOwner}
              isSignedIn={isSignedIn}
              serverToken={serverToken}
              plan={activePlan}
              creditBalance={creditSummary?.balance ?? serverUser?.creditsBalance ?? null}
              unlimitedCreditsEnabled={creditSummary?.unlimitedCreditsEnabled ?? false}
              createCardCost={creditSummary?.costs.createCard ?? (isPaidPlan ? 0 : 2)}
              renewCardCost={creditSummary?.costs.renewRetention ?? (isPaidPlan ? 0 : 2)}
              onCreditsUpdated={() => void refreshCreditSummary()}
              onOpenCreditsWithCode={(code) =>
                navigate(isSignedIn ? 'credits' : 'signin', isSignedIn ? { creditsCode: code } : undefined)
              }
              onNavigateNewScratch={() => navigate('scratch')}
              onOpenScratchCard={(id) => navigate('scratch', { scratchCardId: id })}
              onNavigateSignUp={() => navigate('signup')}
              onNavigateSignIn={() => navigate('signin')}
              onPromptFeedback={promptForFeedback}
              onUpgradePlan={handleRequestProAccess}
            />
          )}

          {route.page === 'shared-card' && route.shareCardId && (
            <SharedCardPage
              cardId={route.shareCardId}
              serverToken={serverToken}
              onRequireSignIn={() => navigate('signin')}
              onPromptFeedback={promptForFeedback}
            />
          )}

          {/* Authenticated Studio — Sign-in Required when Signed Out */}
          {route.page === 'studio' &&
            (!isSignedIn ? (
              <section className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6 sm:py-16">
                <div className="rounded-2xl border border-zinc-200 bg-white p-6 sm:p-10 text-center dark:border-[#27272A] dark:bg-[#121215]">
                  <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white">
                    <LayoutTemplate className="h-5 w-5" />
                  </div>
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                    {accessReady
                      ? 'Sign in to open the Card Studio'
                      : 'Loading your Studio workspace...'}
                  </h1>
                  <p className="mt-2.5 text-sm text-zinc-600 dark:text-zinc-400">
                    Access all Core, Festive Season, and Pro Studio collections, live style previews, typography pairings, creation modes, and PNG exports.
                  </p>
                  {accessReady && (
                    <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={() => navigate('signin')}
                        className="w-full sm:w-auto min-h-[44px] rounded-lg bg-[#09090B] px-5 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
                      >
                        Sign in
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('signup')}
                        className="w-full sm:w-auto min-h-[44px] rounded-lg border border-zinc-300 bg-zinc-50 px-5 py-2.5 text-sm font-medium text-zinc-950 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        Create Account
                      </button>
                    </div>
                  )}
                </div>
              </section>
            ) : (
              <HeroPlayground
                accessReady={accessReady}
                card={card}
                onChange={handleCardChange}
  inputRef={quoteInputRef}
  userLabel={userLabel}
  ownerBadge={studioOwnerBadge}
  plan={activePlan}
                customWatermark={isPaidPlan ? activeWatermark : undefined}
                brandKit={activeBrandKit}
                serverToken={serverToken}
                getMediaToken={getMediaToken}
                editingCardId={editingCardId}
                teams={teams}
                activeTeamId={activeTeamId}
                activeTeamRole={activeTeamRole}
                onChangeActiveTeam={(nextTeamId) => {
                  if (nextTeamId !== activeTeamId) {
                    setEditingCardId(null);
                  }
                  setActiveTeamId(nextTeamId);
                }}
                onCancelEdit={() => setEditingCardId(null)}
                onNavigateSignIn={() => navigate('signin')}
                onNavigateAccount={() => navigate('account')}
                onNavigateCredits={() => navigate('credits')}
                onPromptFeedback={promptForFeedback}
                onRequestPro={handleRequestProAccess}
                onNavigateMarketplace={() => navigate('marketplace')}
                onSaveCard={handleSaveCardAndPng}
                creditBalance={
                  creditSummary?.balance ?? serverUser?.creditsBalance ?? null
                }
                unlimitedCreditsEnabled={
                  creditSummary?.unlimitedCreditsEnabled ?? false
                }
                createCardCost={creditSummary?.costs.createCard ?? (isPaidPlan ? 0 : 2)}
              />
            ))}

          {(route.page === 'signin' || route.page === 'signup' || route.page === 'recover') && (
            <AuthPage
              mode={route.page}
              recoveryToken={route.recoveryToken}
              onSwitchMode={(next) => navigate(next)}
              onNavigateHome={() => navigate('home')}
              onOpenSupport={() => navigate('docs', { docSection: 'support' })}
              onAuthComplete={() => navigate('studio')}
              onGoogleSignIn={handleGoogleSignIn}
              onEmailFirebaseFallbackSignIn={handleEmailFirebaseFallbackSignIn}
              onServerAuthSuccess={handleServerAuthSuccess}
              onSignUpWithServer={apiSignUp}
              onSignInWithServer={apiSignIn}
            />
          )}

          {route.page === 'explore' && (
            <ExplorePage
              currentUserId={serverUser?.id || fbUid}
              serverToken={serverToken}
              isSignedIn={isSignedIn}
              initialFilter={route.exploreFilter}
              onRemixCard={handleRemixCard}
              onOpenCreatorProfile={(username) =>
                navigate('profile', { username })
              }
              onOpenCardPermalink={(cardId) =>
                navigate('shared-card', { shareCardId: cardId })
              }
              onOpenScratchCard={(scratchId) =>
                navigate('scratch', { scratchCardId: scratchId })
              }
              onRequireSignIn={() => navigate('signin')}
              onPromptFeedback={promptForFeedback}
            />
          )}

          {route.page === 'marketplace' && (
            <MarketplacePage
              currentUserId={serverUser?.id}
              serverToken={serverToken}
              onUseTemplate={handleUseMarketplaceTemplate}
              onOpenCreatorProfile={(username) =>
                navigate('profile', { username })
              }
            />
          )}

          {route.page === 'feedback' && (
            <FeedbackPage
              currentUserId={serverUser?.id || fbUid}
              serverToken={serverToken}
              isSignedIn={isSignedIn}
              onRequireSignIn={() => navigate('signin')}
              onOpenCreatorProfile={(username) =>
                navigate('profile', { username })
              }
              onMessageDelivered={() => void refreshOwnerUnreadCount()}
            />
          )}

          {route.page === 'admin' && accessReady && hasConsoleAccess && (
            <AdminPage
              isSignedIn={isSignedIn}
              isOwner={hasConsoleAccess}
              userRole={currentRole}
              currentUserId={serverUser?.id || fbUid}
              getToken={getMediaToken}
              initialTab={route.adminTab}
              unreadOwnerCount={unreadOwnerCount}
              onUnreadCountChange={setUnreadOwnerCount}
              onChangeTab={(nextTab) => navigate('admin', { adminTab: nextTab })}
              onCreateScratchFromCode={({ code, creditReward }) =>
                navigate('scratch', { redeemCode: code, redeemReward: creditReward })
              }
              onOpenCreatorProfile={(username) =>
                navigate('profile', { username })
              }
              onNavigateFeedback={() => navigate('feedback')}
              onNavigateStudio={() => navigate('studio')}
              onNavigateSignIn={() => navigate('signin')}
              onEntitlementsUpdated={refreshOwnerAccount}
            />
          )}

          {route.page === 'profile' && route.profileUsername && (
            <CreatorProfilePage
              username={route.profileUsername}
              currentUserId={serverUser?.id || fbUid}
              currentUsername={serverUser?.username}
              serverToken={serverToken}
              isSignedIn={isSignedIn}
              onBackExplore={() => navigate('explore')}
              onRemixCard={handleRemixCard}
              onOpenCardPermalink={(cardId) =>
                navigate('shared-card', { shareCardId: cardId })
              }
              onOpenScratchCard={(scratchId) =>
                navigate('scratch', { scratchCardId: scratchId })
              }
              onOpenCreatorProfile={(nextUsername) =>
                navigate('profile', { username: nextUsername })
              }
              onOpenTeamProfile={(teamSlug) =>
                navigate('team-profile', { teamSlug })
              }
              onRequireSignIn={() => navigate('signin')}
              onPromptFeedback={promptForFeedback}
            />
          )}

          {route.page === 'dashboard' && (
            <DashboardPage
              isSignedIn={isSignedIn}
              userLabel={userLabel}
              ownerBadge={studioOwnerBadge}
              providerLabel={providerLabel}
              plan={activePlan}
              customWatermark={activeWatermark}
              brandKit={activeBrandKit}
              storageLimit={activeStorageLimit}
              cards={savedCards}
              storageStatus={storageStatus}
              teams={teams}
              activeTeamId={activeTeamId}
              activeTeamRole={activeTeamRole}
              onChangeActiveTeam={setActiveTeamId}
              folders={folders}
              onCreateFolder={handleCreateFolder}
              onDeleteFolder={handleDeleteFolder}
              onAssignFolder={handleAssignFolder}
              onDuplicateCard={handleDuplicateCard}
              onRestoreVersion={handleRestoreVersion}
              onRenewCard={handleRenewCardRetention}
              renewCardCost={creditSummary?.costs.renewRetention ?? (isPaidPlan ? 0 : 2)}
              getMediaToken={getMediaToken}
              onNavigateStudio={() => navigate('studio')}
              onNavigateAccount={() => navigate('account')}
              onNavigateSignIn={() => navigate('signin')}
              onNavigateSignUp={() => navigate('signup')}
              onEditCard={handleEditCardInStudio}
              onToggleArchive={handleToggleArchive}
              onSetVisibility={handleSetVisibility}
              onUploadCardImage={handleUploadCardImage}
              onDeleteCard={handleDeleteSavedCard}
              onTrackExport={handleTrackExport}
              onPromptFeedback={promptForFeedback}
              onNavigateExplore={(filter) =>
                navigate('explore', { exploreFilter: filter })
              }
              onRefreshCreditSummary={refreshCreditSummary}
              onUpgradePlan={(targetPlan) => handleRequestProAccess(targetPlan)}
              serverToken={serverToken}
              creditSummary={creditSummary}
            />
          )}

          {route.page === 'pricing' && (
            <PricingPage
              currentPlan={activePlan}
              onSelectPlan={(plan, opts) =>
                handleRequestProAccess(
                  plan === 'starter' ? 'pro' : plan,
                  undefined,
                  opts?.businessSeats
                )
              }
              onNavigateHome={() => navigate('studio')}
            />
          )}

          {route.page === 'credits' && (
            <CreditsPage
              serverToken={serverToken}
              summary={creditSummary}
              currentPlan={activePlan}
              initialRedeemCode={route.creditsCode}
              loading={loadingCredits}
              onRefresh={refreshCreditSummary}
              onSummaryUpdate={applyCreditSummary}
              onNavigateSignIn={() => navigate('signin')}
              onSelectPlan={(plan) => handleRequestProAccess(plan === 'starter' ? 'pro' : plan)}
            />
          )}

          {route.page === 'close-friends' && (
            <CloseFriendsPage
              token={serverToken}
      onNavigateSignIn={() => navigate('signin')}
      onOpenCreatorProfile={(username) => navigate('profile', { username })}
      onOpenScratchCard={(id) => navigate('scratch', { scratchCardId: id })}
    />

          )}

          {route.page === 'teams' && (
            <>
              {billingVerifyBanner && (
                <div className="mx-auto mt-4 w-full max-w-6xl px-4 sm:px-6">
                  <div
                    role="status"
                    className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium ${
                      billingVerifyBanner.tone === 'success'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-200'
                        : 'border-red-300 bg-red-50 text-red-900 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-200'
                    }`}
                  >
                    <span>{billingVerifyBanner.message}</span>
                    <button
                      type="button"
                      onClick={() => setBillingVerifyBanner(null)}
                      className="shrink-0 rounded-md px-2 py-1 text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}
              <TeamsPage
                isSignedIn={Boolean(isSignedIn && serverToken && serverUser)}
                token={isSignedIn && serverToken ? serverToken : null}
                currentUserId={isSignedIn && serverUser ? serverUser.id : null}
                isPlatformOwner={isOwner}
                userPlan={activePlan}
                teams={isSignedIn ? teams : []}
                activeTeamId={activeTeamId}
                onRefreshTeams={refreshTeams}
                onSelectActiveTeam={(id) => setActiveTeamId(id)}
                onOpenTeamProfile={(teamSlug) => navigate('team-profile', { teamSlug })}
                onOpenCreatorProfile={(username) => navigate('profile', { username })}
                onOpenBrandKit={(teamId) => {
                  setActiveTeamId(teamId);
                  navigate('brand-kit');
                }}
                onOpenPricing={() => navigate('pricing')}
                onOpenStudio={() => navigate('studio')}
                onRequireSignIn={() => navigate('signin')}
                onBack={() => navigate(isSignedIn ? 'studio' : 'explore')}
              />
            </>
          )}

          {route.page === 'team-profile' && route.teamSlug && (
            <TeamProfilePage
              slug={route.teamSlug}
              isSignedIn={isSignedIn}
              serverToken={serverToken}
              onRequireSignIn={() => navigate('signin')}
              onBack={() => navigate(isSignedIn ? 'teams' : 'explore')}
              onOpenCreatorProfile={(username) => navigate('profile', { username })}
            />
          )}

          {route.page === 'brand-kit' && (
            <BrandKitPage
              isSignedIn={isSignedIn}
              serverToken={serverToken}
              plan={activePlan}
              customWatermark={activeWatermark}
              brandKit={activeBrandKit}
              userLabel={userLabel}
              teamId={activeTeam?.id || null}
              teamName={activeTeam?.name || null}
              teamPresets={activeTeam?.brandKitPresets || []}
              onSaveTeamPreset={handleSaveTeamBrandKitPreset}
              onDeleteTeamPreset={handleDeleteTeamBrandKitPreset}
              onNavigateSignIn={() => navigate('signin')}
              onSave={handleSaveBrandKit}
            />
          )}

          {route.page === 'developers' && (
            <DevelopersPage
              serverToken={serverToken}
              isSignedIn={isSignedIn}
              isPaidPlan={isPaidPlan}
              onNavigateSignIn={() => navigate('signin')}
              onNavigatePricing={() => navigate('pricing')}
            />
          )}

          {route.page === 'changelog' && (
            <ChangelogPage
              version={route.changelogVersion}
              onOpenRelease={(version) =>
                navigate('changelog', { changelogVersion: version })
              }
              onOpenIndex={() => navigate('changelog')}
              onOpenCardPermalink={(cardId) =>
                navigate('shared-card', { shareCardId: cardId })
              }
            />
          )}

          {route.page === 'account' && (
            <>
              {billingVerifyBanner && (
                <div className="mx-auto mt-4 w-full max-w-4xl px-4 sm:px-6">
                  <div
                    role="status"
                    className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium ${
                      billingVerifyBanner.tone === 'success'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-200'
                        : 'border-red-300 bg-red-50 text-red-900 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-200'
                    }`}
                  >
                    <span>{billingVerifyBanner.message}</span>
                    <button
                      type="button"
                      onClick={() => setBillingVerifyBanner(null)}
                      className="shrink-0 rounded-md px-2 py-1 text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}
              <AccountPage
              isSignedIn={isSignedIn}
              isServerUser={Boolean(serverUser)}
              serverToken={serverToken}
              hasPassword={Boolean(serverUser?.hasPassword)}
              focusPassword={Boolean(route.focusPassword)}
              userLabel={userLabel}
              email={serverUser ? serverUser.email : fbUser?.email || null}
              fullName={serverUser ? serverUser.fullName : fbUser?.displayName || ''}
              username={serverUser ? serverUser.username : ''}
              bio={serverUser?.bio || ''}
              profilePhotoUrl={serverUser?.profilePhotoUrl || ''}
              coverPhotoUrl={serverUser?.coverPhotoUrl || ''}
              coverPhotoPosition={serverUser?.coverPhotoPosition || 'center'}
              socialLinks={serverUser?.socialLinks}
              featuredCardIds={serverUser?.featuredCardIds}
              isVerified={Boolean(serverUser?.isVerified)}
              isOfficialAccount={serverUser?.username.toLowerCase() === 'logtocard'}
              isOwner={hasConsoleAccess}
              preferredCardBadge={serverUser?.preferredCardBadge ?? null}
              affiliatedTeamId={serverUser?.affiliatedTeamId ?? null}
              affiliatedTeamIds={serverUser?.affiliatedTeamIds}
              providerLabel={providerLabel}
              plan={activePlan}
              customWatermark={activeWatermark}
              brandKit={activeBrandKit}
              savedCardCount={savedCards.length}
              ownPublicCards={savedCards.filter(
                (card) =>
                  card.ownerId === serverUser?.id &&
                  card.visibility === 'public' &&
                  !card.archived
              )}
              storageLimit={activeStorageLimit}
              storageStatus={storageStatus}
              teams={teams}
              onNavigateCreatorProfile={(username) =>
                navigate('profile', { username })
              }
              onNavigateDashboard={() => navigate('dashboard')}
              onNavigateBrandKit={() => navigate('brand-kit')}
              onNavigateSignIn={() => navigate('signin')}
              onRequestPro={handleRequestProAccess}
              onSaveProfileAndWorkspace={handleSaveProfileAndWorkspace}
              onQuickSaveProfileMedia={handleQuickSaveProfileMedia}
              onSaveBottomNavItems={handleSaveBottomNavItems}
              onChangePassword={handleChangePassword}
              onSignOut={handleSignOut}
              creditSummary={creditSummary}
              loadingCredits={loadingCredits}
              />
            </>
          )}

          {route.page === 'docs' && (
            <DocsPage
              activeSection={route.docSection}
              onSelectSection={(sec) =>
                sec === 'changelog'
                  ? navigate('changelog')
                  : navigate('docs', { docSection: sec })
              }
              onOpenChangelogRelease={(version) =>
                navigate('changelog', { changelogVersion: version })
              }
              onOpenCreatorProfile={(username) =>
                navigate('profile', { username })
              }
              onOpenFeedback={() => navigate('feedback')}
              onNavigateHome={() => navigate(isSignedIn ? 'studio' : 'home')}
              defaultEmail={serverUser?.email || undefined}
              serverToken={serverToken}
              onSupportDelivered={() => {
                void refreshOwnerUnreadCount();
              }}
            />
          )}
          </PageTransition>
        </main>

        <Footer
          onOpenHomeSection={(sectionId) => navigate('home', { scrollToId: sectionId })}
          onOpenStudio={() => navigate('studio')}
          onOpenExplore={() => navigate('explore')}
          onOpenTeams={() => navigate('teams')}
          onOpenCredits={() => navigate('credits')}
          onOpenDoc={(sec) =>
            sec === 'changelog'
              ? navigate('changelog')
              : navigate('docs', { docSection: sec })
          }
          onOpenScratch={() => navigate('scratch')}
          onOpenCreatorProfile={(username) => navigate('profile', { username })}
          onOpenTeamProfile={(teamSlug) => navigate('team-profile', { teamSlug })}
        />
        <AnimatePresence>
          {showFeedbackNudge && (
            <FeedbackNudge
              key="feedback-nudge"
              onDismiss={() => setShowFeedbackNudge(false)}
              onOpenFeedback={() => {
                setShowFeedbackNudge(false);
                navigate(isSignedIn ? 'feedback' : 'docs', {
                  docSection: isSignedIn ? 'docs' : 'support',
                });
              }}
              onOpenSupport={() => {
                setShowFeedbackNudge(false);
                navigate('docs', { docSection: 'support' });
              }}
            />
          )}
        </AnimatePresence>
        <AnimatePresence>
          {showProAccessNotice && (
            <ProAccessNotice
              key="pro-access-notice"
              selectedPlan={upgradeTargetPlan}
              initialBusinessSeats={upgradeBusinessSeats}
              modalMode={true}
              limitContext={upgradeLimitContext}
              isSignedIn={isSignedIn}
              serverToken={serverToken}
              onNavigateSignIn={() => navigate('signin')}
              onNavigateAccount={() => navigate('account')}
              onNavigateCredits={() => navigate('credits')}
              onDismiss={() => setShowProAccessNotice(false)}
            />
          )}
        </AnimatePresence>
      </div>

      <QuickClipModal
        open={quickClipOpen}
        onClose={() => setQuickClipOpen(false)}
        onOpenBookmarkletDocs={() => navigate('docs', { docSection: 'shortcuts' })}
        onSubmitClip={(quote, author) => {
          setQuickClipOpen(false);
          const clip: ClipQueryParams = { quote, author, isClip: true };
          if (isSignedIn) {
            applyClipToStudio(clip);
            navigate('studio');
          } else {
            setPendingClip(clip);
            try {
              window.sessionStorage.setItem('logtocard_pending_clip', JSON.stringify(clip));
            } catch {
              // Ignore
            }
            navigate('signup');
          }
        }}
      />

      <CookieBanner
        visible={showCookieBanner}
        onDismiss={handleDismissCookieBanner}
        onOpenCookiePolicy={() => navigate('docs', { docSection: 'cookies' })}
      />
    </div>
    </MotionConfig>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}

export default App;
