import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  Check,
  Eye,
  EyeOff,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  Lock,
  LogOut,
  Palette,
  Plus,
  Shield,
  Trash2,
  User,
  UserPlus,
  Users,
} from 'lucide-react';
import { CreditsSection } from '../components/CreditsSection';
import { PasswordChecklist } from '../components/PasswordChecklist';
import { PlanTier } from '../components/PricingSection';
import {
  apiCheckUsername,
  apiCreateTeam,
  apiDecideCloseFriendRequest,
  apiGetCloseFriendOverview,
  apiGetCards,
  apiInviteTeamMember,
  apiRemoveTeamMember,
  apiRemoveCloseFriend,
  apiUploadCardAsset,
  apiUpdateTeamBrandKit,
  apiUpdateCloseFriendSettings,
  CloseFriendOverview,
  CreatorSocialLinks,
  SavedCardRecord,
  StorageStatus,
} from '../services/cardRepository';
import {
  BrandKitConfig,
  TeamWorkspace,
} from '../types/card';
import {
  checkUsernameFormat,
  evaluatePasswordChecks,
} from '../utils/authValidation';
import { readImageAsResizedDataUrl } from '../utils/readImageAsDataUrl';
import { CreditSummary, STARTER_SAVED_CARD_LIMIT } from '../types/credits';

const EMPTY_SOCIAL_LINKS: CreatorSocialLinks = {};
const EMPTY_FEATURED_CARD_IDS: string[] = [];

interface AccountPageProps {
  isSignedIn: boolean;
  isServerUser: boolean;
  serverToken: string | null;
  hasPassword: boolean;
  userLabel: string | null;
  email: string | null;
  fullName: string;
  username: string;
  bio?: string;
  profilePhotoUrl?: string;
  socialLinks?: CreatorSocialLinks;
  featuredCardIds?: string[];
  providerLabel: string | null;
  plan: PlanTier;
  customWatermark: string;
  brandKit: BrandKitConfig;
  savedCardCount: number;
  ownPublicCards: SavedCardRecord[];
  storageLimit: number;
  storageStatus: StorageStatus;
  teams: TeamWorkspace[];
  onRefreshTeams: () => Promise<void>;
  onNavigateCreatorProfile?: (username: string) => void;
  onNavigateDashboard: () => void;
  onNavigateBrandKit: () => void;
  onNavigateSignIn: () => void;
  onRequestPro: () => void;
  onSaveProfileAndWorkspace: (patch: {
    fullName: string;
    username?: string;
    bio?: string;
    profilePhotoUrl?: string;
    socialLinks?: CreatorSocialLinks;
    featuredCardIds?: string[];
    plan: PlanTier;
    customWatermark: string;
    brandKit: BrandKitConfig;
  }) => Promise<void>;
  onChangePassword: (payload: {
    currentPassword?: string;
    newPassword: string;
    confirmPassword: string;
  }) => Promise<void>;
  onSignOut: () => Promise<void>;
  creditSummary: CreditSummary | null;
  loadingCredits?: boolean;
  onRefreshCredits: () => Promise<void>;
  onCreditSummaryChange: (summary: CreditSummary) => void;
}

export const AccountPage: React.FC<AccountPageProps> = ({
  isSignedIn,
  isServerUser,
  serverToken,
  hasPassword,
  userLabel,
  email,
  fullName: initialFullName,
  username: initialUsername,
  bio: initialBio = '',
  profilePhotoUrl: initialProfilePhotoUrl = '',
  socialLinks: initialSocialLinks = EMPTY_SOCIAL_LINKS,
  featuredCardIds: initialFeaturedCardIds = EMPTY_FEATURED_CARD_IDS,
  providerLabel,
  plan: initialPlan,
  customWatermark: initialWatermark,
  brandKit: initialBrandKit,
  savedCardCount,
  ownPublicCards,
  storageLimit,
  storageStatus,
  teams,
  onRefreshTeams,
  onNavigateCreatorProfile,
  onNavigateDashboard,
  onNavigateBrandKit,
  onNavigateSignIn,
  onRequestPro,
  onSaveProfileAndWorkspace,
  onChangePassword,
  onSignOut,
  creditSummary,
  loadingCredits = false,
  onRefreshCredits,
  onCreditSummaryChange,
}) => {
  const [fullName, setFullName] = useState(initialFullName);
  const [username, setUsername] = useState(initialUsername);
  const [bio, setBio] = useState(initialBio);
  const [profilePhotoUrl, setProfilePhotoUrl] = useState(initialProfilePhotoUrl);
  const [socialLinks, setSocialLinks] = useState<CreatorSocialLinks>(initialSocialLinks);
  const [featuredCardIds, setFeaturedCardIds] = useState<string[]>(initialFeaturedCardIds);
  const [profilePhotoBusy, setProfilePhotoBusy] = useState(false);
  const [profilePhotoError, setProfilePhotoError] = useState<string | null>(null);
  const [profileCards, setProfileCards] = useState(ownPublicCards);
  const [profileCardsError, setProfileCardsError] = useState<string | null>(null);
  const [closeFriends, setCloseFriends] = useState<CloseFriendOverview | null>(null);
  const [closeFriendError, setCloseFriendError] = useState<string | null>(null);
  const [closeFriendBusy, setCloseFriendBusy] = useState(false);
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

  // Team Workspaces state
  const [newTeamName, setNewTeamName] = useState('');
  const [creatingTeam, setCreatingTeam] = useState(false);
  const [selectedTeamId, setSelectedTeamId] = useState<string>(teams[0]?.id || '');
  const [inviteIdentifier, setInviteIdentifier] = useState('');
  const [inviteRole, setInviteRole] = useState<'editor' | 'viewer'>('editor');
  const [teamBusy, setTeamBusy] = useState(false);
  const [teamMessage, setTeamMessage] = useState<string | null>(null);
  const profilePhotoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setFullName(initialFullName);
    setUsername(initialUsername);
    setBio(initialBio);
    setProfilePhotoUrl(initialProfilePhotoUrl);
    setSocialLinks(initialSocialLinks);
    setFeaturedCardIds(initialFeaturedCardIds);
    setPlan(initialPlan);
  }, [
    initialFullName,
    initialUsername,
    initialBio,
    initialProfilePhotoUrl,
    initialSocialLinks,
    initialFeaturedCardIds,
    initialPlan,
  ]);

  useEffect(() => {
    if (!selectedTeamId && teams.length > 0) {
      setSelectedTeamId(teams[0].id);
    } else if (selectedTeamId && !teams.some((t) => t.id === selectedTeamId)) {
      setSelectedTeamId(teams[0]?.id || '');
    }
  }, [teams, selectedTeamId]);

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

  const refreshCloseFriends = async () => {
    if (!serverToken) return;
    setCloseFriendError(null);
    try {
      setCloseFriends(await apiGetCloseFriendOverview(serverToken));
    } catch (err) {
      setCloseFriendError(
        err instanceof Error ? err.message : 'Could not load Close Friends.'
      );
    }
  };

  useEffect(() => {
    if (isServerUser && serverToken) void refreshCloseFriends();
  }, [isServerUser, serverToken]);

  const handleCloseFriendAction = async (action: () => Promise<unknown>) => {
    setCloseFriendBusy(true);
    setCloseFriendError(null);
    try {
      await action();
      await refreshCloseFriends();
    } catch (err) {
      setCloseFriendError(
        err instanceof Error ? err.message : 'Close Friends action failed.'
      );
    } finally {
      setCloseFriendBusy(false);
    }
  };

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
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 sm:p-10 text-center dark:border-[#27272A] dark:bg-[#121215]">
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white">
            <User className="h-5 w-5" />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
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
        socialLinks,
        featuredCardIds,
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
    try {
      const uploaded = await apiUploadCardAsset(
        serverToken,
        await readImageAsResizedDataUrl(file, 512)
      );
      setProfilePhotoUrl(uploaded.assetUrl);
    } catch (err) {
      setProfilePhotoError(
        err instanceof Error ? err.message : 'Profile photo upload failed.'
      );
    } finally {
      setProfilePhotoBusy(false);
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

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serverToken || !newTeamName.trim()) return;
    setCreatingTeam(true);
    setTeamMessage(null);
    try {
      const created = await apiCreateTeam(serverToken, newTeamName.trim());
      setNewTeamName('');
      setSelectedTeamId(created.id);
      await onRefreshTeams();
      setTeamMessage(`Created team "${created.name}".`);
    } catch (err) {
      setTeamMessage(err instanceof Error ? err.message : 'Could not create team.');
    } finally {
      setCreatingTeam(false);
    }
  };

  const selectedTeam = teams.find((t) => t.id === selectedTeamId) || null;

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serverToken || !selectedTeam || !inviteIdentifier.trim()) return;
    setTeamBusy(true);
    setTeamMessage(null);
    try {
      await apiInviteTeamMember(
        serverToken,
        selectedTeam.id,
        inviteIdentifier.trim(),
        inviteRole
      );
      setInviteIdentifier('');
      await onRefreshTeams();
      setTeamMessage('Team member added.');
    } catch (err) {
      setTeamMessage(err instanceof Error ? err.message : 'Could not invite member.');
    } finally {
      setTeamBusy(false);
    }
  };

  const handleRemoveMember = async (memberUserId: string) => {
    if (!serverToken || !selectedTeam) return;
    setTeamBusy(true);
    setTeamMessage(null);
    try {
      await apiRemoveTeamMember(serverToken, selectedTeam.id, memberUserId);
      await onRefreshTeams();
      setTeamMessage('Member removed.');
    } catch (err) {
      setTeamMessage(err instanceof Error ? err.message : 'Could not remove member.');
    } finally {
      setTeamBusy(false);
    }
  };

  const handleSyncTeamBrandKit = async () => {
    if (!serverToken || !selectedTeam) return;
    setTeamBusy(true);
    setTeamMessage(null);
    try {
      await apiUpdateTeamBrandKit(serverToken, selectedTeam.id, initialBrandKit);
      await onRefreshTeams();
      setTeamMessage(`Updated Brand Kit for ${selectedTeam.name}.`);
    } catch (err) {
      setTeamMessage(err instanceof Error ? err.message : 'Could not update team Brand Kit.');
    } finally {
      setTeamBusy(false);
    }
  };

  const effectiveLimit =
    plan === initialPlan
      ? storageLimit || (plan === 'pro' ? 500 : STARTER_SAVED_CARD_LIMIT)
      : plan === 'pro'
        ? Math.max(500, storageLimit || 500)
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
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-7 dark:border-[#27272A] dark:bg-[#121215]">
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
                        onClick={() => setProfilePhotoUrl('')}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs text-zinc-600 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:text-white cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                  {profilePhotoError && (
                    <p role="alert" className="mt-2 text-xs text-amber-700 dark:text-amber-200">
                      {profilePhotoError}
                    </p>
                  )}
                  <p className="mt-1.5 text-[11px] text-zinc-500">
                    PNG, JPEG, WebP, or SVG. Images are resized for your public profile.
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

        {/* Workspace Plan & Storage Allocation */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-7 dark:border-[#27272A] dark:bg-[#121215]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                Workspace Plan &amp; Storage
              </h2>
              <p className="mt-1 text-xs text-zinc-500">
                Free Starter stays available while Pro access is in development. Expanded storage, custom fonts, high-resolution exports, and Brand Kits are planned for Pro.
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

          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(
              [
                {
                  id: 'starter' as PlanTier,
                  title: 'Free Starter',
                  price: '$0 / mo',
                  desc: `Core + Festive Season themes, 5 core fonts, 30 starter credits, 30-day retention (renewable for 2 credits), 1× PNG & ZIP exports, up to ${STARTER_SAVED_CARD_LIMIT} saved cards (2 credits per new card).`,
                },
                {
                  id: 'pro' as PlanTier,
                  title: 'Pro',
                  price: '$8 / mo',
                  desc: 'In development: 16 themes + 9 fonts + custom uploads, Brand Kits + SVG logo badge, extended Pro retention, up to 4× PNGs, 500 saved cards.',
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
                      onRequestPro();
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
        {initialPlan === 'pro' && (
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
          <p role="alert" className="text-xs font-medium text-zinc-900 dark:text-zinc-200">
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
            disabled={saving || profilePhotoBusy}
            className="w-full sm:w-auto min-h-[44px] rounded-lg bg-[#09090B] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>

      {isServerUser && (
        <section className="mt-6 sm:mt-8 space-y-4 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-7 dark:border-[#27272A] dark:bg-[#121215]">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-700 dark:bg-[#27272A] dark:text-zinc-200">
              <Users className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                Close Friends
              </h2>
              <p className="mt-1 text-xs leading-5 text-zinc-500">
                Build creator relationships with recommendations, remix-based eligibility, and approval you control.
              </p>
            </div>
          </div>

          {closeFriends && serverToken && (
            <div className="grid gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-[#27272A] dark:bg-[#09090B] sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div>
                <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  Request preferences
                </div>
                <p className="mt-1 text-[11px] leading-5 text-zinc-500">
                  A requester must meet your remix threshold and be recommended by you or one of your Close Friends. You make the final decision.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={closeFriends.settings.requestsEnabled}
                    disabled={closeFriendBusy}
                    onChange={(event) =>
                      void handleCloseFriendAction(async () => {
                        const settings = await apiUpdateCloseFriendSettings(serverToken, {
                          requestsEnabled: event.target.checked,
                        });
                        setCloseFriends((current) =>
                          current ? { ...current, settings } : current
                        );
                      })
                    }
                    className="accent-zinc-950 dark:accent-white"
                  />
                  Accept requests
                </label>
                <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                  Remix threshold
                  <select
                    value={closeFriends.settings.remixThreshold}
                    disabled={closeFriendBusy}
                    onChange={(event) =>
                      void handleCloseFriendAction(async () => {
                        const settings = await apiUpdateCloseFriendSettings(serverToken, {
                          remixThreshold: Number(event.target.value),
                        });
                        setCloseFriends((current) =>
                          current ? { ...current, settings } : current
                        );
                      })
                    }
                    className="min-h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-800 dark:border-[#3F3F46] dark:bg-[#18181B] dark:text-zinc-200"
                  >
                    {Array.from({ length: 30 }, (_, index) => index + 1).map((count) => (
                      <option key={count} value={count}>
                        {count} {count === 1 ? 'remix' : 'remixes'}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          )}

          {closeFriendError && (
            <p role="alert" className="rounded-lg border border-amber-500/30 p-3 text-xs text-amber-800 dark:text-amber-200">
              {closeFriendError}
            </p>
          )}

          {closeFriends && serverToken && (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Incoming requests
                </h3>
                {closeFriends.requests.filter(
                  (request) => request.direction === 'incoming' && request.status === 'pending'
                ).length === 0 ? (
                  <p className="rounded-lg border border-dashed border-zinc-200 p-3 text-xs text-zinc-500 dark:border-[#3F3F46]">
                    No pending requests.
                  </p>
                ) : (
                  closeFriends.requests
                    .filter(
                      (request) =>
                        request.direction === 'incoming' && request.status === 'pending'
                    )
                    .map((request) => (
                      <div
                        key={request.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 p-3 dark:border-[#3F3F46]"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-zinc-900 dark:text-white">
                            @{request.otherUser?.username || 'unknown'}
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            Requests access to cards you explicitly share with Close Friends.
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={closeFriendBusy}
                            onClick={() =>
                              void handleCloseFriendAction(() =>
                                apiDecideCloseFriendRequest(
                                  serverToken,
                                  request.id,
                                  'accept'
                                )
                              )
                            }
                            className="min-h-8 rounded-lg bg-zinc-950 px-3 text-[11px] font-semibold text-white dark:bg-white dark:text-[#09090B] disabled:opacity-50"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={closeFriendBusy}
                            onClick={() =>
                              void handleCloseFriendAction(() =>
                                apiDecideCloseFriendRequest(
                                  serverToken,
                                  request.id,
                                  'decline'
                                )
                              )
                            }
                            className="min-h-8 rounded-lg border border-zinc-200 px-3 text-[11px] font-medium text-zinc-700 dark:border-[#3F3F46] dark:text-zinc-300 disabled:opacity-50"
                          >
                            Decline
                          </button>
                        </div>
                      </div>
                    ))
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Your Close Friends ({closeFriends.friends.length})
                </h3>
                {closeFriends.friends.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-zinc-200 p-3 text-xs text-zinc-500 dark:border-[#3F3F46]">
                    Approved relationships will appear here. There is no friend limit.
                  </p>
                ) : (
                  closeFriends.friends.map((friend) => (
                    <div
                      key={friend.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 p-3 dark:border-[#3F3F46]"
                    >
                      <button
                        type="button"
                        onClick={() => onNavigateCreatorProfile?.(friend.username)}
                        className="min-w-0 truncate text-left text-xs font-semibold text-zinc-900 hover:underline dark:text-white"
                      >
                        @{friend.username} · {friend.fullName}
                      </button>
                      <button
                        type="button"
                        disabled={closeFriendBusy}
                        onClick={() =>
                          void handleCloseFriendAction(() =>
                            apiRemoveCloseFriend(serverToken, friend.username)
                          )
                        }
                        className="shrink-0 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-[11px] text-zinc-600 dark:border-[#3F3F46] dark:text-zinc-300 disabled:opacity-50"
                      >
                        Remove
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {closeFriends && closeFriends.recommendations.length > 0 && (
            <div className="rounded-lg border border-zinc-200 p-3 dark:border-[#3F3F46]">
              <h3 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Recommendations
              </h3>
              <div className="mt-2 space-y-1">
                {closeFriends.recommendations.map((recommendation) => (
                  <p key={recommendation.id} className="text-xs text-zinc-600 dark:text-zinc-400">
                    @{recommendation.otherUser?.username || 'unknown'} recommended by @
                    {recommendation.recommendedBy}
                  </p>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Team Workspaces Manager */}
      {isServerUser && (
        <div className="mt-6 sm:mt-8 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-7 dark:border-[#27272A] dark:bg-[#121215] space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                <Users className="h-4 w-4 text-zinc-500" />
                Team Workspaces
              </div>
              <p className="mt-1 text-xs text-zinc-500">
                Collaborate on shared folders, cards, and Brand Kits with teammates.
              </p>
            </div>

            <form onSubmit={(e) => void handleCreateTeam(e)} className="flex items-center gap-2">
              <input
                type="text"
                maxLength={48}
                value={newTeamName}
                onChange={(e) => setNewTeamName(e.target.value)}
                placeholder="New team name..."
                className="h-9 w-40 sm:w-48 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 focus:border-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:focus:border-white"
              />
              <button
                type="submit"
                disabled={creatingTeam || !newTeamName.trim()}
                className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#09090B] px-3 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                {creatingTeam ? '...' : 'Create Team'}
              </button>
            </form>
          </div>

          {teamMessage && (
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-800 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200">
              {teamMessage}
            </div>
          )}

          {teams.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-200 p-6 text-center text-xs text-zinc-500 dark:border-[#27272A]">
              You are not in any team workspaces yet. Create a team above to invite members and share a Brand Kit.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {teams.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTeamId(t.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      selectedTeamId === t.id
                        ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300'
                    }`}
                  >
                    {t.name} ({t.members.length})
                  </button>
                ))}
              </div>

              {selectedTeam && (
                <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 space-y-4 dark:border-[#27272A] dark:bg-[#09090B]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-zinc-950 dark:text-white">
                      {selectedTeam.name} · Members
                    </div>
                    <button
                      type="button"
                      disabled={teamBusy}
                      onClick={() => void handleSyncTeamBrandKit()}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-900 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#121215] dark:text-white cursor-pointer disabled:opacity-50"
                    >
                      <Palette className="h-3 w-3" />
                      Apply My Brand Kit to Team
                    </button>
                  </div>

                  <div className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-white dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#121215]">
                    {selectedTeam.members.map((m) => (
                      <div
                        key={m.userId}
                        className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-zinc-950 dark:text-white">
                            @{m.username}
                          </span>
                          <span className="ml-2 font-mono text-[10px] uppercase text-zinc-500">
                            {m.role}
                          </span>
                        </div>
                        {m.role !== 'owner' && (
                          <button
                            type="button"
                            disabled={teamBusy}
                            onClick={() => void handleRemoveMember(m.userId)}
                            className="text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                            aria-label={`Remove @${m.username}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  <form
                    onSubmit={(e) => void handleInviteMember(e)}
                    className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                  >
                    <input
                      type="text"
                      value={inviteIdentifier}
                      onChange={(e) => setInviteIdentifier(e.target.value)}
                      placeholder="Invite by @username or email..."
                      className="flex-1 min-h-[38px] rounded-lg border border-zinc-200 bg-white px-3 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#121215] dark:text-white"
                    />
                    <select
                      value={inviteRole}
                      onChange={(e) =>
                        setInviteRole(e.target.value as 'editor' | 'viewer')
                      }
                      aria-label="Member role"
                      className="min-h-[38px] rounded-lg border border-zinc-200 bg-white px-2.5 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#121215] dark:text-white"
                    >
                      <option value="editor">Editor</option>
                      <option value="viewer">Viewer</option>
                    </select>
                    <button
                      type="submit"
                      disabled={teamBusy || !inviteIdentifier.trim()}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg bg-[#09090B] px-3.5 text-xs font-semibold text-white dark:bg-white dark:text-[#09090B] cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Add Member
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Credit Balance, Transfers & Redemption */}
      <div className="mt-6 sm:mt-8">
        <CreditsSection
          token={serverToken}
          summary={creditSummary}
          loading={loadingCredits}
          variant="account"
          onRefresh={onRefreshCredits}
          onSummaryUpdate={onCreditSummaryChange}
        />
      </div>

      {/* Password & Security Verification */}
      {isServerUser && (
        <form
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
