import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  Copy,
  Eye,
  Globe,
  Heart,
  Linkedin,
  Loader2,
  Users,
} from 'lucide-react';
import { CardFullScreenModal } from '../components/CardFullScreenModal';
import { CardPreview } from '../components/CardPreview';
import { UserBadges, VerifiedBadge } from '../components/VerifiedBadge';
import {
  apiGetPublicTeam,
  PublicTeamProfileData,
  ServerCard,
} from '../services/cardRepository';

interface TeamProfilePageProps {
  slug: string;
  onBack: () => void;
  onOpenCreatorProfile: (username: string) => void;
}

export const TeamProfilePage: React.FC<TeamProfilePageProps> = ({
  slug,
  onBack,
  onOpenCreatorProfile,
}) => {
  const [data, setData] = useState<PublicTeamProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [expandedCard, setExpandedCard] = useState<ServerCard | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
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
        <h1 className="font-display text-2xl font-bold text-zinc-950 dark:text-white">
          Team not found
        </h1>
        <p className="mt-2 text-sm text-zinc-500">{error || 'This team profile is private or does not exist.'}</p>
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
  const coverObjectPosition =
    team.coverPhotoPosition === 'top'
      ? 'object-top'
      : team.coverPhotoPosition === 'bottom'
        ? 'object-bottom'
        : 'object-center';

  const socialLinks = [
    team.socialLinks?.website ? { href: team.socialLinks.website, label: 'Website', Icon: Globe } : null,
    team.socialLinks?.x ? { href: team.socialLinks.x, label: 'X', Icon: Globe } : null,
    team.socialLinks?.linkedin ? { href: team.socialLinks.linkedin, label: 'LinkedIn', Icon: Linkedin } : null,
  ].filter(Boolean) as Array<{ href: string; label: string; Icon: React.ComponentType<{ className?: string }> }>;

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

      {/* Hero banner */}
      <header className="relative overflow-hidden rounded-3xl border border-zinc-800 bg-zinc-950 text-white shadow-sm">
        {team.coverPhotoUrl ? (
          <img
            src={team.coverPhotoUrl}
            alt=""
            className={`absolute inset-0 h-full w-full object-cover opacity-55 ${coverObjectPosition}`}
          />
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(100,116,139,0.35),transparent_55%)]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/55 to-black/30" />

        <div className="relative flex flex-col gap-5 p-6 sm:p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex items-start gap-4 min-w-0">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-white/25 bg-zinc-900 text-2xl font-bold text-white shadow-lg">
                {team.avatarUrl ? (
                  <img src={team.avatarUrl} alt={team.name} className="h-full w-full object-cover" />
                ) : (
                  team.name.charAt(0).toUpperCase()
                )}
              </div>

              <div className="min-w-0 space-y-2">
                <h1 className="flex flex-wrap items-center gap-2 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  <span>{team.name}</span>
                  {team.isVerified && (
                    <VerifiedBadge
                      variant="business"
                      size={24}
                      verifiedAtMs={team.verifiedAtMs}
                      sinceLabel={team.verifiedSinceLabel}
                    />
                  )}
                </h1>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/75">
                  <span className="inline-flex items-center gap-1.5 font-mono font-medium text-white">
                    /team/{team.slug}
                    {team.isVerified && (
                      <span className="font-sans text-[11px] font-semibold text-slate-300">
                        Verified Business Team
                        {team.verifiedSinceLabel ? ` · ${team.verifiedSinceLabel}` : ''}
                      </span>
                    )}
                  </span>
                  <span aria-hidden="true" className="text-white/40">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Calendar className="h-3 w-3 text-white/60" />
                    Since {new Date(team.createdAtMs).toLocaleDateString()}
                  </span>
                </div>
                {team.bio && (
                  <p className="max-w-2xl text-sm leading-relaxed text-white/85">
                    {team.bio}
                  </p>
                )}
              </div>
            </div>

            {socialLinks.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {socialLinks.map(({ href, label, Icon }) => (
                  <a
                    key={label}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/20 bg-black/35 px-3 text-xs font-medium text-white/90 hover:border-white/40 hover:bg-black/55"
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </a>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-5 border-t border-white/15 pt-4 text-xs text-white/80 tabular-nums">
            <span>
              <strong className="text-white">{team.publicCount}</strong> public cards
            </span>
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5 text-white/60" />
              <strong className="text-white">{team.memberCount}</strong> members
            </span>
            <span className="inline-flex items-center gap-1">
              <Heart className="h-3.5 w-3.5 text-white/60" />
              <strong className="text-white">{team.totalLikes}</strong> likes
            </span>
            <span className="inline-flex items-center gap-1">
              <Eye className="h-3.5 w-3.5 text-white/60" />
              <strong className="text-white">{team.totalViews}</strong> views
            </span>
          </div>
        </div>
      </header>

      {/* Public Members strip */}
      {members.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
            Team Members ({members.length})
          </h2>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {members.map((member) => (
              <button
                key={member.username}
                type="button"
                onClick={() => onOpenCreatorProfile(member.username)}
                className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-white p-3 text-left transition-colors hover:border-zinc-400 dark:border-[#27272A] dark:bg-[#121215] dark:hover:border-[#3F3F46] cursor-pointer"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-zinc-100 text-xs font-bold text-zinc-700 dark:bg-[#18181B] dark:text-zinc-200">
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
                      size={17}
                    />
                  </div>
                  <div className="truncate font-mono text-[11px] text-zinc-500">
                    @{member.username} · {member.role}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Public Team Cards */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
          Published Cards ({cards.length})
        </h2>
        {cards.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-300 p-10 text-center text-sm text-zinc-500 dark:border-[#3F3F46]">
            No public cards published under this team yet.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {cards.map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => setExpandedCard(card)}
                className="group flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white text-left transition-shadow hover:shadow-md dark:border-[#27272A] dark:bg-[#121215] cursor-pointer"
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
