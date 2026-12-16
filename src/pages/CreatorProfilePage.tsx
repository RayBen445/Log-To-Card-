import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Calendar,
  Download,
  Heart,
  Loader2,
  Repeat2,
} from 'lucide-react';
import { CardPreview } from '../components/CardPreview';
import {
  apiGetCreatorProfile,
  apiToggleCardBookmark,
  apiToggleCardLike,
  apiTrackCardEvent,
  apiTrackRemix,
  CreatorProfileData,
  ServerCard,
} from '../services/cardRepository';
import { CARD_THEMES } from '../types/card';
import { exportCardToPng } from '../utils/exportCardPng';

interface CreatorProfilePageProps {
  username: string;
  currentUserId?: string | null;
  serverToken?: string | null;
  isSignedIn: boolean;
  onBackExplore: () => void;
  onRemixCard: (card: ServerCard) => void;
  onRequireSignIn: () => void;
  onPromptFeedback: () => void;
}

export const CreatorProfilePage: React.FC<CreatorProfilePageProps> = ({
  username,
  currentUserId,
  serverToken,
  isSignedIn,
  onBackExplore,
  onRemixCard,
  onRequireSignIn,
  onPromptFeedback,
}) => {
  const [profile, setProfile] = useState<CreatorProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void apiGetCreatorProfile(username)
      .then((res) => {
        if (active) setProfile(res);
      })
      .catch((err) => {
        if (active) {
          setProfile(null);
          setError(err instanceof Error ? err.message : 'Creator profile not found.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [username]);

  const handleToggleLike = async (card: ServerCard) => {
    if (!isSignedIn || !serverToken) {
      onRequireSignIn();
      return;
    }
    const likedBy = await apiToggleCardLike(serverToken, card.id);
    setProfile((prev) =>
      prev
        ? {
            ...prev,
            cards: prev.cards.map((c) =>
              c.id === card.id ? { ...c, likedBy } : c
            ),
          }
        : null
    );
  };

  const handleToggleBookmark = async (card: ServerCard) => {
    if (!isSignedIn || !serverToken) {
      onRequireSignIn();
      return;
    }
    const bookmarkedBy = await apiToggleCardBookmark(serverToken, card.id);
    setProfile((prev) =>
      prev
        ? {
            ...prev,
            cards: prev.cards.map((c) =>
              c.id === card.id ? { ...c, bookmarkedBy } : c
            ),
          }
        : null
    );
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
        showWatermark: true,
        layout: card.layout,
      });
      void apiTrackCardEvent(card.id, 'export');
      onPromptFeedback();
    } finally {
      setDownloadingId(null);
    }
  };

  if (loading) {
    return (
      <section className="mx-auto w-full max-w-6xl px-4 py-16 text-center text-sm text-zinc-500">
        <div className="inline-flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading @{username}...
        </div>
      </section>
    );
  }

  if (error || !profile) {
    return (
      <section className="mx-auto w-full max-w-2xl px-4 py-12">
        <button
          type="button"
          onClick={onBackExplore}
          className="mb-6 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Explore
        </button>
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-[#27272A] dark:bg-[#121215]">
          <h1 className="text-xl font-bold text-zinc-950 dark:text-[#FAFAFA]">
            @{username} not found
          </h1>
          <p className="mt-2 text-sm text-zinc-500">
            {error || 'This creator profile does not exist or has no public profile yet.'}
          </p>
        </div>
      </section>
    );
  }

  const { creator, cards } = profile;

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-12">
      <button
        type="button"
        onClick={onBackExplore}
        className="mb-5 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Explore
      </button>

      {/* Profile Header */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-8 dark:border-[#27272A] dark:bg-[#121215]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-start gap-4 min-w-0">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-zinc-950 text-xl font-bold text-white dark:bg-white dark:text-[#09090B]">
              {creator.username.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA] truncate">
                {creator.fullName}
              </h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                <span className="font-mono font-medium text-zinc-700 dark:text-zinc-300">
                  @{creator.username}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3 w-3" />
                  Joined {new Date(creator.joinedAt).toLocaleDateString()}
                </span>
              </div>
              {creator.bio && (
                <p className="mt-2.5 text-sm text-zinc-600 dark:text-zinc-400 max-w-xl">
                  {creator.bio}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-t sm:border-t-0 sm:border-l border-zinc-200 pt-4 sm:pt-0 sm:pl-6 dark:border-[#27272A] shrink-0">
            <div>
              <div className="text-[11px] text-zinc-500">Public Cards</div>
              <div className="mt-0.5 text-lg font-bold tabular-nums text-zinc-950 dark:text-white">
                {creator.publicCount}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-zinc-500">Likes</div>
              <div className="mt-0.5 text-lg font-bold tabular-nums text-zinc-950 dark:text-white">
                {creator.totalLikes}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-zinc-500">Views</div>
              <div className="mt-0.5 text-lg font-bold tabular-nums text-zinc-950 dark:text-white">
                {creator.totalViews}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-zinc-500">Remixes</div>
              <div className="mt-0.5 text-lg font-bold tabular-nums text-zinc-950 dark:text-white">
                {creator.totalRemixes}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Public Cards Grid */}
      <div className="mt-6">
        {cards.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-200 p-10 text-center text-sm text-zinc-500 dark:border-[#27272A]">
            @{creator.username} has not shared any public cards yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {cards.map((card) => {
              const theme = CARD_THEMES[card.theme] || CARD_THEMES['midnight-dark'];
              const likedBy = card.likedBy || [];
              const bookmarkedBy = card.bookmarkedBy || [];
              const isLiked = Boolean(currentUserId && likedBy.includes(currentUserId));
              const isBookmarked = Boolean(
                currentUserId && bookmarkedBy.includes(currentUserId)
              );

              return (
                <article
                  key={card.id}
                  className="rounded-2xl border border-zinc-200 bg-white p-4 flex flex-col justify-between gap-3.5 dark:border-[#27272A] dark:bg-[#121215] min-w-0"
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
                      showWatermark: true,
                      layout: card.layout,
                    }}
                  />

                  <div className="flex items-center justify-between gap-2 text-xs text-zinc-500">
                    <span className="truncate font-medium">
                      {theme.shortName} · {card.aspectRatio}
                    </span>
                    <span className="font-mono tabular-nums">
                      {card.exportCount || 0} exports
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-zinc-100 dark:border-[#27272A]">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleToggleLike(card)}
                        className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-xs font-mono tabular-nums cursor-pointer ${
                          isLiked
                            ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                            : 'border-zinc-200 text-zinc-600 dark:border-[#27272A] dark:text-zinc-400'
                        }`}
                      >
                        <Heart className={`h-3.5 w-3.5 ${isLiked ? 'fill-current' : ''}`} />
                        {likedBy.length}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleBookmark(card)}
                        className={`inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border cursor-pointer ${
                          isBookmarked
                            ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                            : 'border-zinc-200 text-zinc-600 dark:border-[#27272A] dark:text-zinc-400'
                        }`}
                        aria-label="Bookmark card"
                      >
                        <Bookmark
                          className={`h-3.5 w-3.5 ${isBookmarked ? 'fill-current' : ''}`}
                        />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          void apiTrackRemix(card.id);
                          onRemixCard(card);
                        }}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-medium text-zinc-900 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white cursor-pointer"
                      >
                        <Repeat2 className="h-3.5 w-3.5" />
                        Remix
                      </button>
                      <button
                        type="button"
                        disabled={downloadingId === card.id}
                        onClick={() => void handleDownload(card)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#09090B] px-2.5 text-xs font-semibold text-white dark:bg-white dark:text-[#09090B] cursor-pointer disabled:opacity-60"
                      >
                        <Download className="h-3.5 w-3.5" />
                        PNG
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
