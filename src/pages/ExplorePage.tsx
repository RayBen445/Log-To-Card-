import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Download,
  ExternalLink,
  Globe,
  Heart,
  Loader2,
  Maximize2,
  Repeat2,
  User,
} from 'lucide-react';
import { CardFullScreenModal } from '../components/CardFullScreenModal';
import { CardPreview } from '../components/CardPreview';
import { ProBadge } from '../components/ProBadge';
import {
  apiFetchExploreCards,
  apiToggleCardBookmark,
  apiToggleCardLike,
  apiTrackCardEvent,
  apiTrackRemix,
  ServerCard,
} from '../services/cardRepository';
import { CARD_THEMES } from '../types/card';
import { exportCardToPng } from '../utils/exportCardPng';

interface ExplorePageProps {
  currentUserId?: string | null;
  serverToken?: string | null;
  isSignedIn: boolean;
  initialFilter?: 'recent' | 'releases' | 'liked' | 'remixed' | 'bookmarks';
  onRemixCard: (card: ServerCard) => void;
  onOpenCreatorProfile: (username: string) => void;
  onOpenCardPermalink?: (cardId: string) => void;
  onRequireSignIn: () => void;
  onPromptFeedback: () => void;
}

export const ExplorePage: React.FC<ExplorePageProps> = ({
  currentUserId,
  serverToken,
  isSignedIn,
  initialFilter,
  onRemixCard,
  onOpenCreatorProfile,
  onOpenCardPermalink,
  onRequireSignIn,
  onPromptFeedback,
}) => {
  const [cards, setCards] = useState<ServerCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [fullScreenCard, setFullScreenCard] = useState<ServerCard | null>(null);
  const [filterMode, setFilterMode] = useState<
    'recent' | 'releases' | 'liked' | 'remixed' | 'bookmarks'
  >(initialFilter || 'recent');
  const [busyReactionId, setBusyReactionId] = useState<string | null>(null);
  const trackedViewsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (initialFilter) {
      setFilterMode(initialFilter);
    }
  }, [initialFilter]);

  useEffect(() => {
    apiFetchExploreCards()
      .then((loaded) => {
        setCards(loaded);
        for (const c of loaded.slice(0, 12)) {
          if (!trackedViewsRef.current.has(c.id)) {
            trackedViewsRef.current.add(c.id);
            void apiTrackCardEvent(c.id, 'view');
          }
        }
      })
      .catch(() => setCards([]))
      .finally(() => setLoading(false));
  }, []);

  const visibleCards = useMemo(() => {
    let list = [...cards];
    if (filterMode === 'releases') {
      list = list.filter(
        (c) =>
          c.id.startsWith('card_changelog_') ||
          c.ownerUsername === 'logtocard' ||
          (c.mode === 'announcement' && c.modeMeta?.badge?.startsWith('RELEASE'))
      );
    } else if (filterMode === 'bookmarks') {
      if (!currentUserId) return [];
      list = list.filter((c) => (c.bookmarkedBy || []).includes(currentUserId));
    } else if (filterMode === 'liked') {
      list.sort(
        (a, b) =>
          (b.likedBy?.length ?? 0) -
          (a.likedBy?.length ?? 0)
      );
    } else if (filterMode === 'remixed') {
      list.sort((a, b) => (b.remixCount || 0) - (a.remixCount || 0));
    }
    return list;
  }, [cards, filterMode, currentUserId]);

  const handleToggleLike = async (card: ServerCard) => {
    if (!isSignedIn || !serverToken) {
      onRequireSignIn();
      return;
    }
    setBusyReactionId(card.id);
    try {
      const likedBy = await apiToggleCardLike(serverToken, card.id);
      setCards((prev) =>
        prev.map((c) =>
          c.id === card.id ? { ...c, likedBy } : c
        )
      );
    } finally {
      setBusyReactionId(null);
    }
  };

  const handleToggleBookmark = async (card: ServerCard) => {
    if (!isSignedIn || !serverToken) {
      onRequireSignIn();
      return;
    }
    setBusyReactionId(card.id);
    try {
      const bookmarkedBy = await apiToggleCardBookmark(serverToken, card.id);
      setCards((prev) =>
        prev.map((c) => (c.id === card.id ? { ...c, bookmarkedBy } : c))
      );
    } finally {
      setBusyReactionId(null);
    }
  };

  const handleRemix = (card: ServerCard) => {
    void apiTrackRemix(card.id);
    setCards((prev) =>
      prev.map((c) =>
        c.id === card.id ? { ...c, remixCount: (c.remixCount || 0) + 1 } : c
      )
    );
    onRemixCard(card);
  };

  const handleDownload = async (card: ServerCard) => {
    setDownloadingId(card.id);
    try {
      await exportCardToPng({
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
      });
      void apiTrackCardEvent(card.id, 'export');
      onPromptFeedback();
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-12">
      <div className="mb-6 sm:mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-zinc-200 pb-5 dark:border-[#27272A]">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 mb-1">
            <Globe className="h-3.5 w-3.5" />
            <span>Public Gallery</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
            Explore Cards
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Public cards shared by the LogToCard community. Like, bookmark, remix in Studio, or export as PNG.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-zinc-200/80 liquid-glass-bar p-1 dark:border-white/10">
          {(
            [
              { id: 'recent' as const, label: 'Recent' },
              { id: 'releases' as const, label: 'Releases' },
              { id: 'liked' as const, label: 'Most Liked' },
              { id: 'remixed' as const, label: 'Most Remixed' },
              { id: 'bookmarks' as const, label: 'Bookmarks', hasIcon: true },
            ]
          ).map((tab) => {
            const isTabActive = filterMode === tab.id;
            const bookmarkCount =
              tab.id === 'bookmarks' && currentUserId
                ? cards.filter((c) => (c.bookmarkedBy || []).includes(currentUserId)).length
                : 0;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id === 'bookmarks' && !isSignedIn) {
                    onRequireSignIn();
                    return;
                  }
                  setFilterMode(tab.id);
                }}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  isTabActive
                    ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                {tab.hasIcon && (
                  <Bookmark
                    className={`h-3.5 w-3.5 ${isTabActive ? 'fill-current' : ''}`}
                  />
                )}
                <span>{tab.label}</span>
                {tab.id === 'bookmarks' && isSignedIn && bookmarkCount > 0 && (
                  <span
                    className={`ml-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-mono tabular-nums ${
                      isTabActive
                        ? 'bg-zinc-100 text-zinc-900 dark:bg-zinc-700 dark:text-zinc-100'
                        : 'bg-zinc-200/80 text-zinc-700 dark:bg-white/10 dark:text-zinc-300'
                    }`}
                  >
                    {bookmarkCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <div
          aria-label="Loading public cards"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
        >
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-2xl border liquid-glass p-4 space-y-3.5 animate-pulse"
            >
              <div className="aspect-square w-full rounded-xl bg-zinc-200/70 dark:bg-white/5" />
              <div className="flex items-center justify-between">
                <div className="h-3 w-24 rounded bg-zinc-200/70 dark:bg-white/10" />
                <div className="h-3 w-20 rounded bg-zinc-200/70 dark:bg-white/10" />
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-zinc-200/60 dark:border-white/10">
                <div className="flex gap-1.5">
                  <div className="h-8 w-12 rounded-lg bg-zinc-200/70 dark:bg-white/10" />
                  <div className="h-8 w-8 rounded-lg bg-zinc-200/70 dark:bg-white/10" />
                  <div className="h-8 w-8 rounded-lg bg-zinc-200/70 dark:bg-white/10" />
                </div>
                <div className="h-8 w-24 rounded-lg bg-zinc-200/70 dark:bg-white/10" />
              </div>
            </div>
          ))}
        </div>
      ) : visibleCards.length === 0 ? (
        <div className="rounded-2xl border liquid-glass p-10 text-center">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white">
            {filterMode === 'bookmarks' ? (
              <Bookmark className="h-5 w-5" />
            ) : (
              <Globe className="h-5 w-5" />
            )}
          </div>
          <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {filterMode === 'bookmarks'
              ? !isSignedIn
                ? 'Sign in to view your bookmarked cards'
                : 'No bookmarked cards yet'
              : 'No public cards yet'}
          </p>
          <p className="mt-1 text-xs text-zinc-500 max-w-sm mx-auto">
            {filterMode === 'bookmarks'
              ? !isSignedIn
                ? 'Sign in to save and access your favorite community cards anytime across all your devices.'
                : 'Save community cards to this personal collection by clicking the bookmark icon on any card.'
              : 'Create a card in the Studio and set its visibility to Public to share it here.'}
          </p>
          {filterMode === 'bookmarks' && !isSignedIn && (
            <div className="mt-4">
              <button
                type="button"
                onClick={onRequireSignIn}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-zinc-950 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
              >
                Sign in to view bookmarks
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {visibleCards.map((card) => {
            const theme = CARD_THEMES[card.theme] || CARD_THEMES['midnight-dark'];
            const likedBy = card.likedBy || [];
            const bookmarkedBy = card.bookmarkedBy || [];
            const isLiked = Boolean(currentUserId && likedBy.includes(currentUserId));
            const isBookmarked = Boolean(
              currentUserId && bookmarkedBy.includes(currentUserId)
            );
            const likeCount = likedBy.length;

            return (
              <article
                key={card.id}
                className="motion-interactive-card rounded-2xl border liquid-glass p-4 flex flex-col justify-between gap-3.5 min-w-0 overflow-hidden"
              >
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

                {/* Metadata & Creator Link */}
                <div className="flex items-center justify-between gap-2 text-xs text-zinc-500">
                  <span className="truncate font-medium">
                    {theme.shortName} · {card.aspectRatio}
                  </span>
                  {card.ownerUsername && (
                    <button
                      type="button"
                      onClick={() => onOpenCreatorProfile(card.ownerUsername!)}
                      className="inline-flex min-w-0 items-center gap-1 font-medium text-zinc-700 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white cursor-pointer"
                    >
                      <User className="h-3 w-3 shrink-0" />
                      <span className="truncate">@{card.ownerUsername}</span>
                      {card.ownerIsPro && <ProBadge />}
                    </button>
                  )}
                </div>

                {/* Actions: Like, Bookmark, Expand, Open Link, Remix, Download PNG */}
                <div className="flex flex-wrap items-center justify-between gap-y-2 gap-x-1.5 pt-2 border-t border-zinc-100 dark:border-[#27272A] min-w-0">
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={busyReactionId === card.id}
                      onClick={() => void handleToggleLike(card)}
                      aria-label={isLiked ? 'Unlike card' : 'Like card'}
                      title={isLiked ? 'Unlike' : 'Like'}
                      className={`inline-flex h-8 min-h-[32px] items-center gap-1 rounded-lg border px-2 text-xs font-mono tabular-nums transition-colors cursor-pointer shrink-0 ${
                        isLiked
                          ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                          : 'border-zinc-200 text-zinc-600 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:text-white'
                      }`}
                    >
                      <Heart className={`h-3.5 w-3.5 ${isLiked ? 'fill-current' : ''}`} />
                      {likeCount}
                    </button>

                    <button
                      type="button"
                      disabled={busyReactionId === card.id}
                      onClick={() => void handleToggleBookmark(card)}
                      aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark card'}
                      title={isBookmarked ? 'Bookmarked' : 'Bookmark'}
                      className={`inline-flex h-8 w-8 min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border transition-colors cursor-pointer shrink-0 ${
                        isBookmarked
                          ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                          : 'border-zinc-200 text-zinc-600 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:text-white'
                      }`}
                    >
                      <Bookmark
                        className={`h-3.5 w-3.5 ${isBookmarked ? 'fill-current' : ''}`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => setFullScreenCard(card)}
                      aria-label="Open card in full screen"
                      title="Full screen"
                      className="inline-flex h-8 w-8 min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:text-white cursor-pointer shrink-0"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>

                    <a
                      href={`/c/${encodeURIComponent(card.id)}`}
                      onClick={(e) => {
                        if (onOpenCardPermalink) {
                          e.preventDefault();
                          onOpenCardPermalink(card.id);
                        }
                      }}
                      aria-label="Open dedicated card link"
                      title="Open card link"
                      className="inline-flex h-8 w-8 min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:text-white shrink-0"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                    <button
                      type="button"
                      onClick={() => handleRemix(card)}
                      className="inline-flex h-8 min-h-[32px] items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2 text-xs font-medium text-zinc-900 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Repeat2 className="h-3.5 w-3.5" />
                      Remix
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleDownload(card)}
                      disabled={downloadingId === card.id}
                      className="inline-flex h-8 min-h-[32px] items-center gap-1 rounded-lg bg-[#09090B] px-2.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {downloadingId === card.id ? '...' : 'PNG'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <CardFullScreenModal
        open={Boolean(fullScreenCard)}
        onClose={() => setFullScreenCard(null)}
        card={fullScreenCard}
        title={fullScreenCard?.ownerUsername ? `@${fullScreenCard.ownerUsername}` : 'Explore Card'}
        subtitle={fullScreenCard ? `${(CARD_THEMES[fullScreenCard.theme] || CARD_THEMES['midnight-dark']).shortName} · ${fullScreenCard.aspectRatio}` : undefined}
        permalinkPath={fullScreenCard ? `/c/${encodeURIComponent(fullScreenCard.id)}` : undefined}
        onOpenPermalink={
          fullScreenCard && onOpenCardPermalink
            ? () => onOpenCardPermalink(fullScreenCard.id)
            : undefined
        }
      />
    </section>
  );
};
