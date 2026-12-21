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
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { CardFullScreenModal } from '../components/CardFullScreenModal';
import { CardPreview } from '../components/CardPreview';
import { EmbedCodeModal } from '../components/EmbedCodeModal';
import { ProBadge } from '../components/ProBadge';
import { ReportModal } from '../components/ReportModal';
import { BrandMark } from '../components/BrandLogo';
import { ScratchCardCanvas } from '../components/ScratchCardCanvas';
import {
  apiAddCloseFriend,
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
  serverToken?: string | null;
  isSignedIn: boolean;
  onBackExplore: () => void;
  onRemixCard: (card: ServerCard) => void;
  onOpenCardPermalink?: (cardId: string) => void;
  onOpenScratchCard?: (scratchCardId: string) => void;
  onOpenCreatorProfile?: (username: string) => void;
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
  onOpenScratchCard,
  onOpenCreatorProfile,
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

  const handleDirectAddFriend = async () => {
    if (!serverToken) {
      onRequireSignIn();
      return;
    }
    setCloseFriendBusy(true);
    setCloseFriendMessage(null);
    try {
      await apiAddCloseFriend(serverToken, username);
      setCloseFriendMessage(`Added @${username} as your Close Friend.`);
      setCloseFriendStatus((current) =>
        current
          ? {
              ...current,
              isCloseFriend: true,
              canRequest: false,
              canRecommend: true,
              requestStatus: 'accepted',
            }
          : current
      );
      const refreshed = await apiGetCreatorProfile(username);
      setProfile(refreshed);
    } catch (err) {
      setCloseFriendMessage(
        err instanceof Error ? err.message : 'Could not add Close Friend.'
      );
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

  const { creator, cards, scratchCards = [] } = profile;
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
        <div
          className={`relative isolate overflow-hidden bg-gradient-to-r from-zinc-950 via-zinc-800 to-zinc-700 dark:from-[#16161B] dark:via-[#222229] dark:to-zinc-800 ${
            creator.coverPhotoUrl && !coverImageFailed ? 'h-32 sm:h-44' : 'h-24'
          }`}
        >
          {creator.coverPhotoUrl && !coverImageFailed ? (
            <>
              <img
                src={creator.coverPhotoUrl}
                alt={`${creator.fullName} cover banner`}
                decoding="async"
                onError={() => setCoverImageFailed(true)}
                className="h-full w-full object-cover"
                style={{ transform: 'translateZ(0)' }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-black/15 to-transparent"
              />
            </>
          ) : (
            <div aria-hidden="true" className="absolute inset-0 studio-hairline-grid opacity-30" />
          )}
        </div>
        <div className="grid gap-6 p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0 space-y-3.5">
            <div className="flex min-w-0 items-end gap-4 sm:items-start">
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
              <div className="min-w-0 flex-1 pt-0.5">
                <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA] truncate">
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
              </div>
            </div>

            <div className="min-w-0 space-y-3 sm:pl-24">
              {creator.bio && (
                <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-xl">
                  {creator.bio}
                </p>
              )}
              {socialLinks.length > 0 && (
                <div className="flex flex-wrap gap-2">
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
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {isSignedIn && serverToken && closeFriendStatus ? (
                  closeFriendStatus.isOwnProfile ? null : closeFriendStatus.isCloseFriend ? (
                    <span className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      <Check className="h-3.5 w-3.5" />
                      Close Friend
                    </span>
                  ) : closeFriendStatus.requestStatus === 'pending' ? (
                    <>
                      <span className="inline-flex min-h-9 items-center rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-600 dark:border-[#3F3F46] dark:text-zinc-300">
                        Request pending
                      </span>
                      <button
                        type="button"
                        disabled={closeFriendBusy}
                        onClick={() => void handleDirectAddFriend()}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] disabled:opacity-50 cursor-pointer"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        Add as Close Friend
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={closeFriendBusy}
                        onClick={() => void handleDirectAddFriend()}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] disabled:opacity-50 cursor-pointer"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        Add as Close Friend
                      </button>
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
                        className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
                          closeFriendStatus.canRequest
                            ? 'border border-zinc-200 bg-white text-zinc-900 hover:bg-zinc-50 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white cursor-pointer'
                            : 'border border-zinc-200 bg-zinc-100 text-zinc-400 cursor-not-allowed dark:border-[#27272A] dark:bg-[#18181B] dark:text-zinc-500'
                        }`}
                      >
                        {closeFriendStatus.canRequest ? (
                          <UserPlus className="h-3.5 w-3.5" />
                        ) : (
                          <Lock className="h-3.5 w-3.5" />
                        )}
                        Request Close Friend
                      </button>
                      {!closeFriendStatus.canRequest && (
                        <span className="w-full text-[11px] text-zinc-500">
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
                    </>
                  )
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={closeFriendBusy}
                      onClick={() => {
                        if (!isSignedIn || !serverToken) {
                          onRequireSignIn();
                        } else {
                          void handleDirectAddFriend();
                        }
                      }}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] disabled:opacity-50 cursor-pointer"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Add as Close Friend
                    </button>
                    <button
                      type="button"
                      disabled
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-100 px-3 text-xs font-semibold text-zinc-400 cursor-not-allowed dark:border-[#27272A] dark:bg-[#18181B] dark:text-zinc-500"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      Request Close Friend
                    </button>
                    {!isSignedIn && (
                      <button
                        type="button"
                        onClick={onRequireSignIn}
                        className="w-full text-left text-[11px] font-medium text-zinc-600 underline underline-offset-2 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
                      >
                        Sign in to add or request · request requires {creator.closeFriendRemixThreshold} remix
                        {creator.closeFriendRemixThreshold === 1 ? '' : 'es'}
                      </button>
                    )}
                  </>
                )}

                {!(isSignedIn && closeFriendStatus?.isOwnProfile) && (
                  <button
                    type="button"
                    onClick={() =>
                      setReportTarget({
                        targetType: 'user',
                        targetId: creator.username,
                        targetLabel: `@${creator.username}`,
                      })
                    }
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200/80 px-2.5 text-xs font-medium text-zinc-500 hover:border-red-500/30 hover:text-red-600 dark:border-[#27272A] dark:text-zinc-400 dark:hover:text-red-400 cursor-pointer"
                    title={`Report @${creator.username}`}
                  >
                    <Flag className="h-3.5 w-3.5" />
                    Report
                  </button>
                )}

                {isSignedIn && serverToken && closeFriendStatus?.canRecommend && (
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
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 text-xs font-medium text-zinc-700 dark:border-[#3F3F46] dark:text-zinc-300 disabled:opacity-50 cursor-pointer"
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
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-2 lg:border-l lg:border-zinc-200 lg:pl-6 dark:lg:border-[#27272A]">
            <div>
              <div className="text-[11px] text-zinc-500">Public Cards</div>
              <div className="mt-0.5 text-lg font-bold tabular-nums text-zinc-950 dark:text-white">
                {creator.publicCount}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-zinc-500">Close Friends</div>
              <div className="mt-0.5 text-lg font-bold tabular-nums text-zinc-950 dark:text-white">
                {creator.closeFriendsCount ?? creator.closeFriends?.length ?? 0}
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

      {/* Public Close Friends List */}
      <div className="mt-6 rounded-2xl border liquid-glass p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-zinc-500" />
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
              Close Friends
            </h2>
            <span className="font-mono text-xs tabular-nums text-zinc-500">
              ({creator.closeFriendsCount ?? creator.closeFriends?.length ?? 0})
            </span>
          </div>
          {creator.closeFriendsPublic === false && (
            <span className="text-[11px] text-zinc-500">Private list</span>
          )}
        </div>

        {creator.closeFriendsPublic === false ? (
          <p className="mt-2.5 text-xs text-zinc-500">
            @{creator.username} keeps their Close Friends list private.
          </p>
        ) : !creator.closeFriends || creator.closeFriends.length === 0 ? (
          <p className="mt-2.5 text-xs text-zinc-500">
            No Close Friends listed yet.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {creator.closeFriends.map((friend) => (
              <div
                key={friend.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200/80 bg-white/70 p-2.5 dark:border-[#27272A] dark:bg-[#09090B]/60"
              >
                <a
                  href={`/@${encodeURIComponent(friend.username)}`}
                  onClick={(event) => {
                    if (onOpenCreatorProfile) {
                      event.preventDefault();
                      onOpenCreatorProfile(friend.username);
                    }
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2.5 hover:opacity-85"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-zinc-950 text-xs font-bold text-white dark:bg-white dark:text-[#09090B]">
                    {friend.profilePhotoUrl ? (
                      <img
                        src={friend.profilePhotoUrl}
                        alt={friend.fullName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      friend.username.charAt(0).toUpperCase()
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 truncate text-xs font-semibold text-zinc-950 dark:text-white">
                      <span className="truncate">{friend.fullName}</span>
                      {friend.isPro && <ProBadge />}
                    </span>
                    <span className="block truncate font-mono text-[11px] text-zinc-500">
                      @{friend.username}
                    </span>
                  </span>
                </a>
              </div>
            ))}
          </div>
        )}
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
                    interactiveLinks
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
            })}
          </div>
        )}
      </div>

      {scratchCards.length > 0 && (
        <div className="mt-10">
          <div className="mb-4 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-500" />
            <h2 className="text-lg font-semibold text-zinc-950 dark:text-white">
              Public Scratch Cards
            </h2>
            <span className="text-xs font-mono text-zinc-500">
              ({scratchCards.length})
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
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
        </div>
      )}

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
