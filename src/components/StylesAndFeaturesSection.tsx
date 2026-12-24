import React from 'react';
import {
  Chrome,
  FolderKanban,
  Image as ImageIcon,
  Scaling,
  Stamp,
  Users,
} from 'lucide-react';
import { RevealSection, StaggerContainer, StaggerItem } from './MotionPrimitives';

export const StylesAndFeaturesSection: React.FC = () => {
  return (
    <section
      id="benefits"
      className="border-b border-zinc-200 dark:border-[#27272A] py-12 sm:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <RevealSection className="max-w-2xl mb-7 sm:mb-12">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">
            Key Benefits
          </p>
          <h2
            className="font-display text-xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]"
            style={{ textWrap: 'balance' }}
          >
            Engineered for writers, founders, and teams shipping in public.
          </h2>
        </RevealSection>

        <StaggerContainer className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 sm:gap-5">
          {/* Benefit 1 (Wide col-span-2): Web-to-Card Clipping */}
          <StaggerItem className="motion-interactive-card lg:col-span-2 rounded-2xl border liquid-glass hover:border-zinc-300 dark:hover:border-white/20 p-5 sm:p-7 lg:p-8 flex flex-col justify-between gap-5 sm:gap-8">
            <div className="max-w-lg">
              <div className="mb-3.5 sm:mb-4 flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200/80 liquid-glass-bar text-zinc-950 dark:border-white/10 dark:text-[#FAFAFA]">
                <Chrome className="h-4 w-4" />
              </div>
              <h3 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                Web-to-Card Clipping &amp; Creation Modes
              </h3>
              <p className="mt-2 text-xs sm:text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Highlight any passage in an article or write directly inside Quote, Greeting Card, Release Announcement, or Quote of the Day modes with automatic attribution.
              </p>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white dark:border-[#27272A] dark:bg-[#09090B] p-3.5 sm:p-5 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 mb-2.5 sm:mb-3 pb-2 border-b border-zinc-200 dark:border-[#27272A]">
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
          </StaggerItem>

          {/* Benefit 2 (col-span-1): Instant Typography Balancing */}
          <StaggerItem className="motion-interactive-card lg:col-span-1 rounded-2xl border liquid-glass hover:border-zinc-300 dark:hover:border-white/20 p-5 sm:p-7 lg:p-8 flex flex-col justify-between gap-5 sm:gap-6">
            <div>
              <div className="mb-3.5 sm:mb-4 flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200/80 liquid-glass-bar text-zinc-950 dark:border-white/10 dark:text-[#FAFAFA]">
                <Scaling className="h-4 w-4" />
              </div>
              <h3 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                Instant Typography Balancing
              </h3>
              <p className="mt-2 text-xs sm:text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Whether your note is 7 words or 240 characters, font size, line height, and padding adapt automatically—zero orphan lines or clipped margins.
              </p>
            </div>

            <div className="space-y-2 border-t border-zinc-200 dark:border-[#27272A] pt-4 sm:pt-5 font-mono text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate">Short quote (≤ 60 chars)</span>
                <span className="text-zinc-950 dark:text-zinc-200 shrink-0">62 px</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate">Standard note (≤ 120 chars)</span>
                <span className="text-zinc-950 dark:text-zinc-200 shrink-0">50 px</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate">Long highlight (≤ 260 chars)</span>
                <span className="text-zinc-950 dark:text-zinc-200 shrink-0">34 px</span>
              </div>
            </div>
          </StaggerItem>

          {/* Benefit 3 (col-span-1): Multi-Format Exports & Website Embeds */}
          <StaggerItem className="motion-interactive-card lg:col-span-1 rounded-2xl border liquid-glass hover:border-zinc-300 dark:hover:border-white/20 p-5 sm:p-7 lg:p-8 flex flex-col justify-between gap-5 sm:gap-6">
            <div>
              <div className="mb-3.5 sm:mb-4 flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200/80 liquid-glass-bar text-zinc-950 dark:border-white/10 dark:text-[#FAFAFA]">
                <ImageIcon className="h-4 w-4" />
              </div>
              <h3 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                4× Multi-Format Exports &amp; Live Embeds
              </h3>
              <p className="mt-2 text-xs sm:text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Export crisp PNG, JPG, or WebP in 1:1, 16:9, 4:5, 9:16, or custom sizes—plus batch ZIP downloads and card-only iframe embeds for any site.
              </p>
            </div>

            <div className="space-y-2 border-t border-zinc-200 dark:border-[#27272A] pt-4 sm:pt-5 font-mono text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span>Square 1:1 / Portrait 4:5</span>
                <span className="text-zinc-950 dark:text-zinc-200">Up to 4800 × 6000</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>Card &amp; Scratch Embeds</span>
                <span className="text-zinc-950 dark:text-zinc-200">/embed/*</span>
              </div>
            </div>
          </StaggerItem>

          {/* Benefit 4 (Wide col-span-2): Brand Kits & Permanent Attribution */}
          <StaggerItem className="motion-interactive-card lg:col-span-2 rounded-2xl border liquid-glass hover:border-zinc-300 dark:hover:border-white/20 p-5 sm:p-7 lg:p-8 flex flex-col justify-between gap-5 sm:gap-8">
            <div className="max-w-lg">
              <div className="mb-3.5 sm:mb-4 flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200/80 liquid-glass-bar text-zinc-950 dark:border-white/10 dark:text-[#FAFAFA]">
                <Stamp className="h-4 w-4" />
              </div>
              <h3 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                Brand Kits, Image &amp; Shape Layers &amp; Attribution
              </h3>
              <p className="mt-2 text-xs sm:text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Upload custom backdrops, shapes, and SVG brand logos to R2. Every card carries the permanent LogToCard · Kontyra footer while Pro unlocks custom header watermarks and uploaded fonts.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-4">
              <div className="rounded-xl border border-zinc-200 bg-white dark:border-[#27272A] dark:bg-[#09090B] px-3.5 sm:px-4 py-3 sm:py-3.5 flex items-center justify-between gap-2">
                <span className="text-xs text-zinc-500 dark:text-zinc-400 shrink-0">Free Starter</span>
                <span className="font-mono text-xs text-zinc-700 dark:text-zinc-300 truncate">LogToCard · Kontyra</span>
              </div>
              <div className="rounded-xl border border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B] px-3.5 sm:px-4 py-3 sm:py-3.5 flex items-center justify-between gap-2">
                <span className="text-xs opacity-75 shrink-0">Pro Brand Kit</span>
                <span className="font-mono text-xs font-medium truncate">notes.acme.dev</span>
              </div>
            </div>
          </StaggerItem>

          {/* Benefit 5: Interactive Scratch Cards, Code Drops & History */}
          <StaggerItem className="motion-interactive-card lg:col-span-2 rounded-2xl border liquid-glass hover:border-zinc-300 dark:hover:border-white/20 p-5 sm:p-7 lg:p-8 flex flex-col justify-between gap-4">
            <div className="max-w-lg">
              <div className="mb-3.5 sm:mb-4 flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200/80 liquid-glass-bar text-zinc-950 dark:border-white/10 dark:text-[#FAFAFA]">
                <FolderKanban className="h-4 w-4" />
              </div>
              <h3 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                Interactive Scratch Cards, Code Drops &amp; Version History
              </h3>
              <p className="mt-2 text-xs sm:text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Hide prizes, messages, or credit redeem codes beneath brushed foil layers with 1-click post-reveal claiming. Keep standard cards organized in folders with 15-step revision restore.
              </p>
            </div>
          </StaggerItem>

          {/* Benefit 6: Official Teams, Close Friends & Remixing */}
          <StaggerItem className="motion-interactive-card lg:col-span-1 rounded-2xl border liquid-glass hover:border-zinc-300 dark:hover:border-white/20 p-5 sm:p-7 lg:p-8 flex flex-col justify-between gap-4">
            <div>
              <div className="mb-3.5 sm:mb-4 flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200/80 liquid-glass-bar text-zinc-950 dark:border-white/10 dark:text-[#FAFAFA]">
                <Users className="h-4 w-4" />
              </div>
              <h3 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                Verified Teams, Affiliation &amp; Remixing
              </h3>
              <p className="mt-2 text-xs sm:text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Run public or private team pages with verified seals, affiliate creator cards with your team badge, share with Close Friends circles, and publish remixable templates.
              </p>
            </div>
          </StaggerItem>
        </StaggerContainer>
      </div>
    </section>
  );
};
