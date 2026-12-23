import React from 'react';

export type BadgeSealVariant = 'verified' | 'official' | 'pro';

interface VerifiedBadgeProps {
  size?: number;
  variant?: BadgeSealVariant;
  title?: string;
}

const SEAL_PATH =
  'M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z';

const BADGE_STYLES: Record<
  BadgeSealVariant,
  { fill: string; stroke: string; label: string }
> = {
  verified: {
    fill: '#2563EB',
    stroke: '#FFFFFF',
    label: 'Verified',
  },
  official: {
    fill: '#059669',
    stroke: '#FFFFFF',
    label: 'Official Verified',
  },
  pro: {
    fill: '#F59E0B',
    stroke: '#09090B',
    label: 'Pro Member',
  },
};

export const VerifiedBadge: React.FC<VerifiedBadgeProps> = ({
  size = 20,
  variant = 'verified',
  title,
}) => {
  const meta = BADGE_STYLES[variant];
  const label = title || meta.label;
  return (
    <svg
      width={size}
      height={size}
      viewBox="1.75 1.75 20.5 20.5"
      fill="none"
      role="img"
      aria-label={label}
      className="inline-block shrink-0 align-middle select-none drop-shadow-[0_1px_1px_rgba(0,0,0,0.18)]"
    >
      <title>{label}</title>
      <path d={SEAL_PATH} fill={meta.fill} />
      <path
        d="m9 12 2 2 4-4"
        stroke={meta.stroke}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

interface UserBadgesProps {
  isVerified?: boolean;
  isPro?: boolean;
  isOfficial?: boolean;
  size?: number;
  className?: string;
}

export const UserBadges: React.FC<UserBadgesProps> = ({
  isVerified = false,
  isPro = false,
  isOfficial = false,
  size = 20,
  className = '',
}) => {
  const showVerified = isVerified && !isOfficial;
  if (!isOfficial && !showVerified && !isPro) return null;

  return (
    <span className={`inline-flex shrink-0 items-center gap-1 align-middle ${className}`}>
      {isOfficial && <VerifiedBadge size={size} variant="official" />}
      {showVerified && <VerifiedBadge size={size} variant="verified" />}
      {isPro && <VerifiedBadge size={size} variant="pro" />}
    </span>
  );
};
