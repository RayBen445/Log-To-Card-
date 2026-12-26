import type { CardImageLayer, CardShapeElement, CardTextLayer } from '../src/types/card.ts';
import type { WorkspacePlanTier } from '../src/types/credits.ts';

export type StoredCardTheme =
  | 'midnight-dark'
  | 'warm-paper'
  | 'glass-gradient'
  | 'bold-monochrome'
  | 'ocean-dusk'
  | 'citrus-pop'
  | 'blueprint'
  | 'rose-clay'
  | 'festive-snowfall'
  | 'festive-pine'
  | 'festive-crimson'
  | 'festive-champagne'
  | 'pro-obsidian-brass'
  | 'pro-nordic-frost'
  | 'pro-emerald-atelier'
  | 'pro-copper-slate';

export type StoredCardFont =
  | 'sans'
  | 'serif'
  | 'mono'
  | 'book'
  | 'condensed'
  | 'fraunces'
  | 'cormorant'
  | 'bricolage'
  | 'ibm-mono';

export type StoredCardAspectRatio = '1:1' | '16:9' | '4:5' | '9:16' | 'custom';
export type StoredCardMode = 'quote' | 'greeting' | 'announcement' | 'qotd';

export interface StoredBrandKit {
  brandName: string;
  watermarkText: string;
  accentColor: string;
  defaultTheme: StoredCardTheme;
  defaultFont: StoredCardFont;
  logoUrl?: string;
}

export interface StoredBrandKitPreset {
  id: string;
  name: string;
  kit: StoredBrandKit;
  createdAtMs: number;
}

export interface StoredUser {
  id: string;
  username: string;
  fullName: string;
  email: string;
  bio?: string;
  profilePhotoUrl?: string;
  coverPhotoUrl?: string;
  coverPhotoPosition?: 'top' | 'center' | 'bottom';
  socialLinks?: {
    website?: string;
    x?: string;
    linkedin?: string;
  };
  themePreference?: 'light' | 'dark';
  bottomNavItems?: string[];
  role?: 'owner' | 'admin' | 'moderator' | 'support' | 'user';
  isAdmin?: boolean;
  adminGrantedAtMs?: number;
  adminGrantedByUserId?: string;
  isVerified?: boolean;
  verifiedAtMs?: number;
  verifiedByUserId?: string;
  verifiedSinceLabel?: string;
  /** Which seal to show on public cards; 'none' hides the seal entirely. Unset = automatic. */
  preferredCardBadge?: 'official' | 'verified' | 'pro' | 'none';
  /** ID of the primary eligible Official or Verified Business team shown as the user's public affiliation. */
  affiliatedTeamId?: string | null;
  /** IDs of eligible Official or Verified Business teams shown as the user's public affiliations. */
  affiliatedTeamIds?: string[];
  featuredCardIds?: string[];
  closeFriendRequestsEnabled?: boolean;
  closeFriendRemixThreshold?: number;
  closeFriendRequireRecommendation?: boolean;
  closeFriendPublicList?: boolean;
  provider: 'local' | 'kontyra' | 'google';
  kontyraSub?: string;
  legalDocumentsAcceptedAt?: number;
  legalTermsVersion?: string;
  privacyPolicyVersion?: string;
  plan: WorkspacePlanTier;
  customWatermark: string;
  brandKit?: StoredBrandKit;
  salt: string;
  passwordHash: string;
  createdAt: number;
  creditsBalance?: number;
  promoCreditsBalance?: number;
  purchasedCreditsBalance?: number;
  redeemedCreditsBalance?: number;
  lastPromoRefillAtMs?: number;
  totalCreditsReceived?: number;
  totalCreditsSpent?: number;
  creditsInitializedAt?: number;
  legacyCardCreditsAdjusted?: boolean;
  ownerUnlimitedCreditsEnabled?: boolean;
  proTrialExpiresAtMs?: number;
  businessTrialExpiresAtMs?: number;
  downgradeGraceExpiresAtMs?: number | null;
  downgradedFromPlan?: 'pro' | 'business' | null;
  downgradeKeepCardIds?: string[];
  downgradeGraceWarningsSent?: number[];
  paystackCustomerCode?: string;
  paystackSubscriptionCode?: string;
  prepaidBusinessExtraSeats?: number;
  accountStatus?: 'active' | 'suspended' | 'banned';
  moderationReason?: string;
  moderatedAtMs?: number;
  moderatedByUserId?: string;
  suspendedUntilMs?: number | null;
  autoSuspended?: boolean;
  reportsResetAtMs?: number;
  passwordResetTokenHash?: string;
  passwordResetExpiresAtMs?: number;
  passwordResetIssuedByUserId?: string;
}

export interface StoredCardModeMeta {
  headline?: string;
  authorHandle?: string;
  authorAvatarUrl?: string;
  occasion?: string;
  recipient?: string;
  sender?: string;
  badge?: string;
  ctaText?: string;
  ctaUrl?: string;
}

export interface StoredCardMedia {
  backgroundImageUrl?: string;
  logoImageUrl?: string;
  overlayOpacity?: number;
  imageLayers?: CardImageLayer[];
}

export interface StoredCardLayout {
  textAlign: 'left' | 'center' | 'right';
  headlineAlign?: 'left' | 'center' | 'right';
  bodyAlign?: 'left' | 'center' | 'right';
  showHeadlineDivider?: boolean;
  verticalAlign: 'top' | 'center' | 'bottom';
  paddingScale: 'compact' | 'balanced' | 'airy';
  fontScale: number;
  accentStyle: 'bar' | 'quotes' | 'frame' | 'none';
  backdropStrength: number;
  patternOverlay: 'auto' | 'snow' | 'sparkles' | 'grid' | 'none';
}

export interface StoredCardVersion {
  versionId: string;
  savedAtMs: number;
  quote: string;
  author: string;
  theme: StoredCardTheme;
  font: StoredCardFont;
  customFontFamily?: string;
  aspectRatio: StoredCardAspectRatio;
  customDimensions?: { width: number; height: number };
  mode?: StoredCardMode;
  modeMeta?: StoredCardModeMeta;
  imageMedia?: StoredCardMedia;
  layout?: StoredCardLayout;
  textLayers?: CardTextLayer[];
  shapes?: CardShapeElement[];
}

export interface StoredCard {
  id: string;
  ownerId: string;
  ownerUsername?: string;
  teamId?: string;
  folderId?: string;
  quote: string;
  author: string;
  theme: StoredCardTheme;
  font: StoredCardFont;
  customFontFamily?: string;
  aspectRatio: StoredCardAspectRatio;
  customDimensions?: { width: number; height: number };
  mode?: StoredCardMode;
  modeMeta?: StoredCardModeMeta;
  imageMedia?: StoredCardMedia;
  showWatermark: boolean;
  archived: boolean;
  visibility: 'private' | 'public' | 'close_friends' | 'early_access';
  imageKey: string;
  imageUrl: string;
  layout?: StoredCardLayout;
  textLayers?: CardTextLayer[];
  shapes?: CardShapeElement[];
  versions?: StoredCardVersion[];
  likedBy?: string[];
  bookmarkedBy?: string[];
  remixCount?: number;
  remixedFrom?: string;
  exportCount: number;
  viewCount: number;
  lastExportedAtMs: number;
  createdAtMs: number;
  updatedAtMs: number;
  expiresAtMs?: number | null;
  retentionDays?: number | null;
  lastRenewedAtMs?: number;
  expirationWarningsSent?: number[];
  proTrialExpiresAtMs?: number;
}

export interface StoredFolder {
  id: string;
  ownerId: string;
  teamId?: string;
  name: string;
  createdAtMs: number;
}

export interface StoredTeamMember {
  userId: string;
  username: string;
  fullName: string;
  role: 'owner' | 'editor' | 'viewer';
}

export interface StoredTeamJoinRequest {
  id: string;
  userId: string;
  username: string;
  fullName: string;
  profilePhotoUrl?: string;
  message?: string;
  status: 'pending' | 'approved' | 'declined';
  createdAtMs: number;
  decidedAtMs?: number;
}

export interface StoredTeam {
  id: string;
  name: string;
  slug?: string;
  bio?: string;
  avatarUrl?: string;
  coverPhotoUrl?: string;
  coverPhotoPosition?: 'top' | 'center' | 'bottom';
  socialLinks?: {
    website?: string;
    x?: string;
    linkedin?: string;
  };
  isPublic?: boolean;
  showMembersPublicly?: boolean;
  allowJoinRequests?: boolean;
  joinRequests?: StoredTeamJoinRequest[];
  isVerified?: boolean;
  verifiedAtMs?: number;
  verifiedByUserId?: string;
  verifiedSinceLabel?: string;
  foundedLabel?: string;
  /** Present when the platform owner granted the Official team status; holds the chosen seal color. */
  officialBadge?: 'gold' | 'silver';
  /** Optional operational role for Official Teams (e.g., changelogs, background_designer). */
  officialFunction?: 'platform' | 'changelogs' | 'background_designer' | 'brand';
  ownerId: string;
  members: StoredTeamMember[];
  extraSeats?: number;
  officialSeatLimit?: number;
  brandKit: StoredBrandKit;
  brandKitPresets?: StoredBrandKitPreset[];
  createdAtMs: number;
}

export interface StoredMarketplaceTemplate {
  id: string;
  authorId: string;
  authorUsername: string;
  name: string;
  category: string;
  description: string;
  cardState: {
    quote: string;
    author: string;
    theme: StoredCardTheme;
    font: StoredCardFont;
    aspectRatio: StoredCardAspectRatio;
    customDimensions?: { width: number; height: number };
    mode?: StoredCardMode;
    modeMeta?: StoredCardModeMeta;
    imageMedia?: StoredCardMedia;
    layout?: StoredCardLayout;
    textLayers?: CardTextLayer[];
    shapes?: CardShapeElement[];
  };
  installCount: number;
  createdAtMs: number;
}

export interface StoredFeedbackComment {
  id: string;
  authorId: string;
  authorUsername: string;
  text: string;
  createdAtMs: number;
}

export interface StoredCardComment extends StoredFeedbackComment {
  cardId: string;
}

export interface StoredFeedback {
  id: string;
  authorId: string;
  authorUsername: string;
  title: string;
  category: 'Feature' | 'Theme' | 'Improvement' | 'Bug';
  description: string;
  status: 'open' | 'planned' | 'shipped';
  votes: string[];
  comments: StoredFeedbackComment[];
  createdAtMs: number;
}

export interface StoredOwnerMessage {
  id: string;
  recipientEmail: string;
  feedbackId?: string;
  source: 'feedback' | 'support' | 'direct';
  category: string;
  title: string;
  body: string;
  senderUserId?: string;
  senderUsername: string;
  senderEmail?: string;
  status: 'unread' | 'read' | 'replied';
  ownerReply?: string;
  createdAtMs: number;
  repliedAtMs?: number;
}

export interface StoredChangelogRelease {
  version: string;
  dateLabel: string;
  title: string;
  summary?: string;
  bullets?: string[];
  cardQuote: string;
  cardTheme: StoredCardTheme;
  cardFont: StoredCardFont;
  cardBadge: string;
  releasedAtMs: number;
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

export interface StoredCreditTransaction {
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

export interface StoredRedeemCode {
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

export interface StoredRedemptionAttempt {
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

export interface StoredUserNotification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  read: boolean;
  referenceId?: string;
  createdAtMs: number;
}

export interface StoredRetentionCleanupJob {
  id: string;
  cardId: string;
  ownerId: string;
  imageKey: string;
  createdAtMs: number;
  attempts: number;
  nextAttemptAtMs: number;
  status: 'pending' | 'completed' | 'failed';
  lastError?: string;
  completedAtMs?: number;
}

export interface StoredCloseFriendRecommendation {
  id: string;
  creatorId: string;
  candidateId: string;
  recommenderId: string;
  createdAtMs: number;
}

export interface StoredCloseFriendRequest {
  id: string;
  requesterId: string;
  recipientId: string;
  status: 'pending' | 'accepted' | 'declined' | 'removed';
  createdAtMs: number;
  decidedAtMs?: number;
}

export interface StoredCloseFriendFeedItem {
  id: string;
  userId: string;
  creatorId: string;
  cardId: string;
  visibility: 'close_friends' | 'early_access';
  createdAtMs: number;
}

export interface StoredLibraryBackground {
  id: string;
  title: string;
  altText: string;
  category: string;
  assetUrl: string;
  assetKey: string;
  published: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface StoredPlatformConfig {
  freeInitialCredits: number;
  freeMonthlyPromoCredits: number;
  freePromoCreditCap: number;
  cardCreateCost: number;
  cardRenewCost: number;
  freeRetentionDays: number;
  downgradeGraceDays: number;
  proRetentionDays: number | null;
  starterSavedCardLimit: number;
  retentionWarningDays: number[];
  autoDeleteExpiredCards: boolean;
  proStorageLimit: number;
  businessStorageLimit: number;
  businessTeamMemberLimit: number;
  proTeamMemberLimit?: number;
  officialTeamMemberLimit?: number;
  businessExtraSeatPriceNgn?: number;
  businessExtraSeatPriceUsd?: number;
  fairUseHourlyLimit: number;
  fairUseDailyLimit: number;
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

export interface StoredApiKey {
  id: string;
  userId: string;
  teamId?: string;
  label: string;
  prefix: string;
  secretHash: string;
  allowedDomains: string[];
  status: 'active' | 'revoked';
  renderCount: number;
  cacheHitCount: number;
  creditsSpent: number;
  createdAtMs: number;
  lastUsedAtMs: number | null;
  revokedAtMs?: number;
}

export type StoredScratchFoilStyle =
  | 'silver'
  | 'brass'
  | 'obsidian'
  | 'sparkle'
  | 'rose-gold'
  | 'emerald';
export type StoredLogoVariant = 'fan' | 'stack' | 'fold' | 'seal';

export interface StoredScratchCard {
  id: string;
  ownerId?: string;
  ownerUsername?: string;
  isGuest: boolean;
  visibility: StoredCard['visibility'];
  editKey?: string;
  coverPrompt: string;
  headerBadge?: string;
  title?: string;
  scratchInstructions?: string;
  panelShape?: 'rounded' | 'circle' | 'ticket';
  panelCount?: number;
  backgroundColor?: string;
  illustrationDataUrl?: string;
  foilTexture?: string;
  foilStyle: StoredScratchFoilStyle;
  logoVariant: StoredLogoVariant;
  revealMessage: string;
  redeemCode?: string;
  attribution: string;
  theme: StoredCardTheme;
  font: StoredCardFont;
  aspectRatio: StoredCardAspectRatio;
  layout?: StoredCardLayout;
  scratchedCount: number;
  createdAtMs: number;
  updatedAtMs?: number;
  expiresAtMs: number | null;
  retentionDays?: number | null;
  lastRenewedAtMs?: number;
  expirationWarningsSent?: number[];
  proTrialExpiresAtMs?: number;
}

export interface StoredSafetyReport {
  id: string;
  targetType: 'user' | 'card' | 'scratch_card';
  targetId: string;
  targetUserId?: string;
  targetLabel: string;
  reason: 'spam' | 'harassment' | 'impersonation' | 'inappropriate' | 'copyright' | 'other';
  details: string;
  reporterUserId?: string;
  reporterUsername?: string;
  status: 'open' | 'reviewed' | 'resolved' | 'dismissed';
  createdAtMs: number;
  reviewedAtMs?: number;
}

export interface StoredAppeal {
  id: string;
  userId: string;
  username: string;
  email: string;
  accountStatusAtAppeal: 'suspended' | 'banned';
  reasonAtAppeal: string;
  message: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote?: string;
  createdAtMs: number;
  reviewedAtMs?: number;
  reviewedByUserId?: string;
}

export interface StoreData {
  users: StoredUser[];
  cards: StoredCard[];
  scratchCards?: StoredScratchCard[];
  cardComments: StoredCardComment[];
  folders: StoredFolder[];
  teams: StoredTeam[];
  templates: StoredMarketplaceTemplate[];
  feedback: StoredFeedback[];
  ownerMessages: StoredOwnerMessage[];
  reports?: StoredSafetyReport[];
  appeals?: StoredAppeal[];
  customChangelogs: StoredChangelogRelease[];
  creditLedger: StoredCreditTransaction[];
  redeemCodes: StoredRedeemCode[];
  redemptionAttempts: StoredRedemptionAttempt[];
  notifications: StoredUserNotification[];
  closeFriendRecommendations: StoredCloseFriendRecommendation[];
  closeFriendRequests: StoredCloseFriendRequest[];
  closeFriendFeed: StoredCloseFriendFeedItem[];
  retentionCleanupJobs: StoredRetentionCleanupJob[];
  apiKeys?: StoredApiKey[];
  processedBillingEvents?: string[];
  platformConfig: StoredPlatformConfig;
}
