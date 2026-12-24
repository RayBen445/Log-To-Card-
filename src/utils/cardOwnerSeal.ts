import type { CardBadgePreference } from '../types/card';
import { officialSealVariant, type BadgeSealVariant } from '../components/VerifiedBadge';

export interface CardOwnerSealInput {
  username?: string;
  isVerified?: boolean;
  isPro?: boolean;
  isOfficial?: boolean;
  officialBadge?: 'gold' | 'silver';
  preferredBadge?: CardBadgePreference;
}

/**
 * Picks the single seal a card shows. An owner's explicit choice wins while the
 * matching badge is still held; 'none' hides the seal. Otherwise badges apply
 * in priority order: official > verified > pro.
 */
export function resolveCardOwnerSeal(badge: CardOwnerSealInput): BadgeSealVariant | null {
  if (badge.preferredBadge === 'none') return null;
  const isOfficial =
    Boolean(badge.isOfficial) || (badge.username || '').trim().toLowerCase() === 'logtocard';
  const sealFor = (preference: CardBadgePreference | undefined): BadgeSealVariant | null => {
    if (preference === 'official') {
      return isOfficial ? officialSealVariant(badge.officialBadge) : null;
    }
    if (preference === 'verified') return badge.isVerified ? 'verified' : null;
    if (preference === 'pro') return badge.isPro ? 'pro' : null;
    return null;
  };
  return (
    sealFor(badge.preferredBadge) ??
    (isOfficial
      ? officialSealVariant(badge.officialBadge)
      : badge.isVerified
        ? 'verified'
        : badge.isPro
          ? 'pro'
          : null)
  );
}
