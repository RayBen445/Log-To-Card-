import React, { useState } from 'react';
import { ArrowRight, Globe, Layers, Lock, Sparkles } from 'lucide-react';
import { CardPreview } from './CardPreview';
import { CardState } from '../types/card';

interface LandingHeroSectionProps {
  isSignedIn: boolean;
  onNavigateStudio: () => void;
  onNavigateDashboard: () => void;
  onNavigateExplore: () => void;
  onNavigateSignUp: () => void;
  onNavigateSignIn: () => void;
}

const SHOWCASE_CARDS: { label: string; card: CardState }[] = [
  {
    label: 'Editorial Note',
    card: {
      quote: 'Running a milestone beats jogging a few steps',
      author: '@kontyra',
      theme: 'midnight-dark',
      font: 'sans',
      aspectRatio: '1:1',
      showWatermark: true,
      mode: 'quote',
    },
  },
  {
    label: 'Release Announcement',
    card: {
      quote: 'LogToCard v2.7 ships folders, 15-step version history, custom photo backdrops, and Team Brand Kits.',
      author: 'Kontyra Engineering',
      theme: 'pro-obsidian-brass',
      font: 'fraunces',
      aspectRatio: '1:1',
      showWatermark: true,
      mode: 'announcement',
      modeMeta: {
        badge: 'RELEASE v2.7',
        ctaText: 'Read Changelog',
      },
    },
  },
  {
    label: 'Archival Print',
    card: {
      quote: 'Good software feels quiet. Great software disappears into your rhythm.',
      author: 'Design Systems Log',
      theme: 'warm-paper',
      font: 'serif',
      aspectRatio: '1:1',
      showWatermark: true,
      mode: 'quote',
    },
  },
];

export const LandingHeroSection: React.FC<LandingHeroSectionProps> = ({
  isSignedIn,
  onNavigateStudio,
  onNavigateDashboard,
  onNavigateExplore,
  onNavigateSignUp,
  onNavigateSignIn,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const currentSample = SHOWCASE_CARDS[activeIndex] || SHOWCASE_CARDS[0];

  return (
    <section
      id="top"
      className="border-b border-zinc-200 dark:border-[#27272A] py-10 sm:py-16 lg:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left: Product Positioning & Primary CTAs */}
          <div className="lg:col-span-6 min-w-0 space-y-6">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-zinc-600 dark:text-zinc-400">
              <Sparkles className="h-3.5 w-3.5 text-zinc-950 dark:text-white shrink-0" />
              <span>LogToCard by Kontyra · Quote &amp; Note Card Studio</span>
            </div>

            <h1
              className="text-3xl sm:text-5xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA] leading-[1.08]"
              style={{ textWrap: 'balance' }}
            >
              Log it. Ship it. Card it.
            </h1>

            <p className="text-sm sm:text-lg leading-relaxed text-zinc-600 dark:text-zinc-400 max-w-xl">
              Turn fleeting thoughts, product changelogs, and web highlights into balanced, publication-grade PNG cards. Designed in monochrome clarity with instant multi-ratio exports and persistent workspace libraries.
            </p>

            {/* Primary Actions */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
              {isSignedIn ? (
                <>
                  <button
                    type="button"
                    onClick={onNavigateStudio}
                    className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-[#09090B] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
                  >
                    Open Card Studio
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onNavigateDashboard}
                    className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white px-5 py-2.5 text-sm font-medium text-zinc-950 transition-colors hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-white dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                  >
                    Go to Dashboard
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onNavigateSignUp}
                    className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-[#09090B] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
                  >
                    Create Free Account
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onNavigateSignIn}
                    className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white px-5 py-2.5 text-sm font-medium text-zinc-950 transition-colors hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-white dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                  >
                    Sign in to Studio
                  </button>
                  <button
                    type="button"
                    onClick={onNavigateExplore}
                    className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-zinc-600 transition-colors hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer whitespace-nowrap"
                  >
                    <Globe className="h-4 w-4" />
                    Explore
                  </button>
                </>
              )}
            </div>

            {/* Key Product Metrics Row */}
            <div className="pt-4 grid grid-cols-3 gap-4 border-t border-zinc-200 dark:border-[#27272A]">
              <div>
                <div className="text-lg sm:text-xl font-bold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                  16+
                </div>
                <div className="text-[11px] sm:text-xs text-zinc-500">
                  Studio themes inside
                </div>
              </div>
              <div>
                <div className="text-lg sm:text-xl font-bold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                  5 Ratios
                </div>
                <div className="text-[11px] sm:text-xs text-zinc-500">
                  1:1, 16:9, 4:5, 9:16 &amp; custom
                </div>
              </div>
              <div>
                <div className="text-lg sm:text-xl font-bold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                  Up to 4×
                </div>
                <div className="text-[11px] sm:text-xs text-zinc-500">
                  Lossless PNG export
                </div>
              </div>
            </div>
          </div>

          {/* Right: Editorial Specimen Showcase */}
          <div className="lg:col-span-6 min-w-0 space-y-3">
            <div className="rounded-2xl border border-zinc-200 bg-zinc-50/70 p-3.5 sm:p-6 dark:border-[#27272A] dark:bg-[#121215]">
              <div className="mb-3.5 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-500 shrink-0">
                  <Layers className="h-3.5 w-3.5 shrink-0" />
                  <span>Specimen Preview</span>
                </div>
                <div className="grid w-full grid-cols-3 gap-1 rounded-lg border border-zinc-200 bg-white p-1 sm:inline-flex sm:w-auto sm:p-0.5 dark:border-[#27272A] dark:bg-[#09090B]">
                  {SHOWCASE_CARDS.map((item, idx) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      className={`flex min-h-[36px] sm:min-h-[28px] items-center justify-center rounded-md px-2 py-1 text-center text-[11px] font-medium leading-tight transition-colors cursor-pointer sm:whitespace-nowrap sm:px-2.5 ${
                        activeIndex === idx
                          ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                          : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <CardPreview card={currentSample.card} pulseKey={activeIndex} />

              {!isSignedIn && (
                <div className="mt-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-xs text-zinc-500">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    <span>Sign in to unlock the interactive Card Studio editor</span>
                  </span>
                  <button
                    type="button"
                    onClick={onNavigateSignUp}
                    className="self-start sm:self-auto font-medium text-zinc-950 underline underline-offset-4 hover:opacity-80 dark:text-white cursor-pointer whitespace-nowrap"
                  >
                    Get free workspace →
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

interface LandingCtaBannerProps {
  isSignedIn: boolean;
  onNavigateStudio: () => void;
  onNavigateSignUp: () => void;
  onNavigateSignIn: () => void;
}

export const LandingCtaBanner: React.FC<LandingCtaBannerProps> = ({
  isSignedIn,
  onNavigateStudio,
  onNavigateSignUp,
  onNavigateSignIn,
}) => {
  return (
    <section className="border-b border-zinc-200 dark:border-[#27272A] py-12 sm:py-20">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 text-center">
        <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">
          Ready to ship
        </p>
        <h2
          className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]"
          style={{ textWrap: 'balance' }}
        >
          {isSignedIn
            ? 'Your workspace is ready in the Studio.'
            : 'Create your account and start designing cards in seconds.'}
        </h2>
        <p className="mt-3 text-sm sm:text-base text-zinc-600 dark:text-zinc-400 max-w-xl mx-auto">
          {isSignedIn
            ? 'Jump back into the Card Studio to create cards, switch collections, or manage folders.'
            : 'Free Starter includes 30 starter credits, 12 themes, 5 aspect ratios, PNG & ZIP exports, and 30-day cloud retention—no credit card required.'}
        </p>

        <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
          {isSignedIn ? (
            <button
              type="button"
              onClick={onNavigateStudio}
              className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#09090B] px-6 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
            >
              Open Card Studio
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onNavigateSignUp}
                className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#09090B] px-6 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
              >
                Create Your Account
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onNavigateSignIn}
                className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white px-6 py-2.5 text-sm font-medium text-zinc-950 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-white dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
              >
                Sign in
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
};
