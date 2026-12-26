import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  Building2,
  Check,
  Coins,
  Eye,
  EyeOff,
  Globe,
  HardDrive,
  Image as ImageIcon,
  LayoutDashboard,
  LayoutTemplate,
  Loader2,
  Lock,
  LogOut,
  MessageSquare,
  Palette,
  Plus,
  RotateCcw,
  Shield,
  ShieldCheck,
  Sparkles,
  Store,
  Tag,
  Ticket,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  BOTTOM_NAV_OPTIONS,
  BOTTOM_NAV_UPDATED_EVENT,
  BottomNavItemId,
  DEFAULT_BOTTOM_NAV_ITEMS,
  loadBottomNavItems,
  MAX_BOTTOM_NAV_ITEMS,
  MIN_BOTTOM_NAV_ITEMS,
  saveBottomNavItems,
} from '../utils/bottomNav';
import { PasswordChecklist } from '../components/PasswordChecklist';
import { PlanTier } from '../components/PricingSection';
import {
  apiCheckUsername,
  apiGetCards,
  apiUploadCardAsset,
  CreatorSocialLinks,
  SavedCardRecord,
  StorageStatus,
} from '../services/cardRepository';
import {
  BrandKitConfig,
  CardBadgePreference,
  TeamWorkspace,
} from '../types/card';
import {
  VerifiedBadge,
  officialSealVariant,
  type BadgeSealVariant,
} from '../components/VerifiedBadge';
import {
  checkUsernameFormat,
  evaluatePasswordChecks,
} from '../utils/authValidation';
import { readImageAsResizedDataUrl } from '../utils/readImageAsDataUrl';
import {
  BUSINESS_EXTRA_SEAT_PRICE_NGN,
  BUSINESS_MONTHLY_PRICE_NGN,
  BUSINESS_MONTHLY_PRICE_USD,
  BUSINESS_SAVED_CARD_LIMIT,
  BUSINESS_TEAM_MEMBER_LIMIT,
  CreditSummary,
  PRO_MONTHLY_PRICE_NGN,
  PRO_MONTHLY_PRICE_USD,
  PRO_SAVED_CARD_LIMIT,
  STARTER_SAVED_CARD_LIMIT,
} from '../types/credits';

const EMPTY_SOCIAL_LINKS: CreatorSocialLinks = {};
const EMPTY_FEATURED_CARD_IDS: string[] = [];

interface AccountPageProps {
  isSignedIn: boolean;
  isServerUser: boolean;
  serverToken: string | null;
  hasPassword: boolean;
  focusPassword?: boolean;
  userLabel: string | null;
  email: string | null;
  fullName: string;
  username: string;
  bio?: string;
  profilePhotoUrl?: string;
  coverPhotoUrl?: string;
  coverPhotoPosition?: 'top' | 'center' | 'bottom';
  socialLinks?: CreatorSocialLinks;
  featuredCardIds?: string[];
  isVerified?: boolean;
  isOfficialAccount?: boolean;
  isOwner?: boolean;
  preferredCardBadge?: CardBadgePreference | null;
  affiliatedTeamId?: string | null;
  affiliatedTeamIds?: string[];
  providerLabel: string | null;
  plan: PlanTier;
  customWatermark: string;
  brandKit: BrandKitConfig;
  savedCardCount: number;
  ownPublicCards: SavedCardRecord[];
  storageLimit: number;
  storageStatus: StorageStatus;
  teams: TeamWorkspace[];
  onNavigateCreatorProfile?: (username: string) => void;
  onNavigateDashboard: () => void;
  onNavigateBrandKit: () => void;
  onNavigateSignIn: () => void;
  onRequestPro: (targetPlan?: 'pro' | 'business') => void;
  onSaveProfileAndWorkspace: (patch: {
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
  }) => Promise<void>;
  onQuickSaveProfileMedia?: (patch: {
    profilePhotoUrl?: string;
    coverPhotoUrl?: string;
    coverPhotoPosition?: 'top' | 'center' | 'bottom';
  }) => Promise<void>;
  onSaveBottomNavItems?: (items: BottomNavItemId[]) => Promise<void>;
  onChangePassword: (payload: {
    currentPassword?: string;
    newPassword: string;
    confirmPassword: string;
  }) => Promise<void>;
  onSignOut: () => Promise<void>;
  creditSummary: CreditSummary | null;
  loadingCredits?: boolean;
}

export const AccountPage: React.FC<AccountPageProps> = ({
  isSignedIn,
  isServerUser,
  serverToken,
  hasPassword,
  focusPassword = false,
  userLabel,
  email,
  fullName: initialFullName,
  username: initialUsername,
  bio: initialBio = '',
  profilePhotoUrl: initialProfilePhotoUrl = '',
  coverPhotoUrl: initialCoverPhotoUrl = '',
  coverPhotoPosition: initialCoverPhotoPosition = 'center',
  socialLinks: initialSocialLinks = EMPTY_SOCIAL_LINKS,
  featuredCardIds: initialFeaturedCardIds = EMPTY_FEATURED_CARD_IDS,
  isVerified = false,
  isOfficialAccount = false,
  isOwner = false,
  preferredCardBadge: initialPreferredCardBadge = null,
  affiliatedTeamId: initialAffiliatedTeamId = null,
  affiliatedTeamIds: initialAffiliatedTeamIds,
  providerLabel,
  plan: initialPlan,
  customWatermark: initialWatermark,
  brandKit: initialBrandKit,
  savedCardCount,
  ownPublicCards,
  storageLimit,
  storageStatus,
  teams,
  onNavigateCreatorProfile,
  onNavigateDashboard,
  onNavigateBrandKit,
  onNavigateSignIn,
  onRequestPro,
  onSaveProfileAndWorkspace,
  onQuickSaveProfileMedia,
  onSaveBottomNavItems,
  onChangePassword,
  onSignOut,
  creditSummary,
  loadingCredits = false,
}) => {
  const [fullName, setFullName] = useState(initialFullName);
  const [username, setUsername] = useState(initialUsername);
  const [bio, setBio] = useState(initialBio);
  const [profilePhotoUrl, setProfilePhotoUrl] = useState(initialProfilePhotoUrl);
  const [coverPhotoUrl, setCoverPhotoUrl] = useState(initialCoverPhotoUrl);
  const [coverPhotoPosition, setCoverPhotoPosition] = useState<'top' | 'center' | 'bottom'>(
    initialCoverPhotoPosition
  );
  const [socialLinks, setSocialLinks] = useState<CreatorSocialLinks>(initialSocialLinks);
  const [featuredCardIds, setFeaturedCardIds] = useState<string[]>(initialFeaturedCardIds);
  const [profilePhotoBusy, setProfilePhotoBusy] = useState(false);
  const [profilePhotoError, setProfilePhotoError] = useState<string | null>(null);
  const [profilePhotoSaved, setProfilePhotoSaved] = useState<string | null>(null);
  const [coverPhotoBusy, setCoverPhotoBusy] = useState(false);
  const [coverPhotoError, setCoverPhotoError] = useState<string | null>(null);
  const [coverPhotoSaved, setCoverPhotoSaved] = useState<string | null>(null);
  const [coverPreviewFailed, setCoverPreviewFailed] = useState(false);
  const [profileCards, setProfileCards] = useState(ownPublicCards);
  const [profileCardsError, setProfileCardsError] = useState<string | null>(null);
  const [sealChoice, setSealChoice] = useState<CardBadgePreference | null>(initialPreferredCardBadge);
  const [affiliatedTeamIds, setAffiliatedTeamIds] = useState<string[]>(() =>
    Array.isArray(initialAffiliatedTeamIds)
      ? initialAffiliatedTeamIds
      : initialAffiliatedTeamId
        ? [initialAffiliatedTeamId]
        : []
  );
  const [plan, setPlan] = useState<PlanTier>(initialPlan);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [usernameStatus, setUsernameStatus] = useState<{
    state: 'idle' | 'checking' | 'available' | 'taken' | 'invalid';
    message: string;
  }>({ state: 'idle', message: '' });

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [bottomNavItems, setBottomNavItems] = useState<BottomNavItemId[]>(() =>
    loadBottomNavItems(isOwner)
  );
  const [bottomNavNotice, setBottomNavNotice] = useState<string | null>(null);
  const bottomNavNoticeTimerRef = useRef<number | null>(null);

  const showBottomNavNotice = (message: string, durationMs = 2200) => {
    if (bottomNavNoticeTimerRef.current) {
      window.clearTimeout(bottomNavNoticeTimerRef.current);
    }
    setBottomNavNotice(message);
    bottomNavNoticeTimerRef.current = window.setTimeout(() => {
      setBottomNavNotice(null);
      bottomNavNoticeTimerRef.current = null;
    }, durationMs);
  };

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
      if (bottomNavNoticeTimerRef.current) {
        window.clearTimeout(bottomNavNoticeTimerRef.current);
      }
    };
  }, [isOwner]);

  const updateBottomNav = (next: BottomNavItemId[], message?: string) => {
    const saved = saveBottomNavItems(next, isOwner);
    setBottomNavItems(saved);
    if (isServerUser && onSaveBottomNavItems) {
      if (message) {
        showBottomNavNotice(`${message} Saving to your account...`, 4000);
      }
      void onSaveBottomNavItems(saved)
        .then(() => {
          showBottomNavNotice(message ? `${message} Saved to your account.` : 'Saved to your account.');
        })
        .catch(() => {
          showBottomNavNotice(
            'Saved on this device — couldn’t sync to your account right now.',
            3500
          );
        });
      return;
    }
    if (message) {
      showBottomNavNotice(message);
    }
  };
  const profilePhotoInputRef = useRef<HTMLInputElement | null>(null);
  const coverPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const passwordSectionRef = useRef<HTMLFormElement | null>(null);
  const newPasswordInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!focusPassword || !isServerUser) return;
    const timer = window.setTimeout(() => {
      passwordSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      newPasswordInputRef.current?.focus();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [focusPassword, isServerUser]);

  useEffect(() => {
    setFullName(initialFullName);
    setUsername(initialUsername);
    setBio(initialBio);
    setSocialLinks(initialSocialLinks);
    setFeaturedCardIds(initialFeaturedCardIds);
    setPlan(initialPlan);
    setSealChoice(initialPreferredCardBadge);
  }, [
    initialFullName,
    initialUsername,
    initialBio,
    initialSocialLinks,
    initialFeaturedCardIds,
    initialPlan,
    initialPreferredCardBadge,
  ]);

  const availableCardSeals: Array<{
    id: Exclude<CardBadgePreference, 'none'>;
    variant: BadgeSealVariant;
    label: string;
    description: string;
  }> = [];
  if (isOfficialAccount) {
    availableCardSeals.push({
      id: 'official',
      variant: 'official',
      label: 'Official seal',
      description: 'The gold LogToCard official seal.',
    });
  }
  if (isVerified) {
    availableCardSeals.push({
      id: 'verified',
      variant: 'verified',
      label: 'Verified tick',
      description: 'The blue verified creator tick.',
    });
  }
  if (plan === 'pro' || plan === 'business') {
    availableCardSeals.push({
      id: 'pro',
      variant: 'pro',
      label: 'Pro seal',
      description: 'Included with your active paid plan.',
    });
  }
  const displayedCardSeal: CardBadgePreference | null =
    sealChoice === 'none'
      ? 'none'
      : (availableCardSeals.find((seal) => seal.id === sealChoice)?.id ??
        availableCardSeals[0]?.id ??
        null);
  const submittedCardSeal: CardBadgePreference | null =
    sealChoice === 'none' || availableCardSeals.some((seal) => seal.id === sealChoice)
      ? sealChoice
      : null;

  useEffect(() => {
    setProfilePhotoUrl(initialProfilePhotoUrl);
  }, [initialProfilePhotoUrl]);

  useEffect(() => {
    setCoverPhotoUrl(initialCoverPhotoUrl);
    setCoverPreviewFailed(false);
  }, [initialCoverPhotoUrl]);

  useEffect(() => {
    setCoverPhotoPosition(initialCoverPhotoPosition);
  }, [initialCoverPhotoPosition]);

  useEffect(() => {
    setAffiliatedTeamIds(
      Array.isArray(initialAffiliatedTeamIds)
        ? initialAffiliatedTeamIds
        : initialAffiliatedTeamId
          ? [initialAffiliatedTeamId]
          : []
    );
  }, [initialAffiliatedTeamIds, initialAffiliatedTeamId]);

  useEffect(() => {
    if (!isServerUser || !serverToken) return;
    let active = true;
    void apiGetCards(serverToken)
      .then((cards) => {
        if (active) {
          setProfileCards(
            cards.filter((card) => card.visibility === 'public' && !card.archived)
          );
          setProfileCardsError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setProfileCardsError(
            err instanceof Error ? err.message : 'Could not load your public cards.'
          );
        }
      });
    return () => {
      active = false;
    };
  }, [isServerUser, serverToken]);

  useEffect(() => {
    if (!isSignedIn || !isServerUser) return;
    const trimmed = username.trim().replace(/^@/, '').toLowerCase();
    if (!trimmed) {
      setUsernameStatus({ state: 'invalid', message: 'Enter a username.' });
      return;
    }
    if (trimmed === initialUsername.toLowerCase()) {
      setUsernameStatus({ state: 'idle', message: '' });
      return;
    }

    const localCheck = checkUsernameFormat(trimmed);
    if (!localCheck.valid) {
      setUsernameStatus({ state: 'invalid', message: localCheck.message });
      return;
    }

    let cancelled = false;
    setUsernameStatus({ state: 'checking', message: 'Checking availability...' });
    const timer = window.setTimeout(() => {
      void apiCheckUsername(localCheck.normalized, serverToken)
        .then((res) => {
          if (cancelled) return;
          if (!res.valid) {
            setUsernameStatus({ state: 'invalid', message: res.message });
          } else if (!res.available) {
            setUsernameStatus({ state: 'taken', message: res.message });
          } else {
            setUsernameStatus({ state: 'available', message: res.message });
          }
        })
        .catch(() => {
          if (!cancelled) {
            setUsernameStatus({ state: 'idle', message: '' });
          }
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [initialUsername, isServerUser, isSignedIn, serverToken, username]);

  if (!isSignedIn) {
    return (
      <section className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6 sm:py-16">
        <div className="rounded-2xl border liquid-glass p-6 sm:p-10 text-center">
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-200/80 liquid-glass-bar text-zinc-950 dark:border-white/10 dark:text-white">
            <User className="h-5 w-5" />
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
            Account &amp; Workspace Settings
          </h1>
          <p className="mt-2.5 text-sm text-zinc-600 dark:text-zinc-400">
            Sign in to customize your profile, Brand Kit, Team Workspaces, and subscription tier.
          </p>
          <button
            type="button"
            onClick={onNavigateSignIn}
            className="mt-6 w-full sm:w-auto min-h-[44px] rounded-lg bg-[#09090B] px-5 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
          >
            Sign in to continue
          </button>
        </div>
      </section>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isServerUser) {
      const check = checkUsernameFormat(username);
      if (!check.valid) {
        setError(check.message || 'Enter a valid username.');
        return;
      }
      if (usernameStatus.state === 'taken') {
        setError(usernameStatus.message || 'That username is already taken.');
        return;
      }
    }

    setSaving(true);
    setSavedBanner(false);
    setError(null);
    const cleanedWatermark = (initialBrandKit.watermarkText || initialWatermark).trim();
    const nextBrandKit: BrandKitConfig = {
      ...initialBrandKit,
      brandName: initialBrandKit.brandName.trim(),
      watermarkText: cleanedWatermark,
    };

    try {
      await onSaveProfileAndWorkspace({
        fullName: fullName.trim() || initialFullName || 'Creator',
        username: isServerUser ? username.trim().replace(/^@/, '').toLowerCase() : undefined,
        bio: bio.trim(),
        profilePhotoUrl: profilePhotoUrl.trim(),
        coverPhotoUrl: coverPhotoUrl.trim(),
        coverPhotoPosition,
        socialLinks,
        featuredCardIds,
        preferredCardBadge: submittedCardSeal,
        affiliatedTeamId: isServerUser ? affiliatedTeamIds[0] || null : undefined,
        affiliatedTeamIds: isServerUser ? affiliatedTeamIds : undefined,
        plan,
        customWatermark: cleanedWatermark,
        brandKit: nextBrandKit,
      });
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleProfilePhotoUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !serverToken) return;
    setProfilePhotoBusy(true);
    setProfilePhotoError(null);
    setProfilePhotoSaved(null);
    try {
      const uploaded = await apiUploadCardAsset(
        serverToken,
        await readImageAsResizedDataUrl(file, 512)
      );
      setProfilePhotoUrl(uploaded.assetUrl);
      if (onQuickSaveProfileMedia) {
        await onQuickSaveProfileMedia({ profilePhotoUrl: uploaded.assetUrl });
        setProfilePhotoSaved('Profile photo saved.');
      }
    } catch (err) {
      setProfilePhotoError(
        err instanceof Error ? err.message : 'Profile photo upload failed.'
      );
    } finally {
      setProfilePhotoBusy(false);
    }
  };

  const handleRemoveProfilePhoto = async () => {
    setProfilePhotoUrl('');
    setProfilePhotoError(null);
    setProfilePhotoSaved(null);
    if (!onQuickSaveProfileMedia || !serverToken) return;
    setProfilePhotoBusy(true);
    try {
      await onQuickSaveProfileMedia({ profilePhotoUrl: '' });
      setProfilePhotoSaved('Profile photo removed.');
    } catch (err) {
      setProfilePhotoError(
        err instanceof Error ? err.message : 'Could not remove profile photo.'
      );
    } finally {
      setProfilePhotoBusy(false);
    }
  };

  const handleCoverPhotoUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !serverToken) return;
    setCoverPhotoBusy(true);
    setCoverPhotoError(null);
    setCoverPhotoSaved(null);
    setCoverPreviewFailed(false);
    try {
      const uploaded = await apiUploadCardAsset(
        serverToken,
        await readImageAsResizedDataUrl(file, 1600)
      );
      setCoverPhotoUrl(uploaded.assetUrl);
      if (onQuickSaveProfileMedia) {
        await onQuickSaveProfileMedia({ coverPhotoUrl: uploaded.assetUrl });
        setCoverPhotoSaved('Cover image uploaded and saved to your profile.');
      }
    } catch (err) {
      setCoverPhotoError(
        err instanceof Error ? err.message : 'Cover image upload failed.'
      );
    } finally {
      setCoverPhotoBusy(false);
    }
  };

  const handleRemoveCoverPhoto = async () => {
    setCoverPhotoUrl('');
    setCoverPhotoError(null);
    setCoverPhotoSaved(null);
    setCoverPreviewFailed(false);
    if (!onQuickSaveProfileMedia || !serverToken) return;
    setCoverPhotoBusy(true);
    try {
      await onQuickSaveProfileMedia({ coverPhotoUrl: '' });
      setCoverPhotoSaved('Cover image removed.');
    } catch (err) {
      setCoverPhotoError(
        err instanceof Error ? err.message : 'Could not remove cover image.'
      );
    } finally {
      setCoverPhotoBusy(false);
    }
  };

  const handleCoverPositionChange = async (nextPosition: 'top' | 'center' | 'bottom') => {
    const previous = coverPhotoPosition;
    setCoverPhotoPosition(nextPosition);
    setCoverPhotoError(null);
    setCoverPhotoSaved(null);
    if (!onQuickSaveProfileMedia || !serverToken) return;
    setCoverPhotoBusy(true);
    try {
      await onQuickSaveProfileMedia({ coverPhotoPosition: nextPosition });
      setCoverPhotoSaved(
        `Cover framing set to ${nextPosition.charAt(0).toUpperCase()}${nextPosition.slice(1)}.`
      );
    } catch (err) {
      setCoverPhotoPosition(previous);
      setCoverPhotoError(
        err instanceof Error ? err.message : 'Could not update cover framing.'
      );
    } finally {
      setCoverPhotoBusy(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSaved(false);

    if (hasPassword && !currentPassword) {
      setPasswordError('Enter your current password.');
      return;
    }
    const checks = evaluatePasswordChecks(newPassword, confirmNewPassword);
    if (!checks.minLength) {
      setPasswordError('New password must be 8–128 characters.');
      return;
    }
    if (!checks.hasMixedCase) {
      setPasswordError('New password must include both uppercase and lowercase letters.');
      return;
    }
    if (!checks.hasNumber) {
      setPasswordError('New password must include at least one number.');
      return;
    }
    if (!checks.matchesConfirm) {
      setPasswordError('New passwords do not match.');
      return;
    }

    setSavingPassword(true);
    try {
      await onChangePassword({
        currentPassword: hasPassword ? currentPassword : '',
        newPassword,
        confirmPassword: confirmNewPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordSaved(true);
      setTimeout(() => setPasswordSaved(false), 3000);
    } catch (err) {
      setPasswordError(
        err instanceof Error ? err.message : 'Could not update password.'
      );
    } finally {
      setSavingPassword(false);
    }
  };

  const effectiveLimit =
    plan === initialPlan
      ? storageLimit ||
        (plan === 'business'
          ? BUSINESS_SAVED_CARD_LIMIT
          : plan === 'pro'
            ? PRO_SAVED_CARD_LIMIT
            : STARTER_SAVED_CARD_LIMIT)
      : plan === 'business'
        ? BUSINESS_SAVED_CARD_LIMIT
        : plan === 'pro'
          ? PRO_SAVED_CARD_LIMIT
          : STARTER_SAVED_CARD_LIMIT;
  const usagePct = Math.min(100, Math.round((savedCardCount / Math.max(1, effectiveLimit)) * 100));

  return (
    <section className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-12">
      <button
        type="button"
        onClick={onNavigateDashboard}
        className="mb-4 sm:mb-6 inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Dashboard
      </button>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-200 pb-5 sm:pb-6 dark:border-[#27272A]">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
            Account Settings
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 truncate">
            Signed in as <span className="font-medium text-zinc-950 dark:text-white">{userLabel}</span> ({providerLabel})
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {isServerUser && initialUsername && onNavigateCreatorProfile && (
            <button
              type="button"
              onClick={() => onNavigateCreatorProfile(initialUsername)}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-zinc-50 px-3.5 py-2 text-xs sm:text-sm font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#121215] dark:text-[#FAFAFA] dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
            >
              Public Profile
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs sm:text-sm font-medium text-zinc-900 transition-colors hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-[#FAFAFA] dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="mt-6 sm:mt-8 space-y-5 sm:space-y-6">
        {/* Profile Details */}
        <div className="rounded-2xl border liquid-glass p-4 sm:p-7">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
            <Shield className="h-4 w-4 text-zinc-500" />
            Identity &amp; Creator Profile
          </div>

          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="acct-fullname"
                className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Full Name
              </label>
              <input
                id="acct-fullname"
                type="text"
                maxLength={100}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:focus:border-white"
              />
            </div>

            {isServerUser ? (
              <div>
                <label
                  htmlFor="acct-username"
                  className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Username (Public Profile URL: /@{username || 'username'})
                </label>
                <div className="relative">
                  <input
                    id="acct-username"
                    type="text"
                    maxLength={24}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="username"
                    className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 pr-9 text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:focus:border-white"
                  />
                  {usernameStatus.state !== 'idle' && (
                    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2">
                      {usernameStatus.state === 'checking' && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-400" />
                      )}
                      {usernameStatus.state === 'available' && (
                        <Check className="h-3.5 w-3.5 text-zinc-950 dark:text-white" />
                      )}
                      {(usernameStatus.state === 'taken' ||
                        usernameStatus.state === 'invalid') && (
                        <AlertCircle className="h-3.5 w-3.5 text-zinc-600 dark:text-zinc-300" />
                      )}
                    </span>
                  )}
                </div>
                {usernameStatus.message && (
                  <p
                    className={`mt-1 text-[11px] ${
                      usernameStatus.state === 'available'
                        ? 'text-zinc-700 dark:text-zinc-300'
                        : usernameStatus.state === 'checking'
                          ? 'text-zinc-400'
                          : 'font-medium text-zinc-900 dark:text-zinc-200'
                    }`}
                  >
                    {usernameStatus.message}
                  </p>
                )}
              </div>
            ) : (
              <div>
                <span className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Connected Email
                </span>
                <div className="rounded-lg border border-zinc-200 bg-zinc-100/80 px-3.5 py-2.5 text-sm text-zinc-600 truncate dark:border-[#27272A] dark:bg-[#09090B]/60 dark:text-zinc-400">
                  {email || 'Verified Google Account'}
                </div>
              </div>
            )}

            {isServerUser && (
              <div className="sm:col-span-2">
                <label
                  htmlFor="acct-bio"
                  className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Creator Bio ({bio.length}/160)
                </label>
                <input
                  id="acct-bio"
                  type="text"
                  maxLength={160}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Short bio shown on your public /@username creator profile..."
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:focus:border-white"
                />
              </div>
            )}

            {isServerUser && (
              <>
                <div className="sm:col-span-2">
                  <span className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Profile Photo
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-zinc-950 text-lg font-bold text-white dark:bg-white dark:text-[#09090B]">
                      {profilePhotoUrl ? (
                        <img
                          src={profilePhotoUrl}
                          alt="Profile photo preview"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        fullName.trim().charAt(0).toUpperCase() || '?'
                      )}
                    </div>
                    <input
                      ref={profilePhotoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"
                      className="hidden"
                      onChange={(event) => void handleProfilePhotoUpload(event)}
                    />
                    <button
                      type="button"
                      disabled={!serverToken || profilePhotoBusy}
                      onClick={() => profilePhotoInputRef.current?.click()}
                      className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
                    >
                      {profilePhotoBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <ImageIcon className="h-4 w-4" />
                      )}
                      {profilePhotoBusy ? 'Uploading...' : profilePhotoUrl ? 'Replace photo' : 'Upload photo'}
                    </button>
                    {profilePhotoUrl && (
                      <button
                        type="button"
                        disabled={profilePhotoBusy}
                        onClick={() => void handleRemoveProfilePhoto()}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs text-zinc-600 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:text-white disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                  {profilePhotoError && (
                    <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-300">
                      {profilePhotoError}
                    </p>
                  )}
                  {profilePhotoSaved && (
                    <p role="status" className="mt-2 text-xs text-emerald-700 dark:text-emerald-300">
                      {profilePhotoSaved}
                    </p>
                  )}
                  <p className="mt-1.5 text-[11px] text-zinc-500">
                    PNG, JPEG, WebP, or SVG. Images are resized for your public profile.
                  </p>
                </div>

                <div className="sm:col-span-2">
                  <span className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Profile Cover Image
                  </span>
                  <div className="space-y-2.5">
                    <div className="relative h-28 w-full overflow-hidden rounded-xl border border-zinc-200 bg-gradient-to-br from-[#09090B] via-[#18181B] to-[#27272A] dark:border-[#27272A]">
                      {coverPhotoUrl && !coverPreviewFailed ? (
                        <>
                          <img
                            src={coverPhotoUrl}
                            alt="Profile cover preview"
                            referrerPolicy="no-referrer"
                            onError={() => setCoverPreviewFailed(true)}
                            className={`pointer-events-none absolute inset-0 block h-full w-full object-cover ${
                              coverPhotoPosition === 'top'
                                ? 'object-top'
                                : coverPhotoPosition === 'bottom'
                                  ? 'object-bottom'
                                  : 'object-center'
                            }`}
                          />
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#09090B]/90 via-[#09090B]/55 to-[#09090B]/25"
                          />
                        </>
                      ) : (
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 studio-hairline-grid opacity-30"
                        />
                      )}
                      <div className="relative z-10 flex h-full items-end gap-3 p-3.5">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/15 text-sm font-bold text-white ring-2 ring-white/25">
                          {profilePhotoUrl ? (
                            <img
                              src={profilePhotoUrl}
                              alt="Avatar preview"
                              referrerPolicy="no-referrer"
                              className="block h-full w-full object-cover"
                            />
                          ) : (
                            (username || fullName || 'C').charAt(0).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate font-display text-sm font-bold text-white">
                            {fullName || 'Your Name'}
                          </div>
                          <div className="truncate font-mono text-[11px] text-white/75">
                            {username ? `@${username}` : '@username'}
                            {coverPreviewFailed && ' · Stored cover could not load'}
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <input
                        ref={coverPhotoInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"
                        className="hidden"
                        onChange={(event) => void handleCoverPhotoUpload(event)}
                      />
                      <button
                        type="button"
                        disabled={!serverToken || coverPhotoBusy}
                        onClick={() => coverPhotoInputRef.current?.click()}
                        className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
                      >
                        {coverPhotoBusy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <ImageIcon className="h-4 w-4" />
                        )}
                        {coverPhotoBusy
                          ? 'Uploading & saving...'
                          : coverPhotoUrl
                            ? 'Replace cover'
                            : 'Upload cover banner'}
                      </button>
                      {coverPhotoUrl && (
                        <>
                          <button
                            type="button"
                            disabled={coverPhotoBusy}
                            onClick={() => void handleRemoveCoverPhoto()}
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs text-zinc-600 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:text-white disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remove
                          </button>
                          <div
                            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 p-1 dark:border-[#27272A] dark:bg-[#09090B]"
                            role="group"
                            aria-label="Cover image vertical focus"
                          >
                            {(['top', 'center', 'bottom'] as const).map((pos) => (
                              <button
                                key={pos}
                                type="button"
                                disabled={coverPhotoBusy}
                                onClick={() => void handleCoverPositionChange(pos)}
                                className={`min-h-8 rounded-md px-2.5 text-[11px] font-medium capitalize transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                                  coverPhotoPosition === pos
                                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                                    : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
                                }`}
                              >
                                {pos}
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                  {coverPhotoError && (
                    <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-300">
                      {coverPhotoError}
                    </p>
                  )}
                  {coverPhotoSaved && (
                    <p role="status" className="mt-2 text-xs text-emerald-700 dark:text-emerald-300">
                      {coverPhotoSaved}
                    </p>
                  )}
                  <p className="mt-1.5 text-[11px] text-zinc-500">
                    Wide banner (resized up to 1600px) saved directly to your public /@username profile.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="acct-social-website"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Website
                  </label>
                  <input
                    id="acct-social-website"
                    type="url"
                    maxLength={2048}
                    value={socialLinks.website || ''}
                    onChange={(event) =>
                      setSocialLinks((current) => ({ ...current, website: event.target.value }))
                    }
                    placeholder="https://example.com"
                    className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:focus:border-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="acct-social-x"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    X profile
                  </label>
                  <input
                    id="acct-social-x"
                    type="url"
                    maxLength={2048}
                    value={socialLinks.x || ''}
                    onChange={(event) =>
                      setSocialLinks((current) => ({ ...current, x: event.target.value }))
                    }
                    placeholder="https://x.com/username"
                    className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:focus:border-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="acct-social-linkedin"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    LinkedIn profile
                  </label>
                  <input
                    id="acct-social-linkedin"
                    type="url"
                    maxLength={2048}
                    value={socialLinks.linkedin || ''}
                    onChange={(event) =>
                      setSocialLinks((current) => ({
                        ...current,
                        linkedin: event.target.value,
                      }))
                    }
                    placeholder="https://linkedin.com/in/username"
                    className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:focus:border-white"
                  />
                </div>

                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Featured Public Cards
                      </h3>
                      <p className="mt-1 text-[11px] text-zinc-500">
                        Choose up to 3 active public cards to pin near the top of your profile.
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-500">
                      {featuredCardIds.length}/3
                    </span>
                  </div>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {profileCards.length > 0 ? (
                      profileCards.map((card) => {
                        const selected = featuredCardIds.includes(card.id);
                        const atLimit = featuredCardIds.length >= 3;
                        return (
                          <label
                            key={card.id}
                            className="flex min-w-0 items-start gap-2.5 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs dark:border-[#27272A] dark:bg-[#09090B]"
                          >
                            <input
                              type="checkbox"
                              checked={selected}
                              disabled={!selected && atLimit}
                              onChange={() =>
                                setFeaturedCardIds((current) =>
                                  selected
                                    ? current.filter((id) => id !== card.id)
                                    : current.length < 3
                                      ? [...current, card.id]
                                      : current
                                )
                              }
                              className="mt-0.5 shrink-0 accent-zinc-950 dark:accent-white"
                            />
                            <span className="min-w-0 line-clamp-2 text-zinc-700 dark:text-zinc-300">
                              {card.quote || 'Untitled card'}
                            </span>
                          </label>
                        );
                      })
                    ) : (
                      <p className="text-xs text-zinc-500">
                        Share an active card publicly to feature it on your profile.
                      </p>
                    )}
                  </div>
                  {profileCardsError && (
                    <p role="alert" className="mt-2 text-xs text-amber-700 dark:text-amber-200">
                      {profileCardsError}
                    </p>
                  )}
                </div>
              </>
            )}

            {isServerUser && (
              <div className="sm:col-span-2">
                {(() => {
                  const eligibleTeams = teams.filter(
                    (t) =>
                      t.isPublic !== false &&
                      (Boolean(t.isOfficial) || Boolean(t.isVerified))
                  );
                  const toggleAffiliation = (teamId: string) => {
                    setAffiliatedTeamIds((prev) => {
                      if (prev.includes(teamId)) {
                        return prev.filter((id) => id !== teamId);
                      }
                      if (prev.length >= 10) return prev;
                      return [...prev, teamId];
                    });
                  };
                  return (
                    <>
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                          Public Team Affiliations
                          {eligibleTeams.length > 0 && (
                            <span className="ml-1.5 font-mono text-[11px] font-normal text-zinc-500 tabular-nums">
                              ({affiliatedTeamIds.length} selected)
                            </span>
                          )}
                        </span>
                        {affiliatedTeamIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setAffiliatedTeamIds([])}
                            className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 cursor-pointer"
                          >
                            Clear all
                          </button>
                        )}
                      </div>
                      {eligibleTeams.length > 0 ? (
                        <>
                          <div
                            role="group"
                            aria-label="Public Team Affiliations"
                            className="divide-y divide-zinc-200 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#09090B]"
                          >
                            {eligibleTeams.map((t) => {
                              const checked = affiliatedTeamIds.includes(t.id);
                              const disabled = !checked && affiliatedTeamIds.length >= 10;
                              return (
                                <label
                                  key={t.id}
                                  className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm transition-colors ${
                                    disabled
                                      ? 'cursor-not-allowed opacity-55'
                                      : 'cursor-pointer hover:bg-zinc-100/80 dark:hover:bg-zinc-900/60'
                                  }`}
                                >
                                  <span className="flex min-w-0 items-center gap-2.5">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      disabled={disabled}
                                      onChange={() => toggleAffiliation(t.id)}
                                      className="h-4 w-4 shrink-0 rounded border-zinc-300 accent-zinc-950 dark:border-zinc-700 dark:accent-white"
                                    />
                                    <span className="flex min-w-0 items-center gap-1.5">
                                      <span className="truncate font-medium text-zinc-950 dark:text-[#FAFAFA]">
                                        {t.name}
                                      </span>
                                      <VerifiedBadge
                                        variant={
                                          t.isOfficial
                                            ? officialSealVariant(t.officialBadge)
                                            : 'business'
                                        }
                                        size={14}
                                        interactive={false}
                                      />
                                    </span>
                                  </span>
                                  <span className="shrink-0 text-[11px] text-zinc-500">
                                    {t.isOfficial ? 'Official Team' : 'Verified Business Team'}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                          <p className="mt-1.5 text-[11px] text-zinc-500">
                            Select one or more public Official or Verified Business teams (up to 10)
                            to display as affiliation links on your public creator profile.
                          </p>
                        </>
                      ) : (
                        <div className="rounded-lg border border-zinc-200 bg-zinc-100/80 px-3.5 py-2.5 text-xs text-zinc-500 dark:border-[#27272A] dark:bg-[#09090B]/60 dark:text-zinc-400">
                          Join a public Official Team or Verified Business Team to display
                          affiliation badges on your profile.
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            )}

            {isServerUser && email && (
              <div className="sm:col-span-2">
                <span className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Email Address
                </span>
                <div className="rounded-lg border border-zinc-200 bg-zinc-100/80 px-3.5 py-2.5 text-sm text-zinc-600 truncate dark:border-[#27272A] dark:bg-[#09090B]/60 dark:text-zinc-400">
                  {email}
                </div>
              </div>
            )}
          </div>
        </div>

        {isServerUser && availableCardSeals.length > 0 && (
          <div className="rounded-2xl border liquid-glass p-4 sm:p-7">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-200">
                <Shield className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                  Seal on your cards
                </h2>
                <p className="mt-1 max-w-xl text-xs leading-relaxed text-zinc-500">
                  {availableCardSeals.length > 1
                    ? 'You hold more than one badge. Pick the single seal that appears on your public cards and exports.'
                    : 'Choose whether this badge appears on your public cards and exports.'}
                </p>
              </div>
            </div>
            <fieldset className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <legend className="sr-only">Seal shown on your cards</legend>
              {availableCardSeals.map((seal) => {
                const checked = displayedCardSeal === seal.id;
                return (
                  <label
                    key={seal.id}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 transition-colors ${
                      checked
                        ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-900 hover:border-zinc-300 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:hover:border-zinc-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="preferredCardBadge"
                      value={seal.id}
                      checked={checked}
                      onChange={() => setSealChoice(seal.id)}
                      className="h-4 w-4 shrink-0 accent-zinc-950 dark:accent-white"
                    />
                    <VerifiedBadge variant={seal.variant} size={22} interactive={false} />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{seal.label}</span>
                      <span
                        className={`block text-xs leading-relaxed ${
                          checked ? 'opacity-80' : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {seal.description}
                      </span>
                    </span>
                  </label>
                );
              })}
              <label
                className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 transition-colors ${
                  displayedCardSeal === 'none'
                    ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-900 hover:border-zinc-300 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:hover:border-zinc-700'
                }`}
              >
                <input
                  type="radio"
                  name="preferredCardBadge"
                  value="none"
                  checked={displayedCardSeal === 'none'}
                  onChange={() => setSealChoice('none')}
                  className="h-4 w-4 shrink-0 accent-zinc-950 dark:accent-white"
                />
                <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border border-dashed border-current opacity-70">
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">No seal</span>
                  <span
                    className={`block text-xs leading-relaxed ${
                      displayedCardSeal === 'none'
                        ? 'opacity-80'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    Hide the badge on your cards. Your account keeps its status.
                  </span>
                </span>
              </label>
            </fieldset>
          </div>
        )}

        {/* Workspace Plan & Storage Allocation */}
        <div className="rounded-2xl border liquid-glass p-4 sm:p-7">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                Workspace Plan &amp; Storage
              </h2>
              <p className="mt-1 text-xs text-zinc-500">
                Free accounts spend 2 credits per standard save/renewal (30 starter + 10/mo promo capped at 30). Pro ($9.99/mo) and Business ($24.99/mo) save and renew at 0 credits while subscribed, and purchased credits stay preserved.
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-300 shrink-0">
              <HardDrive className="h-3.5 w-3.5" />
              <span>
                {savedCardCount} / {effectiveLimit} cards
              </span>
              <span aria-hidden="true">·</span>
              <span>{storageStatus.r2Configured ? 'R2 Cloud' : 'Local Cache'}</span>
            </div>
          </div>

          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
            <div
              className="h-full bg-zinc-950 dark:bg-white transition-all"
              style={{ width: `${usagePct}%` }}
            />
          </div>

          {creditSummary?.downgradeGraceExpiresAtMs && savedCardCount > effectiveLimit && (
            <div
              role="status"
              className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-300/70 bg-amber-50/70 px-4 py-3 text-xs text-zinc-900 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-100"
            >
              <div>
                <p className="font-semibold">
                  30-day downgrade grace active until{' '}
                  {new Date(creditSummary.downgradeGraceExpiresAtMs).toLocaleDateString()}
                </p>
                <p className="mt-0.5 text-zinc-600 dark:text-amber-200/80">
                  Choose which {effectiveLimit} personal cards to keep or download extras in Dashboard before excess slots are deleted. Re-upgrading cancels deletion.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onNavigateDashboard}
                  className="min-h-[34px] rounded-lg border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-950 hover:bg-zinc-100 dark:border-white/20 dark:bg-[#09090B] dark:text-white cursor-pointer"
                >
                  Select Cards in Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => onRequestPro(creditSummary.downgradedFromPlan === 'business' ? 'business' : 'pro')}
                  className="min-h-[34px] rounded-lg bg-[#09090B] px-3 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer"
                >
                  Restore Paid Plan
                </button>
              </div>
            </div>
          )}

          <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(
              [
                {
                  id: 'starter' as PlanTier,
                  title: 'Free',
                  price: '₦0 / mo',
                  desc: `30 starter + 10/mo promo credits (cap 30), 2 cr/save & 30d renewal, 1× PNG, up to ${STARTER_SAVED_CARD_LIMIT} saved cards.`,
                },
                {
                  id: 'pro' as PlanTier,
                  title: 'Pro',
                  price: `₦${PRO_MONTHLY_PRICE_NGN.toLocaleString()} / mo`,
                  desc: `0-credit standard saves & renewals, retained while subscribed, personal Brand Kit, up to 4× PNGs, ${PRO_SAVED_CARD_LIMIT} saved cards.`,
                },
                {
                  id: 'business' as PlanTier,
                  title: 'Business',
                  price: `₦${BUSINESS_MONTHLY_PRICE_NGN.toLocaleString()} / mo`,
                  desc: `Everything in Pro + ${BUSINESS_SAVED_CARD_LIMIT.toLocaleString()} saved cards, ${BUSINESS_TEAM_MEMBER_LIMIT} base team seats (+₦${BUSINESS_EXTRA_SEAT_PRICE_NGN.toLocaleString()}/extra seat), shared folders & Brand Kit.`,
                },
              ]
            ).map((tier) => {
              const active = plan === tier.id;
              return (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => {
                    if (tier.id === 'pro' && plan !== 'pro') {
                      onRequestPro('pro');
                    } else if (tier.id === 'business' && plan !== 'business') {
                      onRequestPro('business');
                    } else if (tier.id === 'starter') {
                      setPlan('starter');
                    }
                  }}
                  className={`rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-900 hover:border-zinc-300 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{tier.title}</span>
                    <span className="text-xs font-mono tabular-nums opacity-80">
                      {tier.price}
                    </span>
                  </div>
                  <p
                    className={`mt-1.5 text-xs leading-relaxed ${
                      active ? 'opacity-85' : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {tier.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Brand Kit shortcut */}
        {(initialPlan === 'pro' || initialPlan === 'business') && (
          <section className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-7 dark:border-[#27272A] dark:bg-[#121215]">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-200">
                  <Palette className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                    Brand Kit
                  </h2>
                  <p className="mt-1 max-w-xl text-xs leading-relaxed text-zinc-500">
                    {initialBrandKit.brandName
                      ? `Your ${initialBrandKit.brandName} colors, watermark, logo, and default card styles are ready to edit.`
                      : 'Set your brand colors, watermark, logo, and default card styles on the dedicated Brand Kit page.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onNavigateBrandKit}
                className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200"
              >
                Open Brand Kit
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </section>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300"
          >
            {error}
          </p>
        )}

        {savedBanner && (
          <div className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs font-medium text-zinc-900 dark:border-[#27272A] dark:bg-[#121215] dark:text-white">
            <Check className="h-4 w-4" />
            Account settings saved.
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving || profilePhotoBusy || coverPhotoBusy}
            className="w-full sm:w-auto min-h-[44px] rounded-lg bg-[#09090B] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>

      {isServerUser && (
        <section className="mt-6 sm:mt-8 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-6 dark:border-[#27272A] dark:bg-[#121215]">
          <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">Credit balance</h2>
          <p className="mt-2 text-2xl font-bold tabular-nums text-zinc-950 dark:text-white">
            {loadingCredits
              ? 'Loading…'
              : creditSummary
                ? `${creditSummary.balance} credits`
                : 'Balance unavailable'}
          </p>
        </section>
      )}

      {/* Customizable Mobile Bottom Navigation Bar */}
      {isSignedIn && (() => {
        const iconMap: Record<BottomNavItemId, React.ComponentType<{ className?: string }>> = {
          studio: LayoutTemplate,
          dashboard: LayoutDashboard,
          explore: Globe,
          credits: Coins,
          account: User,
          teams: Building2,
          scratch: Ticket,
          'close-friends': Users,
          marketplace: Store,
          'brand-kit': Palette,
          feedback: MessageSquare,
          changelog: Sparkles,
          pricing: Tag,
          admin: ShieldCheck,
        };
        const availableOptions = BOTTOM_NAV_OPTIONS.filter(
          (opt) => !opt.ownerOnly || isOwner
        );
        const toggleOption = (id: BottomNavItemId) => {
          const exists = bottomNavItems.includes(id);
          if (exists) {
            if (bottomNavItems.length <= MIN_BOTTOM_NAV_ITEMS) {
              setBottomNavNotice(`Keep at least ${MIN_BOTTOM_NAV_ITEMS} buttons on the bar.`);
              window.setTimeout(() => setBottomNavNotice(null), 2200);
              return;
            }
            updateBottomNav(
              bottomNavItems.filter((item) => item !== id),
              'Bottom bar updated.'
            );
          } else {
            if (bottomNavItems.length >= MAX_BOTTOM_NAV_ITEMS) {
              setBottomNavNotice(`Maximum ${MAX_BOTTOM_NAV_ITEMS} buttons allowed — remove one first.`);
              window.setTimeout(() => setBottomNavNotice(null), 2200);
              return;
            }
            updateBottomNav([...bottomNavItems, id], 'Bottom bar updated.');
          }
        };
        const moveItem = (index: number, delta: -1 | 1) => {
          const target = index + delta;
          if (target < 0 || target >= bottomNavItems.length) return;
          const next = [...bottomNavItems];
          const [moved] = next.splice(index, 1);
          next.splice(target, 0, moved);
          updateBottomNav(next, 'Button order saved.');
        };
        return (
          <section className="mt-6 sm:mt-8 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-7 dark:border-[#27272A] dark:bg-[#121215] space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                  Mobile Bottom Bar
                </h2>
                <p className="mt-1 text-xs text-zinc-500">
                  Choose {MIN_BOTTOM_NAV_ITEMS}–{MAX_BOTTOM_NAV_ITEMS} buttons and arrange their order on your phone&apos;s bottom navigation bar. Changes apply immediately{isServerUser ? ' and sync to your account' : ''}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => updateBottomNav([...DEFAULT_BOTTOM_NAV_ITEMS], 'Reset to default buttons.')}
                className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset default
              </button>
            </div>

            {/* Read-only Live Preview */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-zinc-500">
                <span>Live Preview</span>
                <span className="font-mono tabular-nums">
                  {bottomNavItems.length}/{MAX_BOTTOM_NAV_ITEMS} buttons
                </span>
              </div>
              <div className="rounded-2xl border border-zinc-200 bg-zinc-50 px-2 py-2.5 dark:border-[#27272A] dark:bg-[#09090B]">
                <div
                  className={`grid items-center gap-1 ${
                    bottomNavItems.length === 3
                      ? 'grid-cols-3'
                      : bottomNavItems.length === 4
                        ? 'grid-cols-4'
                        : 'grid-cols-5'
                  }`}
                >
                  {bottomNavItems.map((id, idx) => {
                    const opt = BOTTOM_NAV_OPTIONS.find((o) => o.id === id);
                    const Icon = iconMap[id];
                    const isFirst = idx === 0;
                    return (
                      <div
                        key={id}
                        className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-center ${
                          isFirst
                            ? 'text-zinc-950 dark:text-white'
                            : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        <Icon className="h-[18px] w-[18px] shrink-0" />
                        <span className="w-full truncate text-[10px] font-medium leading-tight">
                          {opt?.label || id}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Spacious Vertical Reorder List */}
            <div className="space-y-2">
              <div className="text-[11px] font-medium text-zinc-500">
                Order on bar (left to right)
              </div>
              <div className="divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50/60 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#09090B]">
                {bottomNavItems.map((id, idx) => {
                  const opt = BOTTOM_NAV_OPTIONS.find((o) => o.id === id);
                  const Icon = iconMap[id];
                  return (
                    <div
                      key={id}
                      className="flex items-center gap-3 px-3 py-2.5 sm:px-3.5"
                    >
                      <span className="w-4 shrink-0 font-mono text-xs text-zinc-400 tabular-nums">
                        {idx + 1}
                      </span>
                      <Icon className="h-4 w-4 shrink-0 text-zinc-800 dark:text-zinc-200" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-zinc-950 dark:text-white">
                          {opt?.label || id}
                        </div>
                        <div className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                          {opt?.description}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveItem(idx, -1)}
                          aria-label={`Move ${opt?.label || id} earlier`}
                          title="Move earlier"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-30 dark:border-[#3F3F46] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          <ArrowUp className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === bottomNavItems.length - 1}
                          onClick={() => moveItem(idx, 1)}
                          aria-label={`Move ${opt?.label || id} later`}
                          title="Move later"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-30 dark:border-[#3F3F46] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          <ArrowDown className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={bottomNavItems.length <= MIN_BOTTOM_NAV_ITEMS}
                          onClick={() => toggleOption(id)}
                          aria-label={`Remove ${opt?.label || id} from bottom bar`}
                          title="Remove"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 transition-colors hover:border-red-300 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30 dark:border-[#3F3F46] dark:bg-[#121215] dark:text-zinc-400 dark:hover:border-red-500/40 dark:hover:text-red-400 cursor-pointer"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {bottomNavNotice && (
              <p role="status" className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                {bottomNavNotice}
              </p>
            )}

            {/* Compact Add Shortcuts Picker */}
            <div className="space-y-2">
              <div className="text-[11px] font-medium text-zinc-500">
                {bottomNavItems.length >= MAX_BOTTOM_NAV_ITEMS
                  ? `Remove a button above to add another (max ${MAX_BOTTOM_NAV_ITEMS})`
                  : 'Add a shortcut'}
              </div>
              <div className="flex flex-wrap gap-2">
                {availableOptions
                  .filter((opt) => !bottomNavItems.includes(opt.id))
                  .map((opt) => {
                    const Icon = iconMap[opt.id];
                    const atMax = bottomNavItems.length >= MAX_BOTTOM_NAV_ITEMS;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleOption(opt.id)}
                        className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          atMax
                            ? 'border-zinc-200 bg-zinc-50 text-zinc-400 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-500'
                            : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 dark:hover:border-zinc-600'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{opt.label}</span>
                        <Plus className="h-3 w-3 shrink-0 opacity-60" />
                      </button>
                    );
                  })}
              </div>
            </div>
          </section>
        );
      })()}

      {/* Password & Security Verification */}
      {isServerUser && (
        <form
          ref={passwordSectionRef}
          onSubmit={(e) => void handlePasswordSubmit(e)}
          noValidate
          className="mt-6 sm:mt-8 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-7 dark:border-[#27272A] dark:bg-[#121215] space-y-5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
              <Lock className="h-4 w-4 text-zinc-500" />
              {hasPassword ? 'Update Password' : 'Set Account Password'}
            </div>
            <button
              type="button"
              onClick={() => setShowPasswords((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
            >
              {showPasswords ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" />
                  Hide
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  Show
                </>
              )}
            </button>
          </div>

          {!hasPassword && (
            <div className="rounded-xl border border-amber-300/70 bg-amber-50/75 px-3.5 py-2.5 text-xs leading-relaxed text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/25 dark:text-amber-100">
              You don&apos;t have a password yet. Set one below so you can also sign in easily using{' '}
              <span className="font-mono font-semibold">@{username || 'your username'}</span> and your password.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {hasPassword && (
              <div className="sm:col-span-2">
                <label
                  htmlFor="acct-current-password"
                  className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Current Password
                </label>
                <input
                  id="acct-current-password"
                  type={showPasswords ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:focus:border-white"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="acct-new-password"
                className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                New Password
              </label>
              <input
                ref={newPasswordInputRef}
                id="acct-new-password"
                type={showPasswords ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 characters"
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:focus:border-white"
              />
            </div>

            <div>
              <label
                htmlFor="acct-confirm-password"
                className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Confirm New Password
              </label>
              <input
                id="acct-confirm-password"
                type={showPasswords ? 'text' : 'password'}
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:focus:border-white"
              />
            </div>
          </div>

          <PasswordChecklist
            password={newPassword}
            confirmPassword={confirmNewPassword}
          />

          {passwordError && (
            <p role="alert" className="text-xs font-medium text-zinc-900 dark:text-zinc-200">
              {passwordError}
            </p>
          )}

          {passwordSaved && (
            <div className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs font-medium text-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white">
              <Check className="h-4 w-4" />
              Password updated.
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingPassword}
              className="w-full sm:w-auto min-h-[44px] rounded-lg border border-zinc-300 bg-zinc-50 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:hover:bg-zinc-800 disabled:opacity-60 cursor-pointer"
            >
              {savingPassword
                ? 'Updating...'
                : hasPassword
                  ? 'Update Password'
                  : 'Set Password'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
};
