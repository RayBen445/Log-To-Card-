import crypto from 'node:crypto';
import {
  BUSINESS_EXTRA_SEAT_PRICE_NGN,
  BUSINESS_EXTRA_SEAT_PRICE_USD,
  BUSINESS_SAVED_CARD_LIMIT,
  BUSINESS_TEAM_MEMBER_LIMIT,
  DOWNGRADE_GRACE_DAYS,
  FREE_MONTHLY_PROMO_CREDITS,
  FREE_PROMO_CREDIT_CAP,
  OFFICIAL_TEAM_MEMBER_LIMIT,
  PRO_SAVED_CARD_LIMIT,
  PRO_TEAM_MEMBER_LIMIT,
  STARTER_SAVED_CARD_LIMIT,
  formatCreditAmount,
  formatCreditLabel,
  roundCreditAmount,
  type WorkspacePlanTier,
} from '../src/types/credits.ts';
import type { UserRole } from '../src/types/roles.ts';
import type {
  CreditTransactionType,
  StoreData,
  StoredCreditTransaction,
  StoredPlatformConfig,
  StoredRedeemCode,
  StoredRedemptionAttempt,
  StoredUser,
  StoredUserNotification,
} from './storeTypes.ts';

export const INITIAL_FREE_CREDITS = 30;
export const CARD_CREATE_COST = 2;
export const CARD_RENEW_COST = 2;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const PROMO_REFILL_CYCLE_MS = 30 * DAY_MS;
export const OFFICIAL_SYSTEM_USER_ID = 'usr_logtocard_official';
const OWNER_EMAIL = (
  process.env['FEEDBACK_RECIPIENT_EMAIL'] || 'oladoyeheritage445@gmail.com'
)
  .trim()
  .toLowerCase();

export const DEFAULT_RETENTION_WARNING_DAYS = [7, 3, 1];

export function isPrimaryOwnerUser(user?: Pick<StoredUser, 'email'> | null): boolean {
  return Boolean(user?.email && user.email.trim().toLowerCase() === OWNER_EMAIL);
}

export function resolveUserRole(
  user?: Pick<StoredUser, 'email' | 'role' | 'isAdmin'> | null
): UserRole {
  if (!user) return 'user';
  if (isPrimaryOwnerUser(user)) return 'owner';
  if (user.role === 'admin' || user.role === 'moderator' || user.role === 'support') {
    return user.role;
  }
  if (user.isAdmin === true) return 'admin';
  return 'user';
}

export function isOwnerUser(
  user?: Pick<StoredUser, 'email' | 'role' | 'isAdmin'> | null
): boolean {
  const role = resolveUserRole(user);
  return role === 'owner' || role === 'admin';
}

export function isPaidPlan(plan?: string | null): boolean {
  return plan === 'pro' || plan === 'business';
}

export function getPlanStorageLimit(
  plan: WorkspacePlanTier | string | undefined,
  cfg: Pick<
    StoredPlatformConfig,
    'starterSavedCardLimit' | 'proStorageLimit' | 'businessStorageLimit'
  >
): number {
  if (plan === 'business') return cfg.businessStorageLimit || BUSINESS_SAVED_CARD_LIMIT;
  if (plan === 'pro') return cfg.proStorageLimit || PRO_SAVED_CARD_LIMIT;
  return cfg.starterSavedCardLimit || STARTER_SAVED_CARD_LIMIT;
}

export function getDefaultPlatformConfig(now = Date.now()): StoredPlatformConfig {
  const paystackReady = Boolean((process.env['PAYSTACK_SECRET_KEY'] || '').trim());
  return {
    freeInitialCredits: INITIAL_FREE_CREDITS,
    freeMonthlyPromoCredits: FREE_MONTHLY_PROMO_CREDITS,
    freePromoCreditCap: FREE_PROMO_CREDIT_CAP,
    cardCreateCost: CARD_CREATE_COST,
    cardRenewCost: CARD_RENEW_COST,
    freeRetentionDays: 30,
    downgradeGraceDays: DOWNGRADE_GRACE_DAYS,
    proRetentionDays: null,
    starterSavedCardLimit: STARTER_SAVED_CARD_LIMIT,
    retentionWarningDays: [...DEFAULT_RETENTION_WARNING_DAYS],
    autoDeleteExpiredCards: true,
    proStorageLimit: PRO_SAVED_CARD_LIMIT,
    businessStorageLimit: BUSINESS_SAVED_CARD_LIMIT,
    businessTeamMemberLimit: BUSINESS_TEAM_MEMBER_LIMIT,
    proTeamMemberLimit: PRO_TEAM_MEMBER_LIMIT,
    officialTeamMemberLimit: OFFICIAL_TEAM_MEMBER_LIMIT,
    businessExtraSeatPriceNgn: BUSINESS_EXTRA_SEAT_PRICE_NGN,
    businessExtraSeatPriceUsd: BUSINESS_EXTRA_SEAT_PRICE_USD,
    fairUseHourlyLimit: 120,
    fairUseDailyLimit: 600,
    apiRenderEnabled: true,
    apiRenderCost: 0.25,
    apiRateLimitHourly: 120,
    apiRateLimitDaily: 1000,
    proCreditAllocation: null,
    globalProTrialExpiresAtMs: null,
    globalBusinessTrialExpiresAtMs: null,
    creditPurchasesEnabled: paystackReady,
    creditPurchaseProvider: paystackReady ? 'paystack' : 'unconfigured',
    updatedAtMs: now,
  };
}

export function normalizePlatformConfig(
  raw: Partial<StoredPlatformConfig> | undefined | null
): StoredPlatformConfig {
  const defaults = getDefaultPlatformConfig(0);
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }
  const proRetentionDays =
    typeof raw.proRetentionDays === 'number' &&
    Number.isFinite(raw.proRetentionDays) &&
    raw.proRetentionDays >= 30
      ? Math.min(3650, Math.round(raw.proRetentionDays))
      : null;
  const retentionWarningDays = Array.isArray(raw.retentionWarningDays)
    ? Array.from(
        new Set(
          raw.retentionWarningDays
            .map((d) => (typeof d === 'number' && Number.isFinite(d) ? Math.round(d) : NaN))
            .filter((d) => Number.isInteger(d) && d >= 1 && d <= 30)
        )
      )
        .sort((a, b) => b - a)
        .slice(0, 6)
    : [];
  const proCreditAllocation =
    typeof raw.proCreditAllocation === 'number' &&
    Number.isFinite(raw.proCreditAllocation) &&
    raw.proCreditAllocation >= 0
      ? Math.round(raw.proCreditAllocation)
      : null;
  const proStorageLimit =
    typeof raw.proStorageLimit === 'number' &&
    Number.isFinite(raw.proStorageLimit) &&
    raw.proStorageLimit >= 25
      ? Math.min(10000, Math.round(raw.proStorageLimit))
      : defaults.proStorageLimit;
  const businessStorageLimit =
    typeof raw.businessStorageLimit === 'number' &&
    Number.isFinite(raw.businessStorageLimit) &&
    raw.businessStorageLimit >= 50
      ? Math.min(50000, Math.round(raw.businessStorageLimit))
      : defaults.businessStorageLimit;
  const businessTeamMemberLimit =
    typeof raw.businessTeamMemberLimit === 'number' &&
    Number.isFinite(raw.businessTeamMemberLimit) &&
    raw.businessTeamMemberLimit >= 2
      ? Math.min(100, Math.round(raw.businessTeamMemberLimit))
      : defaults.businessTeamMemberLimit;
  const proTeamMemberLimit =
    typeof raw.proTeamMemberLimit === 'number' &&
    Number.isFinite(raw.proTeamMemberLimit) &&
    raw.proTeamMemberLimit >= 1
      ? Math.min(25, Math.round(raw.proTeamMemberLimit))
      : (defaults.proTeamMemberLimit ?? PRO_TEAM_MEMBER_LIMIT);
  const officialTeamMemberLimit =
    typeof raw.officialTeamMemberLimit === 'number' &&
    Number.isFinite(raw.officialTeamMemberLimit) &&
    raw.officialTeamMemberLimit >= 1
      ? Math.min(500, Math.round(raw.officialTeamMemberLimit))
      : (defaults.officialTeamMemberLimit ?? OFFICIAL_TEAM_MEMBER_LIMIT);
  const businessExtraSeatPriceNgn =
    typeof raw.businessExtraSeatPriceNgn === 'number' &&
    Number.isFinite(raw.businessExtraSeatPriceNgn) &&
    raw.businessExtraSeatPriceNgn >= 100
      ? Math.min(1_000_000, Math.round(raw.businessExtraSeatPriceNgn))
      : (defaults.businessExtraSeatPriceNgn ?? BUSINESS_EXTRA_SEAT_PRICE_NGN);
  const businessExtraSeatPriceUsd =
    typeof raw.businessExtraSeatPriceUsd === 'number' &&
    Number.isFinite(raw.businessExtraSeatPriceUsd) &&
    raw.businessExtraSeatPriceUsd >= 0.5
      ? Math.min(1000, Math.round(raw.businessExtraSeatPriceUsd * 100) / 100)
      : (defaults.businessExtraSeatPriceUsd ?? BUSINESS_EXTRA_SEAT_PRICE_USD);
  const starterSavedCardLimit =
    typeof raw.starterSavedCardLimit === 'number' &&
    Number.isFinite(raw.starterSavedCardLimit) &&
    raw.starterSavedCardLimit >= 1
      ? Math.min(10000, Math.round(raw.starterSavedCardLimit))
      : defaults.starterSavedCardLimit;
  const cardCreateCost =
    typeof raw.cardCreateCost === 'number' &&
    Number.isFinite(raw.cardCreateCost) &&
    raw.cardCreateCost >= 0
      ? Math.min(100000, Math.round(raw.cardCreateCost))
      : defaults.cardCreateCost;
  const freeMonthlyPromoCredits =
    typeof raw.freeMonthlyPromoCredits === 'number' &&
    Number.isFinite(raw.freeMonthlyPromoCredits) &&
    raw.freeMonthlyPromoCredits >= 0
      ? Math.min(1000, Math.round(raw.freeMonthlyPromoCredits))
      : defaults.freeMonthlyPromoCredits;
  const freePromoCreditCap =
    typeof raw.freePromoCreditCap === 'number' &&
    Number.isFinite(raw.freePromoCreditCap) &&
    raw.freePromoCreditCap >= 0
      ? Math.min(10000, Math.round(raw.freePromoCreditCap))
      : defaults.freePromoCreditCap;
  const downgradeGraceDays =
    typeof raw.downgradeGraceDays === 'number' &&
    Number.isFinite(raw.downgradeGraceDays) &&
    raw.downgradeGraceDays >= 1
      ? Math.min(365, Math.round(raw.downgradeGraceDays))
      : defaults.downgradeGraceDays;
  const fairUseHourlyLimit =
    typeof raw.fairUseHourlyLimit === 'number' &&
    Number.isFinite(raw.fairUseHourlyLimit) &&
    raw.fairUseHourlyLimit >= 5
      ? Math.min(10000, Math.round(raw.fairUseHourlyLimit))
      : defaults.fairUseHourlyLimit;
  const fairUseDailyLimit =
    typeof raw.fairUseDailyLimit === 'number' &&
    Number.isFinite(raw.fairUseDailyLimit) &&
    raw.fairUseDailyLimit >= 10
      ? Math.min(50000, Math.round(raw.fairUseDailyLimit))
      : defaults.fairUseDailyLimit;
  const apiRenderCost =
    typeof raw.apiRenderCost === 'number' &&
    Number.isFinite(raw.apiRenderCost) &&
    raw.apiRenderCost >= 0
      ? Math.min(100, roundCreditAmount(raw.apiRenderCost))
      : (defaults.apiRenderCost ?? 0.25);
  const apiRateLimitHourly =
    typeof raw.apiRateLimitHourly === 'number' &&
    Number.isFinite(raw.apiRateLimitHourly) &&
    raw.apiRateLimitHourly >= 10
      ? Math.min(10000, Math.round(raw.apiRateLimitHourly))
      : (defaults.apiRateLimitHourly ?? 120);
  const apiRateLimitDaily =
    typeof raw.apiRateLimitDaily === 'number' &&
    Number.isFinite(raw.apiRateLimitDaily) &&
    raw.apiRateLimitDaily >= 10
      ? Math.min(100000, Math.round(raw.apiRateLimitDaily))
      : (defaults.apiRateLimitDaily ?? 1000);
  const apiRenderEnabled =
    typeof raw.apiRenderEnabled === 'boolean'
      ? raw.apiRenderEnabled
      : (defaults.apiRenderEnabled ?? true);
  const globalProTrialExpiresAtMs =
    typeof raw.globalProTrialExpiresAtMs === 'number' &&
    Number.isFinite(raw.globalProTrialExpiresAtMs) &&
    raw.globalProTrialExpiresAtMs > 0
      ? raw.globalProTrialExpiresAtMs
      : null;
  const globalBusinessTrialExpiresAtMs =
    typeof raw.globalBusinessTrialExpiresAtMs === 'number' &&
    Number.isFinite(raw.globalBusinessTrialExpiresAtMs) &&
    raw.globalBusinessTrialExpiresAtMs > 0
      ? raw.globalBusinessTrialExpiresAtMs
      : null;

  const paystackReady = Boolean((process.env['PAYSTACK_SECRET_KEY'] || '').trim());

  return {
    freeInitialCredits: INITIAL_FREE_CREDITS,
    freeMonthlyPromoCredits,
    freePromoCreditCap,
    cardCreateCost,
    cardRenewCost: CARD_RENEW_COST,
    freeRetentionDays: 30,
    downgradeGraceDays,
    proRetentionDays,
    starterSavedCardLimit,
    retentionWarningDays:
      retentionWarningDays.length > 0
        ? retentionWarningDays
        : [...DEFAULT_RETENTION_WARNING_DAYS],
    autoDeleteExpiredCards:
      typeof raw.autoDeleteExpiredCards === 'boolean' ? raw.autoDeleteExpiredCards : true,
    proStorageLimit,
    businessStorageLimit,
    businessTeamMemberLimit,
    proTeamMemberLimit,
    officialTeamMemberLimit,
    businessExtraSeatPriceNgn,
    businessExtraSeatPriceUsd,
    fairUseHourlyLimit,
    fairUseDailyLimit,
    apiRenderEnabled,
    apiRenderCost,
    apiRateLimitHourly,
    apiRateLimitDaily,
    proCreditAllocation,
    globalProTrialExpiresAtMs,
    globalBusinessTrialExpiresAtMs,
    creditPurchasesEnabled: Boolean(raw.creditPurchasesEnabled) || paystackReady,
    creditPurchaseProvider: paystackReady ? 'paystack' : 'unconfigured',
    updatedAtMs:
      typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs)
        ? raw.updatedAtMs
        : defaults.updatedAtMs,
  };
}

export function getEffectiveUserPlan(
  user:
    | Pick<StoredUser, 'plan' | 'proTrialExpiresAtMs' | 'businessTrialExpiresAtMs'>
    | undefined,
  now = Date.now(),
  globalProTrialExpiresAtMs?: number | null,
  globalBusinessTrialExpiresAtMs?: number | null
): WorkspacePlanTier {
  if (
    user?.plan === 'business' ||
    (user?.businessTrialExpiresAtMs ?? 0) > now ||
    (user &&
      typeof globalBusinessTrialExpiresAtMs === 'number' &&
      globalBusinessTrialExpiresAtMs > now)
  ) {
    return 'business';
  }
  if (
    user?.plan === 'pro' ||
    (user?.proTrialExpiresAtMs ?? 0) > now ||
    (user?.plan === 'starter' &&
      typeof globalProTrialExpiresAtMs === 'number' &&
      globalProTrialExpiresAtMs > now)
  ) {
    return 'pro';
  }
  return 'starter';
}

export function getEffectiveBusinessTrialExpiresAtMs(
  user: Pick<StoredUser, 'plan' | 'businessTrialExpiresAtMs'> | undefined,
  now = Date.now(),
  globalBusinessTrialExpiresAtMs?: number | null
): number | undefined {
  if (!user || user.plan === 'business') return undefined;
  const effective = Math.max(
    user.businessTrialExpiresAtMs ?? 0,
    typeof globalBusinessTrialExpiresAtMs === 'number' &&
      globalBusinessTrialExpiresAtMs > now
      ? globalBusinessTrialExpiresAtMs
      : 0
  );
  return effective > now ? effective : undefined;
}

export function getEffectiveProTrialExpiresAtMs(
  user: Pick<StoredUser, 'plan' | 'proTrialExpiresAtMs'> | undefined,
  now = Date.now(),
  globalProTrialExpiresAtMs?: number | null
): number | undefined {
  if (!user || user.plan !== 'starter') return undefined;
  const effective = Math.max(
    user.proTrialExpiresAtMs ?? 0,
    typeof globalProTrialExpiresAtMs === 'number' && globalProTrialExpiresAtMs > now
      ? globalProTrialExpiresAtMs
      : 0
  );
  return effective > now ? effective : undefined;
}

function makeLedgerId(): string {
  return `txn_${crypto.randomBytes(8).toString('hex')}`;
}

function makeAttemptId(): string {
  return `rda_${crypto.randomBytes(8).toString('hex')}`;
}

function makeNotificationId(): string {
  return `ntf_${crypto.randomBytes(8).toString('hex')}`;
}

function makeCodeId(): string {
  return `rcd_${crypto.randomBytes(8).toString('hex')}`;
}

export function createNotification(
  store: StoreData,
  input: {
    userId: string;
    type: StoredUserNotification['type'];
    title: string;
    message: string;
    referenceId?: string;
    now?: number;
  }
): StoredUserNotification {
  const item: StoredUserNotification = {
    id: makeNotificationId(),
    userId: input.userId,
    type: input.type,
    title: input.title.trim().slice(0, 120),
    message: input.message.trim().slice(0, 400),
    read: false,
    referenceId: input.referenceId,
    createdAtMs: input.now ?? Date.now(),
  };
  store.notifications.unshift(item);
  if (store.notifications.length > 5000) {
    store.notifications = store.notifications.slice(0, 5000);
  }
  return item;
}

function adjustLegacyCardCredits(store: StoreData, user: StoredUser, now: number): boolean {
  if (user.legacyCardCreditsAdjusted) return false;

  user.legacyCardCreditsAdjusted = true;
  if (user.plan !== 'starter') return true;

  const initializedAt = user.creditsInitializedAt;
  if (typeof initializedAt !== 'number' || initializedAt <= 0) return true;

  const cardCost = normalizePlatformConfig(store.platformConfig).cardCreateCost;
  const availableBalance = Math.max(0, user.creditsBalance ?? 0);
  const chargeableCards = store.cards
    .filter(
      (card) =>
        card.ownerId === user.id &&
        card.createdAtMs <= initializedAt &&
        !store.creditLedger.some(
          (transaction) =>
            transaction.userId === user.id &&
            transaction.referenceId === card.id &&
            (transaction.type === 'card_create' ||
              transaction.type === 'legacy_card_adjustment') &&
            transaction.status === 'completed'
        )
    )
    .sort((a, b) => a.createdAtMs - b.createdAtMs)
    .slice(0, Math.floor(availableBalance / cardCost));

  let balance = availableBalance;
  for (const card of chargeableCards) {
    const nextBalance = balance - cardCost;
    store.creditLedger.unshift({
      id: makeLedgerId(),
      userId: user.id,
      type: 'legacy_card_adjustment',
      amount: -cardCost,
      previousBalance: balance,
      newBalance: nextBalance,
      description: 'Existing saved card counted toward the free card allowance',
      referenceId: card.id,
      idempotencyKey: `legacy_card_adjustment:${user.id}:${card.id}`,
      createdAtMs: now,
      status: 'completed',
      metadata: { cardCreatedAtMs: card.createdAtMs },
    });
    balance = nextBalance;
  }

  const totalDebited = availableBalance - balance;
  if (totalDebited > 0) {
    debitUserBuckets(store, user, totalDebited, now);
  }
  return true;
}

export function syncUserCreditBuckets(
  store: StoreData,
  user: StoredUser,
  now = Date.now()
): boolean {
  if (user.id === OFFICIAL_SYSTEM_USER_ID) return false;
  const cfg = normalizePlatformConfig(store.platformConfig);
  const promoCap = Math.max(0, cfg.freePromoCreditCap || FREE_PROMO_CREDIT_CAP);
  const total = Math.max(0, roundCreditAmount(user.creditsBalance ?? 0));
  let dirty = false;

  const hasBuckets =
    typeof user.promoCreditsBalance === 'number' &&
    Number.isFinite(user.promoCreditsBalance) &&
    typeof user.redeemedCreditsBalance === 'number' &&
    Number.isFinite(user.redeemedCreditsBalance) &&
    typeof user.purchasedCreditsBalance === 'number' &&
    Number.isFinite(user.purchasedCreditsBalance);

  if (!hasBuckets) {
    const userTxns = store.creditLedger.filter(
      (t) => t.userId === user.id && t.status === 'completed'
    );
    const sumPositive = (types: CreditTransactionType[]) =>
      userTxns
        .filter((t) => types.includes(t.type) && t.amount > 0)
        .reduce((acc, t) => acc + t.amount, 0);

    const purchasedSum = sumPositive(['credit_purchase']);
    const purchased = Math.min(total, purchasedSum);
    const remainingAfterPurchased = total - purchased;
    const redeemedAndAdjustments = sumPositive([
      'redeem_code',
      'transfer_in',
      'admin_adjustment',
    ]);
    const promo = Math.min(
      promoCap,
      Math.max(0, remainingAfterPurchased - Math.min(remainingAfterPurchased, redeemedAndAdjustments))
    );
    const redeemed = Math.max(0, remainingAfterPurchased - promo);

    user.purchasedCreditsBalance = purchased;
    user.promoCreditsBalance = promo;
    user.redeemedCreditsBalance = redeemed;
    dirty = true;
  } else {
    let promo = Math.max(0, roundCreditAmount(user.promoCreditsBalance!));
    let redeemed = Math.max(0, roundCreditAmount(user.redeemedCreditsBalance!));
    let purchased = Math.max(0, roundCreditAmount(user.purchasedCreditsBalance!));

    if (promo > promoCap) {
      const overflow = roundCreditAmount(promo - promoCap);
      promo = promoCap;
      redeemed = roundCreditAmount(redeemed + overflow);
      dirty = true;
    }

    const bucketSum = roundCreditAmount(promo + redeemed + purchased);
    if (Math.abs(bucketSum - total) >= 0.005) {
      if (total > bucketSum) {
        redeemed = roundCreditAmount(redeemed + (total - bucketSum));
      } else {
        let deficit = roundCreditAmount(bucketSum - total);
        const fromPromo = Math.min(promo, deficit);
        promo = roundCreditAmount(promo - fromPromo);
        deficit = roundCreditAmount(deficit - fromPromo);
        const fromRedeemed = Math.min(redeemed, deficit);
        redeemed = roundCreditAmount(redeemed - fromRedeemed);
        deficit = roundCreditAmount(deficit - fromRedeemed);
        const fromPurchased = Math.min(purchased, deficit);
        purchased = roundCreditAmount(purchased - fromPurchased);
      }
      dirty = true;
    }

    if (dirty) {
      user.promoCreditsBalance = promo;
      user.redeemedCreditsBalance = redeemed;
      user.purchasedCreditsBalance = purchased;
    }
  }

  if (
    typeof user.lastPromoRefillAtMs !== 'number' ||
    !Number.isFinite(user.lastPromoRefillAtMs)
  ) {
    user.lastPromoRefillAtMs =
      typeof user.creditsInitializedAt === 'number' && user.creditsInitializedAt > 0
        ? user.creditsInitializedAt
        : now;
    dirty = true;
  }

  return dirty;
}

export function debitUserBuckets(
  store: StoreData,
  user: StoredUser,
  rawAmount: number,
  now = Date.now()
): void {
  syncUserCreditBuckets(store, user, now);
  const amount = Math.max(0, roundCreditAmount(rawAmount));
  if (amount <= 0) return;

  let remaining = amount;
  let promo = user.promoCreditsBalance ?? 0;
  let redeemed = user.redeemedCreditsBalance ?? 0;
  let purchased = user.purchasedCreditsBalance ?? 0;

  // Spend promotional credits first, then redeemed codes/transfers, keeping purchased credits protected longest.
  const takePromo = Math.min(promo, remaining);
  promo = roundCreditAmount(promo - takePromo);
  remaining = roundCreditAmount(remaining - takePromo);

  const takeRedeemed = Math.min(redeemed, remaining);
  redeemed = roundCreditAmount(redeemed - takeRedeemed);
  remaining = roundCreditAmount(remaining - takeRedeemed);

  const takePurchased = Math.min(purchased, remaining);
  purchased = roundCreditAmount(purchased - takePurchased);
  remaining = roundCreditAmount(remaining - takePurchased);

  user.promoCreditsBalance = promo;
  user.redeemedCreditsBalance = redeemed;
  user.purchasedCreditsBalance = purchased;
  user.creditsBalance = roundCreditAmount(promo + redeemed + purchased);
  user.totalCreditsSpent = roundCreditAmount(
    (user.totalCreditsSpent ?? 0) + (amount - remaining)
  );
}

export function applyMonthlyPromoRefill(
  store: StoreData,
  user: StoredUser,
  now = Date.now()
): number {
  if (user.id === OFFICIAL_SYSTEM_USER_ID || user.plan !== 'starter') {
    return 0;
  }
  syncUserCreditBuckets(store, user, now);
  const cfg = normalizePlatformConfig(store.platformConfig);
  const anchor = user.lastPromoRefillAtMs ?? user.creditsInitializedAt ?? now;
  if (now - anchor < PROMO_REFILL_CYCLE_MS) {
    return 0;
  }

  const elapsedCycles = Math.floor((now - anchor) / PROMO_REFILL_CYCLE_MS);
  const nextAnchor = anchor + elapsedCycles * PROMO_REFILL_CYCLE_MS;
  user.lastPromoRefillAtMs = nextAnchor;

  const monthlyGrant = Math.max(0, cfg.freeMonthlyPromoCredits);
  const promoCap = Math.max(0, cfg.freePromoCreditCap);
  const currentPromo = Math.max(0, user.promoCreditsBalance ?? 0);
  const headroom = Math.max(0, promoCap - currentPromo);
  const totalGrant = Math.min(headroom, elapsedCycles * monthlyGrant);

  if (totalGrant <= 0) {
    return 0;
  }

  const prevBalance = user.creditsBalance ?? 0;
  const nextBalance = prevBalance + totalGrant;
  user.promoCreditsBalance = currentPromo + totalGrant;
  user.creditsBalance = nextBalance;
  user.totalCreditsReceived = (user.totalCreditsReceived ?? 0) + totalGrant;

  const refId = `promo_refill_${user.id}_${nextAnchor}`;
  store.creditLedger.unshift({
    id: makeLedgerId(),
    userId: user.id,
    type: 'monthly_promo_grant',
    amount: totalGrant,
    previousBalance: prevBalance,
    newBalance: nextBalance,
    description: `Monthly Free promotional refill (+${totalGrant} credits, ${promoCap}-credit promo cap)`,
    referenceId: refId,
    idempotencyKey: `monthly_promo_grant:${user.id}:${nextAnchor}`,
    createdAtMs: now,
    status: 'completed',
    metadata: {
      cyclesElapsed: elapsedCycles,
      promoCap,
      promoBalanceAfter: user.promoCreditsBalance,
    },
  });

  createNotification(store, {
    userId: user.id,
    type: 'system',
    title: `+${totalGrant} monthly Free credits`,
    message: `Added ${totalGrant} promotional credits to your Free plan (promotional balance: ${user.promoCreditsBalance}/${promoCap}).`,
    referenceId: refId,
    now,
  });

  return totalGrant;
}

/**
 * Grants the initial credits once, then reconciles uncharged legacy cards against that allowance.
 */
export function ensureUserCreditsInitialized(
  store: StoreData,
  user: StoredUser,
  now = Date.now()
): boolean {
  if (user.id === OFFICIAL_SYSTEM_USER_ID) {
    return false;
  }
  const normalizedCfg = normalizePlatformConfig(store.platformConfig);
  const globalTrialExpiry = normalizedCfg.globalProTrialExpiresAtMs;
  const globalBusinessTrialExpiry = normalizedCfg.globalBusinessTrialExpiresAtMs;
  const proTrialUpdated =
    user.plan === 'starter' &&
    typeof globalTrialExpiry === 'number' &&
    globalTrialExpiry > now &&
    (user.proTrialExpiresAtMs ?? 0) < globalTrialExpiry;
  if (proTrialUpdated) user.proTrialExpiresAtMs = globalTrialExpiry;
  const businessTrialUpdated =
    user.plan !== 'business' &&
    typeof globalBusinessTrialExpiry === 'number' &&
    globalBusinessTrialExpiry > now &&
    (user.businessTrialExpiresAtMs ?? 0) < globalBusinessTrialExpiry;
  if (businessTrialUpdated) user.businessTrialExpiresAtMs = globalBusinessTrialExpiry;
  const trialUpdated = proTrialUpdated || businessTrialUpdated;
  if (typeof user.creditsInitializedAt === 'number' && user.creditsInitializedAt > 0) {
    if (typeof user.creditsBalance !== 'number' || !Number.isFinite(user.creditsBalance)) {
      user.creditsBalance = 0;
    }
    if (typeof user.totalCreditsReceived !== 'number' || !Number.isFinite(user.totalCreditsReceived)) {
      user.totalCreditsReceived = INITIAL_FREE_CREDITS;
    }
    if (typeof user.totalCreditsSpent !== 'number' || !Number.isFinite(user.totalCreditsSpent)) {
      user.totalCreditsSpent = 0;
    }
    const bucketChanged = syncUserCreditBuckets(store, user, now);
    const adjusted = adjustLegacyCardCredits(store, user, now);
    const refilled = applyMonthlyPromoRefill(store, user, now) > 0;
    return bucketChanged || adjusted || refilled || trialUpdated;
  }

  const initialCredits = store.platformConfig?.freeInitialCredits || INITIAL_FREE_CREDITS;
  const initKey = `initial_grant:${user.id}`;
  const existingGrant = store.creditLedger.find(
    (t) => t.userId === user.id && t.type === 'initial_grant' && t.idempotencyKey === initKey
  );
  if (existingGrant) {
    user.creditsInitializedAt = existingGrant.createdAtMs;
    if (typeof user.creditsBalance !== 'number') {
      user.creditsBalance = existingGrant.newBalance;
    }
    if (typeof user.totalCreditsReceived !== 'number') {
      user.totalCreditsReceived = initialCredits;
    }
    if (typeof user.totalCreditsSpent !== 'number') {
      user.totalCreditsSpent = 0;
    }
    syncUserCreditBuckets(store, user, now);
    adjustLegacyCardCredits(store, user, now);
    applyMonthlyPromoRefill(store, user, now);
    return true;
  }

  user.creditsBalance = initialCredits;
  user.promoCreditsBalance = Math.min(FREE_PROMO_CREDIT_CAP, initialCredits);
  user.redeemedCreditsBalance = Math.max(0, initialCredits - user.promoCreditsBalance);
  user.purchasedCreditsBalance = 0;
  user.totalCreditsReceived = initialCredits;
  user.totalCreditsSpent = 0;
  user.creditsInitializedAt = now;
  user.lastPromoRefillAtMs = now;

  store.creditLedger.unshift({
    id: makeLedgerId(),
    userId: user.id,
    type: 'initial_grant',
    amount: initialCredits,
    previousBalance: 0,
    newBalance: initialCredits,
    description: `Initial account allocation (${initialCredits} credits)`,
    referenceId: `init_${user.id}`,
    idempotencyKey: initKey,
    createdAtMs: now,
    status: 'completed',
  });
  adjustLegacyCardCredits(store, user, now);
  return true;
}

export function ensureAllUsersCreditsInitialized(store: StoreData, now = Date.now()): boolean {
  let changed = false;
  for (const user of store.users) {
    if (ensureUserCreditsInitialized(store, user, now)) {
      changed = true;
    }
  }
  return changed;
}

export interface CreditMutationError {
  ok: false;
  status: number;
  error: string;
}

export interface CreditMutationSuccess {
  ok: true;
  transaction: StoredCreditTransaction;
  balance: number;
  deduplicated?: boolean;
}

export function grantPurchasedCredits(
  store: StoreData,
  input: {
    userId: string;
    amount: number;
    referenceId: string;
    description: string;
    idempotencyKey?: string;
    now?: number;
    metadata?: Record<string, string | number | boolean>;
  }
): CreditMutationSuccess | CreditMutationError {
  const now = input.now ?? Date.now();
  const user = store.users.find((u) => u.id === input.userId);
  if (!user) {
    return { ok: false, status: 404, error: 'Account not found.' };
  }
  ensureUserCreditsInitialized(store, user, now);
  syncUserCreditBuckets(store, user, now);

  const normalizedKey = input.idempotencyKey?.trim().slice(0, 128);
  if (normalizedKey) {
    const existing = store.creditLedger.find(
      (t) =>
        t.userId === user.id &&
        t.type === 'credit_purchase' &&
        t.idempotencyKey === normalizedKey &&
        t.status === 'completed'
    );
    if (existing) {
      return {
        ok: true,
        transaction: existing,
        balance: user.creditsBalance ?? 0,
        deduplicated: true,
      };
    }
  }

  const amount = Math.floor(input.amount);
  if (!Number.isInteger(input.amount) || amount <= 0) {
    return { ok: false, status: 400, error: 'Purchased credit amount must be positive.' };
  }

  const prevBalance = user.creditsBalance ?? 0;
  user.purchasedCreditsBalance = (user.purchasedCreditsBalance ?? 0) + amount;
  const nextBalance = prevBalance + amount;
  user.creditsBalance = nextBalance;
  user.totalCreditsReceived = (user.totalCreditsReceived ?? 0) + amount;

  const transaction: StoredCreditTransaction = {
    id: makeLedgerId(),
    userId: user.id,
    type: 'credit_purchase',
    amount,
    previousBalance: prevBalance,
    newBalance: nextBalance,
    description: input.description.trim().slice(0, 200),
    referenceId: input.referenceId,
    idempotencyKey: normalizedKey || undefined,
    createdAtMs: now,
    status: 'completed',
    metadata: {
      ...input.metadata,
      bucket: 'purchased',
    },
  };
  store.creditLedger.unshift(transaction);

  createNotification(store, {
    userId: user.id,
    type: 'credit_admin_adjustment',
    title: `Purchased +${amount} credits`,
    message: `Added ${amount} purchased credits (protected across plan changes). New balance: ${nextBalance}.`,
    referenceId: input.referenceId,
    now,
  });

  return { ok: true, transaction, balance: nextBalance };
}

export function chargeUserCredits(
  store: StoreData,
  input: {
    userId: string;
    amount: number;
    type: CreditTransactionType;
    description: string;
    referenceId: string;
    idempotencyKey?: string;
    now?: number;
    metadata?: Record<string, string | number | boolean>;
  }
): CreditMutationSuccess | CreditMutationError {
  const now = input.now ?? Date.now();
  const user = store.users.find((u) => u.id === input.userId);
  if (!user) {
    return { ok: false, status: 404, error: 'Account not found.' };
  }
  ensureUserCreditsInitialized(store, user, now);
  syncUserCreditBuckets(store, user, now);

  if (input.idempotencyKey) {
    const existing = store.creditLedger.find(
      (t) =>
        t.userId === user.id &&
        t.type === input.type &&
        t.idempotencyKey === input.idempotencyKey &&
        t.status === 'completed'
    );
    if (existing) {
      return {
        ok: true,
        transaction: existing,
        balance: user.creditsBalance ?? 0,
        deduplicated: true,
      };
    }
  }

  const amount = Math.floor(input.amount);
  if (!Number.isInteger(input.amount) || amount < 0) {
    return { ok: false, status: 400, error: 'Credit charge amount must be zero or positive.' };
  }

  const currentBalance = user.creditsBalance ?? 0;
  if (isPrimaryOwnerUser(user) && user.ownerUnlimitedCreditsEnabled === true) {
    const transaction: StoredCreditTransaction = {
      id: makeLedgerId(),
      userId: user.id,
      type: input.type,
      amount: 0,
      previousBalance: currentBalance,
      newBalance: currentBalance,
      description: `${input.description.trim().slice(0, 150)} (owner unlimited credits)`,
      referenceId: input.referenceId,
      idempotencyKey: input.idempotencyKey,
      createdAtMs: now,
      status: 'completed',
      metadata: {
        ...input.metadata,
        ownerUnlimitedCredits: true,
        waivedAmount: amount,
      },
    };
    store.creditLedger.unshift(transaction);
    return { ok: true, transaction, balance: currentBalance };
  }

  const isStandardSaveOrRenewal = input.type === 'card_create' || input.type === 'card_renew';
  if (isStandardSaveOrRenewal && isPaidPlan(user.plan)) {
    const cfg = normalizePlatformConfig(store.platformConfig);
    const hourAgo = now - 60 * 60 * 1000;
    const dayAgo = now - DAY_MS;
    let hourlyOps = 0;
    let dailyOps = 0;
    for (const txn of store.creditLedger) {
      if (
        txn.userId === user.id &&
        txn.status === 'completed' &&
        (txn.type === 'card_create' || txn.type === 'card_renew') &&
        txn.createdAtMs >= dayAgo
      ) {
        dailyOps += 1;
        if (txn.createdAtMs >= hourAgo) {
          hourlyOps += 1;
        }
      }
    }
    if (hourlyOps >= cfg.fairUseHourlyLimit || dailyOps >= cfg.fairUseDailyLimit) {
      return {
        ok: false,
        status: 429,
        error:
          'Fair-use rate limit reached for standard saves and renewals on your plan. Please wait briefly before saving more cards.',
      };
    }

    const tierLabel = user.plan === 'business' ? 'Business' : 'Pro';
    const transaction: StoredCreditTransaction = {
      id: makeLedgerId(),
      userId: user.id,
      type: input.type,
      amount: 0,
      previousBalance: currentBalance,
      newBalance: currentBalance,
      description: `${input.description.trim().slice(0, 150)} (${tierLabel} 0-credit save)`,
      referenceId: input.referenceId,
      idempotencyKey: input.idempotencyKey,
      createdAtMs: now,
      status: 'completed',
      metadata: {
        ...input.metadata,
        planWaived: true,
        plan: user.plan,
        waivedAmount: amount,
      },
    };
    store.creditLedger.unshift(transaction);
    return { ok: true, transaction, balance: currentBalance };
  }

  if (amount === 0) {
    const transaction: StoredCreditTransaction = {
      id: makeLedgerId(),
      userId: user.id,
      type: input.type,
      amount: 0,
      previousBalance: currentBalance,
      newBalance: currentBalance,
      description: input.description.trim().slice(0, 200),
      referenceId: input.referenceId,
      idempotencyKey: input.idempotencyKey,
      createdAtMs: now,
      status: 'completed',
      metadata: input.metadata,
    };
    store.creditLedger.unshift(transaction);
    return { ok: true, transaction, balance: currentBalance };
  }

  if (currentBalance < amount) {
    return {
      ok: false,
      status: 402,
      error: `Insufficient credits. You have ${currentBalance} credit${
        currentBalance === 1 ? '' : 's'
      }, but this action requires ${amount} credits. Redeem a code, receive a transfer, or upgrade to Pro ($9.99/mo) for unlimited standard saves.`,
    };
  }

  debitUserBuckets(store, user, amount, now);
  const nextBalance = user.creditsBalance ?? Math.max(0, currentBalance - amount);

  const txn: StoredCreditTransaction = {
    id: makeLedgerId(),
    userId: user.id,
    type: input.type,
    amount: -amount,
    previousBalance: currentBalance,
    newBalance: nextBalance,
    description: input.description.trim().slice(0, 200),
    referenceId: input.referenceId,
    idempotencyKey: input.idempotencyKey,
    createdAtMs: now,
    status: 'completed',
    metadata: input.metadata,
  };
  store.creditLedger.unshift(txn);

  return { ok: true, transaction: txn, balance: nextBalance };
}

export function findRecipientByUsername(
  store: StoreData,
  rawUsername: string
): StoredUser | undefined {
  const normalized = rawUsername.trim().replace(/^@/, '').toLowerCase();
  if (!normalized) return undefined;
  return store.users.find(
    (u) => u.id !== OFFICIAL_SYSTEM_USER_ID && u.username.toLowerCase() === normalized
  );
}

export function transferUserCredits(
  store: StoreData,
  input: {
    senderUserId: string;
    recipientUsername: string;
    amount: number;
    note?: string;
    confirmed: boolean;
    idempotencyKey?: string;
    now?: number;
  }
):
  | {
      ok: true;
      transferId: string;
      senderTransaction: StoredCreditTransaction;
      recipientTransaction: StoredCreditTransaction;
      senderBalance: number;
      recipient: { username: string; fullName: string };
      deduplicated?: boolean;
    }
  | CreditMutationError {
  if (!input.confirmed) {
    return { ok: false, status: 400, error: 'Please confirm the transfer before sending credits.' };
  }

  const now = input.now ?? Date.now();
  const sender = store.users.find((u) => u.id === input.senderUserId);
  if (!sender) {
    return { ok: false, status: 404, error: 'Sender account not found.' };
  }
  ensureUserCreditsInitialized(store, sender, now);

  const normalizedKey = input.idempotencyKey?.trim().slice(0, 128);
  if (normalizedKey) {
    const existingOut = store.creditLedger.find(
      (t) =>
        t.userId === sender.id &&
        t.type === 'transfer_out' &&
        t.idempotencyKey === normalizedKey &&
        t.status === 'completed'
    );
    if (existingOut) {
      const existingIn = store.creditLedger.find(
        (t) => t.type === 'transfer_in' && t.referenceId === existingOut.referenceId
      );
      const recUser = existingIn
        ? store.users.find((u) => u.id === existingIn.userId)
        : undefined;
      return {
        ok: true,
        transferId: existingOut.referenceId,
        senderTransaction: existingOut,
        recipientTransaction: existingIn || existingOut,
        senderBalance: sender.creditsBalance ?? 0,
        recipient: {
          username: recUser?.username || String(existingOut.metadata?.['recipientUsername'] || ''),
          fullName: recUser?.fullName || '',
        },
        deduplicated: true,
      };
    }
  }

  if (!Number.isInteger(input.amount) || input.amount < 1 || input.amount > 1_000_000) {
    return {
      ok: false,
      status: 400,
      error: 'Transfer amount must be a whole number of at least 1 credit.',
    };
  }

  const recipient = findRecipientByUsername(store, input.recipientUsername);
  if (!recipient) {
    return { ok: false, status: 404, error: 'No LogToCard user was found with that username.' };
  }
  if (recipient.id === sender.id) {
    return { ok: false, status: 400, error: 'You cannot transfer credits to your own account.' };
  }
  ensureUserCreditsInitialized(store, recipient, now);

  const senderPrev = sender.creditsBalance ?? 0;
  if (senderPrev < input.amount) {
    return {
      ok: false,
      status: 400,
      error: `Insufficient balance. Available credits: ${senderPrev}.`,
    };
  }

  const recipientPrev = recipient.creditsBalance ?? 0;
  const recipientNext = recipientPrev + input.amount;

  debitUserBuckets(store, sender, input.amount, now);
  const senderNext = sender.creditsBalance ?? Math.max(0, senderPrev - input.amount);
  syncUserCreditBuckets(store, recipient, now);
  recipient.redeemedCreditsBalance = (recipient.redeemedCreditsBalance ?? 0) + input.amount;
  recipient.creditsBalance = recipientNext;
  recipient.totalCreditsReceived = (recipient.totalCreditsReceived ?? 0) + input.amount;

  const transferId = `trf_${crypto.randomBytes(8).toString('hex')}`;
  const cleanNote = input.note?.trim().slice(0, 120) || '';
  const noteSuffix = cleanNote ? ` · "${cleanNote}"` : '';

  const senderTransaction: StoredCreditTransaction = {
    id: makeLedgerId(),
    userId: sender.id,
    type: 'transfer_out',
    amount: -input.amount,
    previousBalance: senderPrev,
    newBalance: senderNext,
    description: `Transferred ${input.amount} credit${input.amount === 1 ? '' : 's'} to @${recipient.username}${noteSuffix}`,
    referenceId: transferId,
    idempotencyKey: normalizedKey || undefined,
    createdAtMs: now,
    status: 'completed',
    metadata: {
      counterpartyId: recipient.id,
      recipientUsername: recipient.username,
    },
  };

  const recipientTransaction: StoredCreditTransaction = {
    id: makeLedgerId(),
    userId: recipient.id,
    type: 'transfer_in',
    amount: input.amount,
    previousBalance: recipientPrev,
    newBalance: recipientNext,
    description: `Received ${input.amount} credit${input.amount === 1 ? '' : 's'} from @${sender.username}${noteSuffix}`,
    referenceId: transferId,
    createdAtMs: now,
    status: 'completed',
    metadata: {
      counterpartyId: sender.id,
      senderUsername: sender.username,
    },
  };

  store.creditLedger.unshift(recipientTransaction, senderTransaction);

  createNotification(store, {
    userId: sender.id,
    type: 'credit_transfer_out',
    title: `Sent ${input.amount} credit${input.amount === 1 ? '' : 's'}`,
    message: `Transferred ${input.amount} credit${input.amount === 1 ? '' : 's'} to @${recipient.username}. Remaining balance: ${senderNext}.`,
    referenceId: transferId,
    now,
  });

  createNotification(store, {
    userId: recipient.id,
    type: 'credit_transfer_in',
    title: `Received ${input.amount} credit${input.amount === 1 ? '' : 's'}`,
    message: `@${sender.username} sent you ${input.amount} credit${input.amount === 1 ? '' : 's'}${noteSuffix}. New balance: ${recipientNext}.`,
    referenceId: transferId,
    now,
  });

  return {
    ok: true,
    transferId,
    senderTransaction,
    recipientTransaction,
    senderBalance: senderNext,
    recipient: {
      username: recipient.username,
      fullName: recipient.fullName,
    },
  };
}

export function removeOwnCredits(
  store: StoreData,
  input: {
    userId: string;
    amount: number;
    reason?: string;
    confirmed: boolean;
    idempotencyKey?: string;
    now?: number;
  }
): CreditMutationSuccess | CreditMutationError {
  if (!input.confirmed) {
    return {
      ok: false,
      status: 400,
      error: 'Confirm credit removal before removing credits from your account.',
    };
  }

  const now = input.now ?? Date.now();
  const user = store.users.find((u) => u.id === input.userId);
  if (!user) {
    return { ok: false, status: 404, error: 'Account not found.' };
  }
  ensureUserCreditsInitialized(store, user, now);

  const normalizedKey = input.idempotencyKey?.trim().slice(0, 128);
  if (normalizedKey) {
    const existing = store.creditLedger.find(
      (t) =>
        t.userId === user.id &&
        t.type === 'manual_remove' &&
        t.idempotencyKey === normalizedKey &&
        t.status === 'completed'
    );
    if (existing) {
      return {
        ok: true,
        transaction: existing,
        balance: user.creditsBalance ?? 0,
        deduplicated: true,
      };
    }
  }

  if (!Number.isInteger(input.amount) || input.amount < 1) {
    return {
      ok: false,
      status: 400,
      error: 'Credits to remove must be a whole number of at least 1.',
    };
  }

  const prevBalance = user.creditsBalance ?? 0;
  if (input.amount > prevBalance) {
    return {
      ok: false,
      status: 400,
      error: `Cannot remove ${input.amount} credits because only ${prevBalance} credits are available.`,
    };
  }

  const nextBalance = prevBalance - input.amount;
  debitUserBuckets(store, user, input.amount, now);

  const cleanReason = input.reason?.trim().slice(0, 120);
  const txn: StoredCreditTransaction = {
    id: makeLedgerId(),
    userId: user.id,
    type: 'manual_remove',
    amount: -input.amount,
    previousBalance: prevBalance,
    newBalance: nextBalance,
    description: cleanReason
      ? `Voluntarily removed ${input.amount} unused credit${input.amount === 1 ? '' : 's'} (${cleanReason})`
      : `Voluntarily removed ${input.amount} unused credit${input.amount === 1 ? '' : 's'}`,
    referenceId: `rm_${crypto.randomBytes(6).toString('hex')}`,
    idempotencyKey: normalizedKey || undefined,
    createdAtMs: now,
    status: 'completed',
  };
  store.creditLedger.unshift(txn);

  return { ok: true, transaction: txn, balance: nextBalance };
}

export function normalizeRedeemCodeText(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 40);
}

export function redeemCodeForUser(
  store: StoreData,
  input: {
    userId: string;
    rawCode: string;
    idempotencyKey?: string;
    now?: number;
  }
):
  | {
      ok: true;
      attempt: StoredRedemptionAttempt;
      transaction: StoredCreditTransaction;
      creditsAwarded: number;
      balance: number;
      deduplicated?: boolean;
    }
  | {
      ok: false;
      status: number;
      error: string;
      attempt?: StoredRedemptionAttempt;
    } {
  const now = input.now ?? Date.now();
  const user = store.users.find((u) => u.id === input.userId);
  if (!user) {
    return { ok: false, status: 404, error: 'Account not found.' };
  }
  ensureUserCreditsInitialized(store, user, now);

  const normalizedCode = normalizeRedeemCodeText(input.rawCode);
  if (!normalizedCode || normalizedCode.length < 4) {
    return { ok: false, status: 400, error: 'Enter a valid redeem code.' };
  }

  const normalizedKey = input.idempotencyKey?.trim().slice(0, 128);
  if (normalizedKey) {
    const existingAttempt = store.redemptionAttempts.find(
      (a) => a.userId === user.id && a.idempotencyKey === normalizedKey
    );
    if (existingAttempt?.success) {
      const txn = store.creditLedger.find(
        (t) =>
          t.userId === user.id &&
          t.type === 'redeem_code' &&
          t.referenceId === existingAttempt.id
      );
      if (txn) {
        return {
          ok: true,
          attempt: existingAttempt,
          transaction: txn,
          creditsAwarded: existingAttempt.creditsAwarded,
          balance: user.creditsBalance ?? 0,
          deduplicated: true,
        };
      }
    }
  }

  const recordFailure = (status: number, reason: string, codeId?: string) => {
    const attempt: StoredRedemptionAttempt = {
      id: makeAttemptId(),
      codeId,
      codeEntered: normalizedCode,
      userId: user.id,
      username: user.username,
      success: false,
      creditsAwarded: 0,
      reason,
      idempotencyKey: normalizedKey || undefined,
      createdAtMs: now,
    };
    store.redemptionAttempts.unshift(attempt);
    if (store.redemptionAttempts.length > 5000) {
      store.redemptionAttempts = store.redemptionAttempts.slice(0, 5000);
    }
    return { ok: false as const, status, error: reason, attempt };
  };

  const codeRecord = store.redeemCodes.find((c) => c.code === normalizedCode);
  if (!codeRecord) {
    return recordFailure(404, 'Redeem code is invalid or does not exist.');
  }
  if (!codeRecord.active) {
    return recordFailure(400, 'This redeem code has been deactivated.', codeRecord.id);
  }
  if (codeRecord.expiresAtMs && codeRecord.expiresAtMs <= now) {
    return recordFailure(400, 'This redeem code has expired.', codeRecord.id);
  }
  if (codeRecord.usedCount >= codeRecord.maxUses) {
    return recordFailure(400, 'This redeem code has reached its total redemption limit.', codeRecord.id);
  }

  const userSuccessCount = store.redemptionAttempts.filter(
    (a) => a.codeId === codeRecord.id && a.userId === user.id && a.success
  ).length;
  if (userSuccessCount >= codeRecord.maxUsesPerUser) {
    return recordFailure(
      409,
      codeRecord.maxUsesPerUser === 1
        ? 'You have already redeemed this code.'
        : `You have reached the ${codeRecord.maxUsesPerUser}-use limit for this code.`,
      codeRecord.id
    );
  }

  const reward = Math.max(0.01, roundCreditAmount(codeRecord.creditReward));
  const prevBalance = roundCreditAmount(user.creditsBalance ?? 0);
  const nextBalance = roundCreditAmount(prevBalance + reward);
  const rewardFormatted = formatCreditAmount(reward);
  const rewardLabel = formatCreditLabel(reward);
  const nextBalanceFormatted = formatCreditAmount(nextBalance);

  codeRecord.usedCount += 1;
  syncUserCreditBuckets(store, user, now);
  user.redeemedCreditsBalance = roundCreditAmount(
    (user.redeemedCreditsBalance ?? 0) + reward
  );
  user.creditsBalance = nextBalance;
  user.totalCreditsReceived = roundCreditAmount(
    (user.totalCreditsReceived ?? 0) + reward
  );

  const attempt: StoredRedemptionAttempt = {
    id: makeAttemptId(),
    codeId: codeRecord.id,
    codeEntered: codeRecord.code,
    userId: user.id,
    username: user.username,
    success: true,
    creditsAwarded: reward,
    reason: `Redeemed ${rewardLabel}`,
    idempotencyKey: normalizedKey || undefined,
    createdAtMs: now,
  };
  store.redemptionAttempts.unshift(attempt);

  const transaction: StoredCreditTransaction = {
    id: makeLedgerId(),
    userId: user.id,
    type: 'redeem_code',
    amount: reward,
    previousBalance: prevBalance,
    newBalance: nextBalance,
    description: `Redeemed code ${codeRecord.code} (+${rewardLabel})`,
    referenceId: attempt.id,
    idempotencyKey: normalizedKey || undefined,
    createdAtMs: now,
    status: 'completed',
    metadata: {
      codeId: codeRecord.id,
      code: codeRecord.code,
    },
  };
  store.creditLedger.unshift(transaction);

  createNotification(store, {
    userId: user.id,
    type: 'credit_redeemed',
    title: `Redeemed +${rewardLabel}`,
    message: `Code ${codeRecord.code} added ${rewardFormatted} ${reward === 1 ? 'credit' : 'credits'} to your balance. New balance: ${nextBalanceFormatted}.`,
    referenceId: attempt.id,
    now,
  });

  return {
    ok: true,
    attempt,
    transaction,
    creditsAwarded: reward,
    balance: nextBalance,
  };
}

function generateRandomRedeemCode(prefix?: string): string {
  const cleanPrefix = prefix
    ? prefix
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '')
        .slice(0, 12)
    : 'LTC';
  const partA = crypto.randomBytes(2).toString('hex').toUpperCase();
  const partB = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${cleanPrefix || 'LTC'}-${partA}-${partB}`.slice(0, 40);
}

export function createRedeemCodesBatch(
  store: StoreData,
  input: {
    adminUserId: string;
    singleCode?: string;
    count?: number;
    prefix?: string;
    creditReward: number;
    maxUses: number;
    maxUsesPerUser: number;
    expiresAtMs?: number | null;
    note?: string;
    isPublic?: boolean;
    now?: number;
  }
): { ok: true; codes: StoredRedeemCode[] } | CreditMutationError {
  const now = input.now ?? Date.now();
  const creditReward = roundCreditAmount(input.creditReward);
  const maxUses = Math.floor(input.maxUses);
  const maxUsesPerUser = Math.floor(input.maxUsesPerUser);

  if (
    !Number.isFinite(input.creditReward) ||
    creditReward < 0.01 ||
    creditReward > 100_000
  ) {
    return {
      ok: false,
      status: 400,
      error: 'Credit reward must be between 0.01 and 100,000.',
    };
  }
  if (!Number.isFinite(maxUses) || maxUses < 1 || maxUses > 100_000) {
    return { ok: false, status: 400, error: 'Max total uses must be at least 1.' };
  }
  if (!Number.isFinite(maxUsesPerUser) || maxUsesPerUser < 1 || maxUsesPerUser > maxUses) {
    return {
      ok: false,
      status: 400,
      error: 'Per-user limit must be between 1 and total max uses.',
    };
  }
  if (input.expiresAtMs && input.expiresAtMs <= now) {
    return { ok: false, status: 400, error: 'Expiration date must be in the future.' };
  }

  const existingCodes = new Set(store.redeemCodes.map((c) => c.code));
  const cleanNote = input.note?.trim().slice(0, 140) || '';
  const created: StoredRedeemCode[] = [];

  if (input.singleCode && input.singleCode.trim()) {
    const code = normalizeRedeemCodeText(input.singleCode);
    if (code.length < 4) {
      return { ok: false, status: 400, error: 'Custom code must be at least 4 alphanumeric characters.' };
    }
    if (existingCodes.has(code)) {
      return { ok: false, status: 409, error: `Code ${code} already exists.` };
    }
    const record: StoredRedeemCode = {
      id: makeCodeId(),
      code,
      creditReward,
      maxUses,
      maxUsesPerUser,
      usedCount: 0,
      active: true,
      expiresAtMs: input.expiresAtMs || null,
      createdAtMs: now,
      createdByUserId: input.adminUserId,
      isPublic: input.isPublic === true,
      note: cleanNote || undefined,
    };
    store.redeemCodes.unshift(record);
    return { ok: true, codes: [record] };
  }

  const count = Math.min(100, Math.max(1, Math.floor(input.count ?? 1)));
  for (let i = 0; i < count; i += 1) {
    let candidate = generateRandomRedeemCode(input.prefix);
    let tries = 0;
    while (existingCodes.has(candidate) && tries < 20) {
      candidate = generateRandomRedeemCode(input.prefix);
      tries += 1;
    }
    if (existingCodes.has(candidate)) {
      return { ok: false, status: 500, error: 'Could not generate unique code batch.' };
    }
    existingCodes.add(candidate);
    const record: StoredRedeemCode = {
      id: makeCodeId(),
      code: candidate,
      creditReward,
      maxUses,
      maxUsesPerUser,
      usedCount: 0,
      active: true,
      expiresAtMs: input.expiresAtMs || null,
      createdAtMs: now,
      createdByUserId: input.adminUserId,
      isPublic: input.isPublic === true,
      note: cleanNote || undefined,
    };
    store.redeemCodes.unshift(record);
    created.push(record);
  }

  return { ok: true, codes: created };
}

export function adminAdjustUserCredits(
  store: StoreData,
  input: {
    adminUserId: string;
    targetUsername: string;
    delta: number;
    reason: string;
    referenceId?: string;
    now?: number;
  }
): CreditMutationSuccess | CreditMutationError {
  const now = input.now ?? Date.now();
  const target = findRecipientByUsername(store, input.targetUsername);
  if (!target) {
    return { ok: false, status: 404, error: 'Target user not found.' };
  }
  ensureUserCreditsInitialized(store, target, now);

  const delta = roundCreditAmount(input.delta);
  if (
    !Number.isFinite(input.delta) ||
    Math.abs(delta) < 0.01 ||
    Math.abs(delta) > 1_000_000
  ) {
    return {
      ok: false,
      status: 400,
      error: 'Adjustment amount must be a non-zero number (min 0.01, e.g. 0.50).',
    };
  }

  const reason = input.reason.trim().slice(0, 180);
  if (reason.length < 4) {
    return { ok: false, status: 400, error: 'Enter a brief audit reason (4+ characters).' };
  }

  const prevBalance = roundCreditAmount(target.creditsBalance ?? 0);
  const nextBalance = roundCreditAmount(prevBalance + delta);
  if (nextBalance < 0) {
    return {
      ok: false,
      status: 400,
      error: `Adjustment would result in negative balance (${formatCreditAmount(nextBalance)}). Available: ${formatCreditAmount(prevBalance)}.`,
    };
  }

  syncUserCreditBuckets(store, target, now);
  if (delta > 0) {
    target.redeemedCreditsBalance = roundCreditAmount(
      (target.redeemedCreditsBalance ?? 0) + delta
    );
    target.creditsBalance = nextBalance;
    target.totalCreditsReceived = roundCreditAmount(
      (target.totalCreditsReceived ?? 0) + delta
    );
  } else {
    debitUserBuckets(store, target, Math.abs(delta), now);
  }

  const deltaLabel = delta > 0 ? `+${formatCreditAmount(delta)}` : formatCreditAmount(delta);
  const refId =
    input.referenceId?.trim().slice(0, 80) ||
    `adj_${crypto.randomBytes(6).toString('hex')}`;

  const transaction: StoredCreditTransaction = {
    id: makeLedgerId(),
    userId: target.id,
    type: 'admin_adjustment',
    amount: delta,
    previousBalance: prevBalance,
    newBalance: nextBalance,
    description: `Admin adjustment (${deltaLabel}): ${reason}`,
    referenceId: refId,
    createdAtMs: now,
    status: 'completed',
    metadata: {
      adminUserId: input.adminUserId,
    },
  };
  store.creditLedger.unshift(transaction);

  createNotification(store, {
    userId: target.id,
    type: 'credit_admin_adjustment',
    title: `Account credit adjustment (${deltaLabel})`,
    message: `${reason}. New balance: ${formatCreditLabel(nextBalance)}.`,
    referenceId: refId,
    now,
  });

  return { ok: true, transaction, balance: nextBalance };
}

export function adminAdjustAllUsersCredits(
  store: StoreData,
  input: {
    adminUserId: string;
    delta: number;
    reason: string;
    referenceId?: string;
    now?: number;
  }
):
  | {
      ok: true;
      delta: number;
      affectedUsers: number;
      skippedUsers: number;
      referenceId: string;
    }
  | CreditMutationError {
  const now = input.now ?? Date.now();
  const delta = roundCreditAmount(input.delta);
  if (
    !Number.isFinite(input.delta) ||
    Math.abs(delta) < 0.01 ||
    Math.abs(delta) > 1_000_000
  ) {
    return {
      ok: false,
      status: 400,
      error: 'Adjustment amount must be a non-zero number (min 0.01, e.g. 0.50).',
    };
  }
  const reason = input.reason.trim().slice(0, 180);
  if (reason.length < 4) {
    return { ok: false, status: 400, error: 'Enter a brief audit reason (4+ characters).' };
  }

  const refId =
    input.referenceId?.trim().slice(0, 80) ||
    `adj_all_${crypto.randomBytes(6).toString('hex')}`;
  const deltaLabel = delta > 0 ? `+${formatCreditAmount(delta)}` : formatCreditAmount(delta);

  let affectedUsers = 0;
  let skippedUsers = 0;

  for (const user of store.users) {
    if (user.id === OFFICIAL_SYSTEM_USER_ID) continue;
    ensureUserCreditsInitialized(store, user, now);
    const prevBalance = roundCreditAmount(user.creditsBalance ?? 0);
    const nextBalance = roundCreditAmount(prevBalance + delta);
    if (nextBalance < 0) {
      skippedUsers += 1;
      continue;
    }

    syncUserCreditBuckets(store, user, now);
    if (delta > 0) {
      user.redeemedCreditsBalance = roundCreditAmount(
        (user.redeemedCreditsBalance ?? 0) + delta
      );
      user.creditsBalance = nextBalance;
      user.totalCreditsReceived = roundCreditAmount(
        (user.totalCreditsReceived ?? 0) + delta
      );
    } else {
      debitUserBuckets(store, user, Math.abs(delta), now);
    }

    store.creditLedger.unshift({
      id: makeLedgerId(),
      userId: user.id,
      type: 'admin_adjustment',
      amount: delta,
      previousBalance: prevBalance,
      newBalance: nextBalance,
      description: `Admin drop (${deltaLabel}): ${reason}`,
      referenceId: refId,
      createdAtMs: now,
      status: 'completed',
      metadata: {
        adminUserId: input.adminUserId,
        bulkDrop: true,
      },
    });

    createNotification(store, {
      userId: user.id,
      type: 'credit_admin_adjustment',
      title: `Credit drop (${deltaLabel})`,
      message: `${reason}. New balance: ${formatCreditLabel(nextBalance)}.`,
      referenceId: refId,
      now,
    });
    affectedUsers += 1;
  }

  return {
    ok: true,
    delta,
    affectedUsers,
    skippedUsers,
    referenceId: refId,
  };
}

export function getUserCreditSummary(store: StoreData, userId: string, now = Date.now()) {
  const user = store.users.find((u) => u.id === userId);
  if (user) {
    ensureUserCreditsInitialized(store, user, now);
    syncUserCreditBuckets(store, user, now);
    applyMonthlyPromoRefill(store, user, now);
  }

  const transactions = store.creditLedger
    .filter((t) => t.userId === userId)
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, 100);

  const redemptionAttempts = store.redemptionAttempts
    .filter((a) => a.userId === userId)
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, 50);

  const notifications = store.notifications
    .filter((n) => n.userId === userId)
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, 50);

  const cfg = normalizePlatformConfig(store.platformConfig);
  const paidSubscriber = isPaidPlan(user?.plan);
  const promoCap = Math.max(0, cfg.freePromoCreditCap || FREE_PROMO_CREDIT_CAP);
  const promotional = user?.promoCreditsBalance ?? 0;
  const redeemed = user?.redeemedCreditsBalance ?? 0;
  const purchased = user?.purchasedCreditsBalance ?? 0;
  const nextPromoRefillAtMs =
    user && user.plan === 'starter'
      ? (user.lastPromoRefillAtMs ?? user.creditsInitializedAt ?? now) + PROMO_REFILL_CYCLE_MS
      : null;

  return {
    balance: user?.creditsBalance ?? 0,
    unlimitedCreditsEnabled:
      Boolean(user && isPrimaryOwnerUser(user) && user.ownerUnlimitedCreditsEnabled === true),
    plan: user?.plan ?? 'starter',
    downgradeGraceExpiresAtMs: user?.downgradeGraceExpiresAtMs ?? null,
    downgradedFromPlan: user?.downgradedFromPlan ?? null,
    downgradeKeepCardIds: Array.isArray(user?.downgradeKeepCardIds) ? user.downgradeKeepCardIds : [],
    buckets: {
      promotional,
      promotionalCap: promoCap,
      redeemed,
      purchased,
      total: roundCreditAmount(promotional + redeemed + purchased),
      monthlyPromoGrant: cfg.freeMonthlyPromoCredits,
      nextPromoRefillAtMs,
    },
    totalReceived: user?.totalCreditsReceived ?? 0,
    totalSpent: user?.totalCreditsSpent ?? 0,
    creditsInitializedAt: user?.creditsInitializedAt ?? null,
    costs: {
      createCard: paidSubscriber ? 0 : cfg.cardCreateCost,
      renewRetention: paidSubscriber ? 0 : cfg.cardRenewCost,
      editCard: 0,
      downloadCard: 0,
    },
    transactions,
    redemptionAttempts,
    notifications,
    unreadNotificationCount: notifications.filter((n) => !n.read).length,
    purchaseReadiness: {
      enabled: cfg.creditPurchasesEnabled,
      provider: cfg.creditPurchaseProvider,
      message:
        cfg.creditPurchaseProvider === 'paystack'
          ? 'Paystack billing is configured on the server for Pro, Business, and purchased credit packs.'
          : 'Paystack keys are not configured yet. Earn or redeem credits via monthly promotional refills, codes, or transfers.',
    },
  };
}
