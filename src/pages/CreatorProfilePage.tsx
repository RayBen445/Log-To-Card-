import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  AtSign,
  Bookmark,
  Calendar,
  Check,
  Download,
  ExternalLink,
  Globe2,
  Heart,
  Linkedin,
  Loader2,
  Maximize2,
  Repeat2,
  Send,
  UserPlus,
} from 'lucide-react';
import { CardFullScreenModal } from '../components/CardFullScreenModal';
import { CardPreview } from '../components/CardPreview';
import { ProBadge } from '../components/ProBadge';
import { BrandMark } from '../components/BrandLogo';
import {
  apiGetCreatorProfile,
  apiGetCloseFriendStatus,
  apiRecommendCloseFriend,
  apiRequestCloseFriend,
  apiToggleCardBookmark,
  apiToggleCardLike,
  apiTrackCardEvent,
  apiTrackRemix,
  CreatorProfileData,
  ServerCard,
  CloseFriendStatus,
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
  onOpenCardPermalink?: (cardId: string) => void;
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
  onOpenCardPermalink,
  onRequireSignIn,
  onPromptFeedback,
}) => {
  const [profile, setProfile] = useState<CreatorProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [fullScreenCard, setFullScreenCard] = useState<ServerCard | null>(null);
  const [sortBy, setSortBy] = useState<'recent' | 'likes' | 'views' | 'remixes'>('recent');
  const [closeFriendStatus, setCloseFriendStatus] = useState<CloseFriendStatus | null>(null);
  const [closeFriendBusy, setCloseFriendBusy] = useState(false);
  const [closeFriendMessage, setCloseFriendMessage] = useState<string | null>(null);
  const [candidateUsername, setCandidateUsername] = useState('');

  const sortedCards = useMemo(() => {
    if (!profile) return [];
    const { cards, creator } = profile;
    const featuredCardIds = creator.featuredCardIds || [];
    return [...cards].sort((a, b) => {
      const aFeaturedIndex = featuredCardIds.indexOf(a.id);
      const bFeaturedIndex = featuredCardIds.indexOf(b.id);
      if (aFeaturedIndex >= 0 || bFeaturedIndex >= 0) {
        if (aFeaturedIndex < 0) return 1;
        if (bFeaturedIndex < 0) return -1;
        if (aFeaturedIndex !== bFeaturedIndex) return aFeaturedIndex - bFeaturedIndex;
      }
      if (sortBy === 'likes') {
        return (b.likedBy?.length || 0) - (a.likedBy?.length || 0);
      }
      if (sortBy === 'views') return (b.viewCount || 0) - (a.viewCount || 0);
      if (sortBy === 'remixes') return (b.remixCount || 0) - (a.remixCount || 0);
      return 0;
    });
  }, [profile, sortBy]);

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

  useEffect(() => {
    let active = true;
    setCloseFriendStatus(null);
    if (!isSignedIn || !serverToken) return;
    void apiGetCloseFriendStatus(serverToken, username)
      .then((status) => {
        if (active) setCloseFriendStatus(status);
      })
      .catch(() => {
        if (active) setCloseFriendStatus(null);
      });
    return () => {
      active = false;
    };
  }, [isSignedIn, serverToken, username]);

  const handleCloseFriendRequest = async () => {
    if (!serverToken) {
      onRequireSignIn();
      return;
    }
    setCloseFriendBusy(true);
    setCloseFriendMessage(null);
    try {
      await apiRequestCloseFriend(serverToken, username);
      setCloseFriendMessage('Request sent. The creator will decide whether to approve it.');
      setCloseFriendStatus((current) =>
        current ? { ...current, requestStatus: 'pending', canRequest: false } : current
      );
    } catch (err) {
      setCloseFriendMessage(err instanceof Error ? err.message : 'Could not send request.');
    } finally {
      setCloseFriendBusy(false);
    }
  };

  const handleRecommendCandidate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!serverToken) return;
    setCloseFriendBusy(true);
    setCloseFriendMessage(null);
    try {
      await apiRecommendCloseFriend(serverToken, username, candidateUsername);
      setCandidateUsername('');
      setCloseFriendMessage(`Recommended @${candidateUsername.trim().replace(/^@/, '')}.`);
    } catch (err) {
      setCloseFriendMessage(err instanceof Error ? err.message : 'Could not send recommendation.');
    } finally {
      setCloseFriendBusy(false);
    }
  };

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
  const featuredCardIds = creator.featuredCardIds || [];
  const totalExports = cards.reduce((total, card) => total + (card.exportCount || 0), 0);
  const socialLinks = [
    creator.socialLinks?.website
      ? { href: creator.socialLinks.website, label: 'Website', Icon: Globe2 }
      : null,
    creator.socialLinks?.x
      ? { href: creator.socialLinks.x, label: 'X', Icon: AtSign }
      : null,
    creator.socialLinks?.linkedin
      ? { href: creator.socialLinks.linkedin, label: 'LinkedIn', Icon: Linkedin }
      : null,
  ].filter((link) => link !== null);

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

      <div className="overflow-hidden rounded-3xl border liquid-glass">
        <div className="relative h-24 bg-gradient-to-r from-zinc-950 via-zinc-800 to-zinc-700 dark:from-[#16161B] dark:via-[#222229] dark:to-zinc-800">
          <div aria-hidden="true" className="absolute inset-0 studio-hairline-grid opacity-30" />
        </div>
        <div className="grid gap-6 p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div className="flex min-w-0 items-start gap-4">
            <div className="relative z-10 -mt-12 flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-3xl border-4 border-white bg-zinc-950 text-2xl font-bold text-white shadow-sm dark:border-[#121215] dark:bg-white dark:text-[#09090B]">
              {creator.profilePhotoUrl ? (
                <img
                  src={creator.profilePhotoUrl}
                  alt={`${creator.fullName} profile`}
                  className="h-full w-full object-cover"
                />
              ) : creator.username.toLowerCase() === 'logtocard' ? (
                <BrandMark variant="seal" size={38} className="!text-white dark:!text-[#09090B]" />
              ) : (
                creator.username.charAt(0).toUpperCase()
              )}
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                {creator.fullName}
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                <span className="inline-flex items-center gap-1.5 font-mono font-medium text-zinc-700 dark:text-zinc-300">
                  @{creator.username}
                  {creator.username.toLowerCase() === 'logtocard' ? (
                    <span className="inline-flex items-center gap-1.5">
                      <ProBadge official />
                      <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        Official Verified
                      </span>
                    </span>
                  ) : (
                    creator.isPro && <ProBadge />
                  )}
                </span>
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
              {socialLinks.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {socialLinks.map(({ href, label, Icon }) => (
                    <a
                      key={label}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200/80 liquid-glass-bar px-3 text-xs font-medium text-zinc-700 hover:text-zinc-950 dark:border-white/10 dark:text-zinc-300 dark:hover:text-white"
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </a>
                  ))}
                </div>
              )}
              {isSignedIn && serverToken && closeFriendStatus && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {closeFriendStatus.isCloseFriend ? (
                    <span className="inline-flex min-h-9 items-center rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      Close Friend
                    </span>
                  ) : closeFriendStatus.requestStatus === 'pending' ? (
                    <span className="inline-flex min-h-9 items-center rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-600 dark:border-[#3F3F46] dark:text-zinc-300">
                      Request pending
                    </span>
                  ) : closeFriendStatus.canRequest ? (
                    <button
                      type="button"
                      disabled={closeFriendBusy}
                      onClick={() => void handleCloseFriendRequest()}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white dark:bg-white dark:text-[#09090B] disabled:opacity-50"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Request Close Friend
                    </button>
                  ) : (
                    <span className="text-xs text-zinc-500">
                      {!closeFriendStatus.requestsEnabled
                        ? 'This creator is not accepting Close Friend requests.'
                        : closeFriendStatus.retryAfterMs > 0
                          ? `You can request again in ${Math.ceil(
                              closeFriendStatus.retryAfterMs / (24 * 60 * 60 * 1000)
                            )} days.`
                          : closeFriendStatus.requestStatus === 'declined'
                            ? 'Your previous request was declined.'
                            : `Close Friend access requires ${closeFriendStatus.remixThreshold} remixes and a recommendation (${closeFriendStatus.remixCount}/${closeFriendStatus.remixThreshold}).`}
                    </span>
                  )}
                  {closeFriendStatus.canRecommend && (
                    <form
                      onSubmit={(event) => void handleRecommendCandidate(event)}
                      className="flex min-w-0 flex-wrap gap-2"
                    >
                      <input
                        type="text"
                        maxLength={24}
                        value={candidateUsername}
                        onChange={(event) => setCandidateUsername(event.target.value)}
                        placeholder="Username to recommend"
                        aria-label="Username to recommend"
                        className="min-h-9 w-44 max-w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs text-zinc-950 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
                      />
                      <button
                        type="submit"
                        disabled={closeFriendBusy || !candidateUsername.trim()}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 text-xs font-medium text-zinc-700 dark:border-[#3F3F46] dark:text-zinc-300 disabled:opacity-50"
                      >
                        <Send className="h-3 w-3" />
                        Recommend
                      </button>
                    </form>
                  )}
                  {closeFriendMessage && (
                    <span role="status" className="w-full text-xs text-zinc-500">
                      {closeFriendMessage}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2 lg:border-l lg:border-zinc-200 lg:pl-6 dark:lg:border-[#27272A]">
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
            <div>
              <div className="text-[11px] text-zinc-500">Exports</div>
              <div className="mt-0.5 text-lg font-bold tabular-nums text-zinc-950 dark:text-white">
                {totalExports}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Public Cards Grid */}
      <div className="mt-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold text-zinc-950 dark:text-white">
                @{creator.username}&apos;s cards
              </h2>
              {featuredCardIds.length > 0 && (
                <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  · Featured first
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              Browse public work and see what the community is engaging with.
            </p>
          </div>
          {cards.length > 0 && (
            <label className="flex items-center gap-2 text-xs text-zinc-500">
              <ArrowUpDown className="h-3.5 w-3.5" />
              Sort
              <select
                aria-label="Sort public cards"
                value={sortBy}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  if (
                    value === 'recent' ||
                    value === 'likes' ||
                    value === 'views' ||
                    value === 'remixes'
                  ) {
                    setSortBy(value);
                  }
                }}
                className="min-h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-800 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200"
              >
                <option value="recent">Recent</option>
                <option value="likes">Most liked</option>
                <option value="views">Most viewed</option>
                <option value="remixes">Most remixed</option>
              </select>
            </label>
          )}
        </div>
        {cards.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-200 p-10 text-center text-sm text-zinc-500 dark:border-[#27272A]">
            @{creator.username} has not shared any public cards yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {sortedCards.map((card) => {
              const isFeatured = featuredCardIds.includes(card.id);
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

                  <div className="flex items-center justify-between gap-2 text-xs text-zinc-500">
                    <span className="flex min-w-0 items-center gap-2">
                      {isFeatured && (
                        <span className="shrink-0 rounded-md bg-zinc-950 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wide text-white dark:bg-white dark:text-[#09090B]">
                          Featured
                        </span>
                      )}
                      <span className="truncate font-medium">
                        {theme.shortName} · {card.aspectRatio}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums">
                      {card.exportCount || 0} exports
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-y-2 gap-x-1.5 pt-2 border-t border-zinc-100 dark:border-[#27272A] min-w-0">
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleLike(card)}
                        title={isLiked ? 'Unlike' : 'Like'}
                        aria-label={isLiked ? 'Unlike card' : 'Like card'}
                        className={`inline-flex h-8 min-h-[32px] items-center gap-1 rounded-lg border px-2 text-xs font-mono tabular-nums transition-colors cursor-pointer shrink-0 ${
                          isLiked
                            ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                            : 'border-zinc-200 text-zinc-600 dark:border-[#27272A] dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                        }`}
                      >
                        <Heart className={`h-3.5 w-3.5 ${isLiked ? 'fill-current' : ''}`} />
                        {likedBy.length}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleBookmark(card)}
                        title={isBookmarked ? 'Bookmarked' : 'Bookmark'}
                        aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark card'}
                        className={`inline-flex h-8 w-8 min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border transition-colors cursor-pointer shrink-0 ${
                          isBookmarked
                            ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                            : 'border-zinc-200 text-zinc-600 dark:border-[#27272A] dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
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
                        onClick={() => {
                          void apiTrackRemix(card.id);
                          onRemixCard(card);
                        }}
                        className="inline-flex h-8 min-h-[32px] items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2 text-xs font-medium text-zinc-900 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Repeat2 className="h-3.5 w-3.5" />
                        Remix
                      </button>
                      <button
                        type="button"
                        disabled={downloadingId === card.id}
                        onClick={() => void handleDownload(card)}
                        className="inline-flex h-8 min-h-[32px] items-center gap-1 rounded-lg bg-[#09090B] px-2.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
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
      </div>

      <CardFullScreenModal
        open={Boolean(fullScreenCard)}
        onClose={() => setFullScreenCard(null)}
        card={fullScreenCard}
        title={`@${creator.username}`}
        subtitle={
          fullScreenCard
            ? `${(CARD_THEMES[fullScreenCard.theme] || CARD_THEMES['midnight-dark']).shortName} · ${fullScreenCard.aspectRatio}`
            : undefined
        }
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
