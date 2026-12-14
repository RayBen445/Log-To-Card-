import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  HardDrive,
  Loader2,
  Lock,
  LogOut,
  Shield,
  User,
} from 'lucide-react';
import { PasswordChecklist } from '../components/PasswordChecklist';
import { PlanTier } from '../components/PricingSection';
import { apiCheckUsername, StorageStatus } from '../services/cardRepository';
import {
  checkUsernameFormat,
  evaluatePasswordChecks,
} from '../utils/authValidation';

interface AccountPageProps {
  isSignedIn: boolean;
  isServerUser: boolean;
  serverToken: string | null;
  hasPassword: boolean;
  userLabel: string | null;
  email: string | null;
  fullName: string;
  username: string;
  providerLabel: string | null;
  plan: PlanTier;
  customWatermark: string;
  storageStatus: StorageStatus;
  onNavigateDashboard: () => void;
  onNavigateSignIn: () => void;
  onSaveProfileAndWorkspace: (patch: {
    fullName: string;
    username?: string;
    plan: PlanTier;
    customWatermark: string;
  }) => Promise<void>;
  onChangePassword: (payload: {
    currentPassword?: string;
    newPassword: string;
    confirmPassword: string;
  }) => Promise<void>;
  onSignOut: () => Promise<void>;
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
  providerLabel,
  plan: initialPlan,
  customWatermark: initialWatermark,
  storageStatus,
  onNavigateDashboard,
  onNavigateSignIn,
  onSaveProfileAndWorkspace,
  onChangePassword,
  onSignOut,
}) => {
  const [fullName, setFullName] = useState(initialFullName);
  const [username, setUsername] = useState(initialUsername);
  const [plan, setPlan] = useState<PlanTier>(initialPlan);
  const [customWatermark, setCustomWatermark] = useState(initialWatermark);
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

  useEffect(() => {
    setFullName(initialFullName);
    setUsername(initialUsername);
    setPlan(initialPlan);
    setCustomWatermark(initialWatermark);
  }, [initialFullName, initialUsername, initialPlan, initialWatermark]);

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
            Account & Workspace Settings
          </h1>
          <p className="mt-2.5 text-sm text-zinc-600 dark:text-zinc-400">
            Sign in to customize your profile, watermark branding, and subscription tier.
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
    try {
      await onSaveProfileAndWorkspace({
        fullName: fullName.trim() || initialFullName || 'Creator',
        username: isServerUser ? username.trim().replace(/^@/, '').toLowerCase() : undefined,
        plan,
        customWatermark: customWatermark.trim(),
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
        <button
          type="button"
          onClick={() => void onSignOut()}
          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs sm:text-sm font-medium text-zinc-900 transition-colors hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-[#FAFAFA] dark:hover:bg-zinc-800 cursor-pointer shrink-0 self-start sm:self-auto"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="mt-6 sm:mt-8 space-y-5 sm:space-y-6">
        {/* Profile Details */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-7 dark:border-[#27272A] dark:bg-[#121215]">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
            <Shield className="h-4 w-4 text-zinc-500" />
            Identity & Profile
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
                placeholder="Alex Rivera"
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:focus:border-white"
              />
            </div>

            {isServerUser ? (
              <div>
                <label
                  htmlFor="acct-username"
                  className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Username
                </label>
                <div className="relative">
                  <input
                    id="acct-username"
                    type="text"
                    maxLength={24}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="alexrivera"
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

        {/* Plan & Watermark Settings */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-7 dark:border-[#27272A] dark:bg-[#121215]">
          <h2 className="text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
            Workspace Plan & Branding
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Select your plan tier and customize the footer watermark rendered onto your exported PNG cards.
          </p>

          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(
              [
                {
                  id: 'starter' as PlanTier,
                  title: 'Free Starter',
                  price: '$0 / mo',
                  desc: '4 themes, 1:1 & 16:9 PNG exports, standard LogToCard mark.',
                },
                {
                  id: 'pro' as PlanTier,
                  title: 'Pro',
                  price: '$8 / mo',
                  desc: 'Custom watermark domain/handle, HD retina PNGs, unlimited styles.',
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

          <div className="mt-5">
            <label
              htmlFor="acct-watermark"
              className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Custom watermark text{' '}
              <span className="font-normal text-zinc-400">(applied when Pro plan is active)</span>
            </label>
            <input
              id="acct-watermark"
              type="text"
              maxLength={48}
              value={customWatermark}
              onChange={(e) => setCustomWatermark(e.target.value)}
              placeholder="notes.yourdomain.com"
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-white"
            />
          </div>
        </div>

        {/* Cloudflare R2 Object Storage Status */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-7 dark:border-[#27272A] dark:bg-[#121215]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
              <HardDrive className="h-4 w-4 text-zinc-500" />
              Cloudflare R2 Image Storage
            </div>
            <span className="rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1 font-mono text-[11px] text-zinc-800 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200">
              {storageStatus.r2Configured ? 'R2 Bucket Active' : 'Local Cache Fallback'}
            </span>
          </div>
          <p className="mt-2 font-mono text-[11px] text-zinc-500">
            Bucket: {storageStatus.bucketName} · Folder: /{storageStatus.folderPrefix}/
          </p>
          <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
            {storageStatus.r2Configured
              ? `Exported PNG snapshots are uploaded directly into the /${storageStatus.folderPrefix}/ folder inside ${storageStatus.bucketName} and saved under your account.`
              : `PNG snapshots currently store to local cache under /${storageStatus.folderPrefix}/. Add R2_ACCESS_KEY_ID + R2_SECRET_ACCESS_KEY (or R2_API_TOKEN) in Settings > Secrets to upload directly to Cloudflare R2 (${storageStatus.bucketName}/${storageStatus.folderPrefix}/).`}
          </p>
        </div>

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
            disabled={saving}
            className="w-full sm:w-auto min-h-[44px] rounded-lg bg-[#09090B] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>

      {/* Password & Security Verification (for username/email & Kontyra server accounts) */}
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
