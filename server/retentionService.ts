import {
  chargeUserCredits,
  createNotification,
  getEffectiveUserPlan,
  getPlanStorageLimit,
  getUserCreditSummary,
  isPaidPlan,
  normalizePlatformConfig,
  OFFICIAL_SYSTEM_USER_ID,
  syncUserCreditBuckets,
} from './creditsService.ts';
import type { WorkspacePlanTier } from '../src/types/credits.ts';
import type {
  StoreData,
  StoredCard,
  StoredCreditTransaction,
  StoredScratchCard,
  StoredUser,
} from './storeTypes.ts';

export const DAY_MS = 24 * 60 * 60 * 1000;

interface PersonalStorageItem {
  kind: 'card' | 'scratch';
  id: string;
  sortAtMs: number;
  imageKey: string;
}

function getUserPersonalStorageItems(
  store: StoreData,
  userId: string
): PersonalStorageItem[] {
  const items: PersonalStorageItem[] = [];
  for (const card of store.cards) {
    if (card.ownerId === userId && !card.teamId) {
      items.push({
        kind: 'card',
        id: card.id,
        sortAtMs: card.updatedAtMs || card.createdAtMs || 0,
        imageKey: card.imageKey || '',
      });
    }
  }
  for (const scratch of store.scratchCards || []) {
    if (!scratch.isGuest && scratch.ownerId === userId) {
      items.push({
        kind: 'scratch',
        id: scratch.id,
        sortAtMs: scratch.updatedAtMs || scratch.createdAtMs || 0,
        imageKey: '',
      });
    }
  }
  return items;
}

function getPlanRank(plan: WorkspacePlanTier): number {
  if (plan === 'business') return 3;
  if (plan === 'pro') return 2;
  return 1;
}

export function computeInitialCardRetention(
  store: StoreData,
  ownerUser: StoredUser | undefined,
  now = Date.now()
): { expiresAtMs: number | null; retentionDays: number | null } {
  if (ownerUser?.id === OFFICIAL_SYSTEM_USER_ID) {
    return { expiresAtMs: null, retentionDays: null };
  }
  const cfg = normalizePlatformConfig(store.platformConfig);
  const effectivePlan = getEffectiveUserPlan(ownerUser, now, cfg.globalProTrialExpiresAtMs);
  if (isPaidPlan(effectivePlan)) {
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

export function setUserDowngradeKeepSelection(
  store: StoreData,
  input: {
    userId: string;
    cardIds: string[];
    now?: number;
  }
):
  | { ok: true; keepCardIds: string[]; limit: number }
  | { ok: false; status: number; error: string } {
  const user = store.users.find((u) => u.id === input.userId);
  if (!user) {
    return { ok: false, status: 404, error: 'Account not found.' };
  }
  const cfg = normalizePlatformConfig(store.platformConfig);
  const limit = getPlanStorageLimit(user.plan, cfg);
  const personalSet = new Set(getUserPersonalStorageItems(store, user.id).map((i) => i.id));
  const uniqueValid = Array.from(
    new Set(
      input.cardIds.filter(
        (id): id is string => typeof id === 'string' && personalSet.has(id)
      )
    )
  );
  if (uniqueValid.length > limit) {
    const planLabel = user.plan === 'business' ? 'Business' : user.plan === 'pro' ? 'Pro' : 'Free';
    return {
      ok: false,
      status: 400,
      error: `Select up to ${limit} personal cards to retain on the ${planLabel} plan.`,
    };
  }
  user.downgradeKeepCardIds = uniqueValid;
  return { ok: true, keepCardIds: uniqueValid, limit };
}

export function applyUserPlanChange(
  store: StoreData,
  user: StoredUser,
  nextPlan: WorkspacePlanTier,
  now = Date.now()
): { previousPlan: WorkspacePlanTier; downgradeGraceStarted: boolean } {
  const previousPlan = user.plan;
  syncUserCreditBuckets(store, user, now);

  if (previousPlan === nextPlan) {
    syncUserCardsRetentionOnPlanChange(store, user, now);
    return { previousPlan, downgradeGraceStarted: false };
  }

  const cfg = normalizePlatformConfig(store.platformConfig);
  const prevRank = getPlanRank(previousPlan);
  const nextRank = getPlanRank(nextPlan);
  const isDowngrade = nextRank < prevRank;

  user.plan = nextPlan;
  const personalItems = getUserPersonalStorageItems(store, user.id);
  const newLimit = getPlanStorageLimit(nextPlan, cfg);
  const excessCount = Math.max(0, personalItems.length - newLimit);

  if (isDowngrade) {
    const graceDays = cfg.downgradeGraceDays || cfg.freeRetentionDays || 30;
    const graceExpiresAtMs = now + graceDays * DAY_MS;
    user.downgradedFromPlan = previousPlan === 'business' ? 'business' : 'pro';
    user.downgradeGraceExpiresAtMs = graceExpiresAtMs;
    user.downgradeGraceWarningsSent = [];
    user.downgradeKeepCardIds = (user.downgradeKeepCardIds || []).filter((id) =>
      personalItems.some((item) => item.id === id)
    );
    if (nextPlan === 'starter') {
      user.lastPromoRefillAtMs = now;
      const freeDays = cfg.freeRetentionDays || 30;
      const freeExpiryMs = now + freeDays * DAY_MS;
      for (const card of store.cards) {
        if (card.ownerId !== user.id || card.teamId) continue;
        if (card.expiresAtMs === null || card.expiresAtMs === undefined) {
          card.expiresAtMs = freeExpiryMs;
          card.retentionDays = freeDays;
          card.expirationWarningsSent = [];
        }
      }
      for (const scratch of store.scratchCards || []) {
        if (scratch.isGuest || scratch.ownerId !== user.id) continue;
        if (scratch.expiresAtMs === null || scratch.expiresAtMs === undefined) {
          scratch.expiresAtMs = freeExpiryMs;
          scratch.retentionDays = freeDays;
          scratch.expirationWarningsSent = [];
        }
      }
    } else {
      syncUserCardsRetentionOnPlanChange(store, user, now);
    }

    const prevLabel = previousPlan === 'business' ? 'Business' : 'Pro';
    const nextLabel = nextPlan === 'pro' ? 'Pro' : 'Free';
    const graceDateText = new Date(graceExpiresAtMs).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    createNotification(store, {
      userId: user.id,
      type: 'retention_warning',
      title:
        excessCount > 0
          ? `${graceDays}-day downgrade notice: ${excessCount} excess card${excessCount === 1 ? '' : 's'} scheduled`
          : `${graceDays}-day downgrade grace period active`,
      message:
        excessCount > 0
          ? `Your plan changed from ${prevLabel} to ${nextLabel} (${newLimit}-card limit). ${excessCount} excess card${excessCount === 1 ? '' : 's'} are scheduled for permanent deletion on ${graceDateText}. Download cards, select ${newLimit} to keep, or re-upgrade anytime before then; 7, 3, and 1-day alerts will remind you. Purchased credits remain safe.`
          : `Your plan changed from ${prevLabel} to ${nextLabel}. Previously saved cards remain safe through ${graceDateText} with 7, 3, and 1-day reminders, and purchased credits remain untouched.`,
      referenceId: `downgrade_${user.id}_${now}`,
      now,
    });

    return { previousPlan, downgradeGraceStarted: true };
  }

  // Upgrade or restoration: cancel scheduled downgrade deletion if new plan accommodates cards
  if (isPaidPlan(nextPlan)) {
    user.proTrialExpiresAtMs = undefined;
    if (personalItems.length <= newLimit) {
      user.downgradeGraceExpiresAtMs = null;
      user.downgradedFromPlan = null;
      user.downgradeKeepCardIds = [];
      user.downgradeGraceWarningsSent = [];
    }
  }

  syncUserCardsRetentionOnPlanChange(store, user, now);
  return { previousPlan, downgradeGraceStarted: false };
}

export function syncUserCardsRetentionOnPlanChange(
  store: StoreData,
  user: StoredUser,
  now = Date.now()
): boolean {
  if (user.id === OFFICIAL_SYSTEM_USER_ID) return false;
  const cfg = normalizePlatformConfig(store.platformConfig);
  let changed = false;

  const syncItem = (item: {
    ownerId?: string;
    teamId?: string;
    isGuest?: boolean;
    expiresAtMs?: number | null;
    retentionDays?: number | null;
    proTrialExpiresAtMs?: number;
    expirationWarningsSent?: number[];
  }) => {
    if (item.isGuest || item.ownerId !== user.id || item.teamId) return;
    const activeTrial = user.plan === 'starter' && (user.proTrialExpiresAtMs ?? 0) > now;
    if (activeTrial) {
      if (item.proTrialExpiresAtMs !== user.proTrialExpiresAtMs) {
        item.proTrialExpiresAtMs = user.proTrialExpiresAtMs;
        changed = true;
      }
      if (item.expiresAtMs !== null || item.retentionDays !== null) {
        item.expiresAtMs = null;
        item.retentionDays = null;
        item.expirationWarningsSent = [];
        changed = true;
      }
    } else if (isPaidPlan(getEffectiveUserPlan(user, now))) {
      if (!cfg.proRetentionDays && item.expiresAtMs !== null) {
        item.expiresAtMs = null;
        item.retentionDays = null;
        item.proTrialExpiresAtMs = undefined;
        item.expirationWarningsSent = [];
        changed = true;
      } else if (
        cfg.proRetentionDays &&
        (item.expiresAtMs === null || item.expiresAtMs === undefined)
      ) {
        item.expiresAtMs = now + cfg.proRetentionDays * DAY_MS;
        item.retentionDays = cfg.proRetentionDays;
        item.proTrialExpiresAtMs = undefined;
        item.expirationWarningsSent = [];
        changed = true;
      }
    } else if (item.proTrialExpiresAtMs && item.proTrialExpiresAtMs <= now) {
      const days = cfg.freeRetentionDays || 30;
      item.expiresAtMs = now + days * DAY_MS;
      item.retentionDays = days;
      item.proTrialExpiresAtMs = undefined;
      item.expirationWarningsSent = [];
      changed = true;
    } else if (item.expiresAtMs === null || item.expiresAtMs === undefined) {
      const days = cfg.freeRetentionDays || 30;
      item.expiresAtMs = now + days * DAY_MS;
      item.retentionDays = days;
      item.expirationWarningsSent = [];
      changed = true;
    }
  };

  for (const card of store.cards) {
    syncItem(card);
  }
  for (const scratch of store.scratchCards || []) {
    syncItem(scratch);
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
          creditSummary: getUserCreditSummary(store, input.userId, now),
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
  const actor = store.users.find((u) => u.id === input.userId);
  const paidMember = isPaidPlan(actor?.plan);
  const baseMs =
    typeof card.expiresAtMs === 'number' && Number.isFinite(card.expiresAtMs)
      ? Math.max(now, card.expiresAtMs)
      : now;
  const nextExpiresAtMs = paidMember && !cfg.proRetentionDays ? null : baseMs + extensionDays * DAY_MS;
  const totalRemainingDays =
    nextExpiresAtMs === null
      ? null
      : Math.max(extensionDays, Math.ceil((nextExpiresAtMs - now) / DAY_MS));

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
  const dateText =
    nextExpiresAtMs === null
      ? 'permanent retention while subscribed'
      : `through ${new Date(nextExpiresAtMs).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })}`;
  const costNote =
    charge.transaction.amount === 0
      ? '0 credits'
      : `-${Math.abs(charge.transaction.amount)} credits`;

  createNotification(store, {
    userId: card.ownerId,
    type: 'retention_warning',
    title: 'Card retention renewed (+30 days)',
    message: `"${quotePreview}${suffix}" is now retained ${dateText} (${costNote}).`,
    referenceId: card.id,
    now,
  });

  return {
    ok: true,
    card: updated,
    transaction: charge.transaction,
    creditSummary: getUserCreditSummary(store, input.userId, now),
    deduplicated: false,
  };
}

export function renewScratchCardRetention(
  store: StoreData,
  input: {
    userId: string;
    scratchCardId: string;
    idempotencyKey?: string;
    now?: number;
  }
):
  | {
      ok: true;
      scratchCard: StoredScratchCard;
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
      const existingScratch = (store.scratchCards || []).find(
        (c) => c.id === existingTxn.referenceId
      );
      if (existingScratch) {
        return {
          ok: true,
          scratchCard: existingScratch,
          transaction: existingTxn,
          creditSummary: getUserCreditSummary(store, input.userId, now),
          deduplicated: true,
        };
      }
    }
  }

  const list = store.scratchCards || [];
  const idx = list.findIndex((c) => c.id === input.scratchCardId);
  if (idx === -1 || list[idx].isGuest || list[idx].ownerId !== input.userId) {
    return { ok: false, status: 404, error: 'Scratch card not found or access denied.' };
  }

  const scratch = list[idx];
  const cfg = normalizePlatformConfig(store.platformConfig);
  const charge = chargeUserCredits(store, {
    userId: input.userId,
    amount: cfg.cardRenewCost,
    type: 'card_renew',
    description: 'Renewed scratch card retention (+30 days)',
    referenceId: scratch.id,
    idempotencyKey: normalizedKey,
    now,
    metadata: {
      extensionDays: 30,
      scratchCardId: scratch.id,
    },
  });
  if (!charge.ok) {
    return { ok: false, status: charge.status, error: charge.error };
  }

  const extensionDays = 30;
  const actor = store.users.find((u) => u.id === input.userId);
  const paidMember = isPaidPlan(actor?.plan);
  const baseMs =
    typeof scratch.expiresAtMs === 'number' && Number.isFinite(scratch.expiresAtMs)
      ? Math.max(now, scratch.expiresAtMs)
      : now;
  const nextExpiresAtMs = paidMember && !cfg.proRetentionDays ? null : baseMs + extensionDays * DAY_MS;
  const totalRemainingDays =
    nextExpiresAtMs === null
      ? null
      : Math.max(extensionDays, Math.ceil((nextExpiresAtMs - now) / DAY_MS));

  const updated: StoredScratchCard = {
    ...scratch,
    expiresAtMs: nextExpiresAtMs,
    retentionDays: totalRemainingDays,
    lastRenewedAtMs: now,
    expirationWarningsSent: [],
    updatedAtMs: now,
  };
  store.scratchCards![idx] = updated;

  const preview = (scratch.title || scratch.coverPrompt || 'Scratch card').trim().slice(0, 48);
  const costNote =
    charge.transaction.amount === 0
      ? '0 credits'
      : `-${Math.abs(charge.transaction.amount)} credits`;
  createNotification(store, {
    userId: input.userId,
    type: 'retention_warning',
    title: 'Scratch card retention renewed (+30 days)',
    message: `"${preview}" retention renewed (${costNote}).`,
    referenceId: scratch.id,
    now,
  });

  return {
    ok: true,
    scratchCard: updated,
    transaction: charge.transaction,
    creditSummary: getUserCreditSummary(store, input.userId, now),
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

  // Phase 1: 30-day downgrade grace warnings & Day-30 excess storage cleanup (runs BEFORE per-card expiry checks)
  const downgradeRemovedCardIds = new Set<string>();
  const downgradeRemovedScratchIds = new Set<string>();
  const downgradeCompletedUserIds = new Set<string>();

  for (const user of store.users) {
    if (typeof user.downgradeGraceExpiresAtMs !== 'number') continue;

    const graceExpiresAtMs = user.downgradeGraceExpiresAtMs;
    const newLimit = getPlanStorageLimit(user.plan, cfg);
    const personalItems = getUserPersonalStorageItems(store, user.id);
    const excessCount = Math.max(0, personalItems.length - newLimit);
    const planLabel = user.plan === 'business' ? 'Business' : user.plan === 'pro' ? 'Pro' : 'Free';

    if (graceExpiresAtMs > now) {
      if (excessCount > 0 && thresholdsAsc.length > 0) {
        const remainingDays = Math.max(1, Math.ceil((graceExpiresAtMs - now) / DAY_MS));
        const alreadySent = new Set(
          Array.isArray(user.downgradeGraceWarningsSent) ? user.downgradeGraceWarningsSent : []
        );
        const dueThresholds = thresholdsAsc.filter(
          (days) => remainingDays <= days && !alreadySent.has(days)
        );
        if (dueThresholds.length > 0) {
          const urgentThreshold = dueThresholds[0];
          const deletionDateText = new Date(graceExpiresAtMs).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          });
          createNotification(store, {
            userId: user.id,
            type: 'retention_warning',
            title:
              urgentThreshold <= 1
                ? `Final 24h warning: ${excessCount} excess card${excessCount === 1 ? '' : 's'} will be deleted`
                : `${excessCount} excess card${excessCount === 1 ? '' : 's'} scheduled for deletion in ${remainingDays} day${remainingDays === 1 ? '' : 's'}`,
            message: `On ${deletionDateText}, ${excessCount} excess personal card${excessCount === 1 ? '' : 's'} above your ${planLabel} limit (${newLimit}) will be permanently deleted. Download cards, select ${newLimit} cards to keep in Dashboard, or upgrade to cancel deletion.`,
            referenceId: `downgrade_warn_${user.id}_${graceExpiresAtMs}`,
            now,
          });
          for (const t of dueThresholds) {
            alreadySent.add(t);
          }
          user.downgradeGraceWarningsSent = Array.from(alreadySent).sort((a, b) => b - a);
          warningsSent += 1;
          mutated = true;
        }
      }
      continue;
    }

    // graceExpiresAtMs <= now: enforce storage limit cleanly (Safeguards #1-#4)
    if (excessCount > 0) {
      const personalById = new Map(personalItems.map((item) => [item.id, item]));
      const survivingIds = new Set<string>();

      for (const keepId of user.downgradeKeepCardIds || []) {
        if (survivingIds.size >= newLimit) break;
        if (personalById.has(keepId)) {
          survivingIds.add(keepId);
        }
      }

      if (survivingIds.size < newLimit) {
        const sortedRecent = [...personalItems].sort((a, b) => b.sortAtMs - a.sortAtMs);
        for (const item of sortedRecent) {
          if (survivingIds.size >= newLimit) break;
          survivingIds.add(item.id);
        }
      }

      let removedCount = 0;
      for (const item of personalItems) {
        if (survivingIds.has(item.id)) continue;
        removedCount += 1;
        if (item.kind === 'card') {
          downgradeRemovedCardIds.add(item.id);
          deletedCards.push({
            id: item.id,
            ownerId: user.id,
            imageKey: item.imageKey,
          });
        } else {
          downgradeRemovedScratchIds.add(item.id);
        }
      }

      if (removedCount > 0) {
        createNotification(store, {
          userId: user.id,
          type: 'retention_warning',
          title: `Downgrade cleanup completed (${survivingIds.size} cards kept)`,
          message: `${removedCount} excess personal card${removedCount === 1 ? '' : 's'} above your ${planLabel} limit (${newLimit}) were permanently removed after the 30-day grace period. Your ${survivingIds.size} selected or most recent cards were retained.`,
          referenceId: `downgrade_cleanup_${user.id}_${now}`,
          now,
        });
      }
    }

    downgradeCompletedUserIds.add(user.id);
    user.downgradeGraceExpiresAtMs = null;
    user.downgradedFromPlan = null;
    user.downgradeKeepCardIds = [];
    user.downgradeGraceWarningsSent = [];
    mutated = true;
  }

  if (downgradeRemovedCardIds.size > 0) {
    store.cards = store.cards.filter((card) => !downgradeRemovedCardIds.has(card.id));
    store.cardComments = store.cardComments.filter(
      (comment) => !downgradeRemovedCardIds.has(comment.cardId)
    );
    store.closeFriendFeed = store.closeFriendFeed.filter(
      (item) => !downgradeRemovedCardIds.has(item.cardId)
    );
    mutated = true;
  }
  if (downgradeRemovedScratchIds.size > 0 && Array.isArray(store.scratchCards)) {
    store.scratchCards = store.scratchCards.filter(
      (scratch) => !downgradeRemovedScratchIds.has(scratch.id)
    );
    mutated = true;
  }

  // Phase 2: Standard card & scratch card retention warnings / expiry
  const keptCards: StoredCard[] = [];
  const expiredCardIds: string[] = [];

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
      // Never delete cards during active downgrade grace period or on the same cleanup tick (Safeguard #1 & #2)
      const inGrace =
        downgradeCompletedUserIds.has(card.ownerId) ||
        (owner &&
          typeof owner.downgradeGraceExpiresAtMs === 'number' &&
          owner.downgradeGraceExpiresAtMs > now);
      if (card.expiresAtMs <= now && cfg.autoDeleteExpiredCards && !inGrace) {
        deletedCards.push({
          id: card.id,
          ownerId: card.ownerId,
          imageKey: card.imageKey,
        });
        expiredCardIds.push(card.id);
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
            message: `"${quotePreview}${suffix}" will expire ${windowLabel}. Renew in Dashboard for ${cfg.cardRenewCost} credits (+30 days), or upgrade to Pro/Business for permanent retention.`,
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

  if (expiredCardIds.length > 0) {
    const expiredSet = new Set(expiredCardIds);
    store.cards = keptCards;
    store.cardComments = store.cardComments.filter(
      (comment) => !expiredSet.has(comment.cardId)
    );
    store.closeFriendFeed = store.closeFriendFeed.filter(
      (item) => !expiredSet.has(item.cardId)
    );
  }

  // Also run retention warnings and cleanup for signed-in Scratch Cards
  if (Array.isArray(store.scratchCards) && store.scratchCards.length > 0) {
    const keptScratch: StoredScratchCard[] = [];
    for (const scratch of store.scratchCards) {
      if (scratch.isGuest || !scratch.ownerId) {
        keptScratch.push(scratch);
        continue;
      }
      const owner = usersById.get(scratch.ownerId);
      const activeTrial =
        owner?.plan === 'starter' && (owner.proTrialExpiresAtMs ?? 0) > now;
      if (activeTrial) {
        if (scratch.proTrialExpiresAtMs !== owner.proTrialExpiresAtMs) {
          scratch.proTrialExpiresAtMs = owner.proTrialExpiresAtMs;
          mutated = true;
        }
        if (scratch.expiresAtMs !== null || scratch.retentionDays !== null) {
          scratch.expiresAtMs = null;
          scratch.retentionDays = null;
          scratch.expirationWarningsSent = [];
          mutated = true;
        }
        keptScratch.push(scratch);
        continue;
      }

      if (scratch.proTrialExpiresAtMs && scratch.proTrialExpiresAtMs <= now) {
        const days = cfg.freeRetentionDays || 30;
        scratch.expiresAtMs = now + days * DAY_MS;
        scratch.retentionDays = days;
        scratch.proTrialExpiresAtMs = undefined;
        scratch.expirationWarningsSent = [];
        mutated = true;
      }

      if (typeof scratch.expiresAtMs === 'number' && Number.isFinite(scratch.expiresAtMs)) {
        const inGrace =
          downgradeCompletedUserIds.has(scratch.ownerId) ||
          (owner &&
            typeof owner.downgradeGraceExpiresAtMs === 'number' &&
            owner.downgradeGraceExpiresAtMs > now);
        if (scratch.expiresAtMs <= now && cfg.autoDeleteExpiredCards && !inGrace) {
          const preview = (scratch.title || scratch.coverPrompt || 'Scratch card').trim().slice(0, 48);
          createNotification(store, {
            userId: scratch.ownerId,
            type: 'retention_warning',
            title: 'Expired scratch card removed',
            message: `"${preview}" expired after its retention window without renewal and was removed.`,
            referenceId: scratch.id,
            now,
          });
          mutated = true;
          continue;
        }

        if (scratch.expiresAtMs > now && thresholdsAsc.length > 0) {
          const remainingMs = scratch.expiresAtMs - now;
          const remainingDays = Math.max(1, Math.ceil(remainingMs / DAY_MS));
          const alreadySent = new Set(
            Array.isArray(scratch.expirationWarningsSent) ? scratch.expirationWarningsSent : []
          );
          const dueThresholds = thresholdsAsc.filter(
            (days) => remainingDays <= days && !alreadySent.has(days)
          );
          if (dueThresholds.length > 0) {
            const urgentThreshold = dueThresholds[0];
            const preview = (scratch.title || scratch.coverPrompt || 'Scratch card').trim().slice(0, 48);
            const windowLabel =
              remainingDays <= 1
                ? 'within 24 hours'
                : `in ${remainingDays} day${remainingDays === 1 ? '' : 's'}`;
            createNotification(store, {
              userId: scratch.ownerId,
              type: 'retention_warning',
              title:
                urgentThreshold <= 1
                  ? 'Scratch card expires within 24 hours'
                  : `Scratch card expires in ${remainingDays} day${remainingDays === 1 ? '' : 's'}`,
              message: `"${preview}" will expire ${windowLabel}. Renew in Scratch Studio for ${cfg.cardRenewCost} credits (+30 days).`,
              referenceId: scratch.id,
              now,
            });
            for (const threshold of dueThresholds) {
              alreadySent.add(threshold);
            }
            scratch.expirationWarningsSent = Array.from(alreadySent).sort((a, b) => b - a);
            warningsSent += 1;
            mutated = true;
          }
        }
      }

      keptScratch.push(scratch);
    }
    store.scratchCards = keptScratch;
  }

  return { mutated, deletedCards, warningsSent };
}
