import React, { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, X } from 'lucide-react';

export type BadgeSealVariant =
  | 'verified'
  | 'official'
  | 'officialSilver'
  | 'pro'
  | 'business';

export type OfficialSealTone = 'gold' | 'silver';

export function officialSealVariant(tone?: OfficialSealTone | null): BadgeSealVariant {
  return tone === 'silver' ? 'officialSilver' : 'official';
}

export function badgeSealFill(variant: BadgeSealVariant): string {
  const meta = BADGE_STYLES[variant];
  return meta.gradient ? meta.gradient[0] : meta.fill;
}

export function badgeSealGradient(variant: BadgeSealVariant): [string, string] | undefined {
  return BADGE_STYLES[variant].gradient;
}

export function badgeSealStroke(variant: BadgeSealVariant): string {
  return BADGE_STYLES[variant].stroke;
}

interface VerifiedBadgeProps {
  size?: number;
  variant?: BadgeSealVariant;
  title?: string;
  sinceLabel?: string;
  verifiedAtMs?: number;
  interactive?: boolean;
}

// Shared with the canvas exporters so downloaded cards match the live badge.
export const BADGE_SEAL_VIEWBOX = '1.75 1.75 20.5 20.5';
export const BADGE_SEAL_PATH =
  'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z';
export const BADGE_TICK_PATH = 'm9 12 2 2 4-4';
export const BADGE_TICK_STROKE_WIDTH = 2.4;

const OFFICIAL_DESCRIPTION =
  'This is an official LogToCard account or team, verified and operated by Kontyra.';

const BADGE_STYLES: Record<
  BadgeSealVariant,
  {
    fill: string;
    gradient?: [string, string];
    stroke: string;
    label: string;
    description: string;
    accentClass: string;
  }
> = {
  verified: {
    fill: '#2563EB',
    stroke: '#FFFFFF',
    label: 'Verified',
    description:
      'This account has been verified by LogToCard as authentic, notable, or a trusted creator.',
    accentClass: 'text-blue-600 dark:text-blue-400',
  },
  official: {
    fill: '#D4AF37',
    gradient: ['#F7DE8B', '#C79A23'],
    stroke: '#2A1F05',
    label: 'Official Account',
    description: OFFICIAL_DESCRIPTION,
    accentClass: 'text-amber-600 dark:text-amber-400',
  },
  officialSilver: {
    fill: '#64748B',
    gradient: ['#CBD5E1', '#64748B'],
    stroke: '#FFFFFF',
    label: 'Official Account',
    description: OFFICIAL_DESCRIPTION,
    accentClass: 'text-slate-600 dark:text-slate-300',
  },
  business: {
    fill: '#64748B',
    stroke: '#FFFFFF',
    label: 'Verified Business Team',
    description:
      'This team workspace is verified by LogToCard and backed by an active Business plan.',
    accentClass: 'text-slate-600 dark:text-slate-300',
  },
  pro: {
    fill: '#F59E0B',
    stroke: '#09090B',
    label: 'Pro Member',
    description:
      'This account holds an active Pro or Business subscription on LogToCard.',
    accentClass: 'text-amber-600 dark:text-amber-400',
  },
};

function formatBadgeDate(ms?: number): string | null {
  if (!ms || !Number.isFinite(ms)) return null;
  try {
    return new Date(ms).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  } catch {
    return null;
  }
}

export const VerifiedBadge: React.FC<VerifiedBadgeProps> = ({
  size = 20,
  variant = 'verified',
  title,
  sinceLabel,
  verifiedAtMs,
  interactive = true,
}) => {
  const [open, setOpen] = useState(false);
  const gradientId = useId();
  const meta = BADGE_STYLES[variant];
  const baseLabel = title || meta.label;
  const renderGradient = (id: string) =>
    meta.gradient ? (
      <defs>
        <linearGradient id={id} x1="6" y1="3" x2="18" y2="21" gradientUnits="userSpaceOnUse">
          <stop stopColor={meta.gradient[0]} />
          <stop offset="1" stopColor={meta.gradient[1]} />
        </linearGradient>
      </defs>
    ) : null;
  const cleanSince = sinceLabel?.trim() || '';
  const dateDisplay =
    cleanSince || (variant !== 'pro' ? formatBadgeDate(verifiedAtMs) : null);
  const ariaLabel = dateDisplay ? `${baseLabel} · ${dateDisplay}` : baseLabel;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const svg = (
    <svg
      width={size}
      height={size}
                    viewBox={BADGE_SEAL_VIEWBOX}
      fill="none"
      role="img"
      aria-label={ariaLabel}
      className="inline-block shrink-0 align-middle select-none drop-shadow-[0_1px_1px_rgba(0,0,0,0.18)]"
    >
      <title>{ariaLabel}</title>
      {renderGradient(`${gradientId}-seal`)}
      <path
        d={BADGE_SEAL_PATH}
        fill={meta.gradient ? `url(#${gradientId}-seal)` : meta.fill}
      />
      <path
        d={BADGE_TICK_PATH}
        stroke={meta.stroke}
        strokeWidth={BADGE_TICK_STROKE_WIDTH}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );

  if (!interactive) return svg;

  return (
    <>
      <button
        type="button"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOpen(true);
        }}
        title={ariaLabel}
        aria-label={`View ${baseLabel} badge details`}
        className="inline-flex shrink-0 items-center justify-center rounded-full align-middle transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-zinc-400/50 cursor-pointer"
      >
        {svg}
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${baseLabel} details`}
            onClick={(event) => {
              event.stopPropagation();
              setOpen(false);
            }}
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          >
            <div
              onClick={(event) => event.stopPropagation()}
              className="relative w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-6 text-left shadow-2xl dark:border-[#27272A] dark:bg-[#121215]"
            >
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close badge details"
                className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950 dark:hover:bg-[#1E1E22] dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="flex flex-col items-center text-center">
                <div className="mb-3">
                  <svg
                    width={52}
                    height={52}
      viewBox={BADGE_SEAL_VIEWBOX}
                    fill="none"
                    aria-hidden="true"
                    className="drop-shadow-sm"
                  >
                    <path d={BADGE_SEAL_PATH} fill={meta.gradient ? `url(#${gradientId}-dialog)` : meta.fill} />
                    {renderGradient(`${gradientId}-dialog`)}
                    <path
                      d={BADGE_TICK_PATH}
                      stroke={meta.stroke}
                      strokeWidth={BADGE_TICK_STROKE_WIDTH}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>

                <h2 className={`font-display text-lg font-bold ${meta.accentClass}`}>
                  {baseLabel}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                  {meta.description}
                </p>

                {dateDisplay && (
                  <div className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-800 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-zinc-200">
                    <Calendar className="h-3.5 w-3.5 text-zinc-500" />
                    <span>Verified since {dateDisplay}</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="mt-5 min-h-9 w-full rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
                >
                  Got it
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

interface UserBadgesProps {
  isVerified?: boolean;
  isPro?: boolean;
  isOfficial?: boolean;
  verifiedSinceLabel?: string;
  verifiedAtMs?: number;
  size?: number;
  interactive?: boolean;
  className?: string;
}

export const UserBadges: React.FC<UserBadgesProps> = ({
  isVerified = false,
  isPro = false,
  isOfficial = false,
  verifiedSinceLabel,
  verifiedAtMs,
  size = 20,
  interactive = true,
  className = '',
}) => {
  const showVerified = isVerified && !isOfficial;
  if (!isOfficial && !showVerified && !isPro) return null;

  return (
    <span className={`inline-flex shrink-0 items-center gap-1 align-middle ${className}`}>
      {isOfficial && (
        <VerifiedBadge
          size={size}
          variant="official"
          sinceLabel={verifiedSinceLabel}
          verifiedAtMs={verifiedAtMs}
          interactive={interactive}
        />
      )}
      {showVerified && (
        <VerifiedBadge
          size={size}
          variant="verified"
          sinceLabel={verifiedSinceLabel}
          verifiedAtMs={verifiedAtMs}
          interactive={interactive}
        />
      )}
      {isPro && <VerifiedBadge size={size} variant="pro" interactive={interactive} />}
    </span>
  );
};
