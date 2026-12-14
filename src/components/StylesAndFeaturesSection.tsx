import React from 'react';
import {
  ArrowUpRight,
  Check,
  Chrome,
  Image as ImageIcon,
  Scaling,
  Stamp,
} from 'lucide-react';
import { CARD_THEME_LIST, CardThemeId } from '../types/card';

interface StylesAndFeaturesSectionProps {
  activeTheme: CardThemeId;
  onSelectTheme: (themeId: CardThemeId) => void;
}

export const StylesAndFeaturesSection: React.FC<
  StylesAndFeaturesSectionProps
> = ({ activeTheme, onSelectTheme }) => {
  return (
    <section
      id="styles"
      className="border-b border-zinc-200 dark:border-[#27272A] py-20 lg:py-24"
    >
      <div className="mx-auto max-w-6xl px-6">
        {/* Part 1: Selectable Signature Styles */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div className="max-w-xl">
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2.5">
              Card Styles
            </p>
            <h2
              className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]"
              style={{ textWrap: 'balance' }}
            >
              Four intentional themes, calibrated for legibility.
            </h2>
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-sm">
            Click any style below to load it directly into the live generator above.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-24">
          {CARD_THEME_LIST.map((theme) => {
            const isSelected = activeTheme === theme.id;
            const isLight =
              theme.id === 'warm-paper' || theme.id === 'bold-monochrome';
            const isBoldMono = theme.id === 'bold-monochrome';

            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => onSelectTheme(theme.id)}
                className={`group text-left rounded-2xl border p-4 transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-white ${
                  isSelected
                    ? 'border-zinc-950 bg-zinc-100 dark:border-white dark:bg-[#18181D]'
                    : 'border-zinc-200 bg-white hover:border-zinc-400 dark:border-[#27272A] dark:bg-[#121215] dark:hover:border-zinc-600'
                }`}
              >
                <div
                  className={`relative mb-4 aspect-[4/3] w-full overflow-hidden p-4 flex flex-col justify-between ${
                    isBoldMono
                      ? 'rounded-none border-2 border-zinc-950'
                      : 'rounded-xl border'
                  } ${theme.previewBgClass} ${theme.previewBorderClass}`}
                >
                  <div
                    className={`h-0.5 w-5 ${isBoldMono ? '' : 'rounded-full'}`}
                    style={{ backgroundColor: theme.accentBarColor }}
                  />
                  <p
                    className={`text-sm font-semibold leading-snug tracking-tight ${
                      theme.id === 'warm-paper' ? 'font-serif' : 'font-sans'
                    } ${theme.quoteTextClass}`}
                  >
                    Ship small, learn fast, write it down.
                  </p>
                  <div
                    className={`flex items-center justify-between border-t pt-2 text-[10px] ${theme.dividerClass} ${theme.metaTextClass}`}
                  >
                    <span>@kontyra</span>
                    <span className={isLight ? 'text-zinc-500' : 'text-white/45'}>
                      LogToCard
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA] truncate">
                    {theme.name}
                  </h3>
                  {isSelected ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-zinc-950 dark:text-white shrink-0">
                      <Check className="h-3.5 w-3.5" />
                      Active
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-0.5 text-xs text-zinc-500 group-hover:text-zinc-950 dark:group-hover:text-white shrink-0 transition-colors">
                      Use
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {theme.description}
                </p>
              </button>
            );
          })}
        </div>

        {/* Part 2: Asymmetric Features & Use Cases Bento Grid */}
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2.5">
            Capabilities & Use Cases
          </p>
          <h2
            className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]"
            style={{ textWrap: 'balance' }}
          >
            Engineered for writers, founders, and developers shipping in public.
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Feature 1 (Wide col-span-2): Web-to-Card Clipping */}
          <div className="lg:col-span-2 rounded-2xl border border-zinc-200 bg-zinc-50/70 dark:border-[#27272A] dark:bg-[#121215] p-7 sm:p-8 flex flex-col justify-between gap-8">
            <div className="max-w-lg">
              <div className="mb-4 flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]">
                <Chrome className="h-4 w-4" />
              </div>
              <h3 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                Web-to-Card Clipping
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Highlight any passage in an article, documentation page, or Substack essay. Clip it straight into LogToCard with author attribution automatically preserved.
              </p>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white dark:border-[#27272A] dark:bg-[#09090B] p-4 sm:p-5 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 mb-3 pb-2.5 border-b border-zinc-200 dark:border-[#27272A]">
                <span className="font-mono truncate min-w-0">kontyra.dev/engineering/velocity</span>
                <span className="font-mono text-zinc-700 dark:text-zinc-300 shrink-0">⌘ + Shift + L</span>
              </div>
              <p className="text-xs sm:text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Most teams wait too long to document decisions.{' '}
                <mark className="rounded bg-zinc-950 px-1.5 py-0.5 text-white dark:bg-white dark:text-[#09090B]">
                  A concise public note today compounds faster than a polished postmortem next quarter.
                </mark>{' '}
                Keep the artifact lightweight so publishing stays habitual.
              </p>
            </div>
          </div>

          {/* Feature 2 (col-span-1): Instant Typography Balancing */}
          <div className="lg:col-span-1 rounded-2xl border border-zinc-200 bg-zinc-50/70 dark:border-[#27272A] dark:bg-[#121215] p-7 sm:p-8 flex flex-col justify-between gap-6">
            <div>
              <div className="mb-4 flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]">
                <Scaling className="h-4 w-4" />
              </div>
              <h3 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                Instant Typography Balancing
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Whether your note is 7 words or 240 characters, font size, line height, and padding adapt automatically—zero orphan lines or clipped margins.
              </p>
            </div>

            <div className="space-y-2 border-t border-zinc-200 dark:border-[#27272A] pt-5 font-mono text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              <div className="flex items-center justify-between">
                <span>Short quote (≤ 60 chars)</span>
                <span className="text-zinc-950 dark:text-zinc-200">62 px</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Standard note (≤ 120 chars)</span>
                <span className="text-zinc-950 dark:text-zinc-200">50 px</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Long highlight (≤ 260 chars)</span>
                <span className="text-zinc-950 dark:text-zinc-200">34 px</span>
              </div>
            </div>
          </div>

          {/* Feature 3 (col-span-1): Social-Ready Exports */}
          <div className="lg:col-span-1 rounded-2xl border border-zinc-200 bg-zinc-50/70 dark:border-[#27272A] dark:bg-[#121215] p-7 sm:p-8 flex flex-col justify-between gap-6">
            <div>
              <div className="mb-4 flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]">
                <ImageIcon className="h-4 w-4" />
              </div>
              <h3 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                Social-Ready Exports
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Export crisp, uncompressed PNGs in Square 1:1 for feeds and Wide 16:9 for X link cards, Notion docs, and launch threads.
              </p>
            </div>

            <div className="space-y-2 border-t border-zinc-200 dark:border-[#27272A] pt-5 font-mono text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              <div className="flex items-center justify-between">
                <span>Square 1:1</span>
                <span className="text-zinc-950 dark:text-zinc-200">1200 × 1200 px</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Wide 16:9</span>
                <span className="text-zinc-950 dark:text-zinc-200">1600 × 900 px</span>
              </div>
            </div>
          </div>

          {/* Feature 4 (Wide col-span-2): Watermark Customization */}
          <div className="lg:col-span-2 rounded-2xl border border-zinc-200 bg-zinc-50/70 dark:border-[#27272A] dark:bg-[#121215] p-7 sm:p-8 flex flex-col justify-between gap-8">
            <div className="max-w-lg">
              <div className="mb-4 flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]">
                <Stamp className="h-4 w-4" />
              </div>
              <h3 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                Watermark Customization
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Keep clean LogToCard attribution on Free Starter or replace the footer signature with your own handle, product domain, or studio mark on Pro.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-xl border border-zinc-200 bg-white dark:border-[#27272A] dark:bg-[#09090B] px-4 py-3.5 flex items-center justify-between">
                <span className="text-xs text-zinc-500 dark:text-zinc-400">Free Starter</span>
                <span className="font-mono text-xs text-zinc-700 dark:text-zinc-300">LogToCard · Kontyra</span>
              </div>
              <div className="rounded-xl border border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B] px-4 py-3.5 flex items-center justify-between">
                <span className="text-xs opacity-75">Pro Custom</span>
                <span className="font-mono text-xs font-medium">notes.acme.dev</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
