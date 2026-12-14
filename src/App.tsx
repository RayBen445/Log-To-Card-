import { useCallback, useEffect, useRef, useState } from 'react';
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
import { CookieBanner } from './components/CookieBanner';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FaqSection } from './components/FaqSection';
import { Footer } from './components/Footer';
import { HeroPlayground } from './components/HeroPlayground';
import { Navbar } from './components/Navbar';
import { PlanTier, PricingSection } from './components/PricingSection';
import { StylesAndFeaturesSection } from './components/StylesAndFeaturesSection';
import { WallOfCardsSection } from './components/WallOfCardsSection';
import { WorkflowSection } from './components/WorkflowSection';
import { auth, googleProvider } from './lib/firebase';
import { AccountPage } from './pages/AccountPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExplorePage } from './pages/ExplorePage';
import { DocsPage } from './pages/DocsPage';
import {
  apiChangePassword,
  apiDeleteCard,
  apiDeleteMedia,
  apiGetCards,
  apiGetKontyraStatus,
  apiGetServerSession,
  apiGetStorageStatus,
  apiKontyraLogout,
  apiPatchCard,
  apiSaveCard,
  apiSignIn,
  apiSignUp,
  apiTrackCardEvent,
  apiUpdateAccount,
  apiUploadCardPng,
  attachFirestoreCardImage,
  deleteSavedCard,
  apiSyncOAuthProfile,
  ensureUserWorkspace,
  saveCardToLibrary,
  SavedCardRecord,
  ServerUser,
  setFirestoreCardArchived,
  setFirestoreCardVisibility,
  StorageStatus,
  subscribeSavedCards,
  updateFirebasePrivateProfile,
  updateWorkspacePreferences,
} from './services/cardRepository';
import {
  BrandKitConfig,
  CardState,
  CardThemeId,
  CardVisibility,
  DEFAULT_BRAND_KIT,
} from './types/card';
import { AppPage, DocPageId, parsePathname } from './types/routes';
import { registerAllStoredCustomFonts } from './utils/customFonts';
import { renderCardToDataUrl } from './utils/exportCardPng';

function MainApp() {
  const quoteInputRef = useRef<HTMLTextAreaElement | null>(null);

  const [route, setRoute] = useState<{ page: AppPage; docSection: DocPageId }>(() => {
    if (typeof window === 'undefined') return { page: 'home', docSection: 'docs' };
    return parsePathname(window.location.pathname, window.location.search);
  });

  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = window.localStorage.getItem('logtocard_theme');
    return saved ? saved === 'dark' : true;
  });

  const [showCookieBanner, setShowCookieBanner] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.localStorage.getItem('logtocard_cookie_notice') !== 'dismissed';
  });

  const [card, setCard] = useState<CardState>({
    quote: 'Running a milestone beats jogging a few steps',
    author: '',
    theme: 'midnight-dark',
    font: 'sans',
    aspectRatio: '1:1',
    showWatermark: true,
    visibility: 'private',
  });

  // Firebase Auth & Workspace state
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [fbWorkspace, setFbWorkspace] = useState<{
    plan: PlanTier;
    customWatermark: string;
    brandKit?: BrandKitConfig;
  }>({ plan: 'starter', customWatermark: '', brandKit: DEFAULT_BRAND_KIT });
  const [authReady, setAuthReady] = useState(false);

  // Server bearer auth state is restored from a validated browser-stored token.
  const [serverToken, setServerToken] = useState<string | null>(null);
  const [serverUser, setServerUser] = useState<ServerUser | null>(null);
  const [serverAuthReady, setServerAuthReady] = useState(false);

  const [savedCards, setSavedCards] = useState<SavedCardRecord[]>([]);
  const [storageStatus, setStorageStatus] = useState<StorageStatus>({
    r2Configured: false,
    publicUrlConfigured: false,
    bucketName: 'kontyra-media',
    folderPrefix: 'logtocard',
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    window.localStorage.setItem('logtocard_theme', isDark ? 'dark' : 'light');
  }, [isDark]);

  useEffect(() => {
    void registerAllStoredCustomFonts();
  }, []);

  // Listen for browser back/forward navigation
  useEffect(() => {
    const handlePopState = () => {
      setRoute(parsePathname(window.location.pathname, window.location.search));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback(
    (page: AppPage, options?: { docSection?: DocPageId; scrollToId?: string }) => {
      let targetPath = '/';
      if (page === 'signin') targetPath = '/signin';
      else if (page === 'signup') targetPath = '/signup';
      else if (page === 'explore') targetPath = '/explore';
      else if (page === 'dashboard') targetPath = '/dashboard';
      else if (page === 'account') targetPath = '/account';
      else if (page === 'docs') {
        const sec = options?.docSection || 'docs';
        targetPath = sec === 'docs' ? '/docs' : `/docs?section=${sec}`;
      }

      if (window.location.pathname + window.location.search !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }

      setRoute({
        page,
        docSection: options?.docSection || 'docs',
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

  // Restore server sessions before deciding whether the studio is available.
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
              // Ignore unavailable browser storage.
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
            // Ignore unavailable browser storage.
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

  // Load saved cards from either Server Bearer session or Firestore
  const fbUid = fbUser?.emailVerified ? fbUser.uid : null;
  useEffect(() => {
    if (serverToken && serverUser) {
      let active = true;
      void apiGetCards(serverToken)
        .then((cards) => {
          if (active) setSavedCards(cards);
        })
        .catch((err) => {
          console.error('Failed to load saved cards:', err);
        });
      return () => {
        active = false;
      };
    }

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
  }, [authReady, fbUid, serverToken, serverUser]);

  const isSignedIn = Boolean((serverToken && serverUser) || fbUser);
  const accessReady = authReady && serverAuthReady;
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

  const activePlan: PlanTier = serverUser ? serverUser.plan : fbWorkspace.plan;
  const activeWatermark = serverUser
    ? serverUser.customWatermark
    : fbWorkspace.customWatermark;
  const activeBrandKit: BrandKitConfig =
    serverUser?.brandKit || fbWorkspace.brandKit || DEFAULT_BRAND_KIT;
  const activeStorageLimit =
    serverUser?.storageLimit || (activePlan === 'pro' ? 500 : 25);

  const defaultAuthorHandle = serverUser?.username
    ? `@${serverUser.username}`
    : fbUser?.email
      ? `@${fbUser.email.split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '_')}`
      : fbUser?.displayName
        ? `@${fbUser.displayName.toLowerCase().replace(/[^a-z0-9_]/g, '_')}`
        : '';

  useEffect(() => {
    if (!defaultAuthorHandle) return;
    setCard((prev) => {
      const current = prev.author.trim();
      if (!current || current === '@alexrivera') {
        return { ...prev, author: defaultAuthorHandle };
      }
      return prev;
    });
  }, [defaultAuthorHandle]);

  const getMediaToken = useCallback(async (): Promise<string | null> => {
    if (serverToken) return serverToken;
    if (fbUser) return fbUser.getIdToken();
    return null;
  }, [serverToken, fbUser]);

  const handleCardChange = (patch: Partial<CardState>) => {
    setCard((prev) => ({ ...prev, ...patch }));
  };

  const handleSelectStyleFromGallery = (themeId: CardThemeId) => {
    setCard((prev) => ({ ...prev, theme: themeId }));
    navigate('home', { scrollToId: 'top' });
  };

  const handleLoadSampleCard = (sample: Partial<CardState>) => {
    setCard((prev) => ({ ...prev, ...sample }));
    navigate('home', { scrollToId: 'top' });
  };

  const handleDismissCookieBanner = () => {
    setShowCookieBanner(false);
    window.localStorage.setItem('logtocard_cookie_notice', 'dismissed');
  };

  const handleGoogleSignIn = async () => {
    window.localStorage.removeItem('logtocard_server_token');
    setServerToken(null);
    setServerUser(null);
    const cred = await signInWithPopup(auth, googleProvider);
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
    window.localStorage.removeItem('logtocard_server_token');
    setServerToken(null);
    setServerUser(null);
    setSavedCards([]);
    setCard({
      quote: 'Running a milestone beats jogging a few steps',
      author: '',
      theme: 'midnight-dark',
      font: 'sans',
      aspectRatio: '1:1',
      showWatermark: true,
      visibility: 'private',
    });
    if (fbUser) {
      await signOut(auth);
    }
    navigate('home');
  };

  const handleSaveCardAndPng = async () => {
    const mediaToken = await getMediaToken();
    if (!mediaToken) {
      navigate('signin');
      return;
    }

    // 1. Render PNG and upload to Cloudflare R2 (or local fallback)
    const pngBase64 = await renderCardToDataUrl(card, {
      customWatermark:
        activePlan === 'pro'
          ? activeBrandKit.watermarkText || activeWatermark
          : undefined,
      brandName: activePlan === 'pro' ? activeBrandKit.brandName : undefined,
      brandAccentColor: activePlan === 'pro' ? activeBrandKit.accentColor : undefined,
    });
    const uploaded = await apiUploadCardPng(mediaToken, pngBase64);

    // 2. Persist card metadata + R2 imageUrl to server store or Firestore
    if (serverToken && serverUser) {
      const created = await apiSaveCard(serverToken, card, {
        imageKey: uploaded.imageKey,
        imageUrl: uploaded.imageUrl,
      });
      setSavedCards((prev) => [created, ...prev]);
      return;
    }

    if (!fbUser) return;
    if (!fbUser.emailVerified) {
      throw new Error('Please verify your email address before saving cards.');
    }
    await ensureUserWorkspace(fbUser);
    await saveCardToLibrary(fbUser.uid, card, {
      imageKey: uploaded.imageKey,
      imageUrl: uploaded.imageUrl,
    });
  };

  const handleUploadCardImage = async (item: SavedCardRecord) => {
    const mediaToken = await getMediaToken();
    if (!mediaToken) return;

    const pngBase64 = await renderCardToDataUrl(item, {
      customWatermark:
        activePlan === 'pro'
          ? activeBrandKit.watermarkText || activeWatermark
          : undefined,
      brandName: activePlan === 'pro' ? activeBrandKit.brandName : undefined,
      brandAccentColor: activePlan === 'pro' ? activeBrandKit.accentColor : undefined,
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
    const safeVisibility = visibility === 'public' ? 'public' : 'private';
    if (serverToken && serverUser) {
      const updated = await apiPatchCard(serverToken, cardId, {
        visibility: safeVisibility,
      });
      setSavedCards((prev) => prev.map((card) => (card.id === cardId ? updated : card)));
      return;
    }
    if (!fbUid) return;
    await setFirestoreCardVisibility(fbUid, cardId, safeVisibility);
    setSavedCards((prev) =>
      prev.map((card) =>
        card.id === cardId ? { ...card, visibility: safeVisibility } : card
      )
    );
  };

  const handleDeleteSavedCard = async (item: SavedCardRecord) => {
    if (serverToken && serverUser) {
      await apiDeleteCard(serverToken, item.id);
      setSavedCards((prev) => prev.filter((c) => c.id !== item.id));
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
    setSavedCards((prev) => prev.filter((card) => card.id !== item.id));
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
    plan: PlanTier;
    customWatermark: string;
    brandKit: BrandKitConfig;
  }) => {
    if (serverToken && serverUser) {
      const prevHandle = `@${serverUser.username}`;
      const updated = await apiUpdateAccount(serverToken, patch);
      setServerUser(updated);
      const nextHandle = `@${updated.username}`;
      if (prevHandle !== nextHandle) {
        setCard((prev) =>
          !prev.author.trim() || prev.author.trim() === prevHandle
            ? { ...prev, author: nextHandle }
            : prev
        );
      }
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

  const handleSelectPlanFromPricing = async (plan: PlanTier) => {
    if (!isSignedIn) {
      navigate('signup');
      return;
    }
    if (serverToken && serverUser) {
      const updated = await apiUpdateAccount(serverToken, { plan });
      setServerUser(updated);
    } else if (fbUid) {
      await updateWorkspacePreferences(fbUid, { plan });
      setFbWorkspace((prev) => ({ ...prev, plan }));
    }
    navigate('account');
  };

  return (
    <div className="min-h-screen w-full overflow-x-clip flex flex-col md:flex-row bg-white text-zinc-950 dark:bg-[#09090B] dark:text-[#FAFAFA] transition-colors duration-200">
      <Navbar
        isDark={isDark}
        currentPage={route.page}
        isSignedIn={isSignedIn}
        userLabel={userLabel}
        providerLabel={providerLabel}
        savedCount={savedCards.length}
        onToggleTheme={() => setIsDark((prev) => !prev)}
        onNavigateHomeSection={(sec) => navigate('home', { scrollToId: sec })}
        onNavigatePage={(p) => navigate(p)}
        onOpenDocs={() => navigate('docs', { docSection: 'docs' })}
        onSignOut={handleSignOut}
      />

      <div className="flex-1 min-w-0 flex flex-col pb-16 md:pb-0">
        <main className="flex-1 w-full min-w-0">
          {route.page === 'home' && (
            <>
              <HeroPlayground
                accessReady={accessReady}
                card={card}
                onChange={handleCardChange}
                inputRef={quoteInputRef}
                userLabel={userLabel}
                plan={activePlan}
                customWatermark={activePlan === 'pro' ? activeWatermark : undefined}
                brandKit={activeBrandKit}
                onNavigateSignIn={() => navigate('signin')}
                onNavigateAccount={() => navigate('account')}
                onSaveCard={handleSaveCardAndPng}
              />
              {!isSignedIn && (
                <>
                  <WorkflowSection />
                  <StylesAndFeaturesSection
                    activeTheme={card.theme}
                    onSelectTheme={handleSelectStyleFromGallery}
                  />
                  <WallOfCardsSection onLoadSample={handleLoadSampleCard} />
                  <PricingSection onSelectPlan={(p) => void handleSelectPlanFromPricing(p)} />
                  <FaqSection />
                </>
              )}
            </>
          )}

          {(route.page === 'signin' || route.page === 'signup') && (
            <AuthPage
              mode={route.page}
              onSwitchMode={(next) => navigate(next)}
              onNavigateHome={() => navigate('home')}
              onAuthComplete={() => navigate('dashboard')}
              onGoogleSignIn={handleGoogleSignIn}
              onEmailFirebaseFallbackSignIn={handleEmailFirebaseFallbackSignIn}
              onServerAuthSuccess={handleServerAuthSuccess}
              onSignUpWithServer={apiSignUp}
              onSignInWithServer={apiSignIn}
            />
          )}

          {route.page === 'explore' && <ExplorePage />}

          {route.page === 'dashboard' && (
            <DashboardPage
              isSignedIn={isSignedIn}
              userLabel={userLabel}
              providerLabel={providerLabel}
              plan={activePlan}
              customWatermark={activeWatermark}
              brandKit={activeBrandKit}
              storageLimit={activeStorageLimit}
              cards={savedCards}
              storageStatus={storageStatus}
              getMediaToken={getMediaToken}
              onNavigateStudio={() => navigate('home')}
              onNavigateAccount={() => navigate('account')}
              onNavigateSignIn={() => navigate('signin')}
              onNavigateSignUp={() => navigate('signup')}
              onLoadCard={handleLoadSampleCard}
              onToggleArchive={handleToggleArchive}
              onSetVisibility={handleSetVisibility}
              onUploadCardImage={handleUploadCardImage}
              onDeleteCard={handleDeleteSavedCard}
              onTrackExport={handleTrackExport}
            />
          )}

          {route.page === 'account' && (
            <AccountPage
              isSignedIn={isSignedIn}
              isServerUser={Boolean(serverUser)}
              serverToken={serverToken}
              hasPassword={Boolean(serverUser?.hasPassword)}
              userLabel={userLabel}
              email={serverUser ? serverUser.email : fbUser?.email || null}
              fullName={serverUser ? serverUser.fullName : fbUser?.displayName || ''}
              username={serverUser ? serverUser.username : ''}
              providerLabel={providerLabel}
              plan={activePlan}
              customWatermark={activeWatermark}
              brandKit={activeBrandKit}
              savedCardCount={savedCards.length}
              storageLimit={activeStorageLimit}
              storageStatus={storageStatus}
              onNavigateDashboard={() => navigate('dashboard')}
              onNavigateSignIn={() => navigate('signin')}
              onSaveProfileAndWorkspace={handleSaveProfileAndWorkspace}
              onChangePassword={handleChangePassword}
              onSignOut={handleSignOut}
            />
          )}

          {route.page === 'docs' && (
            <DocsPage
              activeSection={route.docSection}
              onSelectSection={(sec) => navigate('docs', { docSection: sec })}
              onNavigateHome={() => navigate('home')}
            />
          )}
        </main>

        <Footer onOpenDoc={(sec) => navigate('docs', { docSection: sec })} />
      </div>

      <CookieBanner
        visible={showCookieBanner}
        onDismiss={handleDismissCookieBanner}
        onOpenCookiePolicy={() => navigate('docs', { docSection: 'cookies' })}
      />
    </div>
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
