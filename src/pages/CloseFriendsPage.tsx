import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Loader2, Users } from 'lucide-react';
import { CardPreview } from '../components/CardPreview';
import { apiGetCloseFriendFeed, ServerCard } from '../services/cardRepository';
import { CARD_THEMES } from '../types/card';

interface CloseFriendsPageProps {
  token: string | null;
  onNavigateSignIn: () => void;
  onOpenCreatorProfile: (username: string) => void;
}

export const CloseFriendsPage: React.FC<CloseFriendsPageProps> = ({
  token,
  onNavigateSignIn,
  onOpenCreatorProfile,
}) => {
  const [cards, setCards] = useState<ServerCard[]>([]);
  const [loading, setLoading] = useState(Boolean(token));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!token) {
      setLoading(false);
      setCards([]);
      return;
    }
    setLoading(true);
    setError(null);
    void apiGetCloseFriendFeed(token)
      .then((result) => {
        if (active) setCards(result);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Could not load your Close Friends feed.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  if (!token) {
    return (
      <section className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-16">
        <div className="rounded-3xl border border-zinc-200 bg-white p-8 text-center dark:border-[#27272A] dark:bg-[#121215]">
          <Users className="mx-auto h-6 w-6 text-zinc-500" />
          <h1 className="mt-4 text-xl font-bold text-zinc-950 dark:text-white">
            Your Close Friends feed
          </h1>
          <p className="mt-2 text-sm text-zinc-500">
            Sign in to view cards creators have explicitly shared with their Close Friends.
          </p>
          <button
            type="button"
            onClick={onNavigateSignIn}
            className="mt-5 min-h-10 rounded-xl bg-zinc-950 px-4 text-sm font-semibold text-white dark:bg-white dark:text-[#09090B]"
          >
            Sign in
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-6 sm:py-12">
      <header className="mb-6 rounded-3xl border border-zinc-200 bg-zinc-50 p-5 dark:border-[#27272A] dark:bg-[#121215] sm:p-8">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
          <Users className="h-4 w-4" />
          Creator community
        </div>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-3xl">
          Close Friends
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-600 dark:text-zinc-400">
          A private feed of cards creators chose to share with their Close Friends. Private cards and drafts never appear here.
        </p>
      </header>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-zinc-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading your feed...
        </div>
      ) : error ? (
        <p role="alert" className="rounded-xl border border-amber-500/30 p-4 text-sm text-amber-800 dark:text-amber-200">
          {error}
        </p>
      ) : cards.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-200 p-10 text-center dark:border-[#27272A]">
          <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            Nothing shared here yet.
          </p>
          <p className="mt-2 text-xs text-zinc-500">
            When your Close Friends share an exclusive or early-access card, it will appear in this feed.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) => {
            const theme = CARD_THEMES[card.theme] || CARD_THEMES['midnight-dark'];
            return (
              <article
                key={card.id}
                className="flex min-w-0 flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#121215]"
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenCreatorProfile(card.ownerUsername || '')}
                    className="inline-flex min-w-0 items-center gap-1 truncate text-xs font-semibold text-zinc-800 hover:underline dark:text-zinc-200"
                  >
                    @{card.ownerUsername}
                    <ArrowUpRight className="h-3 w-3 shrink-0" />
                  </button>
                  <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-1 text-[9px] font-semibold uppercase tracking-wide text-zinc-600 dark:bg-[#27272A] dark:text-zinc-300">
                    {card.visibility === 'early_access' ? 'Early access' : 'Close Friends'}
                  </span>
                </div>
                <CardPreview
                  pulseKey={0}
                  card={{
                    quote: card.quote,
                    author: card.author,
                    theme: card.theme,
                    font: card.font,
                    customFontFamily: card.customFontFamily,
                    aspectRatio: card.aspectRatio,
                    customDimensions: card.customDimensions,
                    mode: card.mode,
                    modeMeta: card.modeMeta,
                    showWatermark: true,
                    layout: card.layout,
                  }}
                />
                <div className="text-xs text-zinc-500">
                  {theme.shortName} · {card.aspectRatio}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
