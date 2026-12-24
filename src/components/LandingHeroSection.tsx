import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, ChevronLeft, ChevronRight, Globe, Layers, Lock, Pause, Play, Ticket } from 'lucide-react';
import { CardPreview } from './CardPreview';
import { MOTION_EASE, RevealSection } from './MotionPrimitives';
import { CardState } from '../types/card';

interface LandingHeroSectionProps {
  isSignedIn: boolean;
  onNavigateStudio: () => void;
  onNavigateDashboard: () => void;
  onNavigateExplore: () => void;
  onNavigateScratch: () => void;
  onNavigateSignUp: () => void;
  onNavigateSignIn: () => void;
}

const SHOWCASE_CARDS: { id: string; shortLabel: string; label: string; card: CardState }[] = [
  {
    id: 'editorial-note',
    shortLabel: 'Editorial',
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
    id: 'release-announcement',
    shortLabel: 'Release',
    label: 'Release Announcement',
    card: {
      quote: 'LogToCard v2.13 brings public scratch cards to Explore, clean website iframe embeds, and collapsible studio tools.',
      author: 'Kontyra Teams',
      theme: 'pro-obsidian-brass',
      font: 'fraunces',
      aspectRatio: '1:1',
      showWatermark: true,
      mode: 'announcement',
      modeMeta: {
        badge: 'RELEASE v2.13',
        ctaText: 'Read Changelog',
        ctaUrl: '/changelog/v2.13',
      },
    },
  },
  {
    id: 'archival-print',
    shortLabel: 'Archival',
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
  {
    id: 'developer-log',
    shortLabel: 'Dev Log',
    label: 'Developer Log',
    card: {
      quote: 'Zero-latency Canvas PNG pipeline with subpixel font metrics and multi-ratio exports.',
      author: 'changelog/logtocard-core',
      theme: 'bold-monochrome',
      font: 'mono',
      aspectRatio: '1:1',
      showWatermark: true,
      mode: 'quote',
    },
  },
  {
    id: 'glass-axiom',
    shortLabel: 'Glass',
    label: 'Glass Axiom',
    card: {
      quote: 'Every extra click between an idea and sharing it cuts publishing momentum in half.',
      author: '@darius_k · Product Notes',
      theme: 'glass-gradient',
      font: 'bricolage',
      aspectRatio: '1:1',
      showWatermark: true,
      mode: 'quote',
    },
  },
  {
    id: 'kontyra-christmas',
    shortLabel: 'Christmas',
    label: 'Kontyra Christmas',
    card: {
      quote: 'Wishing you warmth, joy, and bright moments this Christmas Eve and Christmas Day.',
      author: 'Kontyra Holiday Edition',
      theme: 'festive-crimson',
      font: 'fraunces',
      aspectRatio: '1:1',
      showWatermark: true,
      mode: 'greeting',
      modeMeta: {
        occasion: 'Merry Christmas',
        recipient: 'Friends & Builders',
        sender: 'With joy · Kontyra',
      },
      layout: {
        textAlign: 'center',
        verticalAlign: 'center',
        paddingScale: 'balanced',
        accentStyle: 'frame',
        patternOverlay: 'sparkles',
        fontScale: 1,
        backdropStrength: 70,
      },
    },
  },
  {
    id: 'kontyra-new-year-2027',
    shortLabel: 'New Year 2027',
    label: 'Kontyra New Year 2027',
    card: {
      quote: 'Cheers to 2027! Thank you for building with Kontyra through every milestone of 2026.',
      author: "Kontyra · New Year's Eve & 2027",
      theme: 'festive-champagne',
      font: 'bricolage',
      aspectRatio: '1:1',
      showWatermark: true,
      mode: 'announcement',
      modeMeta: {
        badge: 'HAPPY NEW YEAR 2027',
        ctaText: 'Create Holiday Card →',
        ctaUrl: '/scratch',
      },
      layout: {
        textAlign: 'center',
        verticalAlign: 'center',
        paddingScale: 'balanced',
        accentStyle: 'frame',
        patternOverlay: 'sparkles',
        fontScale: 1,
        backdropStrength: 75,
      },
    },
  },
];

const fanCardVariants = {
  enter: (dir: number) => ({
    x: dir >= 0 ? '68%' : '-68%',
    y: 32,
    rotate: dir >= 0 ? 20 : -20,
    scale: 0.72,
    opacity: 0,
    zIndex: 5,
  }),
  center: {
    x: '0%',
    y: 0,
    rotate: 0,
    scale: 1,
    opacity: 1,
    zIndex: 30,
  },
  left: {
    x: '-40%',
    y: 18,
    rotate: -12,
    scale: 0.81,
    opacity: 0.84,
    zIndex: 15,
  },
  right: {
    x: '40%',
    y: 18,
    rotate: 12,
    scale: 0.81,
    opacity: 0.84,
    zIndex: 15,
  },
  exit: (dir: number) => ({
    x: dir >= 0 ? '-68%' : '68%',
    y: 32,
    rotate: dir >= 0 ? -20 : 20,
    scale: 0.72,
    opacity: 0,
    zIndex: 5,
  }),
};

export const LandingHeroSection: React.FC<LandingHeroSectionProps> = ({
  isSignedIn,
  onNavigateStudio,
  onNavigateDashboard,
  onNavigateExplore,
  onNavigateScratch,
  onNavigateSignUp,
  onNavigateSignIn,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [isHovering, setIsHovering] = useState(false);
  const [isAutoPlaying, setIsAutoPlaying] = useState(true);
  const shouldReduceMotion = useReducedMotion();
  const swipeRef = useRef<{
    startX: number;
    startY: number;
    lastStepX: number;
    moved: boolean;
  } | null>(null);
  const suppressClickUntilRef = useRef(0);

  const totalCards = SHOWCASE_CARDS.length;

  const stepMarquee = useCallback(
    (delta: number) => {
      setDirection(delta >= 0 ? 1 : -1);
      setActiveIndex((prev) => (prev + delta + totalCards) % totalCards);
    },
    [totalCards]
  );

  const selectCardIndex = useCallback(
    (targetIdx: number) => {
      if (targetIdx === activeIndex) return;
      const forwardDist = (targetIdx - activeIndex + totalCards) % totalCards;
      const backwardDist = (activeIndex - targetIdx + totalCards) % totalCards;
      setDirection(forwardDist <= backwardDist ? 1 : -1);
      setActiveIndex(targetIdx);
    },
    [activeIndex, totalCards]
  );

  useEffect(() => {
    if (!isAutoPlaying || isHovering || shouldReduceMotion) return;
    const timer = window.setInterval(() => {
      stepMarquee(1);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [isAutoPlaying, isHovering, shouldReduceMotion, stepMarquee]);

  const handleStagePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    swipeRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      lastStepX: event.clientX,
      moved: false,
    };
  };

  const handleStagePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = swipeRef.current;
    if (!state) return;
    const totalDx = event.clientX - state.startX;
    const totalDy = event.clientY - state.startY;
    if (!state.moved && Math.abs(totalDy) > Math.abs(totalDx) + 12) {
      swipeRef.current = null;
      return;
    }
    const stepDx = event.clientX - state.lastStepX;
    if (Math.abs(stepDx) >= 56) {
      state.moved = true;
      state.lastStepX = event.clientX;
      stepMarquee(stepDx < 0 ? 1 : -1);
    }
  };

  const handleStagePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = swipeRef.current;
    swipeRef.current = null;
    if (!state) return;
    const totalDx = event.clientX - state.startX;
    if (state.moved) {
      suppressClickUntilRef.current = Date.now() + 250;
      return;
    }
    if (Math.abs(totalDx) >= 28) {
      suppressClickUntilRef.current = Date.now() + 250;
      stepMarquee(totalDx < 0 ? 1 : -1);
    }
  };

  const prevIdx = (activeIndex - 1 + totalCards) % totalCards;
  const nextIdx = (activeIndex + 1) % totalCards;
  const fannedDeck = [
    { slot: -1 as const, idx: prevIdx, item: SHOWCASE_CARDS[prevIdx] },
    { slot: 0 as const, idx: activeIndex, item: SHOWCASE_CARDS[activeIndex] },
    { slot: 1 as const, idx: nextIdx, item: SHOWCASE_CARDS[nextIdx] },
  ];

  return (
    <section
      id="top"
      className="relative overflow-hidden border-b border-zinc-200 dark:border-[#27272A] py-12 sm:py-16 lg:py-24"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 studio-hairline-grid opacity-55 dark:opacity-35"
      />
      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left: Product Positioning & Primary CTAs */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: MOTION_EASE }}
            className="lg:col-span-6 min-w-0 space-y-6"
          >
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: 0.03, ease: MOTION_EASE }}
              className="flex flex-wrap items-center gap-2 text-xs font-medium text-zinc-600 dark:text-zinc-400"
            >
              <span className="font-semibold text-zinc-950 dark:text-white">A Kontyra Product</span>
              <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">·</span>
              <span>Developed by Kontyra Teams</span>
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.26, delay: 0.06, ease: MOTION_EASE }}
              className="font-display font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]"
              style={{
                fontSize: 'clamp(2.35rem, 4.3vw, 3.85rem)',
                lineHeight: 1.04,
                textWrap: 'balance',
              }}
            >
              Log it. Ship it. Card it.
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.26, delay: 0.1, ease: MOTION_EASE }}
              className="text-base sm:text-lg leading-relaxed text-zinc-600 dark:text-zinc-400 max-w-xl"
            >
              Turn fleeting notes, product changelogs, and interactive scratch reveals into balanced, publication-grade PNG cards. Designed with archival restraint, custom layers, and instant multi-ratio exports.
            </motion.p>

            {/* Primary Actions */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, delay: 0.14, ease: MOTION_EASE }}
              className="flex flex-wrap items-center gap-3 pt-1"
            >
              {isSignedIn ? (
                <>
                  <button
                    type="button"
                    onClick={onNavigateStudio}
                    className="group inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-[#09090B] px-5 py-2.5 text-sm font-semibold text-white transition-all duration-150 hover:bg-zinc-800 active:scale-[0.98] dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
                  >
                    Open Card Studio
                    <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                  </button>
                  <button
                    type="button"
                    onClick={onNavigateDashboard}
                    className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg border liquid-glass px-5 py-2.5 text-sm font-medium text-zinc-950 transition-all duration-150 hover:opacity-90 active:scale-[0.98] dark:text-white cursor-pointer whitespace-nowrap"
                  >
                    Go to Dashboard
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onNavigateSignUp}
                    className="group inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-[#09090B] px-5 py-2.5 text-sm font-semibold text-white transition-all duration-150 hover:bg-zinc-800 active:scale-[0.98] dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
                  >
                    Create Free Account
                    <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                  </button>
                  <button
                    type="button"
                    onClick={onNavigateScratch}
                    className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg border liquid-glass px-4 py-2.5 text-sm font-medium text-zinc-950 transition-all duration-150 hover:opacity-90 active:scale-[0.98] dark:text-white cursor-pointer whitespace-nowrap"
                  >
                    <Ticket className="h-4 w-4" />
                    Try Scratch Card
                  </button>
                  <div className="flex items-center gap-3 pl-1 text-sm">
                    <button
                      type="button"
                      onClick={onNavigateSignIn}
                      className="font-medium text-zinc-700 underline decoration-zinc-300 underline-offset-4 transition-colors hover:text-zinc-950 hover:decoration-zinc-950 dark:text-zinc-300 dark:decoration-zinc-700 dark:hover:text-white dark:hover:decoration-white cursor-pointer whitespace-nowrap"
                    >
                      Sign in
                    </button>
                    <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">/</span>
                    <button
                      type="button"
                      onClick={onNavigateExplore}
                      className="inline-flex items-center gap-1.5 font-medium text-zinc-600 transition-colors hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer whitespace-nowrap"
                    >
                      <Globe className="h-3.5 w-3.5" />
                      Explore
                    </button>
                  </div>
                </>
              )}
            </motion.div>

            {/* Key Product Metrics Row */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, delay: 0.18, ease: MOTION_EASE }}
              className="pt-5 grid grid-cols-3 gap-4 border-t border-zinc-200 dark:border-[#27272A]"
            >
              <div>
                <div className="font-display text-lg sm:text-xl font-bold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                  16+
                </div>
                <div className="text-[11px] sm:text-xs text-zinc-500">
                  Studio themes inside
                </div>
              </div>
              <div>
                <div className="font-display text-lg sm:text-xl font-bold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                  5 Ratios
                </div>
                <div className="text-[11px] sm:text-xs text-zinc-500">
                  1:1, 16:9, 4:5, 9:16 &amp; custom
                </div>
              </div>
              <div>
                <div className="font-display text-lg sm:text-xl font-bold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                  Up to 4×
                </div>
                <div className="text-[11px] sm:text-xs text-zinc-500">
                  PNG, JPG &amp; WebP export
                </div>
              </div>
            </motion.div>
          </motion.div>

          {/* Right: Editorial Specimen Showcase — Fanned \|/ Rotating Marquee */}
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.3, delay: 0.08, ease: MOTION_EASE }}
            className="lg:col-span-6 min-w-0 space-y-3"
          >
            <div
              onMouseEnter={() => setIsHovering(true)}
              onMouseLeave={() => setIsHovering(false)}
              className="rounded-2xl border liquid-glass p-3.5 sm:p-6"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-500 shrink-0">
                  <Layers className="h-3.5 w-3.5 shrink-0" />
                  <span>Specimen Marquee</span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => stepMarquee(-1)}
                    aria-label="Rotate previous card"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-zinc-200/80 liquid-glass-bar text-zinc-600 transition-colors hover:text-zinc-950 dark:border-white/10 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsAutoPlaying((prev) => !prev)}
                    aria-label={isAutoPlaying ? 'Pause card marquee' : 'Play card marquee'}
                    title={isAutoPlaying ? 'Pause marquee rotation' : 'Resume marquee rotation'}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-200/80 liquid-glass-bar px-2 text-[11px] font-medium text-zinc-600 transition-colors hover:text-zinc-950 dark:border-white/10 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
                  >
                    {isAutoPlaying ? (
                      <Pause className="h-3 w-3" />
                    ) : (
                      <Play className="h-3 w-3" />
                    )}
                    <span>{isAutoPlaying ? 'Auto' : 'Paused'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => stepMarquee(1)}
                    aria-label="Rotate next card"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-zinc-200/80 liquid-glass-bar text-zinc-600 transition-colors hover:text-zinc-950 dark:border-white/10 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Fanned \|/ Card Marquee Stage — swipe to run through, click to stop */}
              <div
                aria-roledescription="carousel"
                aria-label="Fanned card specimen marquee"
                onPointerDown={handleStagePointerDown}
                onPointerMove={handleStagePointerMove}
                onPointerUp={handleStagePointerUp}
                onPointerCancel={() => {
                  swipeRef.current = null;
                }}
                className="studio-dot-grid relative flex h-[285px] sm:h-[345px] w-full touch-pan-y cursor-grab active:cursor-grabbing items-center justify-center overflow-hidden rounded-xl border border-zinc-200/70 bg-zinc-50/70 py-2 select-none dark:border-[#27272A] dark:bg-[#09090B]/80"
              >
                <AnimatePresence initial={false} custom={direction}>
                  {fannedDeck.map(({ slot, idx, item }) => {
                    const isCenter = slot === 0;
                    const variantKey = isCenter ? 'center' : slot === -1 ? 'left' : 'right';

                    return (
                      <motion.div
                        key={item.id}
                        custom={direction}
                        variants={fanCardVariants}
                        initial="enter"
                        animate={variantKey}
                        exit="exit"
                        transition={{
                          type: 'spring',
                          stiffness: 240,
                          damping: 26,
                          mass: 0.9,
                        }}
                        whileHover={
                          !isCenter
                            ? { scale: 0.85, opacity: 0.96, y: 12 }
                            : undefined
                        }
                        onClick={() => {
                          if (Date.now() < suppressClickUntilRef.current) return;
                          if (isCenter) {
                            setIsAutoPlaying((prev) => !prev);
                          } else {
                            selectCardIndex(idx);
                            setIsAutoPlaying(false);
                          }
                        }}
                        role="button"
                        tabIndex={0}
                        aria-label={
                          isCenter
                            ? isAutoPlaying
                              ? `Stop on ${item.label}`
                              : `Resume showcase from ${item.label}`
                            : `Select and stop on ${item.label}`
                        }
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            if (isCenter) {
                              setIsAutoPlaying((prev) => !prev);
                            } else {
                              selectCardIndex(idx);
                              setIsAutoPlaying(false);
                            }
                          }
                        }}
                        style={{ originY: 0.85 }}
                        className="absolute w-[225px] sm:w-[275px] lg:w-[285px] cursor-pointer pointer-events-auto"
                      >
                        <CardPreview
                          card={item.card}
                          pulseKey={0}
                          interactiveLinks={isCenter}
                          attributionHref={
                            item.id === 'release-announcement' || item.id === 'developer-log'
                              ? '/changelog'
                              : item.id === 'kontyra-new-year-2027' ||
                                  item.id === 'kontyra-christmas'
                                ? '/scratch'
                                : '/studio'
                          }
                        />
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>

              {/* Minimalist ||| indicator bars (no jam-packed labels) */}
              <div
                role="tablist"
                aria-label="Showcase card switcher"
                className="mt-3 flex items-center justify-center gap-2 py-0.5"
              >
                {SHOWCASE_CARDS.map((item, idx) => {
                  const isActive = activeIndex === idx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-label={`Stop on ${item.label}`}
                      title={item.label}
                      onClick={() => {
                        selectCardIndex(idx);
                        setIsAutoPlaying(false);
                      }}
                      className="group flex h-6 w-3.5 items-center justify-center cursor-pointer focus:outline-none"
                    >
                      <span
                        className={`block rounded-full transition-all duration-200 ${
                          isActive
                            ? 'h-4 w-1 bg-zinc-950 dark:bg-white'
                            : 'h-2.5 w-0.5 bg-zinc-300 group-hover:h-3.5 group-hover:bg-zinc-500 dark:bg-zinc-700 dark:group-hover:bg-zinc-400'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>

              {!isSignedIn && (
                <div className="mt-3 pt-2.5 border-t border-zinc-200/70 dark:border-[#27272A]/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-xs text-zinc-500">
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
          </motion.div>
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
      <RevealSection className="mx-auto max-w-4xl px-4 sm:px-6 text-center">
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
            ? 'Jump back into the Card Studio to create cards, switch collections, or launch interactive Scratch Cards.'
            : 'Free Starter includes 30 starter credits, 16+ Studio & Scratch themes, 5 aspect ratios, website iframe embeds, PNG & ZIP exports, and 30-day cloud retention.'}
        </p>

        <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
          {isSignedIn ? (
            <button
              type="button"
              onClick={onNavigateStudio}
              className="group w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#09090B] px-6 py-2.5 text-sm font-semibold text-white transition-all duration-150 hover:bg-zinc-800 active:scale-[0.98] dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
            >
              Open Card Studio
              <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onNavigateSignUp}
                className="group w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#09090B] px-6 py-2.5 text-sm font-semibold text-white transition-all duration-150 hover:bg-zinc-800 active:scale-[0.98] dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
              >
                Create Your Account
                <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
              </button>
              <button
                type="button"
                onClick={onNavigateSignIn}
                className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white px-6 py-2.5 text-sm font-medium text-zinc-950 transition-all duration-150 hover:bg-zinc-50 active:scale-[0.98] dark:border-[#27272A] dark:bg-[#121215] dark:text-white dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
              >
                Sign in
              </button>
            </>
          )}
        </div>
      </RevealSection>
    </section>
  );
};
