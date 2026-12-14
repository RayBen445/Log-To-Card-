import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import {
  CARD_THEMES,
  CardFontId,
  CardState,
  CardThemeId,
} from '../types/card';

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
      className="border-b border-zinc-200 dark:border-[#27272A] py-20 lg:py-24"
    >
      <div className="mx-auto max-w-6xl px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div className="max-w-xl">
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2.5">
              Wall of Cards
            </p>
            <h2
              className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]"
              style={{ textWrap: 'balance' }}
            >
              Built for founder notes, book highlights, and release logs.
            </h2>
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-sm">
            Real PNG outputs balanced automatically. Load any example into the studio to remix it.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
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
              <div
                key={item.id}
                className="min-w-0 flex flex-col justify-between rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4 sm:p-6 dark:border-[#27272A] dark:bg-[#121215]"
              >
                {/* Unboxed metadata header */}
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400 min-w-0">
                    <span className="font-medium text-zinc-950 dark:text-[#FAFAFA]">
                      {item.category}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{theme.name}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{item.aspectRatio}</span>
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
                    className="inline-flex items-center gap-1 text-xs font-medium text-zinc-700 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Load in Studio
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Rendered Sample Card */}
                <div
                  className={`relative overflow-hidden p-6 sm:p-7 flex flex-col justify-between min-h-[220px] ${
                    isBoldMono
                      ? 'rounded-none border-2 border-zinc-950'
                      : 'rounded-xl border'
                  } ${theme.previewBgClass} ${theme.previewBorderClass}`}
                >
                  {isGlass ? (
                    <div className="flex h-full flex-col justify-between rounded-lg border border-white/20 bg-white/[0.045] p-5 backdrop-blur-md">
                      <div
                        className="h-0.5 w-7 rounded-full"
                        style={{ backgroundColor: theme.accentBarColor }}
                      />
                      <p
                        className={`my-5 ${fontClass} text-base sm:text-lg font-semibold leading-snug tracking-tight ${theme.quoteTextClass}`}
                      >
                        {item.quote}
                      </p>
                      <div
                        className={`flex items-center justify-between border-t pt-3 text-xs ${theme.dividerClass} ${theme.metaTextClass}`}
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
                        className={`h-0.5 w-7 ${isBoldMono ? '' : 'rounded-full'}`}
                        style={{ backgroundColor: theme.accentBarColor }}
                      />
                      <p
                        className={`my-6 ${fontClass} text-base sm:text-lg font-semibold leading-snug tracking-tight ${theme.quoteTextClass}`}
                      >
                        {item.quote}
                      </p>
                      <div
                        className={`flex items-center justify-between border-t pt-3 text-xs ${theme.dividerClass} ${theme.metaTextClass}`}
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
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
