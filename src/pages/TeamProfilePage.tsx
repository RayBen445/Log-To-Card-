import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Calendar,
  Check,
  Copy,
  Eye,
  Globe,
  Heart,
  Linkedin,
  Loader2,
  Lock,
  Send,
  UserPlus,
  Users,
} from 'lucide-react';
import { CardFullScreenModal } from '../components/CardFullScreenModal';
import { CardPreview } from '../components/CardPreview';
import { UserBadges, VerifiedBadge, officialSealVariant } from '../components/VerifiedBadge';
import {
  apiGetPublicTeam,
  apiGetPublicTeamJoinStatus,
  apiRequestJoinTeam,
  PublicTeamJoinStatus,
  PublicTeamProfileData,
  ServerCard,
} from '../services/cardRepository';
import type { OfficialTeamFunction } from '../types/card';

const OFFICIAL_FUNCTION_LABELS: Record<OfficialTeamFunction, string> = {
  platform: 'Platform HQ',
  changelogs: 'Changelogs',
  background_designer: 'Background Designer',
  brand: 'Official Brand',
};

interface TeamProfilePageProps {
  slug: string;
  isSignedIn?: boolean;
  serverToken?: string | null;
  onRequireSignIn?: () => void;
  onBack: () => void;
  onOpenCreatorProfile: (username: string) => void;
}

export const TeamProfilePage: React.FC<TeamProfilePageProps> = ({
  slug,
  isSignedIn = false,
  serverToken = null,
  onRequireSignIn,
  onBack,
  onOpenCreatorProfile,
}) => {
  const [data, setData] = useState<PublicTeamProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [expandedCard, setExpandedCard] = useState<ServerCard | null>(null);

  // Join request state
  const [joinStatus, setJoinStatus] = useState<PublicTeamJoinStatus | null>(null);
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestMessage, setRequestMessage] = useState('');
  const [requestBusy, setRequestBusy] = useState(false);
  const [requestNotice, setRequestNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setRequestNotice(null);
    setRequestOpen(false);
    apiGetPublicTeam(slug)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Team profile not found.');
          setData(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (!isSignedIn || !serverToken || !data || data.team.isOfficial) {
      setJoinStatus(null);
      return;
    }
    let active = true;
    apiGetPublicTeamJoinStatus(serverToken, slug)
      .then((res) => {
        if (active) setJoinStatus(res);
      })
      .catch(() => {
        if (active) setJoinStatus(null);
      });
    return () => {
      active = false;
    };
  }, [isSignedIn, serverToken, slug, data]);

  const handleCopy = async () => {
    const url = `${window.location.origin}/team/${slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleSubmitJoinRequest = async (event?: React.FormEvent) => {
    if (event) event.preventDefault();
    if (!isSignedIn || !serverToken) {
      onRequireSignIn?.();
      return;
    }
    setRequestBusy(true);
    setRequestNotice(null);
    try {
      await apiRequestJoinTeam(serverToken, slug, requestMessage.trim() || undefined);
      setJoinStatus((prev) =>
        prev
          ? { ...prev, requestStatus: 'pending' }
          : {
              isMember: false,
              role: null,
              requestStatus: 'pending',
              allowJoinRequests: true,
            }
      );
      setRequestOpen(false);
      setRequestMessage('');
      setRequestNotice('Join request sent. The team owner will review it.');
    } catch (err) {
      setRequestNotice(err instanceof Error ? err.message : 'Could not send join request.');
    } finally {
      setRequestBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-100 dark:border-[#3F3F46] dark:bg-[#18181B]">
          <Lock className="h-5 w-5 text-zinc-500" />
        </div>
        <h1 className="font-display text-2xl font-bold text-zinc-950 dark:text-white">
          Team not available
        </h1>
        <p className="mt-2 text-sm text-zinc-500">
          {error || 'This team is private or does not exist.'}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="mt-6 inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white dark:bg-white dark:text-[#09090B] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Go back
        </button>
      </div>
    );
  }

  const { team, members, cards } = data;
  const isOfficial = Boolean(team.isOfficial);
  const officialFunctionLabel =
    isOfficial && team.officialFunction
      ? OFFICIAL_FUNCTION_LABELS[team.officialFunction] || null
      : null;
  const officialBadgeVariant = officialSealVariant(team.officialBadge);
  const officialTextClass = team.officialBadge === 'silver' ? 'text-slate-200' : 'text-amber-200';
  const coverObjectPosition =
    team.coverPhotoPosition === 'top'
      ? 'object-top'
      : team.coverPhotoPosition === 'bottom'
        ? 'object-bottom'
        : 'object-center';

  const socialLinks = [
    team.socialLinks?.website
      ? { href: team.socialLinks.website, label: 'Website', Icon: Globe }
      : null,
    team.socialLinks?.x ? { href: team.socialLinks.x, label: 'X', Icon: Globe } : null,
    team.socialLinks?.linkedin
      ? { href: team.socialLinks.linkedin, label: 'LinkedIn', Icon: Linkedin }
      : null,
  ].filter(Boolean) as Array<{
    href: string;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }>;

  const canSendRequest = team.isOfficial
    ? false
    : joinStatus
      ? !joinStatus.isMember && joinStatus.requestStatus !== 'pending' && joinStatus.allowJoinRequests
      : team.allowJoinRequests;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 space-y-6">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-9 items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-[#3F3F46] dark:bg-[#121215] dark:text-zinc-200 cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Copy Team Link
            </>
          )}
        </button>
      </div>

      {/* Distinct Team / Organization Hero */}
      <header className="relative overflow-hidden rounded-3xl border border-zinc-800 bg-zinc-950 text-white shadow-sm">
        {team.coverPhotoUrl ? (
          <img
            src={team.coverPhotoUrl}
            alt=""
            className={`absolute inset-0 h-full w-full object-cover opacity-50 ${coverObjectPosition}`}
          />
        ) : (
          <div
            className={`absolute inset-0 ${
              team.isOfficial
                ? 'bg-[radial-gradient(circle_at_top_right,rgba(16,185,129,0.4),transparent_55%)]'
                : 'bg-[radial-gradient(circle_at_top_right,rgba(100,116,139,0.42),transparent_55%)]'
            }`}
          />
        )}
        <div
          className="absolute inset-0 opacity-20"
          style={
            team.brandAccentColor
              ? {
                  background: `radial-gradient(circle at 18% 82%, ${team.brandAccentColor}, transparent 52%)`,
                }
              : undefined
          }
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/60 to-black/35" />

        <div className="relative flex flex-col gap-5 p-6 sm:p-8">
          {/* Organization eyebrow */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-3">
            <div className="inline-flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-slate-300">
              <Building2 className="h-3.5 w-3.5 text-slate-400" />
              <span>{isOfficial ? 'Official Team' : 'Team Workspace'}</span>
              {officialFunctionLabel && (
                <>
                  <span className="text-white/30">·</span>
                  <span className={officialTextClass}>{officialFunctionLabel}</span>
                </>
              )}
              <span className="text-white/30">·</span>
              <span className="inline-flex items-center gap-1 text-zinc-200">
                <Globe className="h-3 w-3" />
                Public Team
              </span>
            </div>
            {isOfficial ? (
              <div className="flex flex-wrap items-center gap-2.5">
                {team.ownedByLogtocard && (
                  <button
                    type="button"
                    onClick={() => onOpenCreatorProfile(team.ownerUsername || 'logtocard')}
                    className="text-[11px] text-white/75 hover:text-white hover:underline cursor-pointer"
                  >
                    Under <span className="font-mono text-white">@{team.ownerUsername || 'logtocard'}</span>
                  </button>
                )}
                <span
                  className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${officialTextClass}`}
                >
                  <VerifiedBadge variant={officialBadgeVariant} size={14} interactive={false} />
                  Official LogToCard Team
                </span>
              </div>
            ) : (
              team.ownerUsername && (
                <button
                  type="button"
                  onClick={() => onOpenCreatorProfile(team.ownerUsername)}
                  className="text-[11px] text-white/70 hover:text-white hover:underline cursor-pointer"
                >
                  Led by <span className="font-mono text-white">@{team.ownerUsername}</span>
                </button>
              )
            )}
          </div>

          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex items-start gap-4 min-w-0">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-white/25 bg-zinc-900 text-2xl font-bold text-white shadow-lg">
                {team.avatarUrl ? (
                  <img
                    src={team.avatarUrl}
                    alt={team.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  team.name.charAt(0).toUpperCase()
                )}
              </div>

              <div className="min-w-0 space-y-2">
                <h1 className="flex flex-wrap items-center gap-2 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  <span>{team.name}</span>
                  {team.isOfficial ? (
                    <VerifiedBadge variant={officialBadgeVariant} size={24} title="Official Team" />
                  ) : (
                    team.isVerified && (
                      <VerifiedBadge
                        variant="business"
                        size={24}
                        verifiedAtMs={team.verifiedAtMs}
                        sinceLabel={team.verifiedSinceLabel}
                      />
                    )
                  )}
                </h1>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/75">
                  <span className="font-mono font-medium text-white">/team/{team.slug}</span>
                  {team.isOfficial && (
                    <>
                      <span aria-hidden="true" className="text-white/40">
                        ·
                      </span>
                      <span className={`font-sans text-[11px] font-semibold ${officialTextClass}`}>
                        Official LogToCard Team
                      </span>
                    </>
                  )}
                  {team.isVerified && !team.isOfficial && (
                    <>
                      <span aria-hidden="true" className="text-white/40">
                        ·
                      </span>
                      <span className="font-sans text-[11px] font-semibold text-slate-300">
                        Verified Business Team
                        {team.verifiedSinceLabel ? ` · ${team.verifiedSinceLabel}` : ''}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true" className="text-white/40">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Calendar className="h-3 w-3 text-white/60" />
                    Founded {team.foundedLabel || new Date(team.createdAtMs).toLocaleDateString()}
                  </span>
                </div>
                {team.bio && (
                  <p className="max-w-2xl text-sm leading-relaxed text-white/85">
                    {team.bio}
                  </p>
                )}
              </div>
            </div>

            {/* Social + Join actions */}
            <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
              {socialLinks.map(({ href, label, Icon }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-white/20 bg-black/35 px-3 text-xs font-medium text-white/90 hover:border-white/40 hover:bg-black/55"
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </a>
              ))}

              {joinStatus?.isMember ? (
                <span className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-4 text-xs font-semibold text-emerald-100">
                  <Check className="h-3.5 w-3.5" />
                  Team Member ({joinStatus.role})
                </span>
              ) : joinStatus?.requestStatus === 'pending' ? (
                <span className="inline-flex min-h-10 items-center rounded-lg border border-white/25 bg-black/35 px-4 text-xs font-medium text-white/85">
                  Join request pending
                </span>
              ) : canSendRequest ? (
                <button
                  type="button"
                  onClick={() => {
                    if (!isSignedIn || !serverToken) {
                      onRequireSignIn?.();
                    } else {
                      setRequestOpen((prev) => !prev);
                    }
                  }}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-white px-4 text-xs font-semibold text-[#09090B] hover:bg-zinc-200 cursor-pointer"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Request to Join
                </button>
              ) : (
                !team.isOfficial && (
                  <span className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-white/15 bg-black/25 px-4 text-xs font-medium text-white/55">
                    <Lock className="h-3.5 w-3.5" />
                    Join requests closed
                  </span>
                )
              )}
            </div>
          </div>

          {requestOpen && (
            <form
              onSubmit={(event) => void handleSubmitJoinRequest(event)}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-white/20 bg-black/45 p-3"
            >
              <input
                type="text"
                maxLength={200}
                value={requestMessage}
                onChange={(e) => setRequestMessage(e.target.value)}
                placeholder={`Optional note to ${team.name} (e.g. why you'd like to collaborate)`}
                className="min-h-9 w-full min-w-0 sm:w-auto sm:flex-1 rounded-lg border border-white/20 bg-black/40 px-3 text-xs text-white placeholder:text-white/50 focus:border-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={requestBusy}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-white px-4 text-xs font-semibold text-[#09090B] hover:bg-zinc-200 disabled:opacity-50 cursor-pointer"
              >
                {requestBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                Send Request
              </button>
              <button
                type="button"
                onClick={() => setRequestOpen(false)}
                className="min-h-9 rounded-lg border border-white/20 px-3 text-xs text-white/80 hover:bg-white/10 cursor-pointer"
              >
                Cancel
              </button>
            </form>
          )}

          {requestNotice && (
            <div
              role="status"
              className="rounded-lg border border-white/20 bg-black/40 px-3.5 py-2 text-xs font-medium text-emerald-200"
            >
              {requestNotice}
            </div>
          )}

          {/* Organization Stats Bar */}
          <div className="grid grid-cols-2 gap-3 border-t border-white/15 pt-4 sm:grid-cols-4">
            <div className="rounded-xl bg-white/5 px-3.5 py-2.5">
              <div className="text-[11px] text-white/60">Team Members</div>
              <div className="mt-0.5 flex items-center gap-1.5 font-display text-lg font-bold text-white tabular-nums">
                <Users className="h-4 w-4 text-slate-300" />
                {team.memberCount}
              </div>
            </div>
            <div className="rounded-xl bg-white/5 px-3.5 py-2.5">
              <div className="text-[11px] text-white/60">Published Cards</div>
              <div className="mt-0.5 font-display text-lg font-bold text-white tabular-nums">
                {team.publicCount}
              </div>
            </div>
            <div className="rounded-xl bg-white/5 px-3.5 py-2.5">
              <div className="text-[11px] text-white/60">Total Likes</div>
              <div className="mt-0.5 flex items-center gap-1.5 font-display text-lg font-bold text-white tabular-nums">
                <Heart className="h-4 w-4 text-rose-300" />
                {team.totalLikes}
              </div>
            </div>
            <div className="rounded-xl bg-white/5 px-3.5 py-2.5">
              <div className="text-[11px] text-white/60">Total Views</div>
              <div className="mt-0.5 flex items-center gap-1.5 font-display text-lg font-bold text-white tabular-nums">
                <Eye className="h-4 w-4 text-sky-300" />
                {team.totalViews}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main 2-column team layout */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_310px]">
        {/* Published Team Cards */}
        <section className="space-y-3 min-w-0">
          <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
            Team Cards ({cards.length})
          </h2>
          {cards.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-300 p-10 text-center text-sm text-zinc-500 dark:border-[#3F3F46]">
              No public cards published under this team yet.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {cards.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setExpandedCard(card)}
                  className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white text-left transition-shadow hover:shadow-md dark:border-[#27272A] dark:bg-[#121215] cursor-pointer"
                >
                  <div className="w-full overflow-hidden">
                    <CardPreview
                      card={card}
                      pulseKey={0}
                      brandAccentColor={team.brandAccentColor || undefined}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-zinc-100 px-3 py-2 text-[11px] text-zinc-500 dark:border-[#27272A]">
                    <span className="inline-flex min-w-0 items-center gap-1 truncate font-medium text-zinc-700 dark:text-zinc-300">
                      <span className="truncate">@{card.ownerUsername}</span>
                      <UserBadges
                        isOfficial={card.ownerUsername?.toLowerCase() === 'logtocard'}
                        isVerified={card.ownerIsVerified}
                        isPro={card.ownerIsPro}
                        size={16}
                        interactive={false}
                      />
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {card.likedBy?.length || 0} likes
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Organization Sidebar: About & Roster */}
        <aside className="space-y-4">
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-3 dark:border-[#27272A] dark:bg-[#121215]">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
              <Building2 className="h-3.5 w-3.5" />
              About this Team
            </div>
            <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
              {team.bio || `${team.name} is a collaborative team workspace on LogToCard.`}
            </p>
            <div className="space-y-1.5 border-t border-zinc-100 pt-3 text-xs text-zinc-600 dark:border-[#27272A] dark:text-zinc-400">
              <div className="flex items-center justify-between">
                <span>Visibility</span>
                <span className="font-semibold text-zinc-900 dark:text-white">Public Team</span>
              </div>
              {officialFunctionLabel && (
                <div className="flex items-center justify-between">
                  <span>Function</span>
                  <span className="font-semibold text-zinc-900 dark:text-white">
                    {officialFunctionLabel}
                  </span>
                </div>
              )}
              {team.ownedByLogtocard && (
                <div className="flex items-center justify-between">
                  <span>Official parent</span>
                  <button
                    type="button"
                    onClick={() => onOpenCreatorProfile(team.ownerUsername || 'logtocard')}
                    className="font-mono text-[11px] font-semibold text-zinc-900 hover:underline dark:text-white cursor-pointer"
                  >
                    @{team.ownerUsername || 'logtocard'}
                  </button>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span>Join requests</span>
                <span className="font-semibold text-zinc-900 dark:text-white">
                  {team.allowJoinRequests ? 'Open' : 'Closed'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Workspace plan</span>
                <span className="font-mono text-[11px] font-semibold uppercase text-zinc-900 dark:text-white">
                  {team.ownerPlan}
                </span>
              </div>
            </div>
          </div>

          {members.length > 0 && (
            <div className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-3 dark:border-[#27272A] dark:bg-[#121215]">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Team Members
                </h3>
                <span className="font-mono text-[11px] text-zinc-500">{members.length}</span>
              </div>
              <div className="space-y-2">
                {members.map((member) => (
                  <button
                    key={member.username}
                    type="button"
                    onClick={() => onOpenCreatorProfile(member.username)}
                    className="flex w-full items-center gap-2.5 rounded-xl border border-zinc-100 p-2 text-left transition-colors hover:border-zinc-300 dark:border-[#27272A] dark:hover:border-[#3F3F46] cursor-pointer"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-zinc-100 text-xs font-bold text-zinc-700 dark:bg-[#18181B] dark:text-zinc-200">
                      {member.profilePhotoUrl ? (
                        <img
                          src={member.profilePhotoUrl}
                          alt={member.fullName}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        member.username.charAt(0).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 truncate text-xs font-semibold text-zinc-950 dark:text-white">
                        <span className="truncate">{member.fullName}</span>
                        <UserBadges
                          isOfficial={member.username.toLowerCase() === 'logtocard'}
                          isVerified={member.isVerified}
                          isPro={member.isPro}
                          size={15}
                          interactive={false}
                        />
                      </div>
                      <div className="truncate font-mono text-[11px] text-zinc-500">
                        @{member.username}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                        member.role === 'owner'
                          ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                          : 'bg-zinc-100 text-zinc-600 dark:bg-[#27272A] dark:text-zinc-300'
                      }`}
                    >
                      {member.role}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>

      {expandedCard && (
        <CardFullScreenModal
          open={Boolean(expandedCard)}
          card={expandedCard}
          title={team.name}
          subtitle={expandedCard.ownerUsername ? `@${expandedCard.ownerUsername}` : undefined}
          permalinkPath={`/c/${expandedCard.id}`}
          onClose={() => setExpandedCard(null)}
        />
      )}
    </div>
  );
};
