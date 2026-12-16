export const STARTER_SAVED_CARD_LIMIT = 100;

export type CreditTransactionType =
  | 'initial_grant'
  | 'legacy_card_adjustment'
  | 'card_create'
  | 'card_renew'
  | 'transfer_out'
  | 'transfer_in'
  | 'manual_remove'
  | 'redeem_code'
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

export interface CreditPurchaseReadiness {
  enabled: boolean;
  provider: 'unconfigured' | string;
  message: string;
}

export interface CreditSummary {
  balance: number;
  unlimitedCreditsEnabled: boolean;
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
  cardCreateCost: number;
  cardRenewCost: number;
  freeRetentionDays: number;
  proRetentionDays: number | null;
  starterSavedCardLimit: number;
  retentionWarningDays?: number[];
  autoDeleteExpiredCards?: boolean;
  proStorageLimit: number;
  proCreditAllocation: number | null;
  globalProTrialExpiresAtMs: number | null;
  creditPurchasesEnabled: boolean;
  creditPurchaseProvider: 'unconfigured';
  updatedAtMs: number;
}
