import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { mutate } from 'swr';
import {
  BadgeCheck,
  Building2,
  Check,
  ExternalLink,
  ImagePlus,
  Loader2,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { AppSelect } from './AppSelect';
import {
  apiOwnerGetOfficialAccount,
  apiOwnerUpdateOfficialAccount,
  apiUploadCardAsset,
  type OfficialAccountProfile,
  type OfficialAffiliationTeamOption,
} from '../services/cardRepository';
import { readImageAsResizedDataUrl } from '../utils/readImageAsDataUrl';

interface OwnerOfficialAccountPanelProps {
  getToken: () => Promise<string | null>;
  onOpenCreatorProfile: (username: string) => void;
}

const MAX_AFFILIATIONS = 10;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml',
]);

export const OwnerOfficialAccountPanel: React.FC<OwnerOfficialAccountPanelProps> = ({
  getToken,
  onOpenCreatorProfile,
}) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [account, setAccount] = useState<OfficialAccountProfile | null>(null);
  const [availableTeams, setAvailableTeams] = useState<OfficialAffiliationTeamOption[]>([]);

  const [fullName, setFullName] = useState('');
  const [bio, setBio] = useState('');
  const [customWatermark, setCustomWatermark] = useState('');
  const [profilePhotoUrl, setProfilePhotoUrl] = useState('');
  const [coverPhotoUrl, setCoverPhotoUrl] = useState('');
  const [coverPhotoPosition, setCoverPhotoPosition] = useState<'top' | 'center' | 'bottom'>('center');
  const [verifiedSinceLabel, setVerifiedSinceLabel] = useState('');
  const [preferredCardBadge, setPreferredCardBadge] = useState<
    'auto' | 'official' | 'verified' | 'pro' | 'none'
  >('auto');
  const [website, setWebsite] = useState('');
  const [xUrl, setXUrl] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [affiliatedTeamIds, setAffiliatedTeamIds] = useState<string[]>([]);

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const applyAccountState = useCallback(
    (nextAccount: OfficialAccountProfile, nextTeams: OfficialAffiliationTeamOption[]) => {
      setAccount(nextAccount);
      setAvailableTeams(nextTeams);
      setFullName(nextAccount.fullName || '');
      setBio(nextAccount.bio || '');
      setCustomWatermark(nextAccount.customWatermark || '');
      setProfilePhotoUrl(nextAccount.profilePhotoUrl || '');
      setCoverPhotoUrl(nextAccount.coverPhotoUrl || '');
      setCoverPhotoPosition(nextAccount.coverPhotoPosition || 'center');
      setVerifiedSinceLabel(nextAccount.verifiedSinceLabel || '');
      setPreferredCardBadge(nextAccount.preferredCardBadge || 'auto');
      setWebsite(nextAccount.socialLinks?.website || '');
      setXUrl(nextAccount.socialLinks?.x || '');
      setLinkedinUrl(nextAccount.socialLinks?.linkedin || '');
      setAffiliatedTeamIds(nextAccount.affiliatedTeamIds || []);
    },
    []
  );

  const loadAccount = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      if (!token) {
        setError('Owner session token unavailable.');
        return;
      }
      const data = await apiOwnerGetOfficialAccount(token);
      applyAccountState(data.account, data.availableTeams);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load @logtocard account.');
    } finally {
      setLoading(false);
    }
  }, [applyAccountState, getToken]);

  useEffect(() => {
    void loadAccount();
  }, [loadAccount]);

  const selectedTeams = useMemo(() => {
    const map = new Map(availableTeams.map((team) => [team.id, team]));
    return affiliatedTeamIds
      .map((id) => map.get(id))
      .filter((team): team is OfficialAffiliationTeamOption => Boolean(team));
  }, [affiliatedTeamIds, availableTeams]);

  const handleUploadAsset = async (
    file: File | undefined,
    target: 'logo' | 'cover'
  ) => {
    if (!file) return;
    setError(null);
    setNotice(null);
    const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
    if (!ALLOWED_IMAGE_TYPES.has(file.type) && !isSvg) {
      setError('Please upload a PNG, JPG, WebP, or SVG image.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('Image must be 5 MB or smaller.');
      return;
    }
    const setBusy = target === 'logo' ? setUploadingLogo : setUploadingCover;
    setBusy(true);
    try {
      const token = await getToken();
      if (!token) {
        setError('Owner session token unavailable.');
        return;
      }
      const dataUrl = await readImageAsResizedDataUrl(file, target === 'logo' ? 512 : 1600);
      const uploaded = await apiUploadCardAsset(token, dataUrl);
      const patch =
        target === 'logo'
          ? { profilePhotoUrl: uploaded.assetUrl }
          : { coverPhotoUrl: uploaded.assetUrl };
      const updated = await apiOwnerUpdateOfficialAccount(token, patch);
      applyAccountState(updated.account, updated.availableTeams);
      void mutate('official-identity');
      setNotice(
        target === 'logo'
          ? 'Official logo uploaded and saved to @logtocard.'
          : 'Official cover photo uploaded and saved to @logtocard.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setBusy(false);
      if (target === 'logo' && logoInputRef.current) logoInputRef.current.value = '';
      if (target === 'cover' && coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  const handleRemoveAsset = async (target: 'logo' | 'cover') => {
    setError(null);
    setNotice(null);
    const setBusy = target === 'logo' ? setUploadingLogo : setUploadingCover;
    setBusy(true);
    try {
      const token = await getToken();
      if (!token) {
        setError('Owner session token unavailable.');
        return;
      }
      const updated = await apiOwnerUpdateOfficialAccount(
        token,
        target === 'logo' ? { profilePhotoUrl: '' } : { coverPhotoUrl: '' }
      );
      applyAccountState(updated.account, updated.availableTeams);
      void mutate('official-identity');
      setNotice(
        target === 'logo'
          ? 'Official logo removed from @logtocard.'
          : 'Official cover photo removed from @logtocard.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove image.');
    } finally {
      setBusy(false);
    }
  };

  const handleCoverPositionChange = async (nextPos: 'top' | 'center' | 'bottom') => {
    setCoverPhotoPosition(nextPos);
    setError(null);
    setNotice(null);
    try {
      const token = await getToken();
      if (!token) return;
      const updated = await apiOwnerUpdateOfficialAccount(token, {
        coverPhotoPosition: nextPos,
      });
      applyAccountState(updated.account, updated.availableTeams);
      setNotice('Cover focus position saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save cover focus.');
    }
  };

  const toggleAffiliation = (teamId: string) => {
    setError(null);
    setNotice(null);
    setAffiliatedTeamIds((prev) => {
      if (prev.includes(teamId)) {
        return prev.filter((id) => id !== teamId);
      }
      if (prev.length >= MAX_AFFILIATIONS) {
        setError(`You can attach up to ${MAX_AFFILIATIONS} team affiliations.`);
        return prev;
      }
      return [...prev, teamId];
    });
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    if (!fullName.trim()) {
      setError('Display name is required.');
      return;
    }
    setSaving(true);
    try {
      const token = await getToken();
      if (!token) {
        setError('Owner session token unavailable.');
        return;
      }
      const updated = await apiOwnerUpdateOfficialAccount(token, {
        fullName: fullName.trim(),
        bio: bio.trim(),
        customWatermark: customWatermark.trim(),
        profilePhotoUrl: profilePhotoUrl.trim(),
        coverPhotoUrl: coverPhotoUrl.trim(),
        coverPhotoPosition,
        verifiedSinceLabel: verifiedSinceLabel.trim(),
        preferredCardBadge,
        socialLinks: {
          website: website.trim(),
          x: xUrl.trim(),
          linkedin: linkedinUrl.trim(),
        },
        affiliatedTeamIds,
      });
      applyAccountState(updated.account, updated.availableTeams);
      void mutate('official-identity');
      setNotice('Official @logtocard profile updated and published.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save @logtocard profile.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-zinc-200 bg-white p-12 text-sm text-zinc-500 dark:border-[#27272A] dark:bg-[#121215]">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading @logtocard account…
      </div>
    );
  }

  const coverObjectPosition =
    coverPhotoPosition === 'top'
      ? 'object-top'
      : coverPhotoPosition === 'bottom'
        ? 'object-bottom'
        : 'object-center';

  return (
    <form onSubmit={(event) => void handleSave(event)} className="space-y-6">
      {/* Live Profile Header Preview */}
      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-[#27272A] dark:bg-[#121215]">
        <div className="relative h-36 sm:h-44 w-full bg-gradient-to-br from-zinc-900 via-zinc-800 to-zinc-950">
          {coverPhotoUrl ? (
            <img
              src={coverPhotoUrl}
              alt="Official cover preview"
              className={`h-full w-full object-cover ${coverObjectPosition}`}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-xs text-zinc-400">
              No cover photo set
            </div>
          )}
          <div className="absolute right-3 top-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAccount()}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-white/20 bg-zinc-950/70 px-2.5 text-[11px] font-medium text-white backdrop-blur hover:bg-zinc-950/90 cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => onOpenCreatorProfile(account?.username || 'logtocard')}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-white px-2.5 text-[11px] font-semibold text-zinc-950 shadow-sm hover:bg-zinc-100 cursor-pointer"
            >
              <ExternalLink className="h-3 w-3" />
              View public profile
            </button>
          </div>
        </div>

        <div className="px-5 pb-5 sm:px-6">
          <div className="-mt-10 flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-end gap-3.5 min-w-0">
              <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl border-4 border-white bg-zinc-950 shadow-sm dark:border-[#121215]">
                {profilePhotoUrl ? (
                  <img
                    src={profilePhotoUrl}
                    alt="Official logo preview"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center font-display text-lg font-bold text-white">
                    LTC
                  </div>
                )}
              </div>
              <div className="pb-1 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h2 className="truncate font-display text-lg font-bold text-zinc-950 dark:text-white">
                    {fullName || 'LogToCard'}
                  </h2>
                  <BadgeCheck className="h-4 w-4 shrink-0 text-amber-500" aria-label="Official verified" />
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  @{account?.username || 'logtocard'}
                  {verifiedSinceLabel ? ` · ${verifiedSinceLabel}` : ''}
                </p>
              </div>
            </div>
            <button
              type="submit"
              disabled={saving || uploadingLogo || uploadingCover}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
          {bio && (
            <p className="mt-3 max-w-2xl text-xs leading-5 text-zinc-600 dark:text-zinc-400">
              {bio}
            </p>
          )}
          {selectedTeams.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {selectedTeams.map((team) => (
                <span
                  key={team.id}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-800 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200"
                >
                  <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center overflow-hidden rounded border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900">
                    {team.logoUrl ? (
                      <img
                        src={team.logoUrl}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Building2 className="h-2.5 w-2.5 text-zinc-500" />
                    )}
                  </span>
                  <span>{team.name}</span>
                  <BadgeCheck
                    className={`h-3.5 w-3.5 shrink-0 ${
                      team.isOfficial
                        ? team.officialBadge === 'silver'
                          ? 'text-zinc-400'
                          : 'text-amber-500'
                        : 'text-sky-500'
                    }`}
                  />
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs font-medium text-amber-800 dark:text-amber-200"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-medium text-emerald-700 dark:text-emerald-300"
        >
          {notice}
        </p>
      )}

      {/* Branding Media: Logo & Cover */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#121215] sm:p-6 space-y-5">
        <div className="border-b border-zinc-200 pb-3 dark:border-[#27272A]">
          <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
            Logo &amp; Cover Photo
          </h3>
          <p className="mt-0.5 text-xs text-zinc-500">
            Upload PNG, JPG, WebP, or SVG images directly. Uploads save immediately to @logtocard.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {/* Logo Upload */}
          <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-[#27272A] dark:bg-[#09090B]/60 space-y-3">
            <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Account Logo / Avatar
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-zinc-200 bg-zinc-950 text-xs font-bold text-white dark:border-[#27272A]">
                {profilePhotoUrl ? (
                  <img
                    src={profilePhotoUrl}
                    alt="Official logo"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  'LTC'
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="hidden"
                  onChange={(event) => void handleUploadAsset(event.target.files?.[0], 'logo')}
                />
                <button
                  type="button"
                  disabled={uploadingLogo}
                  onClick={() => logoInputRef.current?.click()}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-900 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
                >
                  {uploadingLogo ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  {uploadingLogo ? 'Uploading…' : profilePhotoUrl ? 'Replace Logo' : 'Upload Logo'}
                </button>
                {profilePhotoUrl && (
                  <button
                    type="button"
                    disabled={uploadingLogo}
                    onClick={() => void handleRemoveAsset('logo')}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-zinc-200 px-2.5 text-xs text-zinc-600 hover:text-rose-600 dark:border-[#27272A] dark:text-zinc-400 dark:hover:text-rose-400 disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                )}
              </div>
            </div>
            <p className="text-[11px] text-zinc-500">
              Square logo recommended (512×512 PNG, JPG, WebP, or SVG).
            </p>
          </div>

          {/* Cover Upload */}
          <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-[#27272A] dark:bg-[#09090B]/60 space-y-3">
            <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Profile Cover Photo
            </span>
            <div className="relative h-20 w-full overflow-hidden rounded-lg border border-zinc-200 bg-zinc-900 dark:border-[#27272A]">
              {coverPhotoUrl ? (
                <img
                  src={coverPhotoUrl}
                  alt="Cover preview"
                  className={`h-full w-full object-cover ${coverObjectPosition}`}
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-[11px] text-zinc-400">
                  No cover image uploaded
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={coverInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="hidden"
                onChange={(event) => void handleUploadAsset(event.target.files?.[0], 'cover')}
              />
              <button
                type="button"
                disabled={uploadingCover}
                onClick={() => coverInputRef.current?.click()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-900 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
              >
                {uploadingCover ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ImagePlus className="h-3.5 w-3.5" />
                )}
                {uploadingCover ? 'Uploading…' : coverPhotoUrl ? 'Replace Cover' : 'Upload Cover'}
              </button>
              <AppSelect
                aria-label="Cover focus position"
                menuTitle="Cover focus position"
                value={coverPhotoPosition}
                onChange={(event) =>
                  void handleCoverPositionChange(
                    event.target.value as 'top' | 'center' | 'bottom'
                  )
                }
                className="min-h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs text-zinc-900 dark:border-[#27272A] dark:bg-[#121215] dark:text-white"
              >
                <option value="top">Focus: Top</option>
                <option value="center">Focus: Center</option>
                <option value="bottom">Focus: Bottom</option>
              </AppSelect>
              {coverPhotoUrl && (
                <button
                  type="button"
                  disabled={uploadingCover}
                  onClick={() => void handleRemoveAsset('cover')}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-zinc-200 px-2.5 text-xs text-zinc-600 hover:text-rose-600 dark:border-[#27272A] dark:text-zinc-400 dark:hover:text-rose-400 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Identity & Details */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#121215] sm:p-6 space-y-5">
        <div className="border-b border-zinc-200 pb-3 dark:border-[#27272A]">
          <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
            Profile Details &amp; Links
          </h3>
          <p className="mt-0.5 text-xs text-zinc-500">
            Updates appear on @logtocard&apos;s public profile and official release cards.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="official-display-name"
              className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Display Name
            </label>
            <input
              id="official-display-name"
              required
              maxLength={80}
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
            />
          </div>
          <div>
            <label
              htmlFor="official-watermark"
              className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Card Watermark
            </label>
            <input
              id="official-watermark"
              maxLength={48}
              value={customWatermark}
              onChange={(event) => setCustomWatermark(event.target.value)}
              placeholder="LogToCard · Kontyra"
              className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
            />
          </div>
          <div className="sm:col-span-2">
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="official-bio"
                className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Bio
              </label>
              <span className="font-mono text-[11px] tabular-nums text-zinc-400">
                {bio.length}/160
              </span>
            </div>
            <textarea
              id="official-bio"
              rows={3}
              maxLength={160}
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
            />
          </div>
          <div>
            <label
              htmlFor="official-verified-label"
              className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Verified Date Label
            </label>
            <input
              id="official-verified-label"
              maxLength={40}
              value={verifiedSinceLabel}
              onChange={(event) => setVerifiedSinceLabel(event.target.value)}
              placeholder="e.g. Verified since Dec 2026"
              className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
            />
          </div>
          <div>
            <label
              htmlFor="official-card-seal"
              className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Default Card Seal
            </label>
            <AppSelect
              id="official-card-seal"
              menuTitle="Default card seal"
              value={preferredCardBadge}
              onChange={(event) =>
                setPreferredCardBadge(
                  event.target.value as 'auto' | 'official' | 'verified' | 'pro' | 'none'
                )
              }
              className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
            >
              <option value="auto">Auto (recommended)</option>
              <option value="official">Official gold seal</option>
              <option value="verified">Blue verified tick</option>
              <option value="pro">Pro badge</option>
              <option value="none">Hidden</option>
            </AppSelect>
          </div>
          <div>
            <label
              htmlFor="official-website"
              className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Website URL
            </label>
            <input
              id="official-website"
              type="url"
              value={website}
              onChange={(event) => setWebsite(event.target.value)}
              placeholder="https://logtocard.com"
              className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
            />
          </div>
          <div>
            <label
              htmlFor="official-x"
              className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              X (Twitter) URL
            </label>
            <input
              id="official-x"
              type="url"
              value={xUrl}
              onChange={(event) => setXUrl(event.target.value)}
              placeholder="https://x.com/logtocard"
              className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
            />
          </div>
          <div className="sm:col-span-2">
            <label
              htmlFor="official-linkedin"
              className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              LinkedIn URL
            </label>
            <input
              id="official-linkedin"
              type="url"
              value={linkedinUrl}
              onChange={(event) => setLinkedinUrl(event.target.value)}
              placeholder="https://linkedin.com/company/logtocard"
              className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
            />
          </div>
        </div>
      </div>

      {/* Team Affiliations */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#121215] sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3 dark:border-[#27272A]">
          <div>
            <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
              Team Affiliations
            </h3>
            <p className="mt-0.5 text-xs text-zinc-500">
              Select public Official or Verified Business teams whose logos appear beside @logtocard&apos;s badge.
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
            {affiliatedTeamIds.length}/{MAX_AFFILIATIONS} selected
          </span>
        </div>

        {availableTeams.length === 0 ? (
          <p className="rounded-lg border border-dashed border-zinc-200 p-4 text-xs text-zinc-500 dark:border-[#27272A]">
            No eligible public Official or Verified Business teams exist yet. Create an official team under Reports &amp; Moderation first.
          </p>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {availableTeams.map((team) => {
              const checked = affiliatedTeamIds.includes(team.id);
              return (
                <button
                  key={team.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => toggleAffiliation(team.id)}
                  className={`flex items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                    checked
                      ? 'border-zinc-950 bg-zinc-950/[0.03] dark:border-white dark:bg-white/[0.05]'
                      : 'border-zinc-200 hover:bg-zinc-50 dark:border-[#27272A] dark:hover:bg-zinc-900/60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-zinc-200 bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B]">
                      {team.logoUrl ? (
                        <img
                          src={team.logoUrl}
                          alt={team.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Building2 className="h-4 w-4 text-zinc-500" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-zinc-950 dark:text-white">
                          {team.name}
                        </span>
                        {team.isOfficial ? (
                          <BadgeCheck
                            className={`h-3.5 w-3.5 shrink-0 ${
                              team.officialBadge === 'silver' ? 'text-zinc-400' : 'text-amber-500'
                            }`}
                          />
                        ) : team.isVerified ? (
                          <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-sky-500" />
                        ) : null}
                      </div>
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        @{team.slug}
                        {team.isOfficial ? ' · Official' : ' · Verified Business'}
                      </span>
                    </div>
                  </div>
                  <div
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                      checked
                        ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                        : 'border-zinc-300 dark:border-zinc-700'
                    }`}
                  >
                    {checked && <Check className="h-3.5 w-3.5" />}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving || uploadingLogo || uploadingCover}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-zinc-950 px-5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 disabled:opacity-50 cursor-pointer whitespace-nowrap"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          {saving ? 'Saving…' : 'Save Changes'}
        </button>
      </div>
    </form>
  );
};
