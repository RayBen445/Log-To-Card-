import React, { useEffect, useRef, useState } from 'react';
import { Check, Image as ImageIcon, Loader2, Palette, Trash2 } from 'lucide-react';
import { CardPreview } from '../components/CardPreview';
import { PlanTier } from '../components/PricingSection';
import { apiUploadCardAsset } from '../services/cardRepository';
import {
  BrandKitConfig,
  CARD_FONTS,
  CARD_THEME_LIST,
  CardFontId,
  CardThemeId,
  DEFAULT_BRAND_KIT,
} from '../types/card';

interface BrandKitPageProps {
  isSignedIn: boolean;
  serverToken: string | null;
  plan: PlanTier;
  customWatermark: string;
  brandKit: BrandKitConfig;
  userLabel: string | null;
  onNavigateSignIn: () => void;
  onSave: (input: {
    customWatermark: string;
    brandKit: BrandKitConfig;
  }) => Promise<void>;
}

const ACCENT_SWATCHES = ['#D4AF37', '#FAFAFA', '#6EE7B7', '#FB923C', '#7DD3FC', '#F43F5E'];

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
      const image = new Image();
      image.onload = () => {
        const scale = Math.min(1, 512 / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext('2d');
        if (!context) {
          reject(new Error('Canvas unavailable.'));
          return;
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png'));
      };
      image.onerror = () => reject(new Error('Could not decode logo image.'));
      image.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

export const BrandKitPage: React.FC<BrandKitPageProps> = ({
  isSignedIn,
  serverToken,
  plan,
  customWatermark: initialWatermark,
  brandKit: initialBrandKit,
  userLabel,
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

  useEffect(() => {
    setBrandKit(initialBrandKit || DEFAULT_BRAND_KIT);
    setCustomWatermark(initialWatermark);
  }, [initialBrandKit, initialWatermark]);

  const handleUploadLogo = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !serverToken) return;
    setUploadingLogo(true);
    setError(null);
    try {
      const uploaded = await apiUploadCardAsset(serverToken, await readLogoDataUrl(file));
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
    const watermark = (brandKit.watermarkText || customWatermark).trim();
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
      <header className="mb-7 flex flex-col gap-5 rounded-3xl border border-zinc-200 bg-zinc-50 p-5 dark:border-[#27272A] dark:bg-[#121215] sm:flex-row sm:items-end sm:justify-between sm:p-8">
        <div className="max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500">
            <Palette className="h-4 w-4" />
            Studio identity
          </div>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-4xl">
            Brand Kit
          </h1>
          <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
            Set your name, watermark, accent, and default style once, then apply them in Studio.
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-white px-4 py-3 dark:border-[#27272A] dark:bg-[#09090B]">
          <div className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
            Current plan
          </div>
          <div className="mt-1 text-sm font-semibold text-zinc-950 dark:text-white">
            {plan === 'pro' ? 'Pro · Brand Kit active' : 'Starter · Pro feature preview'}
          </div>
        </div>
      </header>

      <form onSubmit={(event) => void handleSubmit(event)} className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          <section className="rounded-3xl border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#121215] sm:p-7">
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
                    setCustomWatermark(event.target.value);
                    setBrandKit((current) => ({
                      ...current,
                      watermarkText: event.target.value,
                    }));
                  }}
                  placeholder="notes.yourdomain.com"
                  className="w-full min-h-11 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:focus:border-white"
                />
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
                <select
                  id="brand-kit-theme"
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
                </select>
              </div>
              <div>
                <label htmlFor="brand-kit-font" className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Default typography
                </label>
                <select
                  id="brand-kit-font"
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
                </select>
              </div>
            </div>
          </section>
        </div>

        <aside className="lg:col-span-5">
          <div className="rounded-3xl border border-zinc-200 bg-zinc-50 p-4 dark:border-[#27272A] dark:bg-[#121215] sm:p-6 lg:sticky lg:top-6">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                  Live preview
                </h2>
                <p className="mt-1 text-xs text-zinc-500">
                  {plan === 'pro' ? 'Pro branding applied' : 'Preview · Pro feature'}
                </p>
              </div>
              <span className="rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-[10px] font-medium text-zinc-500 dark:border-[#27272A] dark:bg-[#09090B]">
                {brandKit.defaultTheme}
              </span>
            </div>
            <CardPreview
              pulseKey={0}
              customWatermark={plan === 'pro' ? brandKit.watermarkText || customWatermark : undefined}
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
            {plan !== 'pro' && (
              <p className="mt-3 text-xs leading-5 text-zinc-500">
                Your settings are saved as a preview. Pro activates your custom branding in exported cards.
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
