import React, { useState } from 'react';
import {
  Check,
  Download,
  Eye,
  EyeOff,
  LockKeyhole,
  RefreshCw,
  RotateCcw,
  UploadCloud,
} from 'lucide-react';
import {
  CARD_FONTS,
  CARD_THEME_LIST,
  CardAspectRatio,
  CardFontId,
  CardState,
  CardThemeId,
} from '../types/card';
import { exportCardToPng } from '../utils/exportCardPng';
import { CardPreview } from './CardPreview';

interface HeroPlaygroundProps {
  accessReady: boolean;
  card: CardState;
  onChange: (next: Partial<CardState>) => void;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  userLabel: string | null;
  customWatermark?: string;
  onNavigateSignIn: () => void;
  onSaveCard: () => Promise<void>;
}

const SAMPLE_THOUGHTS = [
  'Running a milestone beats jogging a few steps',
  'Good software feels quiet. Great software disappears into your rhythm.',
  'Write for the builder reading your changelog six months from today.',
];

export const HeroPlayground: React.FC<HeroPlaygroundProps> = ({
  accessReady,
  card,
  onChange,
  inputRef,
  userLabel,
  customWatermark,
  onNavigateSignIn,
  onSaveCard,
}) => {
  const [pulseKey, setPulseKey] = useState(0);
  const [justCarded, setJustCarded] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportSuccess, setExportSuccess] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleCardIt = () => {
    setPulseKey((k) => k + 1);
    setJustCarded(true);
    setTimeout(() => setJustCarded(false), 1200);
  };

  const handleExportPng = async () => {
    setIsExporting(true);
    setActionError(null);
    try {
      await exportCardToPng(card, customWatermark);
      setExportSuccess(true);
      setTimeout(() => setExportSuccess(false), 2000);
    } catch {
      setActionError('Unable to export PNG in this browser.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleSave = async () => {
    if (!userLabel) {
      onNavigateSignIn();
      return;
    }
    setIsSaving(true);
    setActionError(null);
    try {
      await onSaveCard();
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2200);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Could not save card and PNG.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleCyclePreset = () => {
    const currentIndex = SAMPLE_THOUGHTS.indexOf(card.quote.trim());
    const nextQuote = SAMPLE_THOUGHTS[(currentIndex + 1) % SAMPLE_THOUGHTS.length];
    onChange({ quote: nextQuote });
    setPulseKey((k) => k + 1);
  };

  const handleReset = () => {
    onChange({
      quote: SAMPLE_THOUGHTS[0],
      author: '@alexrivera',
      theme: 'midnight-dark',
      font: 'sans',
      aspectRatio: '1:1',
      showWatermark: true,
      visibility: 'private',
    });
    setPulseKey((k) => k + 1);
  };

  const fontPreviewClass = (fontId: CardFontId) =>
    fontId === 'serif' || fontId === 'book'
      ? 'font-serif'
      : fontId === 'mono'
        ? 'font-mono'
        : 'font-sans';

  if (!accessReady) {
    return (
      <section
        id="top"
        className="flex min-h-[55vh] items-center justify-center border-b border-zinc-200 px-4 py-16 dark:border-[#27272A]"
      >
        <p role="status" aria-live="polite" className="text-sm text-zinc-500 dark:text-zinc-400">
          Checking your sign-in status…
        </p>
      </section>
    );
  }

  if (!userLabel) {
    return (
      <section
        id="top"
        className="flex min-h-[55vh] items-center justify-center border-b border-zinc-200 px-4 py-12 dark:border-[#27272A] sm:py-16"
      >
        <div className="w-full max-w-2xl rounded-2xl border border-zinc-200 bg-white p-6 text-center shadow-sm dark:border-[#27272A] dark:bg-[#121215] sm:p-10">
          <div
            aria-hidden="true"
            className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200"
          >
            <LockKeyhole className="h-5 w-5" />
          </div>
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-zinc-500 dark:text-zinc-400">
            Card Studio
          </p>
          <h1
            id="card-studio-access-title"
            className="mt-2 text-balance text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA] sm:text-3xl"
          >
            Sign in to create and export cards.
          </h1>
          <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            The editor, PNG downloads, and saved cards are available to signed-in users. Explore and product guides remain public.
          </p>
          <button
            type="button"
            onClick={onNavigateSignIn}
            className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-zinc-950 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500 focus-visible:ring-offset-2 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:focus-visible:ring-offset-[#121215]"
          >
            Sign in to continue
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      id="top"
      className="border-b border-zinc-200 dark:border-[#27272A] pt-5 pb-10 sm:pt-12 sm:pb-16 lg:pb-20"
    >
      <div className="mx-auto max-w-6xl px-3.5 sm:px-6">
        {/* Editorial Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 sm:gap-4 mb-5 sm:mb-8">
          <div className="max-w-2xl">
            <p className="text-[11px] sm:text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Card Studio <span aria-hidden="true" className="mx-1.5 text-zinc-300 dark:text-zinc-700">·</span> Kontyra
            </p>
            <h1
              className="mt-1.5 sm:mt-2 font-sans font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]"
              style={{
                fontSize: 'clamp(1.65rem, 3.6vw, 3rem)',
                lineHeight: 1.08,
                textWrap: 'balance',
              }}
            >
              Log it. Ship it. Card it.
            </h1>
            <p className="mt-2 text-xs sm:text-base leading-relaxed text-zinc-600 dark:text-zinc-400 max-w-xl">
              Turn raw notes, quotes, and release lines into crisp, publish-ready image cards.
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400 shrink-0">
            <button
              type="button"
              onClick={handleCyclePreset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 sm:border-0 sm:bg-transparent sm:p-0 font-medium text-zinc-700 hover:text-zinc-950 dark:border-[#27272A] dark:bg-[#121215] sm:dark:bg-transparent dark:text-zinc-300 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Try sample
            </button>
            <span aria-hidden="true" className="hidden sm:inline text-zinc-300 dark:text-zinc-700">·</span>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 sm:border-0 sm:bg-transparent sm:p-0 hover:text-zinc-950 dark:border-[#27272A] dark:bg-[#121215] sm:dark:bg-transparent dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* Studio Workspace Surface */}
        <div className="overflow-hidden rounded-2xl border border-zinc-200 dark:border-[#27272A] bg-white dark:bg-[#121215]">
          <div className="grid grid-cols-1 lg:grid-cols-12 lg:items-stretch divide-y lg:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-[#27272A]">
            {/* Primary Artboard Stage (Left 7 Columns on Desktop, Top on Mobile) */}
            <div className="lg:col-span-7 min-w-0 flex flex-col justify-between bg-zinc-50 dark:bg-[#0B0B0E]">
              {/* Single-Line Canvas Bar */}
              <div className="flex items-center justify-between gap-2 border-b border-zinc-200 dark:border-[#27272A] bg-white/85 dark:bg-[#121215]/75 px-3.5 sm:px-6 py-2.5 sm:py-3">
                <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400 min-w-0 truncate">
                  <span className="hidden sm:inline font-medium text-zinc-900 dark:text-zinc-200">
                    Canvas
                  </span>
                  <span aria-hidden="true" className="hidden sm:inline text-zinc-300 dark:text-zinc-700">
                    ·
                  </span>
                  <span className="font-mono tabular-nums truncate">
                    {card.aspectRatio === '16:9' ? '1600 × 900' : '1200 × 1200'} px
                    <span className="hidden sm:inline"> PNG</span>
                  </span>
                </div>

                <div
                  role="group"
                  aria-label="Aspect ratio"
                  className="inline-flex shrink-0 rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]"
                >
                  {(['1:1', '16:9'] as CardAspectRatio[]).map((ratio) => {
                    const active = card.aspectRatio === ratio;
                    return (
                      <button
                        key={ratio}
                        type="button"
                        onClick={() => onChange({ aspectRatio: ratio })}
                        className={`rounded-md px-2.5 py-1.5 sm:py-1 text-[11px] sm:text-xs font-medium tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                            : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300'
                        }`}
                      >
                        {ratio === '1:1' ? (
                          <>
                            1:1<span className="hidden sm:inline"> Square</span>
                          </>
                        ) : (
                          <>
                            16:9<span className="hidden sm:inline"> Wide</span>
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Artboard Dot Grid Stage */}
              <div className="relative flex-1 flex items-center justify-center p-4 sm:p-10 lg:p-12 lg:min-h-[460px]">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-45 dark:opacity-30"
                  style={{
                    backgroundImage: 'radial-gradient(currentColor 1px, transparent 1px)',
                    backgroundSize: '18px 18px',
                    color: 'rgba(113, 113, 122, 0.28)',
                  }}
                />
                <div className="relative w-full min-w-0">
                  <CardPreview
                    card={card}
                    pulseKey={pulseKey}
                    customWatermark={customWatermark}
                  />
                </div>
              </div>

              {/* Stage Export & Save Action Bar */}
              <div className="border-t border-zinc-200 dark:border-[#27272A] bg-white/85 dark:bg-[#121215]/75 px-3.5 sm:px-6 py-3 sm:py-3.5">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleExportPng}
                      disabled={isExporting}
                      className="inline-flex flex-1 sm:flex-initial min-h-[42px] sm:min-h-[38px] items-center justify-center gap-2 rounded-lg bg-[#09090B] px-4 py-2 text-xs sm:text-sm font-semibold text-white transition-all duration-150 hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 active:scale-[0.98] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                    >
                      {exportSuccess ? (
                        <>
                          <Check className="h-4 w-4" />
                          PNG Downloaded
                        </>
                      ) : (
                        <>
                          <Download className="h-4 w-4" />
                          {isExporting ? 'Rendering...' : 'Export PNG'}
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleCardIt}
                      className="inline-flex min-h-[42px] sm:min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs sm:text-sm font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                    >
                      {justCarded ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Reframed
                        </>
                      ) : (
                        'Reframe'
                      )}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleSave()}
                    disabled={isSaving}
                    className="inline-flex min-h-[42px] sm:min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:border-zinc-600 dark:hover:text-white disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    {saveSuccess ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Saved to Dashboard
                      </>
                    ) : (
                      <>
                        <UploadCloud className="h-3.5 w-3.5" />
                        {isSaving
                          ? 'Saving PNG...'
                          : userLabel
                            ? 'Save to Account'
                            : 'Sign in to Save'}
                      </>
                    )}
                  </button>
                </div>

                {actionError && (
                  <p role="alert" className="mt-2 text-xs text-zinc-700 dark:text-zinc-300">
                    {actionError}
                  </p>
                )}
              </div>
            </div>

            {/* Right Inspector Column (5 Columns) — Mobile Touch Friendly */}
            <div className="lg:col-span-5 min-w-0 flex flex-col divide-y divide-zinc-200 dark:divide-[#27272A] bg-white dark:bg-[#121215]">
              {/* 1. Content Section */}
              <div className="p-4 sm:p-6 space-y-3.5 sm:space-y-4">
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="card-quote-input"
                      className="text-xs font-semibold text-zinc-950 dark:text-[#FAFAFA]"
                    >
                      Text
                    </label>
                    <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                      {card.quote.length}/260
                    </span>
                  </div>
                  <textarea
                    ref={inputRef}
                    id="card-quote-input"
                    rows={3}
                    maxLength={260}
                    value={card.quote}
                    onChange={(e) => onChange({ quote: e.target.value })}
                    placeholder="Type a raw thought, quote, or highlight..."
                    className="w-full resize-none rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-2.5 sm:py-3 text-sm leading-relaxed text-zinc-950 placeholder:text-zinc-400 transition-colors focus:border-zinc-900 focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-white dark:focus:bg-[#121215]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="card-author-input"
                    className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                  >
                    Author or handle
                  </label>
                  <input
                    id="card-author-input"
                    type="text"
                    maxLength={48}
                    value={card.author}
                    onChange={(e) => onChange({ author: e.target.value })}
                    placeholder="@alexrivera"
                    className="w-full min-h-[42px] rounded-lg border border-zinc-200 bg-zinc-50/70 px-3.5 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 transition-colors focus:border-zinc-900 focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-white dark:focus:bg-[#121215]"
                  />
                </div>
              </div>

              {/* 2. Surface Theme Section */}
              <div className="p-4 sm:p-6">
                <div className="mb-2.5 sm:mb-3 flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                    Surface Theme
                  </span>
                  <span className="text-[11px] text-zinc-400">8 presets</span>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
                  {CARD_THEME_LIST.map((theme) => {
                    const active = card.theme === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => onChange({ theme: theme.id as CardThemeId })}
                        className={`group flex items-center gap-2.5 min-w-0 min-h-[46px] rounded-xl border p-2.5 text-left transition-all duration-150 cursor-pointer ${
                          active
                            ? 'border-zinc-950 bg-zinc-50 ring-1 ring-zinc-950 dark:border-white dark:bg-[#18181D] dark:ring-white'
                            : 'border-zinc-200 bg-white hover:border-zinc-300 dark:border-[#27272A] dark:bg-[#09090B] dark:hover:border-zinc-600'
                        }`}
                      >
                        <span
                          className={`relative h-7 w-7 shrink-0 rounded-md flex items-center justify-center ${theme.swatchClass}`}
                        >
                          <span
                            className="h-0.5 w-3 rounded-full"
                            style={{ backgroundColor: theme.accentBarColor }}
                          />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-medium text-zinc-950 dark:text-[#FAFAFA]">
                            {theme.shortName}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Visibility Section */}
              <fieldset className="p-4 sm:p-6">
                <legend className="text-xs font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                  Visibility
                </legend>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {([
                    { value: 'private', label: 'Private', Icon: EyeOff },
                    { value: 'public', label: 'Public', Icon: Eye },
                  ] as const).map(({ value, label, Icon }) => {
                    const active = (card.visibility || 'private') === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChange({ visibility: value })}
                        className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-white ${
                          active
                            ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                            : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-400 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:border-zinc-600'
                        }`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                        {label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  {(card.visibility || 'private') === 'public'
                    ? 'Public cards appear in Explore for anyone to view.'
                    : 'Private cards stay out of Explore and remain in your dashboard.'}{' '}
                  Save the card to keep this setting; unsaved changes reset on refresh.
                </p>
              </fieldset>

              {/* 3. Typography & Attribution Section */}
              <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 flex-1 flex flex-col justify-between">
                <div>
                  <span className="mb-2.5 block text-xs font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                    Typography
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {CARD_FONTS.map((font) => {
                      const active = card.font === font.id;
                      return (
                        <button
                          key={font.id}
                          type="button"
                          onClick={() => onChange({ font: font.id as CardFontId })}
                          className={`flex flex-1 min-w-[96px] min-h-[54px] flex-col items-center justify-center rounded-xl border py-2.5 px-2 transition-colors cursor-pointer ${
                            active
                              ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                              : 'border-zinc-200 bg-zinc-50/70 text-zinc-700 hover:border-zinc-300 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:border-zinc-600'
                          }`}
                        >
                          <span
                            className={`text-base font-semibold leading-none ${fontPreviewClass(font.id)}`}
                            style={font.id === 'condensed' || font.id === 'book' ? { fontFamily: font.cssFamily } : undefined}
                          >
                            Aa
                          </span>
                          <span className="mt-1.5 text-[11px] font-medium truncate">
                            {font.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-4 border-t border-zinc-200 dark:border-[#27272A]">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-zinc-900 dark:text-[#FAFAFA]">
                      Attribution mark
                    </div>
                    <div className="truncate font-mono text-[11px] text-zinc-400">
                      {customWatermark?.trim() || 'LogToCard · Kontyra'}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={card.showWatermark}
                    onClick={() => onChange({ showWatermark: !card.showWatermark })}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-white ${
                      card.showWatermark
                        ? 'border-zinc-950 bg-zinc-950 dark:border-white dark:bg-white'
                        : 'border-zinc-300 bg-zinc-200 dark:border-[#27272A] dark:bg-zinc-800'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full transition-transform duration-150 ${
                        card.showWatermark
                          ? 'translate-x-5 bg-white dark:bg-[#09090B]'
                          : 'translate-x-1 bg-white dark:bg-zinc-400'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
