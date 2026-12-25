import React, { useEffect, useRef, useState } from 'react';
import { Check, Image as ImageIcon, Loader2, Palette, Trash2 } from 'lucide-react';
import { AppSelect } from '../components/AppSelect';
import { CardPreview } from '../components/CardPreview';
import { PlanTier } from '../components/PricingSection';
import { apiUploadCardAsset } from '../services/cardRepository';
import { readImageAsResizedDataUrl } from '../utils/readImageAsDataUrl';
import {
  BrandKitConfig,
  BrandKitPreset,
  CARD_FONTS,
  CARD_THEME_LIST,
  CardFontId,
  CardThemeId,
  DEFAULT_BRAND_KIT,
  stripAttributionAt,
} from '../types/card';

interface BrandKitPageProps {
  isSignedIn: boolean;
  serverToken: string | null;
  plan: PlanTier;
  customWatermark: string;
  brandKit: BrandKitConfig;
  userLabel: string | null;
  teamId?: string | null;
  teamName?: string | null;
  teamPresets?: BrandKitPreset[];
  onSaveTeamPreset?: (teamId: string, name: string, kit: BrandKitConfig) => Promise<void>;
  onDeleteTeamPreset?: (teamId: string, presetId: string) => Promise<void>;
  onNavigateSignIn: () => void;
  onSave: (input: {
    customWatermark: string;
    brandKit: BrandKitConfig;
  }) => Promise<void>;
}

const STARTER_PRESETS: Array<{ id: string; name: string; kit: Partial<BrandKitConfig> }> = [
  {
    id: 'starter-launch',
    name: 'Launch',
    kit: { accentColor: '#D4AF37', defaultTheme: 'pro-obsidian-brass', defaultFont: 'bricolage' },
  },
  {
    id: 'starter-changelog',
    name: 'Changelog',
    kit: { accentColor: '#7DD3FC', defaultTheme: 'blueprint', defaultFont: 'mono' },
  },
  {
    id: 'starter-holiday',
    name: 'Holiday',
    kit: { accentColor: '#E5C17B', defaultTheme: 'festive-pine', defaultFont: 'serif' },
  },
  {
    id: 'starter-quote',
    name: 'Quote',
    kit: { accentColor: '#3F3A34', defaultTheme: 'warm-paper', defaultFont: 'book' },
  },
];

const PERSONAL_PRESETS_KEY = 'logtocard_brand_kit_presets_v1';

function loadPersonalPresets(): BrandKitPreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PERSONAL_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed.slice(0, 12) as BrandKitPreset[]) : [];
  } catch {
    return [];
  }
}

function savePersonalPresets(list: BrandKitPreset[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PERSONAL_PRESETS_KEY, JSON.stringify(list.slice(0, 12)));
  } catch {
    // Ignore storage quota issues
  }
}

const ACCENT_SWATCHES = ['#D4AF37', '#FAFAFA', '#6EE7B7', '#FB923C', '#7DD3FC', '#F43F5E'];

export const BrandKitPage: React.FC<BrandKitPageProps> = ({
  isSignedIn,
  serverToken,
  plan,
  customWatermark: initialWatermark,
  brandKit: initialBrandKit,
  userLabel,
  teamId,
  teamName,
  teamPresets,
  onSaveTeamPreset,
  onDeleteTeamPreset,
  onNavigateSignIn,
  onSave,
}) => {
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [brandKit, setBrandKit] = useState(initialBrandKit || DEFAULT_BRAND_KIT);
  const [customWatermark, setCustomWatermark] = useState(initialWatermark);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [personalPresets, setPersonalPresets] = useState<BrandKitPreset[]>(() =>
    loadPersonalPresets()
  );
  const [newPresetName, setNewPresetName] = useState('');
  const [presetBusy, setPresetBusy] = useState(false);
  const [presetNotice, setPresetNotice] = useState<string | null>(null);

  const isTeamContext = Boolean(teamId && onSaveTeamPreset);
  const activePresets = isTeamContext ? teamPresets || [] : personalPresets;

  useEffect(() => {
    setBrandKit(initialBrandKit || DEFAULT_BRAND_KIT);
    setCustomWatermark(initialWatermark);
  }, [initialBrandKit, initialWatermark]);

  const handleSavePreset = async () => {
    const trimmed = newPresetName.trim();
    if (!trimmed) {
      setError('Enter a name before saving a Brand Kit preset.');
      return;
    }
    setPresetBusy(true);
    setError(null);
    setPresetNotice(null);
    const snapshot: BrandKitConfig = {
      ...brandKit,
      brandName: brandKit.brandName.trim(),
      watermarkText: stripAttributionAt(brandKit.watermarkText || customWatermark),
    };
    try {
      if (isTeamContext && teamId && onSaveTeamPreset) {
        await onSaveTeamPreset(teamId, trimmed, snapshot);
      } else {
        const next: BrandKitPreset[] = [
          ...personalPresets.filter((p) => p.name.toLowerCase() !== trimmed.toLowerCase()),
          {
            id: `pbkp_${Date.now().toString(36)}`,
            name: trimmed,
            kit: snapshot,
            createdAtMs: Date.now(),
          },
        ];
        setPersonalPresets(next);
        savePersonalPresets(next);
      }
      setNewPresetName('');
      setPresetNotice(`Saved preset "${trimmed}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save preset.');
    } finally {
      setPresetBusy(false);
    }
  };

  const handleDeletePreset = async (presetId: string) => {
    setPresetBusy(true);
    setError(null);
    try {
      if (isTeamContext && teamId && onDeleteTeamPreset) {
        await onDeleteTeamPreset(teamId, presetId);
      } else {
        const next = personalPresets.filter((p) => p.id !== presetId);
        setPersonalPresets(next);
        savePersonalPresets(next);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete preset.');
    } finally {
      setPresetBusy(false);
    }
  };

  const handleUploadLogo = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !serverToken) return;
    setUploadingLogo(true);
    setError(null);
    try {
      const uploaded = await apiUploadCardAsset(
        serverToken,
        await readImageAsResizedDataUrl(file, 512, 'png')
      );
      setBrandKit((current) => ({ ...current, logoUrl: uploaded.assetUrl }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logo upload failed.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setSaved(false);
    setError(null);
    const watermark = stripAttributionAt(brandKit.watermarkText || customWatermark);
    try {
      await onSave({
        customWatermark: watermark,
        brandKit: {
          ...brandKit,
          brandName: brandKit.brandName.trim(),
          watermarkText: watermark,
        },
      });
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your Brand Kit.');
    } finally {
      setSaving(false);
    }
  };

  if (!isSignedIn) {
    return (
      <section className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-16">
        <div className="rounded-3xl border border-zinc-200 bg-white p-8 text-center dark:border-[#27272A] dark:bg-[#121215]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-800 dark:bg-[#09090B] dark:text-zinc-200">
            <Palette className="h-5 w-5" />
          </div>
          <h1 className="mt-5 text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
            Your Brand Kit
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-zinc-600 dark:text-zinc-400">
            Sign in to create a reusable visual identity for your cards.
          </p>
          <button
            type="button"
            onClick={onNavigateSignIn}
            className="mt-6 min-h-11 rounded-xl bg-zinc-950 px-5 text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
          >
            Sign in to continue
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-7 sm:px-6 sm:py-10">
      <header className="mb-7 flex flex-col gap-5 rounded-3xl border liquid-glass p-5 sm:flex-row sm:items-end sm:justify-between sm:p-8">
        <div className="max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500">
            <Palette className="h-4 w-4" />
            Studio identity
          </div>
          <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-4xl">
            Brand Kit
          </h1>
          <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
            Set your name, watermark, accent, and default style once, then apply them in Studio.
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-200/80 liquid-glass-bar px-4 py-3 dark:border-white/10">
          <div className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
            Current plan
          </div>
          <div className="mt-1 text-sm font-semibold text-zinc-950 dark:text-white">
            {plan === 'business'
              ? 'Business · Shared Brand Kit active'
              : plan === 'pro'
                ? 'Pro · Brand Kit active'
                : 'Free · Pro & Business feature preview'}
          </div>
        </div>
      </header>

      <form onSubmit={(event) => void handleSubmit(event)} className="grid gap-5 lg:grid-cols-12">
        <div className="min-w-0 space-y-5 lg:col-span-7">
          <section className="rounded-3xl border liquid-glass p-5 sm:p-7">
            <div className="mb-5">
              <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
                Brand details
              </h2>
              <p className="mt-1 text-xs leading-5 text-zinc-500">
                Your custom mark appears alongside LogToCard’s permanent attribution.
              </p>
            </div>
            <div className="space-y-4">
              <div>
                <label htmlFor="brand-kit-name" className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Brand name
                </label>
                <input
                  id="brand-kit-name"
                  type="text"
                  maxLength={48}
                  value={brandKit.brandName}
                  onChange={(event) =>
                    setBrandKit((current) => ({ ...current, brandName: event.target.value }))
                  }
                  placeholder="Acme Engineering"
                  className="w-full min-h-11 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:focus:border-white"
                />
              </div>
              <div>
                <label htmlFor="brand-kit-watermark" className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Header watermark or domain
                </label>
                <input
                  id="brand-kit-watermark"
                  type="text"
                  maxLength={48}
                  value={brandKit.watermarkText || customWatermark}
                  onChange={(event) => {
                    const next = event.target.value.replace(/@/g, '');
                    setCustomWatermark(next);
                    setBrandKit((current) => ({
                      ...current,
                      watermarkText: next,
                    }));
                  }}
                  placeholder="notes.yourdomain.com"
                  className="w-full min-h-11 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:focus:border-white"
                />
                <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-500">
                  Write your handle or domain without the @ — cards show it as a plain name next to your seal.
                </p>
              </div>
              <div>
                <div className="mb-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Brand logo badge
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {serverToken && (
                    <>
                      <input
                        ref={logoInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"
                        className="hidden"
                        onChange={(event) => void handleUploadLogo(event)}
                      />
                      <button
                        type="button"
                        disabled={uploadingLogo}
                        onClick={() => logoInputRef.current?.click()}
                        className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
                      >
                        {uploadingLogo ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />}
                        {brandKit.logoUrl ? 'Replace logo' : 'Upload logo'}
                      </button>
                      {brandKit.logoUrl && (
                        <button
                          type="button"
                          onClick={() => setBrandKit((current) => ({ ...current, logoUrl: undefined }))}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-zinc-200 px-3 text-xs text-zinc-600 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:text-white cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      )}
                    </>
                  )}
                  {!serverToken && (
                    <p className="text-xs text-zinc-500">
                      Sign in with a LogToCard or Kontyra server account to upload a logo.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-3xl border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#121215] sm:p-7">
            <div className="mb-5">
              <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
                Style defaults
              </h2>
              <p className="mt-1 text-xs leading-5 text-zinc-500">
                Choose the look Studio will apply when you use this Brand Kit.
              </p>
            </div>
            <div>
              <div className="mb-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Accent color
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {ACCENT_SWATCHES.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Select accent color ${color}`}
                    aria-pressed={brandKit.accentColor.toLowerCase() === color.toLowerCase()}
                    onClick={() => setBrandKit((current) => ({ ...current, accentColor: color }))}
                    className={`h-9 w-9 rounded-xl border transition-transform cursor-pointer ${
                      brandKit.accentColor.toLowerCase() === color.toLowerCase()
                        ? 'scale-110 ring-2 ring-zinc-950 dark:ring-white border-transparent'
                        : 'border-zinc-300 dark:border-zinc-700'
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
                <input
                  type="text"
                  maxLength={7}
                  aria-label="Custom hex color"
                  value={brandKit.accentColor}
                  onChange={(event) =>
                    setBrandKit((current) => ({ ...current, accentColor: event.target.value }))
                  }
                  className="min-h-9 w-24 rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 font-mono text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
              </div>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="brand-kit-theme" className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Default theme
                </label>
                <AppSelect
                  id="brand-kit-theme"
                  menuTitle="Default theme"
                  value={brandKit.defaultTheme}
                  onChange={(event) =>
                    setBrandKit((current) => ({
                      ...current,
                      defaultTheme: event.target.value as CardThemeId,
                    }))
                  }
                  className="w-full min-h-11 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white cursor-pointer"
                >
                  {CARD_THEME_LIST.map((theme) => (
                    <option key={theme.id} value={theme.id}>
                      {theme.name}
                    </option>
                  ))}
                </AppSelect>
              </div>
              <div>
                <label htmlFor="brand-kit-font" className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Default typography
                </label>
                <AppSelect
                  id="brand-kit-font"
                  menuTitle="Default typography"
                  value={brandKit.defaultFont}
                  onChange={(event) =>
                    setBrandKit((current) => ({
                      ...current,
                      defaultFont: event.target.value as CardFontId,
                    }))
                  }
                  className="w-full min-h-11 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white cursor-pointer"
                >
                  {CARD_FONTS.map((font) => (
                    <option key={font.id} value={font.id}>
                      {font.label}
                    </option>
                  ))}
                </AppSelect>
              </div>
            </div>
          </section>

          <section className="rounded-3xl border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#121215] sm:p-7 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
                  Preset Library {teamName ? `· ${teamName}` : ''}
                </h2>
                <p className="mt-1 text-xs leading-5 text-zinc-500">
                  {isTeamContext
                    ? 'Save multiple reusable kits for your whole team and switch in one click.'
                    : 'Save reusable kits locally for quick switching between campaigns.'}
                </p>
              </div>
              <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                {activePresets.length}/12 saved
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-medium text-zinc-500">Quick starters:</span>
              {STARTER_PRESETS.map((starter) => (
                <button
                  key={starter.id}
                  type="button"
                  onClick={() => {
                    setBrandKit((current) => ({ ...current, ...starter.kit }));
                    setPresetNotice(`Loaded "${starter.name}" style — click Save Brand Kit to apply.`);
                  }}
                  className="min-h-8 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-medium text-zinc-800 hover:border-zinc-400 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 cursor-pointer"
                >
                  {starter.name}
                </button>
              ))}
            </div>

            {activePresets.length > 0 && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {activePresets.map((preset) => (
                  <div
                    key={preset.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 dark:border-[#27272A] dark:bg-[#09090B]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setBrandKit(preset.kit);
                        setCustomWatermark(preset.kit.watermarkText || '');
                        setPresetNotice(`Switched to "${preset.name}" — click Save Brand Kit to apply.`);
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                    >
                      <span
                        className="h-4 w-4 shrink-0 rounded border border-black/15"
                        style={{ backgroundColor: preset.kit.accentColor }}
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-semibold text-zinc-950 dark:text-white">
                          {preset.name}
                        </span>
                        <span className="block truncate font-mono text-[10px] text-zinc-500">
                          {preset.kit.defaultTheme} · {preset.kit.defaultFont}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={presetBusy}
                      aria-label={`Delete preset ${preset.name}`}
                      onClick={() => void handleDeletePreset(preset.id)}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-200 hover:text-zinc-950 dark:hover:bg-zinc-800 dark:hover:text-white cursor-pointer disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                maxLength={40}
                value={newPresetName}
                onChange={(e) => setNewPresetName(e.target.value)}
                placeholder="Preset name (e.g. Launch, Changelog, Holiday)"
                className="min-h-10 min-w-0 flex-1 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
              <button
                type="button"
                disabled={presetBusy}
                onClick={() => void handleSavePreset()}
                className="min-h-10 rounded-xl border border-zinc-950 bg-transparent px-4 text-xs font-semibold text-zinc-950 hover:bg-zinc-950 hover:text-white dark:border-white dark:text-white dark:hover:bg-white dark:hover:text-[#09090B] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                Save Current as Preset
              </button>
            </div>
            {presetNotice && (
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                {presetNotice}
              </p>
            )}
          </section>
        </div>

        <aside className="min-w-0 lg:col-span-5">
          <div className="rounded-3xl border border-zinc-200 bg-zinc-50 p-4 dark:border-[#27272A] dark:bg-[#121215] sm:p-6 lg:sticky lg:top-6">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                  Live preview
                </h2>
                <p className="mt-1 text-xs text-zinc-500">
                  {plan === 'business'
                    ? 'Business branding applied'
                    : plan === 'pro'
                      ? 'Pro branding applied'
                      : 'Preview · Pro & Business feature'}
                </p>
              </div>
              <span className="shrink-0 rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-[10px] font-medium text-zinc-500 dark:border-[#27272A] dark:bg-[#09090B]">
                {brandKit.defaultTheme}
              </span>
            </div>
            <CardPreview
              pulseKey={0}
              customWatermark={plan === 'pro' || plan === 'business' ? brandKit.watermarkText || customWatermark : undefined}
              brandName={plan === 'pro' || plan === 'business' ? brandKit.brandName : undefined}
              brandAccentColor={plan === 'pro' || plan === 'business' ? brandKit.accentColor : undefined}
              brandLogoUrl={plan === 'pro' || plan === 'business' ? brandKit.logoUrl : undefined}
              card={{
                quote: 'Ship weekly updates with unmistakable visual clarity.',
                author: stripAttributionAt(userLabel || '') || 'username',
                theme: brandKit.defaultTheme,
                font: brandKit.defaultFont,
                aspectRatio: '1:1',
                showWatermark: true,
              }}
            />
            {plan === 'starter' && (
              <p className="mt-3 text-xs leading-5 text-zinc-500">
                Your settings are saved as a preview. Pro or Business activates your custom branding in exported cards.
              </p>
            )}
          </div>
        </aside>

        <div className="lg:col-span-12">
          {error && (
            <p role="alert" className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-800 dark:text-amber-200">
              {error}
            </p>
          )}
          {saved && (
            <p role="status" className="mb-3 flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <Check className="h-4 w-4" />
              Brand Kit saved.
            </p>
          )}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving || uploadingLogo}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-zinc-950 px-5 text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 disabled:opacity-50 cursor-pointer"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {saving ? 'Saving Brand Kit...' : 'Save Brand Kit'}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
};
