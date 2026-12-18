import React, { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight, Loader2, Users } from 'lucide-react';
import { CardPreview } from '../components/CardPreview';
import {
  apiAcceptCloseFriendRecommendation,
  apiDecideCloseFriendRequest,
  apiGetCloseFriendFeed,
  apiGetCloseFriendOverview,
  apiRemoveCloseFriend,
  apiUpdateCloseFriendSettings,
  CloseFriendOverview,
  ScratchCardFeedRecord,
  ServerCard,
} from '../services/cardRepository';
import { CARD_THEMES } from '../types/card';

interface CloseFriendsPageProps {
  token: string | null;
  onNavigateSignIn: () => void;
  onOpenCreatorProfile: (username: string) => void;
  onOpenScratchCard: (id: string) => void;
}

export const CloseFriendsPage: React.FC<CloseFriendsPageProps> = ({
  token,
  onNavigateSignIn,
  onOpenCreatorProfile,
  onOpenScratchCard,
}) => {
  const [cards, setCards] = useState<ServerCard[]>([]);
  const [scratchCards, setScratchCards] = useState<ScratchCardFeedRecord[]>([]);
  const [loading, setLoading] = useState(Boolean(token));
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<CloseFriendOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(Boolean(token));
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [managementBusy, setManagementBusy] = useState(false);

  const refreshOverview = useCallback(async () => {
    if (!token) return;
    setOverviewError(null);
    try {
      const result = await apiGetCloseFriendOverview(token);
      setOverview(result);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Could not load Close Friends.');
    } finally {
      setOverviewLoading(false);
    }
  }, [token]);

  useEffect(() => {
    let active = true;
    if (!token) {
      setLoading(false);
      setCards([]);
      setScratchCards([]);
      return;
    }
    setLoading(true);
    setError(null);
    void apiGetCloseFriendFeed(token)
      .then((result) => {
        if (active) {
          setCards(result.cards);
          setScratchCards(result.scratchCards);
        }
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

  useEffect(() => {
    if (!token) {
      setOverview(null);
      setOverviewLoading(false);
      return;
    }
    let active = true;
    setOverviewLoading(true);
    setOverviewError(null);
    void apiGetCloseFriendOverview(token)
      .then((result) => {
        if (active) setOverview(result);
      })
      .catch((err) => {
        if (active) {
          setOverviewError(
            err instanceof Error ? err.message : 'Could not load Close Friends.'
          );
        }
      })
      .finally(() => {
        if (active) setOverviewLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handleManagementAction = async (action: () => Promise<unknown>) => {
    setManagementBusy(true);
    setOverviewError(null);
    try {
      await action();
      await refreshOverview();
      if (token) {
        try {
          const feed = await apiGetCloseFriendFeed(token);
          setCards(feed.cards);
          setScratchCards(feed.scratchCards);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not refresh your Close Friends feed.');
        }
      }
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Close Friends action failed.');
    } finally {
      setManagementBusy(false);
    }
  };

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

      <section className="mb-8 space-y-4 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-6 dark:border-[#27272A] dark:bg-[#121215]">
        <div>
          <h2 className="text-base font-semibold text-zinc-950 dark:text-white">Manage Close Friends</h2>
          <p className="mt-1 text-xs leading-5 text-zinc-500">
            Manage requests, recommendations, and the creators who can view your Close Friends cards.
          </p>
        </div>

        {overviewError && (
          <p role="alert" className="rounded-lg border border-amber-500/30 p-3 text-xs text-amber-800 dark:text-amber-200">
            {overviewError}
          </p>
        )}

        {overviewLoading ? (
          <div className="flex items-center gap-2 py-4 text-sm text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading Close Friends settings...
          </div>
        ) : overview ? (
          <>
            <div className="grid gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-[#27272A] dark:bg-[#09090B] sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div>
                <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">Request preferences</h3>
                <p className="mt-1 text-[11px] leading-5 text-zinc-500">
                  Requesters must meet your remix threshold and be recommended by you or one of your Close Friends. You make the final decision.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={overview.settings.requestsEnabled}
                    disabled={managementBusy}
                    className="h-4 w-4 rounded border-zinc-300 accent-zinc-950 focus:ring-2 focus:ring-zinc-500 disabled:opacity-50 dark:border-zinc-600 dark:accent-white"
                    onChange={(event) =>
                      void handleManagementAction(() =>
                        apiUpdateCloseFriendSettings(token, {
                          requestsEnabled: event.target.checked,
                        })
                      )
                    }
                  />
                  Accept requests
                </label>
                <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                  Remix threshold
                  <select
                    value={overview.settings.remixThreshold}
                    disabled={managementBusy}
                    onChange={(event) =>
                      void handleManagementAction(() =>
                        apiUpdateCloseFriendSettings(token, {
                          remixThreshold: Number(event.target.value),
                        })
                      )
                    }
                    className="min-h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-800 dark:border-[#3F3F46] dark:bg-[#18181B] dark:text-zinc-200"
                  >
                    {Array.from({ length: 30 }, (_, index) => index + 1).map((count) => (
                      <option key={count} value={count}>
                        {count} {count === 1 ? 'remix' : 'remixes'}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Incoming requests ({overview.requests.filter((request) => request.direction === 'incoming' && request.status === 'pending').length})
                </h3>
                {overview.requests.filter((request) => request.direction === 'incoming' && request.status === 'pending').length === 0 ? (
                  <p className="rounded-lg border border-dashed border-zinc-200 p-3 text-xs text-zinc-500 dark:border-[#3F3F46]">
                    No pending requests.
                  </p>
                ) : (
                  overview.requests
                    .filter((request) => request.direction === 'incoming' && request.status === 'pending')
                    .map((request) => (
                      <div key={request.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 p-3 dark:border-[#3F3F46]">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-zinc-900 dark:text-white">
                            @{request.otherUser?.username || 'unknown'}
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            Requests access to cards you explicitly share with Close Friends.
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={managementBusy}
                            onClick={() => void handleManagementAction(() => apiDecideCloseFriendRequest(token, request.id, 'accept'))}
                            className="min-h-8 rounded-lg bg-zinc-950 px-3 text-[11px] font-semibold text-white dark:bg-white dark:text-[#09090B] disabled:opacity-50"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            disabled={managementBusy}
                            onClick={() => void handleManagementAction(() => apiDecideCloseFriendRequest(token, request.id, 'decline'))}
                            className="min-h-8 rounded-lg border border-zinc-200 px-3 text-[11px] font-medium text-zinc-700 dark:border-[#3F3F46] dark:text-zinc-300 disabled:opacity-50"
                          >
                            Decline
                          </button>
                        </div>
                      </div>
                    ))
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Your Close Friends ({overview.friends.length})
                </h3>
                {overview.friends.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-zinc-200 p-3 text-xs text-zinc-500 dark:border-[#3F3F46]">
                    Approved relationships will appear here. There is no friend limit.
                  </p>
                ) : (
                  overview.friends.map((friend) => (
                    <div key={friend.id} className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 p-3 dark:border-[#3F3F46]">
                      <button
                        type="button"
                        onClick={() => onOpenCreatorProfile(friend.username)}
                        className="min-w-0 truncate text-left text-xs font-semibold text-zinc-900 hover:underline dark:text-white"
                      >
                        @{friend.username} · {friend.fullName}
                      </button>
                      <button
                        type="button"
                        disabled={managementBusy}
                        onClick={() => void handleManagementAction(() => apiRemoveCloseFriend(token, friend.username))}
                        className="shrink-0 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-[11px] text-zinc-600 dark:border-[#3F3F46] dark:text-zinc-300 disabled:opacity-50"
                      >
                        Remove
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {overview.recommendations.length > 0 && (
              <div className="rounded-lg border border-zinc-200 p-3 dark:border-[#3F3F46]">
                <h3 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Recommendations
                </h3>
                <div className="mt-2 space-y-1">
                  {overview.recommendations.map((recommendation) => (
                    <div
                      key={recommendation.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-200 p-3 dark:border-[#3F3F46]"
                    >
                      <p className="min-w-0 text-xs text-zinc-600 dark:text-zinc-400">
                        @{recommendation.otherUser?.username || 'unknown'} recommended by @{recommendation.recommendedBy}
                      </p>
                      {recommendation.canAccept && (
                        recommendation.accepted ? (
                          <span className="shrink-0 rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] font-medium text-zinc-700 dark:bg-[#27272A] dark:text-zinc-300">
                            Added to Close Friends
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={managementBusy}
                            onClick={() =>
                              void handleManagementAction(() =>
                                apiAcceptCloseFriendRecommendation(token, recommendation.id)
                              )
                            }
                            className="min-h-8 shrink-0 rounded-lg bg-zinc-950 px-3 text-[11px] font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-[#09090B]"
                          >
                            Accept recommendation
                          </button>
                        )
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <button type="button" onClick={() => void refreshOverview()} className="min-h-9 rounded-lg border border-zinc-200 px-3 text-xs font-medium dark:border-[#3F3F46]">
            Try again
          </button>
        )}
      </section>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-zinc-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading your feed...
        </div>
      ) : error ? (
        <p role="alert" className="rounded-xl border border-amber-500/30 p-4 text-sm text-amber-800 dark:text-amber-200">
          {error}
        </p>
      ) : cards.length === 0 && scratchCards.length === 0 ? (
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
                    imageMedia: card.imageMedia,
                    textLayers: card.textLayers,
                    shapes: card.shapes,
                    showWatermark: true,
                    customWatermark: card.customWatermark,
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

      {!loading && !error && scratchCards.length > 0 && (
        <section className="mt-8 space-y-4" aria-labelledby="close-friends-scratch-heading">
          <div>
            <h2
              id="close-friends-scratch-heading"
              className="text-lg font-semibold text-zinc-950 dark:text-white"
            >
              Close Friends scratch cards
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              Exclusive scratch reveals shared by your approved Close Friends.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {scratchCards.map((card) => {
              const theme = CARD_THEMES[card.theme] || CARD_THEMES['midnight-dark'];
              return (
                <article
                  key={card.id}
                  className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#121215]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenCreatorProfile(card.ownerUsername)}
                      className="truncate text-xs font-semibold text-zinc-800 hover:underline dark:text-zinc-200"
                    >
                      @{card.ownerUsername}
                    </button>
                    <span className="rounded-full bg-zinc-100 px-2 py-1 text-[9px] font-semibold uppercase tracking-wide text-zinc-600 dark:bg-[#27272A] dark:text-zinc-300">
                      {card.visibility === 'early_access' ? 'Early access' : 'Close Friends'}
                    </span>
                  </div>
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-[#27272A] dark:bg-[#09090B]">
                    {card.headerBadge && (
                      <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
                        {card.headerBadge}
                      </p>
                    )}
                    <h3 className="mt-2 text-base font-semibold text-zinc-950 dark:text-white">
                      {card.coverPrompt}
                    </h3>
                    <p className="mt-1 text-xs text-zinc-500">
                      {theme.shortName} · Exclusive reveal
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenScratchCard(card.id)}
                    className="min-h-10 rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white dark:bg-white dark:text-[#09090B]"
                  >
                    Open scratch card
                  </button>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </section>
  );
};
