import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, X } from 'lucide-react';
import type { CreatorAffiliation, OfficialTeamFunction } from '../types/card';
import { VerifiedBadge } from './VerifiedBadge';

const OFFICIAL_FUNCTION_LABEL: Record<OfficialTeamFunction, string> = {
  platform: 'Platform HQ',
  changelogs: 'Changelogs',
  background_designer: 'Background Designer',
  brand: 'Official Brand',
};

function getAffiliationTypeLabel(aff: CreatorAffiliation): string {
  if (aff.badgeVariant === 'business') return 'Verified Business Team';
  return aff.officialFunction
    ? `Official Team · ${OFFICIAL_FUNCTION_LABEL[aff.officialFunction]}`
    : 'Official Team';
}

function getAffiliationDescription(aff: CreatorAffiliation, creatorName?: string): string {
  const who = creatorName?.trim() || 'This creator';
  if (aff.badgeVariant === 'business') {
    return `${who} is affiliated with ${aff.teamName}, a Verified Business Team backed by an active Business plan on LogToCard.`;
  }
  if (aff.officialFunction === 'changelogs') {
    return `${who} is affiliated with ${aff.teamName}, the official LogToCard release notes and changelog team operated by Kontyra.`;
  }
  if (aff.officialFunction === 'background_designer') {
    return `${who} is affiliated with ${aff.teamName}, the official LogToCard studio backdrop curation team operated by Kontyra.`;
  }
  if (aff.officialFunction === 'platform') {
    return `${who} is affiliated with ${aff.teamName}, an official LogToCard platform team operated by Kontyra.`;
  }
  return `${who} is affiliated with ${aff.teamName}, an official team verified and operated by Kontyra.`;
}

function getMonogramTone(aff: CreatorAffiliation): string {
  if (aff.badgeVariant === 'official') {
    return 'bg-amber-500/20 text-amber-200 border-amber-400/40';
  }
  return 'bg-slate-500/25 text-slate-100 border-slate-300/40';
}

interface AffiliationLogoThumbProps {
  affiliation: CreatorAffiliation;
  size: number;
  roundedClass: string;
  surfaceClass: string;
  textClass?: string;
}

const AffiliationLogoThumb: React.FC<AffiliationLogoThumbProps> = ({
  affiliation,
  size,
  roundedClass,
  surfaceClass,
  textClass = 'text-[10px]',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [affiliation.avatarUrl]);

  const showImg = Boolean(affiliation.avatarUrl && !imgFailed);
  return (
    <span
      style={{ width: size, height: size }}
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden border font-bold leading-none select-none ${roundedClass} ${
        showImg ? surfaceClass : getMonogramTone(affiliation)
      }`}
    >
      {showImg ? (
        <img
          src={affiliation.avatarUrl}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="block h-full w-full object-cover"
        />
      ) : (
        <span className={textClass}>{affiliation.teamName.charAt(0).toUpperCase()}</span>
      )}
    </span>
  );
};

interface AffiliationBadgesProps {
  affiliations: CreatorAffiliation[];
  creatorName?: string;
  size?: number;
  onOpenTeamProfile?: (slug: string) => void;
}

export const AffiliationBadges: React.FC<AffiliationBadgesProps> = ({
  affiliations,
  creatorName,
  size = 20,
  onOpenTeamProfile,
}) => {
  const [active, setActive] = useState<CreatorAffiliation | null>(null);

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActive(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active]);

  if (!affiliations.length) return null;

  return (
    <>
      <span
        className="inline-flex flex-wrap items-center gap-1 align-middle"
        aria-label="Affiliated teams"
      >
        {affiliations.map((aff) => (
          <button
            key={aff.teamId}
            type="button"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setActive(aff);
            }}
            title={`Affiliated with ${aff.teamName}`}
            aria-label={`View affiliation details for ${aff.teamName}`}
            className="inline-flex shrink-0 items-center justify-center rounded-[5px] align-middle transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-white/60 cursor-pointer"
          >
            <AffiliationLogoThumb
              affiliation={aff}
              size={size}
              roundedClass="rounded-[5px]"
              surfaceClass="border-white/30 bg-white/15"
              textClass="text-[10px]"
            />
          </button>
        ))}
      </span>

      {active &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${active.teamName} affiliation details`}
            onClick={(event) => {
              event.stopPropagation();
              setActive(null);
            }}
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          >
            <div
              onClick={(event) => event.stopPropagation()}
              className="relative w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-6 text-left shadow-2xl dark:border-[#27272A] dark:bg-[#121215]"
            >
              <button
                type="button"
                onClick={() => setActive(null)}
                aria-label="Close affiliation details"
                className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950 dark:hover:bg-[#1E1E22] dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="flex flex-col items-center text-center">
                <div className="mb-3.5">
                  <AffiliationLogoThumb
                    affiliation={active}
                    size={56}
                    roundedClass="rounded-xl"
                    surfaceClass="border-zinc-200 bg-zinc-100 dark:border-[#3F3F46] dark:bg-[#18181B]"
                    textClass="text-xl text-zinc-800 dark:text-zinc-100"
                  />
                </div>

                <div className="flex items-center justify-center gap-1.5">
                  <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                    {active.teamName}
                  </h2>
                  <VerifiedBadge
                    variant={active.badgeVariant}
                    size={18}
                    interactive={false}
                  />
                </div>

                <div className="mt-1 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="font-mono">/team/{active.teamSlug}</span>
                  <span aria-hidden="true">·</span>
                  <span>{getAffiliationTypeLabel(active)}</span>
                </div>

                <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                  {getAffiliationDescription(active, creatorName)}
                </p>

                <div className="mt-5 flex w-full flex-col gap-2">
                  <a
                    href={`/team/${encodeURIComponent(active.teamSlug)}`}
                    onClick={(event) => {
                      if (onOpenTeamProfile) {
                        event.preventDefault();
                        setActive(null);
                        onOpenTeamProfile(active.teamSlug);
                      } else {
                        setActive(null);
                      }
                    }}
                    className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200"
                  >
                    View Team
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setActive(null)}
                    className="min-h-9 w-full rounded-lg border border-zinc-200 px-4 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-[#3F3F46] dark:text-zinc-300 dark:hover:bg-[#18181B] cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
