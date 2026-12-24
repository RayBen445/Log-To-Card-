import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import {
  CARD_THEMES,
  CardFontId,
  CardState,
  CardThemeId,
} from '../types/card';
import { RevealSection, StaggerContainer, StaggerItem } from './MotionPrimitives';

interface SampleCardItem {
  id: string;
  category: string;
  quote: string;
  author: string;
  theme: CardThemeId;
  font: CardFontId;
  aspectRatio: '1:1' | '16:9';
}

const WALL_OF_CARDS: SampleCardItem[] = [
  {
    id: 'founder-note',
    category: 'Founder Note',
    quote:
      'Speed is a feature, but clarity is the moat. Write the memo before writing the code.',
    author: '@maya_chen · Kontyra Labs',
    theme: 'midnight-dark',
    font: 'sans',
    aspectRatio: '1:1',
  },
  {
    id: 'book-quote',
    category: 'Book Quote',
    quote:
      'Simplicity is about subtracting the obvious and adding the meaningful.',
    author: 'John Maeda · The Laws of Simplicity',
    theme: 'warm-paper',
    font: 'serif',
    aspectRatio: '1:1',
  },
  {
    id: 'dev-release',
    category: 'Developer Release Log',
    quote:
      'v2.4 shipped: zero-latency Canvas PNG pipeline, subpixel font metrics, and 44% smaller bundle.',
    author: 'changelog/logtocard-core',
    theme: 'bold-monochrome',
    font: 'mono',
    aspectRatio: '16:9',
  },
  {
    id: 'product-axiom',
    category: 'Product Axiom',
    quote:
      'Every extra click between having an idea and sharing it cuts publishing output in half.',
    author: '@darius_k · Product Notes',
    theme: 'glass-gradient',
    font: 'sans',
    aspectRatio: '16:9',
  },
];

interface WallOfCardsSectionProps {
  onLoadSample: (sample: Partial<CardState>) => void;
}

export const WallOfCardsSection: React.FC<WallOfCardsSectionProps> = ({
  onLoadSample,
}) => {
  return (
    <section
      id="showcase"
      className="border-b border-zinc-200 dark:border-[#27272A] py-12 sm:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <RevealSection className="flex flex-col md:flex-row md:items-end justify-between gap-3 sm:gap-6 mb-7 sm:mb-12">
          <div id="styles" className="max-w-xl scroll-mt-24">
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">
              Wall of Cards &amp; Styles
            </p>
            <h2
              className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]"
              style={{ textWrap: 'balance' }}
            >
              Built for founder notes, book highlights, and release logs.
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 max-w-sm">
            Real PNG outputs balanced automatically. Load any example into the studio to remix it.
          </p>
        </RevealSection>

        <StaggerContainer className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
          {WALL_OF_CARDS.map((item) => {
            const theme = CARD_THEMES[item.theme];
            const isLight =
              item.theme === 'warm-paper' || item.theme === 'bold-monochrome';
            const isBoldMono = item.theme === 'bold-monochrome';
            const isGlass = item.theme === 'glass-gradient';
            const fontClass =
              item.font === 'serif'
                ? 'font-serif'
                : item.font === 'mono'
                  ? 'font-mono'
                  : 'font-sans';

            return (
              <StaggerItem
                key={item.id}
                className="motion-interactive-card min-w-0 flex flex-col justify-between rounded-2xl border liquid-glass p-4 sm:p-6 hover:border-zinc-300 dark:hover:border-white/20"
              >
                {/* Unboxed metadata header */}
                <div className="mb-3 sm:mb-4 flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-1.5 sm:gap-x-2 gap-y-0.5 text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400 min-w-0">
                    <span className="font-medium text-zinc-950 dark:text-[#FAFAFA] truncate">
                      {item.category}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{theme.shortName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums shrink-0">{item.aspectRatio}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onLoadSample({
                        quote: item.quote,
                        author: item.author,
                        theme: item.theme,
                        font: item.font,
                        aspectRatio: item.aspectRatio,
                      })
                    }
                    className="group inline-flex min-h-[36px] items-center gap-1 px-1 text-xs font-medium text-zinc-700 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Load in Studio
                    <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                  </button>
                </div>

                {/* Rendered Sample Card */}
                <div
                  className={`relative overflow-hidden p-4 sm:p-7 flex flex-col justify-between min-h-[170px] sm:min-h-[220px] ${
                    isBoldMono
                      ? 'rounded-none border-2 border-zinc-950'
                      : 'rounded-xl border'
                  } ${theme.previewBgClass} ${theme.previewBorderClass}`}
                >
                  {isGlass ? (
                    <div className="flex h-full flex-col justify-between rounded-lg border border-white/20 bg-white/[0.045] p-4 sm:p-5 backdrop-blur-md">
                      <div
                        className="h-0.5 w-6 sm:w-7 rounded-full"
                        style={{ backgroundColor: theme.accentBarColor }}
                      />
                      <p
                        className={`my-3.5 sm:my-5 ${fontClass} text-sm sm:text-lg font-semibold leading-snug tracking-tight ${theme.quoteTextClass}`}
                      >
                        {item.quote}
                      </p>
                      <div
                        className={`flex items-center justify-between gap-2 border-t pt-2.5 sm:pt-3 text-[11px] sm:text-xs ${theme.dividerClass} ${theme.metaTextClass}`}
                      >
                        <span className="truncate">{item.author}</span>
                        <span className="font-mono text-[10px] text-white/50 shrink-0">
                          LogToCard · Kontyra
                        </span>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div
                        className={`h-0.5 w-6 sm:w-7 ${isBoldMono ? '' : 'rounded-full'}`}
                        style={{ backgroundColor: theme.accentBarColor }}
                      />
                      <p
                        className={`my-4 sm:my-6 ${fontClass} text-sm sm:text-lg font-semibold leading-snug tracking-tight ${theme.quoteTextClass}`}
                      >
                        {item.quote}
                      </p>
                      <div
                        className={`flex items-center justify-between gap-2 border-t pt-2.5 sm:pt-3 text-[11px] sm:text-xs ${theme.dividerClass} ${theme.metaTextClass}`}
                      >
                        <span className="truncate">{item.author}</span>
                        <span
                          className={`font-mono text-[10px] shrink-0 ${
                            isLight ? 'text-zinc-900/50' : 'text-white/50'
                          }`}
                        >
                          LogToCard · Kontyra
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </StaggerItem>
            );
          })}
        </StaggerContainer>
      </div>
    </section>
  );
};
