import {
  CreditSummary,
  CreditTransaction,
  AvailableRedeemCode,
  PlatformConfig,
  RedeemCodeRecord,
  RedemptionAttempt,
  UserNotification,
  WorkspacePlanTier,
} from '../types/credits';

async function safeParseJsonBody<T>(res: Response): Promise<(T & { error?: string }) | null> {
  const raw = await res.text();
  if (!raw.trim()) return null;
  try {
    return JSON.parse(raw) as T & { error?: string };
  } catch {
    return null;
  }
}

async function parseCreditResponse<T>(res: Response): Promise<T> {
  const json = await safeParseJsonBody<T>(res);
  if (!res.ok) {
    throw new Error(
      json?.error || `Server error (${res.status}). Please try again shortly.`
    );
  }
  if (!json) {
    throw new Error('Unexpected non-JSON response from server.');
  }
  return json;
}

export function createIdempotencyKey(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function apiGetAvailableRedeemCodes(
  token: string
): Promise<AvailableRedeemCode[]> {
  const res = await fetch('/api/credits/available-codes', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseCreditResponse<{ codes: AvailableRedeemCode[] }>(res);
  return data.codes;
}

export async function apiGetCreditSummary(token: string): Promise<CreditSummary> {
  const res = await fetch('/api/credits/summary', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseCreditResponse<CreditSummary>(res);
}

export async function apiLookupCreditRecipient(
  token: string,
  username: string
): Promise<{ recipient: { username: string; fullName: string } }> {
  const res = await fetch(
    `/api/credits/recipient-lookup?username=${encodeURIComponent(username)}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  return parseCreditResponse<{ recipient: { username: string; fullName: string } }>(res);
}

export async function apiTransferCredits(
  token: string,
  payload: {
    recipientUsername: string;
    amount: number;
    note?: string;
    confirmed: true;
    idempotencyKey: string;
  }
): Promise<{
  transferId: string;
  recipient: { username: string; fullName: string };
  transaction: CreditTransaction;
  deduplicated: boolean;
  summary: CreditSummary;
}> {
  const res = await fetch('/api/credits/transfer', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return parseCreditResponse(res);
}

export async function apiRemoveCredits(
  token: string,
  payload: {
    amount: number;
    reason?: string;
    confirmed: true;
    idempotencyKey: string;
  }
): Promise<{
  transaction: CreditTransaction;
  deduplicated: boolean;
  summary: CreditSummary;
}> {
  const res = await fetch('/api/credits/remove', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return parseCreditResponse(res);
}

export async function apiRedeemCode(
  token: string,
  payload: { code: string; idempotencyKey: string }
): Promise<{
  creditsAwarded: number;
  attempt: RedemptionAttempt;
  transaction: CreditTransaction;
  deduplicated: boolean;
  summary: CreditSummary;
}> {
  const res = await fetch('/api/credits/redeem', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const json = await safeParseJsonBody<{
    error?: string;
    summary?: CreditSummary;
    creditsAwarded?: number;
    attempt?: RedemptionAttempt;
    transaction?: CreditTransaction;
    deduplicated?: boolean;
  }>(res);
  if (!res.ok) {
    const err = new Error(
      json?.error || `Server error (${res.status}). Could not redeem code.`
    ) as Error & {
      summary?: CreditSummary;
    };
    err.summary = json?.summary;
    throw err;
  }
  if (!json) {
    throw new Error('Unexpected non-JSON response from server.');
  }
  return json as {
    creditsAwarded: number;
    attempt: RedemptionAttempt;
    transaction: CreditTransaction;
    deduplicated: boolean;
    summary: CreditSummary;
  };
}

export async function apiGetNotifications(
  token: string
): Promise<{ notifications: UserNotification[]; unreadCount: number }> {
  const res = await fetch('/api/notifications', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseCreditResponse(res);
}

export async function apiMarkNotificationsRead(
  token: string,
  notificationId?: string
): Promise<{ notifications: UserNotification[]; unreadCount: number }> {
  const res = await fetch('/api/notifications/mark-read', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(notificationId ? { notificationId } : {}),
  });
  return parseCreditResponse(res);
}

export async function apiOwnerGetRedeemCodes(
  token: string
): Promise<{ codes: RedeemCodeRecord[]; attempts: RedemptionAttempt[] }> {
  const res = await fetch('/api/owner/redeem-codes', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseCreditResponse(res);
}

export async function apiOwnerCreateRedeemCodes(
  token: string,
  payload: {
    code?: string;
    count?: number;
    prefix?: string;
    creditReward: number;
    maxUses: number;
    maxUsesPerUser: number;
    expiresAtMs?: number | null;
    note?: string;
    isPublic?: boolean;
  }
): Promise<{ codes: RedeemCodeRecord[] }> {
  const res = await fetch('/api/owner/redeem-codes', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return parseCreditResponse(res);
}

export async function apiOwnerToggleRedeemCode(
  token: string,
  id: string,
  active: boolean
): Promise<{ code: RedeemCodeRecord }> {
  const res = await fetch(`/api/owner/redeem-codes/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ active }),
  });
  return parseCreditResponse(res);
}

export async function apiOwnerDeleteRedeemCodes(
  token: string,
  payload: { ids: string[] } | { all: true }
): Promise<{ deletedCount: number }> {
  const res = await fetch('/api/owner/redeem-codes', {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return parseCreditResponse(res);
}

export async function apiOwnerAdjustCredits(
  token: string,
  payload: {
    target?: 'user' | 'all';
    username?: string;
    delta: number;
    reason: string;
    referenceId?: string;
  }
): Promise<{
  target?: 'user' | 'all';
  transaction?: CreditTransaction;
  balance?: number;
  delta?: number;
  affectedUsers?: number;
  skippedUsers?: number;
  referenceId?: string;
}> {
  const res = await fetch('/api/owner/credits/adjust', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return parseCreditResponse(res);
}

export async function apiOwnerGetPlatformConfig(
  token: string
): Promise<{ config: PlatformConfig }> {
  const res = await fetch('/api/owner/platform-config', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseCreditResponse(res);
}

export interface OwnerSelfEntitlements {
  plan: WorkspacePlanTier;
  unlimitedCreditsEnabled: boolean;
}

export async function apiOwnerGrantProTrial(
  token: string,
  payload: {
    target: 'all' | 'users';
    days: number;
    plan?: 'pro' | 'business';
    identifiers?: string[];
  }
): Promise<{
  target: 'all' | 'users';
  plan?: 'pro' | 'business';
  expiresAtMs: number;
  affectedUsers: number;
  usernames?: string[];
}> {
  const res = await fetch('/api/owner/pro-trials', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return parseCreditResponse(res);
}

export async function apiOwnerSendAnnouncement(
  token: string,
  payload: {
    target: 'all' | 'users';
    title: string;
    message: string;
    identifiers?: string[];
  }
): Promise<{ recipientCount: number; announcementId: string }> {
  const res = await fetch('/api/owner/announcements', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return parseCreditResponse(res);
}

export async function apiOwnerGetSelfEntitlements(
  token: string
): Promise<OwnerSelfEntitlements> {
  const res = await fetch('/api/owner/self-entitlements', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseCreditResponse(res);
}

export async function apiOwnerUpdateSelfEntitlements(
  token: string,
  patch: Partial<OwnerSelfEntitlements>
): Promise<OwnerSelfEntitlements> {
  const res = await fetch('/api/owner/self-entitlements', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(patch),
  });
  return parseCreditResponse(res);
}

export async function apiOwnerUpdatePlatformConfig(
  token: string,
  patch: Partial<
    Pick<
      PlatformConfig,
      | 'proRetentionDays'
      | 'retentionWarningDays'
      | 'autoDeleteExpiredCards'
      | 'proStorageLimit'
      | 'businessStorageLimit'
      | 'businessTeamMemberLimit'
      | 'proTeamMemberLimit'
      | 'officialTeamMemberLimit'
      | 'businessExtraSeatPriceNgn'
      | 'businessExtraSeatPriceUsd'
      | 'fairUseHourlyLimit'
      | 'fairUseDailyLimit'
      | 'starterSavedCardLimit'
      | 'cardCreateCost'
      | 'cardRenewCost'
      | 'freeMonthlyPromoCredits'
      | 'freePromoCreditCap'
      | 'downgradeGraceDays'
      | 'proCreditAllocation'
      | 'creditPurchasesEnabled'
      | 'apiRenderEnabled'
      | 'apiRenderCost'
      | 'apiRateLimitHourly'
      | 'apiRateLimitDaily'
    >
  >
): Promise<{ config: PlatformConfig }> {
  const res = await fetch('/api/owner/platform-config', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(patch),
  });
  return parseCreditResponse(res);
}

export async function apiUpdateDowngradeKeepSelection(
  token: string,
  cardIds: string[]
): Promise<{
  keepCardIds: string[];
  limit: number;
  summary: CreditSummary;
}> {
  const res = await fetch('/api/account/downgrade-selection', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ cardIds }),
  });
  return parseCreditResponse(res);
}

export interface BillingStatusResponse {
  provider: 'unconfigured' | 'paystack' | string;
  paystackConfigured: boolean;
  checkoutReady?: boolean;
  proPlanConfigured: boolean;
  businessPlanConfigured: boolean;
  publicKey?: string;
  seatAddon?: {
    baseSeats?: number;
    priceNgn: number;
    priceUsd: number;
  };
  plans: {
    free: { priceUsd: number; storageLimit: number };
    pro: { priceUsd: number; storageLimit: number };
    business: { priceUsd: number; storageLimit: number };
  };
}

export async function apiGetBillingStatus(): Promise<BillingStatusResponse> {
  const res = await fetch('/api/billing/status');
  return parseCreditResponse<BillingStatusResponse>(res);
}

export async function apiInitializePaystackCheckout(
  token: string,
  plan: 'pro' | 'business',
  options?: { totalSeats?: number }
): Promise<{
  authorizationUrl: string;
  accessCode?: string;
  reference: string;
  callbackUrl?: string;
  totalSeats?: number;
  extraSeats?: number;
  totalNgn?: number;
}> {
  const res = await fetch('/api/billing/paystack/initialize', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      plan,
      ...(plan === 'business' && typeof options?.totalSeats === 'number'
        ? { totalSeats: options.totalSeats }
        : {}),
    }),
  });
  return parseCreditResponse(res);
}

export async function apiInitializePaystackSeatCheckout(
  token: string,
  teamId: string,
  seatCount: number
): Promise<{
  authorizationUrl: string;
  accessCode?: string;
  reference: string;
  callbackUrl?: string;
  totalNgn?: number;
  seatCount?: number;
}> {
  const res = await fetch('/api/billing/paystack/initialize', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ purchaseType: 'team_seats', teamId, seatCount }),
  });
  return parseCreditResponse(res);
}

export async function apiVerifyPaystackTransaction(
  token: string,
  reference: string
): Promise<{
  verified: boolean;
  reference: string;
  alreadyProcessed: boolean;
  purchaseType?: 'plan' | 'team_seats';
  teamId?: string;
  addedSeats?: number;
  newSeatLimit?: number;
  plan: WorkspacePlanTier;
  summary: CreditSummary;
}> {
  const res = await fetch('/api/billing/paystack/verify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ reference }),
  });
  return parseCreditResponse(res);
}
