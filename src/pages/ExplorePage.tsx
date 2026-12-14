import React, { useEffect, useState } from 'react';
import { Download, Globe, Loader2 } from 'lucide-react';
import { apiFetchExploreCards, ServerCard } from '../services/cardRepository';
import { CARD_FONTS, CARD_THEMES } from '../types/card';
import { exportCardToPng } from '../utils/exportCardPng';

export const ExplorePage: React.FC = () => {
  const [cards, setCards] = useState<ServerCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  useEffect(() => {
    apiFetchExploreCards()
      .then(setCards)
      .catch(() => setCards([]))
      .finally(() => setLoading(false));
  }, []);

  const handleDownload = async (card: ServerCard) => {
    setDownloadingId(card.id);
    try {
      await exportCardToPng({
        quote: card.quote,
        author: card.author,
        theme: card.theme,
        font: card.font,
        aspectRatio: card.aspectRatio,
        showWatermark: card.showWatermark,
      });
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-12">
      <div className="mb-6 sm:mb-8 flex items-center justify-between gap-4 border-b border-zinc-200 pb-5 dark:border-[#27272A]">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 mb-1">
            <Globe className="h-3.5 w-3.5" />
            <span>Public Gallery</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
            Explore Cards
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Public cards shared by the LogToCard community. Browse and download any card as PNG.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-zinc-500 gap-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading public cards...
        </div>
      ) : cards.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-10 text-center dark:border-[#27272A] dark:bg-[#121215]">
          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-200">
            No public cards yet.
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Create a card in the Studio and set its visibility to Public to share it here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {cards.map((card) => {
            const theme = CARD_THEMES[card.theme] || CARD_THEMES['midnight-dark'];
            const fontConfig = CARD_FONTS.find((f) => f.id === card.font);
            const isBoldMono = card.theme === 'bold-monochrome';
            const isLight =
              card.theme === 'warm-paper' ||
              card.theme === 'bold-monochrome' ||
              card.theme === 'citrus-pop' ||
              card.theme === 'rose-clay';

            return (
              <article
                key={card.id}
                className="rounded-2xl border border-zinc-200 bg-white p-4 flex flex-col justify-between gap-4 dark:border-[#27272A] dark:bg-[#121215] min-w-0"
              >
                <div
                  className={`relative aspect-[4/3] w-full overflow-hidden p-5 flex flex-col justify-between ${
                    isBoldMono
                      ? 'rounded-none border-2 border-zinc-950'
                      : 'rounded-xl border'
                  } ${theme.previewBgClass} ${theme.previewBorderClass}`}
                >
                  <div
                    className={`h-0.5 w-6 ${isBoldMono ? '' : 'rounded-full'}`}
                    style={{ backgroundColor: theme.accentBarColor }}
                  />
                  <p
                    className={`my-auto py-2 text-sm sm:text-base font-semibold leading-snug tracking-tight line-clamp-4 break-words [overflow-wrap:anywhere] ${theme.quoteTextClass}`}
                    style={fontConfig ? { fontFamily: fontConfig.cssFamily } : undefined}
                  >
                    {card.quote}
                  </p>
                  <div
                    className={`flex items-center justify-between gap-2 border-t pt-2.5 text-xs ${theme.dividerClass} ${theme.metaTextClass}`}
                  >
                    <span className="truncate font-medium">
                      {card.author || 'Captured note'}
                    </span>
                    {card.showWatermark && (
                      <span
                        className={`font-mono text-[10px] shrink-0 ${
                          isLight ? 'text-zinc-900/55' : 'text-white/55'
                        }`}
                      >
                        LogToCard
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs font-medium text-zinc-500 truncate">
                    {theme.shortName} · {card.aspectRatio}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleDownload(card)}
                    disabled={downloadingId === card.id}
                    className="inline-flex min-h-[40px] sm:min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-900 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0 disabled:opacity-60"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {downloadingId === card.id ? 'Exporting...' : 'Download PNG'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
