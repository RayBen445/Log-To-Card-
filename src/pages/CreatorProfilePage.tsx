import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  AtSign,
  Bookmark,
  Calendar,
  Check,
  Code2,
  Download,
  ExternalLink,
  Flag,
  Globe2,
  Heart,
  Linkedin,
  Loader2,
  Lock,
  Maximize2,
  Repeat2,
  Send,
  Share2,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { AppSelect } from '../components/AppSelect';
import { CardFullScreenModal } from '../components/CardFullScreenModal';
import { CardPreview } from '../components/CardPreview';
import { EmbedCodeModal } from '../components/EmbedCodeModal';
import { UserBadges, VerifiedBadge } from '../components/VerifiedBadge';
import { AffiliationBadges } from '../components/AffiliationBadges';
import { ReportModal } from '../components/ReportModal';
import { ShareCreatorCardModal } from '../components/ShareCreatorCardModal';
import { BrandMark } from '../components/BrandLogo';
import { ScratchCardCanvas } from '../components/ScratchCardCanvas';
import {
  apiGetCreatorProfile,
  apiGetCloseFriendStatus,
  apiRecommendCloseFriend,
  apiRequestCloseFriend,
  apiToggleCardBookmark,
  apiToggleCardLike,
  apiTrackCardEvent,
  apiTrackRemix,
  apiTrackScratchReveal,
  CreatorProfileData,
  PublicScratchCardRecord,
  ServerCard,
  CloseFriendStatus,
} from '../services/cardRepository';
import { CARD_THEMES, resolveCardLayout } from '../types/card';
import { exportCardToPng } from '../utils/exportCardPng';

interface CreatorProfilePageProps {
  username: string;
  currentUserId?: string | null;
  currentUsername?: string | null;
  serverToken?: string | null;
  isSignedIn: boolean;
  onBackExplore: () => void;
  onRemixCard: (card: ServerCard) => void;
  onOpenCardPermalink?: (cardId: string) => void;
  onOpenScratchCard?: (scratchCardId: string) => void;
  onOpenCreatorProfile?: (username: string) => void;
  onOpenTeamProfile?: (teamSlug: string) => void;
  onRequireSignIn: () => void;
  onPromptFeedback: () => void;
}

export const CreatorProfilePage: React.FC<CreatorProfilePageProps> = ({
  username,
  currentUserId,
  currentUsername,
  serverToken,
  isSignedIn,
  onBackExplore,
  onRemixCard,
  onOpenCardPermalink,
  onOpenScratchCard,
  onOpenCreatorProfile,
  onOpenTeamProfile,
  onRequireSignIn,
  onPromptFeedback,
}) => {
  const [profile, setProfile] = useState<CreatorProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [fullScreenCard, setFullScreenCard] = useState<ServerCard | null>(null);
  const [embedTarget, setEmbedTarget] = useState<{
    type: 'card' | 'scratch';
    id: string;
    title: string;
  } | null>(null);
  const [reportTarget, setReportTarget] = useState<{
    targetType: 'user' | 'card' | 'scratch_card';
    targetId: string;
    targetLabel: string;
  } | null>(null);
  const [revealedScratchIds, setRevealedScratchIds] = useState<Record<string, boolean>>({});
  const trackedScratchRevealsRef = useRef<Set<string>>(new Set());
  const [sortBy, setSortBy] = useState<'recent' | 'likes' | 'views' | 'remixes'>('recent');
  const [closeFriendStatus, setCloseFriendStatus] = useState<CloseFriendStatus | null>(null);
  const [closeFriendBusy, setCloseFriendBusy] = useState(false);
  const [closeFriendMessage, setCloseFriendMessage] = useState<string | null>(null);
  const [candidateUsername, setCandidateUsername] = useState('');
  const [coverImageFailed, setCoverImageFailed] = useState(false);
  const [activeTab, setActiveTab] = useState<'cards' | 'scratch' | 'friends'>('cards');
  const [shareOpen, setShareOpen] = useState(false);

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
    setCoverImageFailed(false);
    setCloseFriendMessage(null);
    setCandidateUsername('');
    setRevealedScratchIds({});
    setSortBy('recent');
    setActiveTab('cards');
    setShareOpen(false);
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
    setCoverImageFailed(false);
  }, [profile?.creator.coverPhotoUrl]);

  useEffect(() => {
    let active = true;
    setCloseFriendStatus(null);
  if (!isSignedIn || !serverToken || username.toLowerCase() === 'logtocard') return;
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
        ownerUsername: card.ownerUsername ?? creator.username,
        ownerIsVerified: card.ownerIsVerified ?? creator.isVerified,
        ownerIsPro: card.ownerIsPro ?? creator.isPro,
        ownerIsOfficial:
          card.ownerIsOfficial ?? creator.username.toLowerCase() === 'logtocard',
        ownerOfficialBadge: card.ownerOfficialBadge,
        ownerPreferredBadge: card.ownerPreferredBadge,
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

  const { creator, cards, scratchCards = [] } = profile;
  const isOfficialAccount = creator.username.toLowerCase() === 'logtocard';
  if (creator.accountStatus === 'suspended' || creator.accountStatus === 'banned') {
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
        <div className="rounded-3xl border border-zinc-200 bg-white p-8 text-center dark:border-[#27272A] dark:bg-[#121215]">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="text-xl font-bold text-zinc-950 dark:text-[#FAFAFA]">
            @{creator.username} is {creator.accountStatus === 'banned' ? 'banned' : 'suspended'}
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-zinc-500">
            {creator.accountStatus === 'banned'
              ? 'This account has been permanently banned and its profile is no longer available.'
              : 'This account is currently suspended pending administrator review.'}
          </p>
        </div>
      </section>
    );
  }
  const featuredCardIds = creator.featuredCardIds || [];
  const featuredCards = sortedCards.filter((c) => featuredCardIds.includes(c.id));
  const nonFeaturedCards = sortedCards.filter((c) => !featuredCardIds.includes(c.id));
  const coverPosClass =
    creator.coverPhotoPosition === 'top'
      ? 'object-top'
      : creator.coverPhotoPosition === 'bottom'
        ? 'object-bottom'
        : 'object-center';
  const profileUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/@${encodeURIComponent(creator.username)}`
      : `/@${encodeURIComponent(creator.username)}`;
  const isOwnProfile = Boolean(
    closeFriendStatus?.isOwnProfile ||
      (isSignedIn &&
        currentUsername &&
        creator.username.toLowerCase() === currentUsername.toLowerCase())
  );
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

  const renderCardTile = (card: ServerCard, spotlight = false) => {
    const isFeatured = featuredCardIds.includes(card.id);
    const theme = CARD_THEMES[card.theme] || CARD_THEMES['midnight-dark'];
    const likedBy = card.likedBy || [];
    const bookmarkedBy = card.bookmarkedBy || [];
    const isLiked = Boolean(currentUserId && likedBy.includes(currentUserId));
    const isBookmarked = Boolean(currentUserId && bookmarkedBy.includes(currentUserId));

    return (
      <article
        key={card.id}
        className={`motion-interactive-card rounded-2xl border liquid-glass p-4 flex flex-col justify-between gap-3.5 min-w-0 overflow-hidden ${
          spotlight ? 'sm:p-5 ring-1 ring-zinc-950/10 dark:ring-white/15' : ''
        }`}
      >
        <CardPreview
          pulseKey={0}
          interactiveLinks
          ownerBadge={{
            username: card.ownerUsername ?? creator.username,
            isVerified: card.ownerIsVerified ?? creator.isVerified,
            isPro: card.ownerIsPro ?? creator.isPro,
            isOfficial:
              card.ownerIsOfficial ?? creator.username.toLowerCase() === 'logtocard',
            officialBadge: card.ownerOfficialBadge,
            preferredBadge: card.ownerPreferredBadge,
          }}
          attributionHref={`/@${encodeURIComponent(creator.username)}`}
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
              <span className="shrink-0 font-semibold text-zinc-950 dark:text-white">
                Featured ·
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
              <Bookmark className={`h-3.5 w-3.5 ${isBookmarked ? 'fill-current' : ''}`} />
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
            <button
              type="button"
              onClick={() =>
                setEmbedTarget({
                  type: 'card',
                  id: card.id,
                  title: card.quote.slice(0, 80),
                })
              }
              aria-label="Embed card"
              title="Embed on website"
              className="inline-flex h-8 w-8 min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:text-white cursor-pointer shrink-0"
            >
              <Code2 className="h-3.5 w-3.5" />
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
  };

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

      <div className="overflow-hidden rounded-3xl border border-zinc-200/90 bg-white shadow-sm dark:border-white/10 dark:bg-[#121215]">
        {/* Full-bleed cover backdrop hero with foreground profile */}
        <div className="relative overflow-hidden bg-gradient-to-br from-[#09090B] via-[#18181B] to-[#27272A]">
          {creator.coverPhotoUrl && !coverImageFailed ? (
            <>
              <img
                src={creator.coverPhotoUrl}
                alt={`${creator.fullName} cover background`}
                referrerPolicy="no-referrer"
                onError={() => setCoverImageFailed(true)}
                className={`pointer-events-none absolute inset-0 block h-full w-full object-cover ${coverPosClass}`}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#09090B]/92 via-[#09090B]/60 to-[#09090B]/30"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#09090B]/70 via-[#09090B]/25 to-transparent"
              />
            </>
          ) : (
            <>
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 studio-hairline-grid opacity-30" />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#09090B]/80 via-transparent to-white/[0.03]"
              />
            </>
          )}

          <div className="relative z-10 flex min-h-[250px] flex-col justify-end gap-5 p-5 sm:min-h-[300px] sm:p-8 lg:p-10">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-end sm:gap-5">
                <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white/10 text-2xl font-bold text-white ring-2 ring-white/25 shadow-lg sm:h-24 sm:w-24 sm:text-3xl">
                  {creator.profilePhotoUrl ? (
                    <img
                      src={creator.profilePhotoUrl}
                      alt={`${creator.fullName} profile`}
                      referrerPolicy="no-referrer"
                      className="block h-full w-full object-cover"
                    />
                  ) : creator.username.toLowerCase() === 'logtocard' ? (
                    <BrandMark variant="seal" size={42} className="!text-white" />
                  ) : (
                    creator.username.charAt(0).toUpperCase()
                  )}
                </div>

                <div className="min-w-0 space-y-2">
                  <h1 className="font-display text-2xl font-bold tracking-tight text-white text-balance sm:text-3xl">
                    {creator.fullName}
                  </h1>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/75">
                    <span className="inline-flex items-center gap-1.5 font-mono font-medium text-white">
                      @{creator.username}
                      {creator.username.toLowerCase() === 'logtocard' ? (
                        <span className="inline-flex items-center gap-1.5">
                          <UserBadges
                            isOfficial
                            isPro={creator.isPro}
                            verifiedAtMs={creator.verifiedAtMs}
                            verifiedSinceLabel={creator.verifiedSinceLabel}
                            size={21}
                          />
                          <AffiliationBadges
                            affiliations={
                              creator.affiliations && creator.affiliations.length > 0
                                ? creator.affiliations
                                : creator.affiliation
                                  ? [creator.affiliation]
                                  : []
                            }
                            creatorName={creator.fullName || `@${creator.username}`}
                            size={20}
                            onOpenTeamProfile={onOpenTeamProfile}
                          />
                          <span className="font-sans text-[11px] font-semibold text-amber-300">
                            Official Account
                            {creator.verifiedSinceLabel ? ` · ${creator.verifiedSinceLabel}` : ''}
                          </span>
                        </span>
                      ) : (
                        <>
                          <UserBadges
                            isVerified={creator.isVerified}
                            isPro={creator.isPro}
                            verifiedAtMs={creator.verifiedAtMs}
                            verifiedSinceLabel={creator.verifiedSinceLabel}
                            size={21}
                          />
                          <AffiliationBadges
                            affiliations={
                              creator.affiliations && creator.affiliations.length > 0
                                ? creator.affiliations
                                : creator.affiliation
                                  ? [creator.affiliation]
                                  : []
                            }
                            creatorName={creator.fullName || `@${creator.username}`}
                            size={20}
                            onOpenTeamProfile={onOpenTeamProfile}
                          />
                          {creator.isVerified && creator.verifiedSinceLabel && (
                            <span className="font-sans text-[11px] font-semibold text-blue-300">
                              Verified · {creator.verifiedSinceLabel}
                            </span>
                          )}
                        </>
                      )}
                    </span>
                    <span aria-hidden="true" className="text-white/40">
                      ·
                    </span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Calendar className="h-3 w-3 text-white/60" />
                      Joined {new Date(creator.joinedAt).toLocaleDateString()}
                    </span>
                  </div>
                  {creator.bio && (
                    <p className="max-w-2xl text-sm leading-relaxed text-white/85">
                      {creator.bio}
                    </p>
                  )}
                  {((creator.affiliations && creator.affiliations.length > 0) ||
                    creator.affiliation) && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {(creator.affiliations && creator.affiliations.length > 0
                        ? creator.affiliations
                        : creator.affiliation
                          ? [creator.affiliation]
                          : []
                      ).map((aff) => (
                        <a
                          key={aff.teamId}
                          href={`/team/${encodeURIComponent(aff.teamSlug)}`}
                          onClick={(e) => {
                            if (onOpenTeamProfile) {
                              e.preventDefault();
                              onOpenTeamProfile(aff.teamSlug);
                            }
                          }}
                          className="inline-flex min-h-8 items-center gap-2 rounded-lg border border-white/20 bg-black/35 px-2.5 py-1 text-xs font-medium text-white/95 transition-colors hover:border-white/45 hover:bg-black/55"
                        >
                          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded border border-white/25 bg-white/10 text-[10px] font-bold">
                            {aff.avatarUrl ? (
                              <img
                                src={aff.avatarUrl}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              aff.teamName.charAt(0).toUpperCase()
                            )}
                          </span>
                          <span>{aff.teamName}</span>
                          <VerifiedBadge
                            variant={aff.badgeVariant}
                            size={14}
                            interactive={false}
                          />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
                {socialLinks.map(({ href, label, Icon }) => (
                  <a
                    key={label}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/20 bg-black/35 px-3 text-xs font-medium text-white/90 transition-colors hover:border-white/40 hover:bg-black/55 hover:text-white whitespace-nowrap shrink-0"
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </a>
                ))}
                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/25 bg-white/15 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/25 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Share
                </button>
              </div>
            </div>

            {!isOfficialAccount &&
              (!isOwnProfile ||
                (isSignedIn && serverToken && closeFriendStatus?.canRecommend) ||
                Boolean(closeFriendMessage)) && (
              <div className="flex flex-wrap items-center gap-2.5 border-t border-white/15 pt-4">
                {isOwnProfile ? null : isSignedIn && serverToken && closeFriendStatus ? (
                  closeFriendStatus.isCloseFriend ? (
                    <span className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-3.5 text-xs font-semibold text-emerald-100 whitespace-nowrap shrink-0">
                      <Check className="h-3.5 w-3.5" />
                      Close Friend
                    </span>
                  ) : closeFriendStatus.requestStatus === 'pending' ? (
                    <span className="inline-flex min-h-10 items-center rounded-lg border border-white/20 bg-black/30 px-3.5 text-xs font-medium text-white/85 whitespace-nowrap shrink-0">
                      Request pending
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={closeFriendBusy || !closeFriendStatus.canRequest}
                      onClick={() => void handleCloseFriendRequest()}
                      title={
                        closeFriendStatus.canRequest
                          ? `Send a Close Friend request to @${creator.username}`
                          : !closeFriendStatus.requestsEnabled
                            ? 'Not accepting Close Friend requests'
                            : `Remix ${closeFriendStatus.remixThreshold} card${closeFriendStatus.remixThreshold === 1 ? '' : 's'} to unlock (${closeFriendStatus.remixCount}/${closeFriendStatus.remixThreshold})`
                      }
                      className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        closeFriendStatus.canRequest
                          ? 'bg-white text-[#09090B] hover:bg-zinc-200 cursor-pointer'
                          : 'border border-white/15 bg-black/25 text-white/50 cursor-not-allowed'
                      }`}
                    >
                      {closeFriendStatus.canRequest ? (
                        <UserPlus className="h-3.5 w-3.5" />
                      ) : (
                        <Lock className="h-3.5 w-3.5" />
                      )}
                      Request Close Friend
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={onRequireSignIn}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-white px-4 text-xs font-semibold text-[#09090B] transition-colors hover:bg-zinc-200 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Request Close Friend
                  </button>
                )}

                {!isOwnProfile && !isOfficialAccount && (
                  <button
                    type="button"
                    onClick={() =>
                      setReportTarget({
                        targetType: 'user',
                        targetId: creator.username,
                        targetLabel: `@${creator.username}`,
                      })
                    }
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-white/20 bg-black/35 px-3 text-xs font-medium text-white/80 transition-colors hover:border-red-400/50 hover:bg-red-500/20 hover:text-red-100 cursor-pointer whitespace-nowrap shrink-0"
                    title={`Report @${creator.username}`}
                  >
                    <Flag className="h-3.5 w-3.5" />
                    Report
                  </button>
                )}

                {isSignedIn && serverToken && closeFriendStatus?.canRecommend && (
                  <form
                    onSubmit={(event) => void handleRecommendCandidate(event)}
                    className="flex min-w-0 flex-wrap items-center gap-2 sm:ml-auto"
                  >
                    <input
                      type="text"
                      maxLength={24}
                      value={candidateUsername}
                      onChange={(event) => setCandidateUsername(event.target.value)}
                      placeholder="Username to recommend"
                      aria-label="Username to recommend"
                      className="min-h-10 w-44 max-w-full rounded-lg border border-white/25 bg-black/45 px-3 text-xs text-white placeholder:text-white/55 focus:border-white/60 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={closeFriendBusy || !candidateUsername.trim()}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-white/25 bg-black/35 px-3 text-xs font-medium text-white transition-colors hover:bg-black/55 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Recommend
                    </button>
                  </form>
                )}

                {!isOwnProfile &&
                  isSignedIn &&
                  serverToken &&
                  closeFriendStatus &&
                  !closeFriendStatus.isCloseFriend &&
                  closeFriendStatus.requestStatus !== 'pending' &&
                  !closeFriendStatus.canRequest && (
                    <span className="w-full text-[11px] text-white/75">
                      {!closeFriendStatus.requestsEnabled
                        ? 'This creator is not accepting Close Friend requests.'
                        : closeFriendStatus.retryAfterMs > 0
                          ? `You can request again in ${Math.ceil(
                              closeFriendStatus.retryAfterMs / (24 * 60 * 60 * 1000)
                            )} days.`
                          : closeFriendStatus.requestStatus === 'declined'
                            ? 'Your previous request was declined.'
                            : closeFriendStatus.remixCount < closeFriendStatus.remixThreshold
                              ? `Remix ${closeFriendStatus.remixThreshold} of @${creator.username}'s card${closeFriendStatus.remixThreshold === 1 ? '' : 's'} to unlock the request button (${closeFriendStatus.remixCount}/${closeFriendStatus.remixThreshold}).`
                              : closeFriendStatus.requireRecommendation &&
                                  !closeFriendStatus.recommendationAvailable
                                ? `Verification met (${closeFriendStatus.remixCount}/${closeFriendStatus.remixThreshold}). Ask @${creator.username} or one of their Close Friends for a recommendation to unlock.`
                                : null}
                    </span>
                  )}

                {!isOwnProfile && !isSignedIn && (
                  <button
                    type="button"
                    onClick={onRequireSignIn}
                    className="w-full text-left text-[11px] font-medium text-white/80 underline underline-offset-2 hover:text-white cursor-pointer"
                  >
                    Sign in to add or request · request requires {creator.closeFriendRemixThreshold} remix
                    {creator.closeFriendRemixThreshold === 1 ? '' : 'es'}
                  </button>
                )}

                {closeFriendMessage && (
                  <span role="status" className="w-full text-xs text-white/90">
                    {closeFriendMessage}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Full-width metrics strip below the cover hero */}
        <div
          className={`grid grid-cols-3 gap-x-4 gap-y-4 border-t border-zinc-200/80 bg-zinc-50/70 px-5 py-4 sm:px-8 dark:border-white/10 dark:bg-[#0E0E11] ${
            isOfficialAccount ? 'sm:grid-cols-5' : 'sm:grid-cols-6'
          }`}
        >
          <div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Public Cards</div>
            <div className="mt-0.5 text-lg font-bold tabular-nums text-zinc-950 dark:text-white">
              {creator.publicCount}
            </div>
          </div>
          {!isOfficialAccount && (
            <div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Close Friends</div>
              <div className="mt-0.5 text-lg font-bold tabular-nums text-zinc-950 dark:text-white">
                {creator.closeFriendsCount ?? creator.closeFriends?.length ?? 0}
              </div>
            </div>
          )}
          <div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Likes</div>
            <div className="mt-0.5 text-lg font-bold tabular-nums text-zinc-950 dark:text-white">
              {creator.totalLikes}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Views</div>
            <div className="mt-0.5 text-lg font-bold tabular-nums text-zinc-950 dark:text-white">
              {creator.totalViews}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Remixes</div>
            <div className="mt-0.5 text-lg font-bold tabular-nums text-zinc-950 dark:text-white">
              {creator.totalRemixes}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Exports</div>
            <div className="mt-0.5 text-lg font-bold tabular-nums text-zinc-950 dark:text-white">
              {totalExports}
            </div>
          </div>
        </div>
      </div>

      {/* Profile Tabs */}
      <div
        role="tablist"
        aria-label="Profile sections"
        className="mt-6 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 dark:border-[#27272A]"
      >
        <div className="flex items-center gap-1 overflow-x-auto">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'cards'}
            onClick={() => setActiveTab('cards')}
            className={`relative inline-flex min-h-11 items-center gap-1.5 px-3.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 -mb-px ${
              activeTab === 'cards'
                ? 'border-zinc-950 text-zinc-950 dark:border-white dark:text-white'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
            }`}
          >
            Cards
            <span className="font-mono text-xs tabular-nums text-zinc-400 dark:text-zinc-500">
              {cards.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'scratch'}
            onClick={() => setActiveTab('scratch')}
            className={`relative inline-flex min-h-11 items-center gap-1.5 px-3.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 -mb-px ${
              activeTab === 'scratch'
                ? 'border-zinc-950 text-zinc-950 dark:border-white dark:text-white'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
            }`}
          >
            Scratch Cards
            <span className="font-mono text-xs tabular-nums text-zinc-400 dark:text-zinc-500">
              {scratchCards.length}
            </span>
          </button>
          {!isOfficialAccount && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'friends'}
              onClick={() => setActiveTab('friends')}
              className={`relative inline-flex min-h-11 items-center gap-1.5 px-3.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 -mb-px ${
                activeTab === 'friends'
                  ? 'border-zinc-950 text-zinc-950 dark:border-white dark:text-white'
                  : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              Close Friends
              <span className="font-mono text-xs tabular-nums text-zinc-400 dark:text-zinc-500">
                {creator.closeFriendsCount ?? creator.closeFriends?.length ?? 0}
              </span>
            </button>
          )}
        </div>

        {activeTab === 'cards' && cards.length > 0 && (
          <label className="mb-1.5 flex items-center gap-2 text-xs text-zinc-500">
            <ArrowUpDown className="h-3.5 w-3.5" />
            Sort
            <AppSelect
              aria-label="Sort public cards"
              menuTitle="Sort public cards"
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
            </AppSelect>
          </label>
        )}
      </div>

      {/* Cards Tab */}
      {activeTab === 'cards' && (
        <div className="mt-6 space-y-8">
          {cards.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-200 p-10 text-center text-sm text-zinc-500 dark:border-[#27272A]">
              @{creator.username} has not shared any public cards yet.
            </div>
          ) : (
            <>
              {featuredCards.length > 0 && (
                <div>
                  <div className="mb-3 flex items-baseline justify-between gap-2">
                    <h2 className="font-display text-base font-bold text-zinc-950 dark:text-white">
                      Featured Spotlight
                    </h2>
                    <span className="text-xs text-zinc-500">
                      Pinned by @{creator.username}
                    </span>
                  </div>
                  <div
                    className={`grid grid-cols-1 gap-5 ${
                      featuredCards.length === 1
                        ? 'lg:grid-cols-1 max-w-2xl'
                        : featuredCards.length === 2
                          ? 'md:grid-cols-2'
                          : 'md:grid-cols-2'
                    }`}
                  >
                    {featuredCards.map((card, index) => (
                      <div
                        key={card.id}
                        className={
                          featuredCards.length === 3 && index === 0 ? 'md:col-span-2' : ''
                        }
                      >
                        {renderCardTile(card, true)}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {nonFeaturedCards.length > 0 && (
                <div>
                  {featuredCards.length > 0 && (
                    <h2 className="mb-3 font-display text-base font-bold text-zinc-950 dark:text-white">
                      All Public Cards
                    </h2>
                  )}
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                    {nonFeaturedCards.map((card) => renderCardTile(card, false))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Scratch Cards Tab */}
      {activeTab === 'scratch' && (
        <div className="mt-6">
          {scratchCards.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-200 p-10 text-center text-sm text-zinc-500 dark:border-[#27272A]">
              @{creator.username} has not shared any public scratch cards yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {scratchCards.map((scratch: PublicScratchCardRecord) => {
                const theme = CARD_THEMES[scratch.theme] || CARD_THEMES['midnight-dark'];
                const isRevealed = Boolean(revealedScratchIds[scratch.id]);
                const cleanBadge = scratch.headerBadge?.trim() || '';
                return (
                  <article
                    key={scratch.id}
                    className="motion-interactive-card rounded-2xl border liquid-glass p-4 flex flex-col justify-between gap-3.5 min-w-0 overflow-hidden"
                  >
                    <ScratchCardCanvas
                      card={{
                        quote: scratch.revealMessage,
                        author: scratch.attribution,
                        theme: scratch.theme,
                        font: scratch.font,
                        aspectRatio: scratch.aspectRatio,
                        showWatermark: true,
                        mode: cleanBadge ? 'announcement' : 'quote',
                        modeMeta: cleanBadge ? { badge: cleanBadge } : undefined,
                        layout: resolveCardLayout(scratch.layout),
                      }}
                      coverPrompt={scratch.coverPrompt}
                      foilStyle={scratch.foilStyle}
                      logoVariant={scratch.logoVariant}
                      revealed={isRevealed}
                      onReveal={() => {
                        setRevealedScratchIds((prev) => ({ ...prev, [scratch.id]: true }));
                        if (!trackedScratchRevealsRef.current.has(scratch.id)) {
                          trackedScratchRevealsRef.current.add(scratch.id);
                          void apiTrackScratchReveal(scratch.id);
                        }
                      }}
                      allowReset
                      onReset={() =>
                        setRevealedScratchIds((prev) => ({ ...prev, [scratch.id]: false }))
                      }
                    />
                    <div className="flex items-center justify-between gap-2 text-xs text-zinc-500">
                      <span className="truncate font-medium">
                        Scratch · {theme.shortName}
                      </span>
                      <span className="font-mono tabular-nums">
                        {scratch.scratchedCount || 0} reveals
                      </span>
                    </div>
                    <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-zinc-100 dark:border-[#27272A]">
                      <button
                        type="button"
                        onClick={() =>
                          setEmbedTarget({
                            type: 'scratch',
                            id: scratch.id,
                            title: scratch.coverPrompt,
                          })
                        }
                        className="inline-flex h-8 min-h-[32px] items-center gap-1 rounded-lg border border-zinc-200 px-2.5 text-xs font-medium text-zinc-700 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-300 dark:hover:text-white cursor-pointer"
                      >
                        <Code2 className="h-3.5 w-3.5" />
                        Embed
                      </button>
                      <a
                        href={`/scratch/${encodeURIComponent(scratch.id)}`}
                        onClick={(e) => {
                          if (onOpenScratchCard) {
                            e.preventDefault();
                            onOpenScratchCard(scratch.id);
                          }
                        }}
                        className="inline-flex h-8 min-h-[32px] items-center gap-1 rounded-lg bg-[#09090B] px-3 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 transition-colors"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Close Friends Tab */}
      {activeTab === 'friends' && !isOfficialAccount && (
        <div className="mt-6 rounded-2xl border liquid-glass p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-zinc-500" />
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                Close Friends
              </h2>
              <span className="font-mono text-xs tabular-nums text-zinc-500">
                {creator.closeFriendsCount ?? creator.closeFriends?.length ?? 0}
              </span>
            </div>
            {creator.closeFriendsPublic === false && (
              <span className="text-xs text-zinc-500">Private list</span>
            )}
          </div>

          {creator.closeFriendsPublic === false ? (
            <p className="mt-3 text-xs text-zinc-500">
              @{creator.username} keeps their Close Friends list private.
            </p>
          ) : !creator.closeFriends || creator.closeFriends.length === 0 ? (
            <p className="mt-3 text-xs text-zinc-500">
              No Close Friends listed yet.
            </p>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {creator.closeFriends.map((friend) => (
                <a
                  key={friend.id}
                  href={`/@${encodeURIComponent(friend.username)}`}
                  onClick={(event) => {
                    if (onOpenCreatorProfile) {
                      event.preventDefault();
                      onOpenCreatorProfile(friend.username);
                    }
                  }}
                  className="flex min-w-0 items-center gap-3 rounded-xl border border-zinc-200/80 bg-white/70 p-3 transition-colors hover:border-zinc-300 dark:border-[#27272A] dark:bg-[#09090B]/60 dark:hover:border-zinc-600"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-zinc-950 text-xs font-bold text-white dark:bg-white dark:text-[#09090B]">
                    {friend.profilePhotoUrl ? (
                      <img
                        src={friend.profilePhotoUrl}
                        alt={friend.fullName}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      friend.username.charAt(0).toUpperCase()
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 truncate text-xs font-semibold text-zinc-950 dark:text-white">
                      <span className="truncate">{friend.fullName}</span>
                      <UserBadges
                        isOfficial={friend.username.toLowerCase() === 'logtocard'}
                        isVerified={friend.isVerified}
                        isPro={friend.isPro}
                        size={18}
                        interactive={false}
                      />
                    </span>
                    <span className="block truncate font-mono text-[11px] text-zinc-500">
                      @{friend.username}
                    </span>
                  </span>
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      <ShareCreatorCardModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        creator={creator}
        profileUrl={profileUrl}
      />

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
        attributionHref={`/@${encodeURIComponent(creator.username)}`}
        onOpenPermalink={
          fullScreenCard && onOpenCardPermalink
            ? () => onOpenCardPermalink(fullScreenCard.id)
            : undefined
        }
      />

      <EmbedCodeModal
        open={Boolean(embedTarget)}
        onClose={() => setEmbedTarget(null)}
        embedType={embedTarget?.type || 'card'}
        cardId={embedTarget?.id || ''}
        title={embedTarget?.title}
      />

      <ReportModal
        open={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
        targetType={reportTarget?.targetType || 'user'}
        targetId={reportTarget?.targetId || ''}
        targetLabel={reportTarget?.targetLabel || ''}
        serverToken={serverToken}
      />
    </section>
  );
};
