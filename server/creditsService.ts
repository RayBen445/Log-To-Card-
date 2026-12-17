import crypto from 'node:crypto';
import { STARTER_SAVED_CARD_LIMIT } from '../src/types/credits.ts';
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
export const OFFICIAL_SYSTEM_USER_ID = 'usr_logtocard_official';
const OWNER_EMAIL = (
  process.env['FEEDBACK_RECIPIENT_EMAIL'] || 'oladoyeheritage445@gmail.com'
)
  .trim()
  .toLowerCase();

export const DEFAULT_RETENTION_WARNING_DAYS = [7, 3, 1];

export function isOwnerUser(user?: Pick<StoredUser, 'email'> | null): boolean {
  return Boolean(user?.email && user.email.trim().toLowerCase() === OWNER_EMAIL);
}

export function getDefaultPlatformConfig(now = Date.now()): StoredPlatformConfig {
  return {
    freeInitialCredits: INITIAL_FREE_CREDITS,
    cardCreateCost: CARD_CREATE_COST,
    cardRenewCost: CARD_RENEW_COST,
    freeRetentionDays: 30,
    proRetentionDays: null,
    starterSavedCardLimit: STARTER_SAVED_CARD_LIMIT,
    retentionWarningDays: [...DEFAULT_RETENTION_WARNING_DAYS],
    autoDeleteExpiredCards: true,
    proStorageLimit: 500,
    proCreditAllocation: null,
    globalProTrialExpiresAtMs: null,
    creditPurchasesEnabled: false,
    creditPurchaseProvider: 'unconfigured',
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
  const globalProTrialExpiresAtMs =
    typeof raw.globalProTrialExpiresAtMs === 'number' &&
    Number.isFinite(raw.globalProTrialExpiresAtMs) &&
    raw.globalProTrialExpiresAtMs > 0
      ? raw.globalProTrialExpiresAtMs
      : null;

  return {
    freeInitialCredits: INITIAL_FREE_CREDITS,
    cardCreateCost,
    cardRenewCost: CARD_RENEW_COST,
    freeRetentionDays: 30,
    proRetentionDays,
    starterSavedCardLimit,
    retentionWarningDays:
      retentionWarningDays.length > 0
        ? retentionWarningDays
        : [...DEFAULT_RETENTION_WARNING_DAYS],
    autoDeleteExpiredCards:
      typeof raw.autoDeleteExpiredCards === 'boolean' ? raw.autoDeleteExpiredCards : true,
    proStorageLimit,
    proCreditAllocation,
    globalProTrialExpiresAtMs,
    creditPurchasesEnabled: Boolean(raw.creditPurchasesEnabled),
    creditPurchaseProvider: 'unconfigured',
    updatedAtMs:
      typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs)
        ? raw.updatedAtMs
        : defaults.updatedAtMs,
  };
}

export function getEffectiveUserPlan(
  user: Pick<StoredUser, 'plan' | 'proTrialExpiresAtMs'> | undefined,
  now = Date.now(),
  globalProTrialExpiresAtMs?: number | null
): 'starter' | 'pro' {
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
    user.creditsBalance = balance;
    user.totalCreditsSpent = (user.totalCreditsSpent ?? 0) + totalDebited;
  }
  return true;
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
  const globalTrialExpiry =
    normalizePlatformConfig(store.platformConfig).globalProTrialExpiresAtMs;
  const trialUpdated =
    user.plan === 'starter' &&
    typeof globalTrialExpiry === 'number' &&
    globalTrialExpiry > now &&
    (user.proTrialExpiresAtMs ?? 0) < globalTrialExpiry;
  if (trialUpdated) user.proTrialExpiresAtMs = globalTrialExpiry;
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
    return adjustLegacyCardCredits(store, user, now) || trialUpdated;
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
    adjustLegacyCardCredits(store, user, now);
    return true;
  }

  user.creditsBalance = initialCredits;
  user.totalCreditsReceived = initialCredits;
  user.totalCreditsSpent = 0;
  user.creditsInitializedAt = now;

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
  if (!Number.isInteger(input.amount) || amount <= 0) {
    return { ok: false, status: 400, error: 'Credit charge amount must be a positive integer.' };
  }

  const currentBalance = user.creditsBalance ?? 0;
  if (isOwnerUser(user) && user.ownerUnlimitedCreditsEnabled === true) {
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

  if (currentBalance < amount) {
    return {
      ok: false,
      status: 402,
      error: `Insufficient credits. You have ${currentBalance} credit${
        currentBalance === 1 ? '' : 's'
      }, but this action requires ${amount} credits. Redeem a code or transfer credits in Account Settings.`,
    };
  }

  const nextBalance = currentBalance - amount;
  user.creditsBalance = nextBalance;
  user.totalCreditsSpent = (user.totalCreditsSpent ?? 0) + amount;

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

  const senderNext = senderPrev - input.amount;
  const recipientPrev = recipient.creditsBalance ?? 0;
  const recipientNext = recipientPrev + input.amount;

  sender.creditsBalance = senderNext;
  sender.totalCreditsSpent = (sender.totalCreditsSpent ?? 0) + input.amount;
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
  user.creditsBalance = nextBalance;
  user.totalCreditsSpent = (user.totalCreditsSpent ?? 0) + input.amount;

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

  const reward = Math.max(1, Math.floor(codeRecord.creditReward));
  const prevBalance = user.creditsBalance ?? 0;
  const nextBalance = prevBalance + reward;

  codeRecord.usedCount += 1;
  user.creditsBalance = nextBalance;
  user.totalCreditsReceived = (user.totalCreditsReceived ?? 0) + reward;

  const attempt: StoredRedemptionAttempt = {
    id: makeAttemptId(),
    codeId: codeRecord.id,
    codeEntered: codeRecord.code,
    userId: user.id,
    username: user.username,
    success: true,
    creditsAwarded: reward,
    reason: `Redeemed ${reward} credits`,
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
    description: `Redeemed code ${codeRecord.code} (+${reward} credits)`,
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
    title: `Redeemed +${reward} credits`,
    message: `Code ${codeRecord.code} added ${reward} credits to your balance. New balance: ${nextBalance}.`,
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
  const creditReward = Math.floor(input.creditReward);
  const maxUses = Math.floor(input.maxUses);
  const maxUsesPerUser = Math.floor(input.maxUsesPerUser);

  if (!Number.isFinite(creditReward) || creditReward < 1 || creditReward > 100_000) {
    return { ok: false, status: 400, error: 'Credit reward must be between 1 and 100,000.' };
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

  const delta = Math.trunc(input.delta);
  if (!Number.isInteger(input.delta) || delta === 0 || Math.abs(delta) > 1_000_000) {
    return { ok: false, status: 400, error: 'Adjustment amount must be a non-zero integer.' };
  }

  const reason = input.reason.trim().slice(0, 180);
  if (reason.length < 4) {
    return { ok: false, status: 400, error: 'Enter a brief audit reason (4+ characters).' };
  }

  const prevBalance = target.creditsBalance ?? 0;
  const nextBalance = prevBalance + delta;
  if (nextBalance < 0) {
    return {
      ok: false,
      status: 400,
      error: `Adjustment would result in negative balance (${nextBalance}). Available: ${prevBalance}.`,
    };
  }

  target.creditsBalance = nextBalance;
  if (delta > 0) {
    target.totalCreditsReceived = (target.totalCreditsReceived ?? 0) + delta;
  } else {
    target.totalCreditsSpent = (target.totalCreditsSpent ?? 0) + Math.abs(delta);
  }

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
    description: `Admin adjustment (${delta > 0 ? `+${delta}` : delta}): ${reason}`,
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
    title: `Account credit adjustment (${delta > 0 ? `+${delta}` : delta})`,
    message: `${reason}. New balance: ${nextBalance} credits.`,
    referenceId: refId,
    now,
  });

  return { ok: true, transaction, balance: nextBalance };
}

export function getUserCreditSummary(store: StoreData, userId: string) {
  const user = store.users.find((u) => u.id === userId);
  if (user) {
    ensureUserCreditsInitialized(store, user);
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

  return {
    balance: user?.creditsBalance ?? 0,
    unlimitedCreditsEnabled:
      Boolean(user && isOwnerUser(user) && user.ownerUnlimitedCreditsEnabled === true),
    totalReceived: user?.totalCreditsReceived ?? 0,
    totalSpent: user?.totalCreditsSpent ?? 0,
    creditsInitializedAt: user?.creditsInitializedAt ?? null,
    costs: {
      createCard: cfg.cardCreateCost,
      renewRetention: cfg.cardRenewCost,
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
      message: cfg.creditPurchasesEnabled
        ? 'Credit top-up checkout is enabled.'
        : 'Direct credit purchases are not enabled yet. Earn or redeem credits via codes or user transfers.',
    },
  };
}
