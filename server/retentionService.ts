import {
  chargeUserCredits,
  createNotification,
  getEffectiveUserPlan,
  getUserCreditSummary,
  normalizePlatformConfig,
  OFFICIAL_SYSTEM_USER_ID,
} from './creditsService.ts';
import type {
  StoreData,
  StoredCard,
  StoredCreditTransaction,
  StoredUser,
} from './storeTypes.ts';

export const DAY_MS = 24 * 60 * 60 * 1000;

export function computeInitialCardRetention(
  store: StoreData,
  ownerUser: StoredUser | undefined,
  now = Date.now()
): { expiresAtMs: number | null; retentionDays: number | null } {
  if (ownerUser?.id === OFFICIAL_SYSTEM_USER_ID) {
    return { expiresAtMs: null, retentionDays: null };
  }
  const cfg = normalizePlatformConfig(store.platformConfig);
  if (getEffectiveUserPlan(ownerUser, now, cfg.globalProTrialExpiresAtMs) === 'pro') {
    if (cfg.proRetentionDays && cfg.proRetentionDays > 0) {
      return {
        expiresAtMs: now + cfg.proRetentionDays * DAY_MS,
        retentionDays: cfg.proRetentionDays,
      };
    }
    return { expiresAtMs: null, retentionDays: null };
  }

  const days = cfg.freeRetentionDays || 30;
  return {
    expiresAtMs: now + days * DAY_MS,
    retentionDays: days,
  };
}

export function syncUserCardsRetentionOnPlanChange(
  store: StoreData,
  user: StoredUser,
  now = Date.now()
): boolean {
  if (user.id === OFFICIAL_SYSTEM_USER_ID) return false;
  const cfg = normalizePlatformConfig(store.platformConfig);
  let changed = false;

  for (const card of store.cards) {
    if (card.ownerId !== user.id || card.teamId) continue;
    const activeTrial = user.plan === 'starter' && (user.proTrialExpiresAtMs ?? 0) > now;
    if (activeTrial) {
      if (card.proTrialExpiresAtMs !== user.proTrialExpiresAtMs) {
        card.proTrialExpiresAtMs = user.proTrialExpiresAtMs;
        changed = true;
      }
      if (card.expiresAtMs !== null || card.retentionDays !== null) {
        card.expiresAtMs = null;
        card.retentionDays = null;
        card.expirationWarningsSent = [];
        changed = true;
      }
    } else if (getEffectiveUserPlan(user, now) === 'pro') {
      if (!cfg.proRetentionDays && card.expiresAtMs !== null) {
        card.expiresAtMs = null;
        card.retentionDays = null;
        card.proTrialExpiresAtMs = undefined;
        card.expirationWarningsSent = [];
        changed = true;
      } else if (
        cfg.proRetentionDays &&
        (card.expiresAtMs === null || card.expiresAtMs === undefined)
      ) {
        card.expiresAtMs = now + cfg.proRetentionDays * DAY_MS;
        card.retentionDays = cfg.proRetentionDays;
        card.proTrialExpiresAtMs = undefined;
        card.expirationWarningsSent = [];
        changed = true;
      }
    } else if (card.proTrialExpiresAtMs && card.proTrialExpiresAtMs <= now) {
      const days = cfg.freeRetentionDays || 30;
      card.expiresAtMs = now + days * DAY_MS;
      card.retentionDays = days;
      card.proTrialExpiresAtMs = undefined;
      card.expirationWarningsSent = [];
      changed = true;
    } else if (card.expiresAtMs === null || card.expiresAtMs === undefined) {
      const days = cfg.freeRetentionDays || 30;
      card.expiresAtMs = now + days * DAY_MS;
      card.retentionDays = days;
      card.expirationWarningsSent = [];
      changed = true;
    }
  }

  return changed;
}

export function renewCardRetention(
  store: StoreData,
  input: {
    userId: string;
    cardId: string;
    canEdit: (store: StoreData, card: StoredCard, userId: string) => boolean;
    idempotencyKey?: string;
    now?: number;
  }
):
  | {
      ok: true;
      card: StoredCard;
      transaction: StoredCreditTransaction;
      creditSummary: ReturnType<typeof getUserCreditSummary>;
      deduplicated: boolean;
    }
  | {
      ok: false;
      status: number;
      error: string;
    } {
  const now = input.now ?? Date.now();
  const normalizedKey = input.idempotencyKey?.trim().slice(0, 128) || undefined;

  if (normalizedKey) {
    const existingTxn = store.creditLedger.find(
      (t) =>
        t.userId === input.userId &&
        t.type === 'card_renew' &&
        t.idempotencyKey === normalizedKey &&
        t.status === 'completed'
    );
    if (existingTxn) {
      const existingCard = store.cards.find((c) => c.id === existingTxn.referenceId);
      if (existingCard) {
        return {
          ok: true,
          card: existingCard,
          transaction: existingTxn,
          creditSummary: getUserCreditSummary(store, input.userId),
          deduplicated: true,
        };
      }
    }
  }

  const idx = store.cards.findIndex((c) => c.id === input.cardId);
  if (idx === -1 || !input.canEdit(store, store.cards[idx], input.userId)) {
    return { ok: false, status: 404, error: 'Card not found or access denied.' };
  }

  const card = store.cards[idx];
  if (card.ownerId === OFFICIAL_SYSTEM_USER_ID) {
    return {
      ok: false,
      status: 400,
      error: 'Official showcase cards have permanent retention.',
    };
  }

  const cfg = normalizePlatformConfig(store.platformConfig);
  const charge = chargeUserCredits(store, {
    userId: input.userId,
    amount: cfg.cardRenewCost,
    type: 'card_renew',
    description: 'Renewed card retention (+30 days)',
    referenceId: card.id,
    idempotencyKey: normalizedKey,
    now,
    metadata: {
      extensionDays: 30,
      cardId: card.id,
    },
  });
  if (!charge.ok) {
    return { ok: false, status: charge.status, error: charge.error };
  }

  const extensionDays = 30;
  const baseMs =
    typeof card.expiresAtMs === 'number' && Number.isFinite(card.expiresAtMs)
      ? Math.max(now, card.expiresAtMs)
      : now;
  const nextExpiresAtMs = baseMs + extensionDays * DAY_MS;
  const totalRemainingDays = Math.max(extensionDays, Math.ceil((nextExpiresAtMs - now) / DAY_MS));

  const updated: StoredCard = {
    ...card,
    expiresAtMs: nextExpiresAtMs,
    retentionDays: totalRemainingDays,
    lastRenewedAtMs: now,
    expirationWarningsSent: [],
    updatedAtMs: now,
  };
  store.cards[idx] = updated;

  const quotePreview = card.quote.trim().slice(0, 48);
  const suffix = card.quote.trim().length > 48 ? '...' : '';
  const dateText = new Date(nextExpiresAtMs).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  createNotification(store, {
    userId: card.ownerId,
    type: 'retention_warning',
    title: 'Card retention renewed (+30 days)',
    message: `"${quotePreview}${suffix}" is now retained through ${dateText} (-${cfg.cardRenewCost} credits).`,
    referenceId: card.id,
    now,
  });

  return {
    ok: true,
    card: updated,
    transaction: charge.transaction,
    creditSummary: getUserCreditSummary(store, input.userId),
    deduplicated: false,
  };
}

export interface ExpiredCardCleanupInfo {
  id: string;
  ownerId: string;
  imageKey: string;
}

export function processCardRetention(
  store: StoreData,
  options?: { now?: number; backfillLegacy?: boolean }
): {
  mutated: boolean;
  deletedCards: ExpiredCardCleanupInfo[];
  warningsSent: number;
} {
  const now = options?.now ?? Date.now();
  const backfillLegacy = options?.backfillLegacy ?? true;
  const cfg = normalizePlatformConfig(store.platformConfig);
  const usersById = new Map(store.users.map((u) => [u.id, u]));
  const thresholdsAsc = [...cfg.retentionWarningDays].sort((a, b) => a - b);

  let mutated = false;
  let warningsSent = 0;
  const deletedCards: ExpiredCardCleanupInfo[] = [];
  const keptCards: StoredCard[] = [];

  for (const card of store.cards) {
    if (card.ownerId === OFFICIAL_SYSTEM_USER_ID) {
      if (card.expiresAtMs !== null) {
        card.expiresAtMs = null;
        card.retentionDays = null;
        mutated = true;
      }
      keptCards.push(card);
      continue;
    }

    const owner = usersById.get(card.ownerId);

    const activeTrial =
      owner?.plan === 'starter' && (owner.proTrialExpiresAtMs ?? 0) > now;
    if (activeTrial) {
      if (card.proTrialExpiresAtMs !== owner.proTrialExpiresAtMs) {
        card.proTrialExpiresAtMs = owner.proTrialExpiresAtMs;
        mutated = true;
      }
      if (card.expiresAtMs !== null || card.retentionDays !== null) {
        card.expiresAtMs = null;
        card.retentionDays = null;
        card.expirationWarningsSent = [];
        mutated = true;
      }
      keptCards.push(card);
      continue;
    }

    if (card.proTrialExpiresAtMs && card.proTrialExpiresAtMs <= now) {
      const days = cfg.freeRetentionDays || 30;
      card.expiresAtMs = now + days * DAY_MS;
      card.retentionDays = days;
      card.proTrialExpiresAtMs = undefined;
      card.expirationWarningsSent = [];
      mutated = true;
    }

    if (card.expiresAtMs === undefined && backfillLegacy) {
      const initial = computeInitialCardRetention(store, owner, now);
      card.expiresAtMs = initial.expiresAtMs;
      card.retentionDays = initial.retentionDays;
      mutated = true;
    }

    if (typeof card.expiresAtMs === 'number' && Number.isFinite(card.expiresAtMs)) {
      if (card.expiresAtMs <= now && cfg.autoDeleteExpiredCards) {
        deletedCards.push({
          id: card.id,
          ownerId: card.ownerId,
          imageKey: card.imageKey,
        });
        const quotePreview = card.quote.trim().slice(0, 48);
        const suffix = card.quote.trim().length > 48 ? '...' : '';
        createNotification(store, {
          userId: card.ownerId,
          type: 'retention_warning',
          title: 'Expired card removed',
          message: `"${quotePreview}${suffix}" expired after its retention period without renewal and was automatically deleted.`,
          referenceId: card.id,
          now,
        });
        mutated = true;
        continue;
      }

      if (card.expiresAtMs > now && thresholdsAsc.length > 0) {
        const remainingMs = card.expiresAtMs - now;
        const remainingDays = Math.max(1, Math.ceil(remainingMs / DAY_MS));
        const alreadySent = new Set(
          Array.isArray(card.expirationWarningsSent) ? card.expirationWarningsSent : []
        );

        const dueThresholds = thresholdsAsc.filter(
          (days) => remainingDays <= days && !alreadySent.has(days)
        );
        if (dueThresholds.length > 0) {
          const urgentThreshold = dueThresholds[0];
          const quotePreview = card.quote.trim().slice(0, 48);
          const suffix = card.quote.trim().length > 48 ? '...' : '';
          const windowLabel =
            remainingDays <= 1
              ? 'within 24 hours'
              : `in ${remainingDays} day${remainingDays === 1 ? '' : 's'}`;

          createNotification(store, {
            userId: card.ownerId,
            type: 'retention_warning',
            title:
              urgentThreshold <= 1
                ? 'Card expires within 24 hours'
                : `Card expires in ${remainingDays} day${remainingDays === 1 ? '' : 's'}`,
            message: `"${quotePreview}${suffix}" will expire ${windowLabel}. Renew in Dashboard for ${cfg.cardRenewCost} credits (+30 days).`,
            referenceId: card.id,
            now,
          });

          for (const threshold of dueThresholds) {
            alreadySent.add(threshold);
          }
          card.expirationWarningsSent = Array.from(alreadySent).sort((a, b) => b - a);
          warningsSent += 1;
          mutated = true;
        }
      }
    }

    keptCards.push(card);
  }

  if (deletedCards.length > 0) {
    store.cards = keptCards;
  }

  return { mutated, deletedCards, warningsSent };
}
