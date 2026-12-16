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
import { CardPreview } from '../components/CardPreview';
import { CreditsSection } from '../components/CreditsSection';
import { PasswordChecklist } from '../components/PasswordChecklist';
import { PlanTier } from '../components/PricingSection';
import {
  apiCheckUsername,
  apiCreateTeam,
  apiInviteTeamMember,
  apiRemoveTeamMember,
  apiUpdateTeamBrandKit,
  apiUploadCardAsset,
  StorageStatus,
} from '../services/cardRepository';
import {
  BrandKitConfig,
  CARD_FONTS,
  CARD_THEME_LIST,
  CardFontId,
  CardThemeId,
  DEFAULT_BRAND_KIT,
  TeamWorkspace,
} from '../types/card';
import {
  checkUsernameFormat,
  evaluatePasswordChecks,
} from '../utils/authValidation';
import { CreditSummary } from '../types/credits';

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
  providerLabel: string | null;
  plan: PlanTier;
  customWatermark: string;
  brandKit: BrandKitConfig;
  savedCardCount: number;
  storageLimit: number;
  storageStatus: StorageStatus;
  teams: TeamWorkspace[];
  onRefreshTeams: () => Promise<void>;
  onNavigateCreatorProfile?: (username: string) => void;
  onNavigateDashboard: () => void;
  onNavigateSignIn: () => void;
  onSaveProfileAndWorkspace: (patch: {
    fullName: string;
    username?: string;
    bio?: string;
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

const ACCENT_SWATCHES = [
  '#D4AF37',
  '#FAFAFA',
  '#6EE7B7',
  '#FB923C',
  '#7DD3FC',
  '#F43F5E',
];

async function readLogoDataUrl(file: File): Promise<string> {
  const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
  if (isSvg) {
    if (file.size > 512 * 1024) {
      throw new Error('SVG logo file must be 512 KB or smaller.');
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Could not read SVG file.'));
      reader.readAsDataURL(file);
    });
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 512 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('Could not decode logo image.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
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
  providerLabel,
  plan: initialPlan,
  customWatermark: initialWatermark,
  brandKit: initialBrandKit,
  savedCardCount,
  storageLimit,
  storageStatus,
  teams,
  onRefreshTeams,
  onNavigateCreatorProfile,
  onNavigateDashboard,
  onNavigateSignIn,
  onSaveProfileAndWorkspace,
  onChangePassword,
  onSignOut,
  creditSummary,
  loadingCredits = false,
  onRefreshCredits,
  onCreditSummaryChange,
}) => {
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const [fullName, setFullName] = useState(initialFullName);
  const [username, setUsername] = useState(initialUsername);
  const [bio, setBio] = useState(initialBio);
  const [plan, setPlan] = useState<PlanTier>(initialPlan);
  const [customWatermark, setCustomWatermark] = useState(initialWatermark);
  const [brandKit, setBrandKit] = useState<BrandKitConfig>(
    initialBrandKit || DEFAULT_BRAND_KIT
  );
  const [uploadingLogo, setUploadingLogo] = useState(false);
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

  useEffect(() => {
    setFullName(initialFullName);
    setUsername(initialUsername);
    setBio(initialBio);
    setPlan(initialPlan);
    setCustomWatermark(initialWatermark);
    setBrandKit(initialBrandKit || DEFAULT_BRAND_KIT);
  }, [
    initialFullName,
    initialUsername,
    initialBio,
    initialPlan,
    initialWatermark,
    initialBrandKit,
  ]);

  useEffect(() => {
    if (!selectedTeamId && teams.length > 0) {
      setSelectedTeamId(teams[0].id);
    } else if (selectedTeamId && !teams.some((t) => t.id === selectedTeamId)) {
      setSelectedTeamId(teams[0]?.id || '');
    }
  }, [teams, selectedTeamId]);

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

  const handleUploadBrandLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !serverToken) return;
    setUploadingLogo(true);
    setError(null);
    try {
      const dataUrl = await readLogoDataUrl(file);
      const uploaded = await apiUploadCardAsset(serverToken, dataUrl);
      setBrandKit((prev) => ({ ...prev, logoUrl: uploaded.assetUrl }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logo upload failed.');
    } finally {
      setUploadingLogo(false);
    }
  };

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
    const cleanedWatermark = (brandKit.watermarkText || customWatermark).trim();
    const nextBrandKit: BrandKitConfig = {
      ...brandKit,
      brandName: brandKit.brandName.trim(),
      watermarkText: cleanedWatermark,
    };

    try {
      await onSaveProfileAndWorkspace({
        fullName: fullName.trim() || initialFullName || 'Creator',
        username: isServerUser ? username.trim().replace(/^@/, '').toLowerCase() : undefined,
        bio: bio.trim(),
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
      await apiUpdateTeamBrandKit(serverToken, selectedTeam.id, brandKit);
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
      ? storageLimit || (plan === 'pro' ? 500 : 25)
      : plan === 'pro'
        ? Math.max(500, storageLimit || 500)
        : 25;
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
                Free Starter stays genuinely capable; upgrade to Pro for expanded storage, custom fonts, up to 4× PNG exports, and brand kits.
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
                  desc: 'Core + Festive Season themes, 5 core fonts, 30 starter credits, 30-day retention (renewable for 2 credits), 1× PNG & ZIP exports, 25 saved cards.',
                },
                {
                  id: 'pro' as PlanTier,
                  title: 'Pro',
                  price: '$8 / mo',
                  desc: '16 themes + 9 fonts + custom uploads, Brand Kits + SVG logo badge, extended Pro retention, up to 4× PNGs, 500 saved cards.',
                },
              ]
            ).map((tier) => {
              const active = plan === tier.id;
              return (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => setPlan(tier.id)}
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

        {/* Custom Brand Kit & Header Branding */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-7 dark:border-[#27272A] dark:bg-[#121215]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
              <Palette className="h-4 w-4 text-zinc-500" />
              Custom Brand Kit &amp; Watermarks
            </div>
            <span className="text-[11px] font-mono text-zinc-500">
              {plan === 'pro' ? 'Pro Active' : 'Pro Feature'}
            </span>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Customize your Pro header watermark, brand logo badge, accent color, and default Studio style. Every card retains the permanent <span className="font-mono">LogToCard · Kontyra</span> footer attribution mark.
          </p>

          <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-4">
              <div>
                <label
                  htmlFor="acct-brand-name"
                  className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Brand Name
                </label>
                <input
                  id="acct-brand-name"
                  type="text"
                  maxLength={48}
                  value={brandKit.brandName}
                  onChange={(e) =>
                    setBrandKit((prev) => ({ ...prev, brandName: e.target.value }))
                  }
                  placeholder="Acme Engineering"
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-white"
                />
              </div>

              <div>
                <label
                  htmlFor="acct-watermark"
                  className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Header Watermark / Domain
                </label>
                <input
                  id="acct-watermark"
                  type="text"
                  maxLength={48}
                  value={brandKit.watermarkText || customWatermark}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCustomWatermark(val);
                    setBrandKit((prev) => ({ ...prev, watermarkText: val }));
                  }}
                  placeholder="notes.yourdomain.com"
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-white"
                />
              </div>

              {isServerUser && (
                <div>
                  <span className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Brand Kit Logo Badge
                  </span>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"
                      className="hidden"
                      onChange={(e) => void handleUploadBrandLogo(e)}
                    />
                    <button
                      type="button"
                      disabled={uploadingLogo}
                      onClick={() => logoInputRef.current?.click()}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-900 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-60"
                    >
                      {uploadingLogo ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ImageIcon className="h-3.5 w-3.5" />
                      )}
                      {brandKit.logoUrl ? 'Replace Logo' : 'Upload Logo (PNG/JPG/SVG)'}
                    </button>
                    {brandKit.logoUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setBrandKit((prev) => ({ ...prev, logoUrl: undefined }))
                        }
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs text-zinc-500 hover:text-zinc-950 dark:border-[#27272A] dark:hover:text-white cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div>
                <span className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Brand Accent Color
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {ACCENT_SWATCHES.map((hex) => {
                    const selected =
                      brandKit.accentColor.toLowerCase() === hex.toLowerCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Select accent color ${hex}`}
                        onClick={() =>
                          setBrandKit((prev) => ({ ...prev, accentColor: hex }))
                        }
                        className={`h-8 w-8 rounded-lg border transition-transform cursor-pointer ${
                          selected
                            ? 'scale-110 ring-2 ring-zinc-950 dark:ring-white border-transparent'
                            : 'border-zinc-300 dark:border-zinc-700'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    );
                  })}
                  <input
                    type="text"
                    maxLength={7}
                    aria-label="Custom hex color"
                    value={brandKit.accentColor}
                    onChange={(e) =>
                      setBrandKit((prev) => ({ ...prev, accentColor: e.target.value }))
                    }
                    className="w-24 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 font-mono text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="acct-default-theme"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Default Surface Theme
                  </label>
                  <select
                    id="acct-default-theme"
                    value={brandKit.defaultTheme}
                    onChange={(e) =>
                      setBrandKit((prev) => ({
                        ...prev,
                        defaultTheme: e.target.value as CardThemeId,
                      }))
                    }
                    className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white cursor-pointer"
                  >
                    {CARD_THEME_LIST.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="acct-default-font"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Default Typography
                  </label>
                  <select
                    id="acct-default-font"
                    value={brandKit.defaultFont}
                    onChange={(e) =>
                      setBrandKit((prev) => ({
                        ...prev,
                        defaultFont: e.target.value as CardFontId,
                      }))
                    }
                    className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white cursor-pointer"
                  >
                    {CARD_FONTS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Live Brand Kit Preview */}
            <div className="lg:col-span-5">
              <div className="mb-2 text-xs font-medium text-zinc-500">Live Brand Kit Preview</div>
              <CardPreview
                pulseKey={0}
                customWatermark={
                  plan === 'pro' ? brandKit.watermarkText || customWatermark : undefined
                }
                brandName={plan === 'pro' ? brandKit.brandName : undefined}
                brandAccentColor={plan === 'pro' ? brandKit.accentColor : undefined}
                brandLogoUrl={plan === 'pro' ? brandKit.logoUrl : undefined}
                card={{
                  quote: 'Ship weekly updates with unmistakable visual clarity.',
                  author: userLabel || '@username',
                  theme: brandKit.defaultTheme,
                  font: brandKit.defaultFont,
                  aspectRatio: '1:1',
                  showWatermark: true,
                }}
              />
            </div>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-zinc-900 dark:text-zinc-200">
            {error}
          </p>
        )}

        {savedBanner && (
          <div className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs font-medium text-zinc-900 dark:border-[#27272A] dark:bg-[#121215] dark:text-white">
            <Check className="h-4 w-4" />
            Account &amp; Brand Kit settings saved.
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="w-full sm:w-auto min-h-[44px] rounded-lg bg-[#09090B] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>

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
