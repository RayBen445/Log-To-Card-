export type WorkspacePlanTier = 'starter' | 'pro' | 'business';

export const STARTER_SAVED_CARD_LIMIT = 100;
export const PRO_SAVED_CARD_LIMIT = 500;
export const BUSINESS_SAVED_CARD_LIMIT = 2500;
export const BUSINESS_TEAM_MEMBER_LIMIT = 5;
export const PRO_TEAM_MEMBER_LIMIT = 1;
export const OFFICIAL_TEAM_MEMBER_LIMIT = 25;
export const BUSINESS_EXTRA_SEAT_PRICE_NGN = 5000;
export const BUSINESS_EXTRA_SEAT_PRICE_USD = 3.99;
export const FREE_STARTER_CREDITS = 30;
export const FREE_MONTHLY_PROMO_CREDITS = 10;
export const FREE_PROMO_CREDIT_CAP = 30;
export const DOWNGRADE_GRACE_DAYS = 30;
export const PRO_MONTHLY_PRICE_NGN = 15000;
export const BUSINESS_MONTHLY_PRICE_NGN = 35000;
export const PRO_MONTHLY_PRICE_USD = 9.99;
export const BUSINESS_MONTHLY_PRICE_USD = 24.99;

export function roundCreditAmount(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatCreditAmount(value: number): string {
  const rounded = roundCreditAmount(value);
  if (Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(2);
}

export function formatCreditLabel(value: number): string {
  const rounded = roundCreditAmount(value);
  const abs = Math.abs(rounded);
  return `${formatCreditAmount(rounded)} ${abs === 1 ? 'credit' : 'credits'}`;
}

export type CreditTransactionType =
  | 'initial_grant'
  | 'monthly_promo_grant'
  | 'legacy_card_adjustment'
  | 'card_create'
  | 'card_renew'
  | 'transfer_out'
  | 'transfer_in'
  | 'manual_remove'
  | 'redeem_code'
  | 'credit_purchase'
  | 'api_render'
  | 'admin_adjustment';

export type CreditTransactionStatus = 'completed' | 'failed' | 'reversed';

export interface CreditTransaction {
  id: string;
  userId: string;
  type: CreditTransactionType;
  amount: number;
  previousBalance: number;
  newBalance: number;
  description: string;
  referenceId: string;
  idempotencyKey?: string;
  createdAtMs: number;
  status: CreditTransactionStatus;
  metadata?: Record<string, string | number | boolean>;
}

export interface RedemptionAttempt {
  id: string;
  codeId?: string;
  codeEntered: string;
  userId: string;
  username: string;
  success: boolean;
  creditsAwarded: number;
  reason: string;
  idempotencyKey?: string;
  createdAtMs: number;
}

export type NotificationType =
  | 'credit_transfer_in'
  | 'credit_transfer_out'
  | 'credit_redeemed'
  | 'credit_admin_adjustment'
  | 'retention_warning'
  | 'close_friend'
  | 'team_membership'
  | 'team_updated'
  | 'account_security'
  | 'support_reply'
  | 'system';

export interface UserNotification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  read: boolean;
  referenceId?: string;
  createdAtMs: number;
}

export interface CreditCostSchedule {
  createCard: number;
  renewRetention: number;
  editCard: number;
  downloadCard: number;
}

export interface CreditBucketBreakdown {
  promotional: number;
  promotionalCap: number;
  redeemed: number;
  purchased: number;
  total: number;
  monthlyPromoGrant: number;
  nextPromoRefillAtMs: number | null;
}

export interface CreditPurchaseReadiness {
  enabled: boolean;
  provider: 'unconfigured' | 'paystack' | string;
  message: string;
}

export interface CreditSummary {
  balance: number;
  unlimitedCreditsEnabled: boolean;
  plan?: WorkspacePlanTier;
  downgradeGraceExpiresAtMs?: number | null;
  downgradedFromPlan?: 'pro' | 'business' | null;
  downgradeKeepCardIds?: string[];
  buckets?: CreditBucketBreakdown;
  totalReceived: number;
  totalSpent: number;
  creditsInitializedAt: number | null;
  costs: CreditCostSchedule;
  transactions: CreditTransaction[];
  redemptionAttempts: RedemptionAttempt[];
  notifications: UserNotification[];
  unreadNotificationCount: number;
  purchaseReadiness: CreditPurchaseReadiness;
}

export interface RedeemCodeRecord {
  id: string;
  code: string;
  creditReward: number;
  maxUses: number;
  maxUsesPerUser: number;
  usedCount: number;
  active: boolean;
  expiresAtMs?: number | null;
  createdAtMs: number;
  createdByUserId: string;
  isPublic?: boolean;
  note?: string;
}

export interface AvailableRedeemCode {
  id: string;
  code: string;
  creditReward: number;
  expiresAtMs?: number | null;
  createdAtMs: number;
  note?: string;
}

export interface PlatformConfig {
  freeInitialCredits: number;
  freeMonthlyPromoCredits: number;
  freePromoCreditCap: number;
  cardCreateCost: number;
  cardRenewCost: number;
  freeRetentionDays: number;
  downgradeGraceDays: number;
  proRetentionDays: number | null;
  starterSavedCardLimit: number;
  retentionWarningDays?: number[];
  autoDeleteExpiredCards?: boolean;
  proStorageLimit: number;
  businessStorageLimit: number;
  businessTeamMemberLimit: number;
  proTeamMemberLimit?: number;
  officialTeamMemberLimit?: number;
  businessExtraSeatPriceNgn?: number;
  businessExtraSeatPriceUsd?: number;
  fairUseHourlyLimit?: number;
  fairUseDailyLimit?: number;
  apiRenderEnabled?: boolean;
  apiRenderCost?: number;
  apiRateLimitHourly?: number;
  apiRateLimitDaily?: number;
  proCreditAllocation: number | null;
  globalProTrialExpiresAtMs: number | null;
  globalBusinessTrialExpiresAtMs?: number | null;
  creditPurchasesEnabled: boolean;
  creditPurchaseProvider: 'unconfigured' | 'paystack';
  updatedAtMs: number;
}
