import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { ChangelogRelease } from '../data/changelogs';
import type { UserRole } from '../types/roles';
import type { BottomNavItemId } from '../utils/bottomNav';
import {
  BackgroundLibraryItem,
  BrandKitConfig,
  CardAspectRatio,
  CardFontId,
  CardLayoutConfig,
  CardState,
  CardThemeId,
  CardVersionSnapshot,
  CardVisibility,
  CommunityTemplate,
  DEFAULT_BRAND_KIT,
  FeedbackCategory,
  FeedbackItem,
  FeedbackStatus,
  FolderRecord,
  OwnerMessage,
  normalizeCardTextLayers,
  normalizeCardShapes,
  resolveCardLayout,
  stripAttributionAt,
  CardBadgePreference,
  CreatorAffiliation,
  OfficialTeamFunction,
  TeamJoinRequest,
  TeamMemberRole,
  TeamWorkspace,
} from '../types/card';
import {
  CreditSummary,
  CreditTransaction,
  WorkspacePlanTier,
} from '../types/credits';

export interface LibraryBackground {
  id: string;
  title: string;
  altText: string;
  assetUrl: string;
  published: boolean;
  createdAt: number;
  updatedAt: number;
  assetKey?: string;
}

export interface SavedCardRecord extends CardState {
  id: string;
  ownerId: string;
  ownerUsername?: string;
  archived: boolean;
  visibility: CardVisibility;
  imageKey: string;
  imageUrl: string;
  versions?: CardVersionSnapshot[];
  likedBy?: string[];
  bookmarkedBy?: string[];
  remixCount?: number;
  exportCount?: number;
  viewCount?: number;
  lastExportedAtMs?: number;
  createdAtMs: number;
  updatedAtMs: number;
  expiresAtMs?: number | null;
  retentionDays?: number | null;
  lastRenewedAtMs?: number;
}

export interface ServerCard extends CardState {
  id: string;
  ownerId?: string;
  ownerUsername?: string;
  ownerIsPro?: boolean;
  ownerIsVerified?: boolean;
  ownerAffiliation?: CreatorAffiliation | null;
  ownerAffiliations?: CreatorAffiliation[];
  visibility: CardVisibility;
  likedBy?: string[];
  bookmarkedBy?: string[];
  remixCount?: number;
  exportCount?: number;
  viewCount?: number;
  lastExportedAtMs?: number;
}

export interface CreatorSocialLinks {
  website?: string;
  x?: string;
  linkedin?: string;
}

export interface CloseFriendUser {
  id: string;
  username: string;
  fullName: string;
  profilePhotoUrl: string;
  isPro?: boolean;
  isVerified?: boolean;
}

export interface CloseFriendRequestRecord {
  id: string;
  requesterId: string;
  recipientId: string;
  status: 'pending' | 'accepted' | 'declined' | 'removed';
  direction: 'incoming' | 'outgoing';
  createdAtMs: number;
  decidedAtMs?: number;
  otherUser: CloseFriendUser | null;
}

export interface CloseFriendRecommendationRecord {
  id: string;
  creatorId: string;
  candidateId: string;
  recommenderId: string;
  createdAtMs: number;
  otherUser: CloseFriendUser | null;
  recommendedBy: string;
}

export interface CloseFriendOverview {
  settings: {
    requestsEnabled: boolean;
    remixThreshold: number;
    requireRecommendation: boolean;
    showFriendsPublicly: boolean;
  };
  friends: CloseFriendUser[];
  requests: CloseFriendRequestRecord[];
  recommendations: CloseFriendRecommendationRecord[];
  feed: ServerCard[];
}

export interface CloseFriendStatus {
  requestsEnabled: boolean;
  remixThreshold: number;
  remixCount: number;
  retryAfterMs: number;
  requireRecommendation: boolean;
  recommendationAvailable: boolean;
  isCloseFriend: boolean;
  isOwnProfile?: boolean;
  canRecommend: boolean;
  requestStatus: 'pending' | 'accepted' | 'declined' | 'removed' | null;
  canRequest: boolean;
}

export type ReportTargetType = 'user' | 'card' | 'scratch_card';
export type ReportReason =
  | 'spam'
  | 'harassment'
  | 'impersonation'
  | 'inappropriate'
  | 'copyright'
  | 'other';

export interface CreatorProfileData {
  creator: {
    username: string;
    fullName: string;
    isPro: boolean;
    isVerified?: boolean;
    verifiedAtMs?: number;
    verifiedSinceLabel?: string;
    bio: string;
    profilePhotoUrl?: string;
    coverPhotoUrl?: string;
    coverPhotoPosition?: 'top' | 'center' | 'bottom';
    socialLinks?: CreatorSocialLinks;
    featuredCardIds: string[];
    closeFriendRequestsEnabled: boolean;
    closeFriendRemixThreshold: number;
    closeFriendRequireRecommendation: boolean;
    closeFriendsPublic: boolean;
    closeFriendsCount: number;
    closeFriends: CloseFriendUser[];
    affiliation?: CreatorAffiliation | null;
    affiliations?: CreatorAffiliation[];
    joinedAt: number;
    publicCount: number;
    publicScratchCount?: number;
    totalLikes: number;
    totalViews: number;
    totalRemixes: number;
    accountStatus?: 'active' | 'suspended' | 'banned';
  };
  cards: ServerCard[];
  scratchCards?: PublicScratchCardRecord[];
}

export interface UserWorkspaceRecord {
  ownerId: string;
  plan: WorkspacePlanTier;
  customWatermark: string;
  brandKit?: BrandKitConfig;
}

export interface ServerUser {
  id: string;
  username: string;
  fullName: string;
  email: string;
  bio?: string;
  profilePhotoUrl?: string;
  coverPhotoUrl?: string;
  coverPhotoPosition?: 'top' | 'center' | 'bottom';
  socialLinks?: CreatorSocialLinks;
  featuredCardIds?: string[];
  preferredCardBadge?: CardBadgePreference | null;
  affiliatedTeamId?: string | null;
  affiliatedTeamIds?: string[];
  affiliation?: CreatorAffiliation | null;
  affiliations?: CreatorAffiliation[];
  provider: 'local' | 'kontyra' | 'google';
  hasPassword?: boolean;
  themePreference?: 'light' | 'dark';
  bottomNavItems?: BottomNavItemId[];
  plan: WorkspacePlanTier;
  basePlan?: WorkspacePlanTier;
  proTrialExpiresAtMs?: number;
  downgradeGraceExpiresAtMs?: number | null;
  downgradedFromPlan?: 'pro' | 'business' | null;
  downgradeKeepCardIds?: string[];
  customWatermark: string;
  brandKit?: BrandKitConfig;
  storageLimit?: number;
  creditsBalance?: number;
  promoCreditsBalance?: number;
  redeemedCreditsBalance?: number;
  purchasedCreditsBalance?: number;
  totalCreditsReceived?: number;
  totalCreditsSpent?: number;
  role?: UserRole;
  isOwner?: boolean;
  isPrimaryOwner?: boolean;
  isAdmin?: boolean;
  isVerified?: boolean;
  verifiedAtMs?: number;
  verifiedSinceLabel?: string;
  accountStatus?: 'active' | 'suspended' | 'banned';
  moderationReason?: string;
  moderatedAtMs?: number;
  suspendedUntilMs?: number | null;
  autoSuspended?: boolean;
  createdAt?: number;
}

export interface SafetyReportRecord {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  targetUserId?: string;
  targetUsername?: string;
  targetLabel: string;
  reason: ReportReason;
  details: string;
  reporterUserId?: string;
  reporterUsername?: string;
  status: 'open' | 'reviewed' | 'resolved' | 'dismissed';
  createdAtMs: number;
  reviewedAtMs?: number;
  targetAccountStatus?: 'active' | 'suspended' | 'banned';
  targetActiveReportCount?: number;
}

export interface AppealRecord {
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

export interface AdminManagedUser {
  id: string;
  username: string;
  fullName: string;
  email: string;
  profilePhotoUrl?: string;
  plan: WorkspacePlanTier;
  basePlan?: WorkspacePlanTier;
  proTrialExpiresAtMs?: number;
  businessTrialExpiresAtMs?: number;
  role?: UserRole;
  isOwner: boolean;
  isPrimaryOwner?: boolean;
  isAdmin?: boolean;
  isVerified?: boolean;
  verifiedAtMs?: number;
  verifiedSinceLabel?: string;
  accountStatus: 'active' | 'suspended' | 'banned';
  moderationReason: string;
  moderatedAtMs?: number;
  suspendedUntilMs: number | null;
  autoSuspended: boolean;
  openReportCount: number;
  pendingAppealsCount: number;
  publicCardCount: number;
  hasPassword?: boolean;
  createdAt: number;
}

export interface StorageStatus {
  r2Configured: boolean;
  publicUrlConfigured: boolean;
  bucketName: string;
  folderPrefix: string;
}

function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

function sanitizeCardState(card: CardState): CardState {
  const validThemes: CardThemeId[] = [
    'midnight-dark',
    'warm-paper',
    'glass-gradient',
    'bold-monochrome',
    'ocean-dusk',
    'citrus-pop',
    'blueprint',
    'rose-clay',
    'festive-snowfall',
    'festive-pine',
    'festive-crimson',
    'festive-champagne',
    'pro-obsidian-brass',
    'pro-nordic-frost',
    'pro-emerald-atelier',
    'pro-copper-slate',
  ];
  const validFonts: CardFontId[] = [
    'sans',
    'serif',
    'mono',
    'book',
    'condensed',
    'fraunces',
    'cormorant',
    'bricolage',
    'ibm-mono',
  ];
  const validRatios: CardAspectRatio[] = ['1:1', '16:9', '4:5', '9:16', 'custom'];

  const trimmedQuote = card.quote.trim().slice(0, 260);
  const aspectRatio = validRatios.includes(card.aspectRatio) ? card.aspectRatio : '1:1';
  return {
    quote: trimmedQuote || 'Running a milestone beats jogging a few steps',
    author: stripAttributionAt(card.author).slice(0, 48),
    theme: validThemes.includes(card.theme) ? card.theme : 'midnight-dark',
    font: validFonts.includes(card.font) ? card.font : 'sans',
    customFontFamily:
      typeof card.customFontFamily === 'string'
        ? card.customFontFamily.trim().slice(0, 80)
        : '',
    aspectRatio,
    customDimensions: aspectRatio === 'custom' ? card.customDimensions : undefined,
    mode: card.mode || 'quote',
    modeMeta: card.modeMeta,
    imageMedia: card.imageMedia,
    folderId: card.folderId,
    teamId: card.teamId,
    remixedFrom: card.remixedFrom,
    textLayers: normalizeCardTextLayers(card.textLayers),
    shapes: normalizeCardShapes(card.shapes),
    showWatermark: true,
    visibility:
      card.visibility === 'public' ||
      card.visibility === 'close_friends' ||
      card.visibility === 'early_access'
        ? card.visibility
        : 'private',
    layout: resolveCardLayout(card.layout),
  };
}

// --- Firestore Helpers (Google / Firebase Auth users) ---

export async function ensureUserWorkspace(user: User): Promise<UserWorkspaceRecord> {
  const uid = sanitizeId(user.uid);
  let workspace: UserWorkspaceRecord = {
    ownerId: uid,
    plan: 'starter',
    customWatermark: '',
    brandKit: DEFAULT_BRAND_KIT,
  };

  try {
    const workspaceRef = doc(db, 'users', uid);
    const snap = await getDoc(workspaceRef);

    if (!snap.exists()) {
      await setDoc(workspaceRef, {
        ownerId: uid,
        plan: 'starter',
        customWatermark: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const data = snap.data();
      workspace = {
        ownerId: uid,
        plan:
          data.plan === 'business'
            ? 'business'
            : data.plan === 'pro'
              ? 'pro'
              : 'starter',
        customWatermark: typeof data.customWatermark === 'string' ? data.customWatermark : '',
        brandKit: DEFAULT_BRAND_KIT,
      };
    }
  } catch (error) {
    console.warn('Firestore workspace sync skipped:', error);
  }

  try {
    const privateRef = doc(db, 'users', uid, 'private', 'info');
    const privateSnap = await getDoc(privateRef);
    const safeEmail = (user.email || '').slice(0, 254);
    const safeName = (user.displayName || '').slice(0, 100);

    if (!privateSnap.exists()) {
      await setDoc(privateRef, {
        ownerId: uid,
        email: safeEmail,
        displayName: safeName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    console.warn('Firestore private profile sync skipped:', error);
  }

  return workspace;
}

export async function updateWorkspacePreferences(
  userId: string,
  patch: { plan?: WorkspacePlanTier; customWatermark?: string }
): Promise<void> {
  const uid = sanitizeId(userId);
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.plan === 'starter' || patch.plan === 'pro' || patch.plan === 'business') {
      payload.plan = patch.plan;
    }
    if (typeof patch.customWatermark === 'string') {
      payload.customWatermark = stripAttributionAt(patch.customWatermark).slice(0, 48);
    }
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateFirebasePrivateProfile(
  userId: string,
  displayName: string
): Promise<void> {
  const uid = sanitizeId(userId);
  const path = `users/${uid}/private/info`;
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'info'), {
      displayName: displayName.trim().slice(0, 100),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }
    const cleanObj: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (entry !== undefined) {
        cleanObj[key] = stripUndefinedDeep(entry);
      }
    }
    return cleanObj as T;
  }
  return value;
}

export async function saveCardToLibrary(
  userId: string,
  card: CardState,
  media?: { imageKey?: string; imageUrl?: string }
): Promise<string> {
  const uid = sanitizeId(userId);
  const clean = sanitizeCardState(card);
  const cardsCol = collection(db, 'users', uid, 'cards');
  const newCardRef = doc(cardsCol);
  const path = `users/${uid}/cards/${newCardRef.id}`;

  const imageKey = typeof media?.imageKey === 'string' ? media.imageKey.slice(0, 200) : '';
  const imageUrl = typeof media?.imageUrl === 'string' ? media.imageUrl.slice(0, 512) : '';

  const payload = stripUndefinedDeep({
    ownerId: uid,
    quote: clean.quote,
    author: clean.author,
    theme: clean.theme,
    font: clean.font,
    aspectRatio: clean.aspectRatio,
    showWatermark: clean.showWatermark,
    archived: false,
    visibility: clean.visibility || 'private',
    ...(clean.customFontFamily ? { customFontFamily: clean.customFontFamily } : {}),
    ...(clean.customDimensions ? { customDimensions: clean.customDimensions } : {}),
    mode: clean.mode || 'quote',
    ...(clean.modeMeta ? { modeMeta: clean.modeMeta } : {}),
    ...(clean.imageMedia ? { imageMedia: clean.imageMedia } : {}),
    ...(clean.layout ? { layout: clean.layout } : {}),
    ...(clean.textLayers && clean.textLayers.length > 0 ? { textLayers: clean.textLayers } : {}),
    ...(clean.shapes && clean.shapes.length > 0 ? { shapes: clean.shapes } : {}),
    imageKey,
    imageUrl,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(newCardRef, payload);
    return newCardRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function setFirestoreCardArchived(
  userId: string,
  cardId: string,
  archived: boolean
): Promise<void> {
  const uid = sanitizeId(userId);
  const cid = sanitizeId(cardId);
  const path = `users/${uid}/cards/${cid}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'cards', cid), {
      archived: Boolean(archived),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setFirestoreCardVisibility(
  userId: string,
  cardId: string,
  visibility: CardVisibility
): Promise<void> {
  const uid = sanitizeId(userId);
  const cid = sanitizeId(cardId);
  const path = `users/${uid}/cards/${cid}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'cards', cid), {
      visibility,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function attachFirestoreCardImage(
  userId: string,
  cardId: string,
  imageKey: string,
  imageUrl: string
): Promise<void> {
  const uid = sanitizeId(userId);
  const cid = sanitizeId(cardId);
  const path = `users/${uid}/cards/${cid}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'cards', cid), {
      imageKey: imageKey.slice(0, 200),
      imageUrl: imageUrl.slice(0, 512),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSavedCard(
  userId: string,
  cardId: string
): Promise<void> {
  const uid = sanitizeId(userId);
  const cid = sanitizeId(cardId);
  const path = `users/${uid}/cards/${cid}`;

  try {
    await deleteDoc(doc(db, 'users', uid, 'cards', cid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeSavedCards(
  userId: string,
  onCards: (cards: SavedCardRecord[]) => void,
  onError: (error: Error) => void
): () => void {
  const uid = sanitizeId(userId);
  const path = `users/${uid}/cards`;
  const q = query(
    collection(db, 'users', uid, 'cards'),
    where('ownerId', '==', uid),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SavedCardRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const createdAt = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();
        const updatedAt = data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : Date.now();
        return {
          id: d.id,
          ownerId: typeof data.ownerId === 'string' ? data.ownerId : uid,
          quote: typeof data.quote === 'string' ? data.quote : '',
          author: typeof data.author === 'string' ? data.author : '',
          theme: data.theme as CardThemeId,
          font: data.font as CardFontId,
          customFontFamily:
            typeof data.customFontFamily === 'string' ? data.customFontFamily : undefined,
          aspectRatio: data.aspectRatio as CardAspectRatio,
          customDimensions:
            data.customDimensions && typeof data.customDimensions === 'object'
              ? (data.customDimensions as SavedCardRecord['customDimensions'])
              : undefined,
          mode:
            data.mode === 'greeting' || data.mode === 'announcement' || data.mode === 'qotd'
              ? data.mode
              : 'quote',
          modeMeta:
            data.modeMeta && typeof data.modeMeta === 'object'
              ? (data.modeMeta as SavedCardRecord['modeMeta'])
              : undefined,
          imageMedia:
            data.imageMedia && typeof data.imageMedia === 'object'
              ? (data.imageMedia as SavedCardRecord['imageMedia'])
              : undefined,
          showWatermark: true,
          archived: Boolean(data.archived),
          visibility:
            data.visibility === 'public' ||
            data.visibility === 'close_friends' ||
            data.visibility === 'early_access'
              ? data.visibility
              : 'private',
          imageKey: typeof data.imageKey === 'string' ? data.imageKey : '',
          imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : '',
          layout:
            data.layout && typeof data.layout === 'object'
              ? resolveCardLayout(data.layout as Partial<CardLayoutConfig>)
              : undefined,
          textLayers: normalizeCardTextLayers(data.textLayers),
          shapes: normalizeCardShapes(data.shapes),
          exportCount: typeof data.exportCount === 'number' ? data.exportCount : 0,
          viewCount: typeof data.viewCount === 'number' ? data.viewCount : 0,
          lastExportedAtMs:
            typeof data.lastExportedAtMs === 'number' ? data.lastExportedAtMs : 0,
          createdAtMs: createdAt,
          updatedAtMs: updatedAt,
        };
      });

      items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onCards(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

// --- Server Auth, Kontyra SSO, Account, Cards & R2 Media Helpers ---

async function parseApiResponse<T>(res: Response): Promise<T> {
  const raw = await res.text();
  let json: (T & { error?: string }) | null = null;
  if (raw.trim()) {
    try {
      json = JSON.parse(raw) as T & { error?: string };
    } catch {
      json = null;
    }
  }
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

export async function apiGetKontyraAuthUrl(acceptedLegalDocuments = false): Promise<string> {
  const params = new URLSearchParams({
    legalAccepted: acceptedLegalDocuments ? 'true' : 'false',
  });
  const res = await fetch(`/api/auth/kontyra/url?${params.toString()}`, {
    credentials: 'include',
  });
  const data = await parseApiResponse<{ url: string }>(res);
  return data.url;
}

export async function apiGetKontyraStatus(): Promise<{
  connected: boolean;
  token?: string;
  user?: ServerUser;
}> {
  const res = await fetch('/api/auth/kontyra/status', { credentials: 'include' });
  return parseApiResponse<{ connected: boolean; token?: string; user?: ServerUser }>(res);
}

export async function apiGetServerSession(token: string): Promise<ServerUser> {
  const res = await fetch('/api/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseApiResponse<{ user: ServerUser }>(res);
  return data.user;
}

export async function apiKontyraLogout(): Promise<void> {
  await fetch('/api/auth/kontyra/logout', {
    method: 'POST',
    credentials: 'include',
  });
}

export async function apiSignUp(payload: {
  username: string;
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  acceptedLegalDocuments: boolean;
}): Promise<{ token: string; user: ServerUser }> {
  const res = await fetch('/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseApiResponse<{ token: string; user: ServerUser }>(res);
}

export async function apiSignIn(payload: {
  mode: 'username' | 'email';
  identifier: string;
  password: string;
}): Promise<{ token: string; user: ServerUser }> {
  const res = await fetch('/api/auth/signin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseApiResponse<{ token: string; user: ServerUser }>(res);
}

export async function apiSyncOAuthProfile(payload: {
  idToken: string;
  fullName: string;
  username?: string;
  acceptedLegalDocuments?: boolean;
  }): Promise<{ needsUsername: boolean; token?: string; user?: ServerUser }> {

  const res = await fetch('/api/auth/oauth-profile', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${payload.idToken}`,
    },
    body: JSON.stringify({
  fullName: payload.fullName,
  username: payload.username,
  acceptedLegalDocuments: payload.acceptedLegalDocuments === true,

    }),
  });
  return parseApiResponse<{ needsUsername: boolean; token?: string; user?: ServerUser }>(res);
}

export interface UsernameCheckResult {
  valid: boolean;
  available: boolean;
  normalized: string;
  message: string;
}

export async function apiCheckUsername(
  username: string,
  token?: string | null
): Promise<UsernameCheckResult> {
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(
    `/api/auth/check-username?username=${encodeURIComponent(username)}`,
    { headers }
  );
  return parseApiResponse<UsernameCheckResult>(res);
}

export async function apiUpdateAccount(
  token: string,
  patch: {
    username?: string;
    fullName?: string;
    bio?: string;
    profilePhotoUrl?: string;
    coverPhotoUrl?: string;
    coverPhotoPosition?: 'top' | 'center' | 'bottom';
    socialLinks?: CreatorSocialLinks;
    featuredCardIds?: string[];
    preferredCardBadge?: CardBadgePreference | null;
    affiliatedTeamId?: string | null;
    affiliatedTeamIds?: string[];
    plan?: WorkspacePlanTier;
    themePreference?: 'light' | 'dark';
    bottomNavItems?: BottomNavItemId[];
    customWatermark?: string;
    brandKit?: BrandKitConfig;
  }
): Promise<ServerUser> {
  const res = await fetch('/api/account', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(patch),
  });
  const data = await parseApiResponse<{ user: ServerUser }>(res);
  return data.user;
}

export async function apiChangePassword(
  token: string,
  payload: {
    currentPassword?: string;
    newPassword: string;
    confirmPassword: string;
  }
): Promise<ServerUser> {
  const res = await fetch('/api/account/password', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await parseApiResponse<{ ok: boolean; user: ServerUser }>(res);
  return data.user;
}

export async function apiValidateRecoveryLink(recoveryToken: string): Promise<{
  valid: boolean;
  username: string;
  fullName: string;
  expiresAtMs: number;
}> {
  const res = await fetch(
    `/api/auth/recovery-link/validate?token=${encodeURIComponent(recoveryToken)}`
  );
  return parseApiResponse(res);
}

export async function apiOwnerCreateRecoveryLink(
  token: string,
  userId: string
): Promise<{
  ok: boolean;
  username: string;
  fullName: string;
  resetUrl: string;
  expiresAtMs: number;
}> {
  const res = await fetch(
    `/api/owner/users/${encodeURIComponent(userId)}/recovery-link`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  return parseApiResponse(res);
}

export async function apiCompleteRecoveryLink(payload: {
  token: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{ ok: boolean; token: string; user: ServerUser }> {
  const res = await fetch('/api/auth/recovery-link/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseApiResponse(res);
}

export async function apiGetCards(
  token: string,
  teamId?: string | null
): Promise<SavedCardRecord[]> {
  const suffix = teamId ? `?teamId=${encodeURIComponent(teamId)}` : '';
  const res = await fetch(`/api/cards${suffix}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseApiResponse<{ cards: SavedCardRecord[] }>(res);
  return data.cards;
}

export async function apiSaveCardWithCredits(
  token: string,
  card: CardState,
  media?: { imageKey?: string; imageUrl?: string; idempotencyKey?: string }
): Promise<{
  card: SavedCardRecord;
  creditSummary?: CreditSummary;
  transaction?: CreditTransaction;
  deduplicated?: boolean;
}> {
  const clean = sanitizeCardState(card);
  const res = await fetch('/api/cards', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      ...clean,
      archived: false,
      imageKey: media?.imageKey || '',
      imageUrl: media?.imageUrl || '',
      idempotencyKey: media?.idempotencyKey,
    }),
  });
  return parseApiResponse<{
    card: SavedCardRecord;
    creditSummary?: CreditSummary;
    transaction?: CreditTransaction;
    deduplicated?: boolean;
  }>(res);
}

export async function apiSaveCard(
  token: string,
  card: CardState,
  media?: { imageKey?: string; imageUrl?: string; idempotencyKey?: string }
): Promise<SavedCardRecord> {
  const data = await apiSaveCardWithCredits(token, card, media);
  return data.card;
}

export async function apiUpdateCard(
  token: string,
  cardId: string,
  card: CardState,
  media?: { imageKey?: string; imageUrl?: string }
): Promise<SavedCardRecord> {
  const clean = sanitizeCardState(card);
  const res = await fetch(`/api/cards/${encodeURIComponent(cardId)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      ...clean,
      ...(media ? { imageKey: media.imageKey, imageUrl: media.imageUrl } : {}),
    }),
  });
  const data = await parseApiResponse<{ card: SavedCardRecord }>(res);
  return data.card;
}

export async function apiPatchCard(
  token: string,
  cardId: string,
  patch: {
    archived?: boolean;
    visibility?: CardVisibility;
    folderId?: string | null;
    imageKey?: string;
    imageUrl?: string;
  }
): Promise<SavedCardRecord> {
  const res = await fetch(`/api/cards/${encodeURIComponent(cardId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(patch),
  });
  const data = await parseApiResponse<{ card: SavedCardRecord }>(res);
  return data.card;
}

export async function apiDuplicateCardWithCredits(
  token: string,
  cardId: string,
  idempotencyKey?: string
): Promise<{
  card: SavedCardRecord;
  creditSummary?: CreditSummary;
  transaction?: CreditTransaction;
  deduplicated?: boolean;
}> {
  const res = await fetch(`/api/cards/${encodeURIComponent(cardId)}/duplicate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(idempotencyKey ? { idempotencyKey } : {}),
  });
  return parseApiResponse<{
    card: SavedCardRecord;
    creditSummary?: CreditSummary;
    transaction?: CreditTransaction;
    deduplicated?: boolean;
  }>(res);
}

export async function apiDuplicateCard(
  token: string,
  cardId: string,
  idempotencyKey?: string
): Promise<SavedCardRecord> {
  const data = await apiDuplicateCardWithCredits(token, cardId, idempotencyKey);
  return data.card;
}

export async function apiRenewCardRetention(
  token: string,
  cardId: string,
  idempotencyKey?: string
): Promise<{
  card: SavedCardRecord;
  creditSummary?: CreditSummary;
  transaction?: CreditTransaction;
  deduplicated?: boolean;
}> {
  const res = await fetch(`/api/cards/${encodeURIComponent(cardId)}/renew`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(idempotencyKey ? { idempotencyKey } : {}),
  });
  return parseApiResponse<{
    card: SavedCardRecord;
    creditSummary?: CreditSummary;
    transaction?: CreditTransaction;
    deduplicated?: boolean;
  }>(res);
}

export async function apiRestoreCardVersion(
  token: string,
  cardId: string,
  versionId: string
): Promise<SavedCardRecord> {
  const res = await fetch(`/api/cards/${encodeURIComponent(cardId)}/restore-version`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ versionId }),
  });
  const data = await parseApiResponse<{ card: SavedCardRecord }>(res);
  return data.card;
}

export async function apiDeleteCard(token: string, cardId: string): Promise<void> {
  const res = await fetch(`/api/cards/${encodeURIComponent(cardId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  await parseApiResponse<{ deleted: boolean }>(res);
}

export async function apiFetchExploreFeed(): Promise<{
  cards: ServerCard[];
  scratchCards: PublicScratchCardRecord[];
}> {
  const res = await fetch('/api/explore');
  const data = await parseApiResponse<{
    cards: ServerCard[];
    scratchCards?: PublicScratchCardRecord[];
  }>(res);
  return {
    cards: data.cards || [],
    scratchCards: data.scratchCards || [],
  };
}

export async function apiFetchExploreCards(): Promise<ServerCard[]> {
  const feed = await apiFetchExploreFeed();
  return feed.cards;
}

export async function apiToggleCardLike(
  token: string,
  cardId: string
): Promise<string[]> {
  const res = await fetch(`/api/cards/${encodeURIComponent(cardId)}/like`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseApiResponse<{ likedBy: string[] }>(res);
  return data.likedBy;
}

export async function apiToggleCardBookmark(
  token: string,
  cardId: string
): Promise<string[]> {
  const res = await fetch(`/api/cards/${encodeURIComponent(cardId)}/bookmark`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseApiResponse<{ bookmarkedBy: string[] }>(res);
  return data.bookmarkedBy;
}

export async function apiTrackRemix(cardId: string): Promise<void> {
  await fetch(`/api/cards/${encodeURIComponent(cardId)}/remix`, {
    method: 'POST',
  }).catch(() => {});
}

export async function apiTrackCardEvent(
  cardId: string,
  type: 'view' | 'export',
  token?: string | null
): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  await fetch(`/api/cards/${encodeURIComponent(cardId)}/track`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ type }),
  }).catch(() => {});
}

// --- Folders ---
export async function apiGetFolders(
  token: string,
  teamId?: string | null
): Promise<FolderRecord[]> {
  const suffix = teamId ? `?teamId=${encodeURIComponent(teamId)}` : '';
  const res = await fetch(`/api/folders${suffix}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseApiResponse<{ folders: FolderRecord[] }>(res);
  return data.folders || [];
}

export async function apiCreateFolder(
  token: string,
  name: string,
  teamId?: string | null
): Promise<FolderRecord> {
  const res = await fetch('/api/folders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ name, teamId: teamId || undefined }),
  });
  const data = await parseApiResponse<{ folder: FolderRecord }>(res);
  return data.folder;
}

export async function apiDeleteFolder(token: string, folderId: string): Promise<void> {
  const res = await fetch(`/api/folders/${encodeURIComponent(folderId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  await parseApiResponse<{ deleted: boolean }>(res);
}

// --- Team Workspaces ---
export async function apiGetTeams(token: string): Promise<TeamWorkspace[]> {
  const res = await fetch('/api/teams', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseApiResponse<{ teams: TeamWorkspace[] }>(res);
  return data.teams || [];
}

export async function apiCheckTeamAvailability(params: {
  name?: string;
  slug?: string;
  excludeTeamId?: string;
}): Promise<{
  nameValid: boolean;
  nameAvailable: boolean;
  slugValid: boolean;
  slugAvailable: boolean;
  normalizedSlug: string;
  available: boolean;
  error?: string;
}> {
  const qs = new URLSearchParams();
  if (params.name) qs.set('name', params.name);
  if (params.slug) qs.set('slug', params.slug);
  if (params.excludeTeamId) qs.set('excludeTeamId', params.excludeTeamId);
  const res = await fetch(`/api/teams/check-availability?${qs.toString()}`);
  return parseApiResponse(res);
}

export async function apiCreateTeam(
  token: string,
  name: string,
  options?: {
    slug?: string;
    bio?: string;
    isPublic?: boolean;
    showMembersPublicly?: boolean;
    allowJoinRequests?: boolean;
  }
): Promise<TeamWorkspace> {
  const res = await fetch('/api/teams', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ name, ...options }),
  });
  const data = await parseApiResponse<{ team: TeamWorkspace }>(res);
  return data.team;
}

export interface TeamProfileUpdatePayload {
  name?: string;
  slug?: string;
  bio?: string;
  avatarUrl?: string;
  coverPhotoUrl?: string;
  coverPhotoPosition?: 'top' | 'center' | 'bottom';
  socialLinks?: CreatorSocialLinks;
  isPublic?: boolean;
  showMembersPublicly?: boolean;
  allowJoinRequests?: boolean;
}

export async function apiUpdateTeam(
  token: string,
  teamId: string,
  payload: TeamProfileUpdatePayload
): Promise<TeamWorkspace> {
  const res = await fetch(`/api/teams/${encodeURIComponent(teamId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await parseApiResponse<{ team: TeamWorkspace }>(res);
  return data.team;
}

export async function apiDeleteTeam(
  token: string,
  teamId: string,
  cardAction: 'move' | 'delete'
): Promise<{
  deleted: boolean;
  teamId: string;
  cardAction: 'move' | 'delete';
  affectedCards: number;
  affectedFolders: number;
}> {
  const res = await fetch(`/api/teams/${encodeURIComponent(teamId)}`, {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ cardAction }),
  });
  return parseApiResponse(res);
}

export async function apiInviteTeamMember(
  token: string,
  teamId: string,
  identifier: string,
  role: TeamMemberRole = 'editor'
): Promise<TeamWorkspace> {
  const res = await fetch(`/api/teams/${encodeURIComponent(teamId)}/members`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ identifier, role }),
  });
  const data = await parseApiResponse<{ team: TeamWorkspace }>(res);
  return data.team;
}

export async function apiUpdateTeamMemberRole(
  token: string,
  teamId: string,
  memberId: string,
  role: 'editor' | 'viewer'
): Promise<TeamWorkspace> {
  const res = await fetch(
    `/api/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(memberId)}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ role }),
    }
  );
  const data = await parseApiResponse<{ team: TeamWorkspace }>(res);
  return data.team;
}

export async function apiRemoveTeamMember(
  token: string,
  teamId: string,
  memberId: string
): Promise<TeamWorkspace> {
  const res = await fetch(
    `/api/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(memberId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  const data = await parseApiResponse<{ team: TeamWorkspace }>(res);
  return data.team;
}

export async function apiUpdateTeamBrandKit(
  token: string,
  teamId: string,
  brandKit: BrandKitConfig
): Promise<TeamWorkspace> {
  const res = await fetch(`/api/teams/${encodeURIComponent(teamId)}/brand-kit`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ brandKit }),
  });
  const data = await parseApiResponse<{ team: TeamWorkspace }>(res);
  return data.team;
}

export async function apiSaveTeamBrandKitPreset(
  token: string,
  teamId: string,
  name: string,
  kit: BrandKitConfig
): Promise<TeamWorkspace> {
  const res = await fetch(`/api/teams/${encodeURIComponent(teamId)}/brand-kit/presets`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ name, kit }),
  });
  const data = await parseApiResponse<{ team: TeamWorkspace }>(res);
  return data.team;
}

export async function apiDeleteTeamBrandKitPreset(
  token: string,
  teamId: string,
  presetId: string
): Promise<TeamWorkspace> {
  const res = await fetch(
    `/api/teams/${encodeURIComponent(teamId)}/brand-kit/presets/${encodeURIComponent(presetId)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );
  const data = await parseApiResponse<{ team: TeamWorkspace }>(res);
  return data.team;
}

export interface PublicTeamProfileData {
  team: {
    id: string;
    name: string;
    slug: string;
    bio: string;
    avatarUrl?: string;
    coverPhotoUrl?: string;
    coverPhotoPosition?: 'top' | 'center' | 'bottom';
    socialLinks?: CreatorSocialLinks;
    isVerified: boolean;
    isOfficial?: boolean;
    officialBadge?: 'gold' | 'silver';
    officialFunction?: OfficialTeamFunction;
    ownedByLogtocard?: boolean;
    verifiedAtMs?: number;
    verifiedSinceLabel?: string;
    foundedLabel?: string;
    ownerPlan: WorkspacePlanTier;
    ownerUsername: string;
    memberCount: number;
    showMembersPublicly: boolean;
    allowJoinRequests: boolean;
    publicCount: number;
    totalLikes: number;
    totalViews: number;
    createdAtMs: number;
    brandAccentColor?: string;
  };
  members: Array<{
    username: string;
    fullName: string;
    profilePhotoUrl?: string;
    role: TeamMemberRole;
    isVerified?: boolean;
    isPro?: boolean;
  }>;
  cards: ServerCard[];
}

export interface PublicTeamDirectoryItem {
  id: string;
  name: string;
  slug: string;
  bio: string;
  avatarUrl?: string;
  coverPhotoUrl?: string;
  coverPhotoPosition?: 'top' | 'center' | 'bottom';
  isVerified: boolean;
  isOfficial?: boolean;
  officialBadge?: 'gold' | 'silver';
  officialFunction?: OfficialTeamFunction;
  ownedByLogtocard?: boolean;
  verifiedSinceLabel?: string;
  ownerUsername: string;
  memberCount: number;
  publicCount: number;
  allowJoinRequests: boolean;
  createdAtMs: number;
  viewerIsMember?: boolean;
  viewerRequestStatus?: 'pending' | null;
}

export async function apiListPublicTeams(params?: {
  q?: string;
  filter?: 'all' | 'official' | 'verified' | 'open';
  token?: string | null;
}): Promise<{ teams: PublicTeamDirectoryItem[]; total: number }> {
  const qs = new URLSearchParams();
  if (params?.q && params.q.trim()) qs.set('q', params.q.trim());
  if (params?.filter && params.filter !== 'all') qs.set('filter', params.filter);
  const headers: Record<string, string> = {};
  if (params?.token) headers.Authorization = `Bearer ${params.token}`;
  const query = qs.toString();
  const res = await fetch(`/api/public-teams${query ? `?${query}` : ''}`, { headers });
  return parseApiResponse<{ teams: PublicTeamDirectoryItem[]; total: number }>(res);
}

export async function apiGetPublicTeam(slug: string): Promise<PublicTeamProfileData> {
  const res = await fetch(`/api/public-teams/${encodeURIComponent(slug)}`);
  return parseApiResponse<PublicTeamProfileData>(res);
}

export interface OfficialIdentityData {
  account: { username: string; fullName: string } | null;
  team: {
    name: string;
    slug: string;
    badge: 'gold' | 'silver';
    officialFunction?: OfficialTeamFunction;
  } | null;
  teams?: Array<{
    name: string;
    slug: string;
    badge: 'gold' | 'silver';
    officialFunction?: OfficialTeamFunction;
    ownerUsername?: string;
  }>;
}

export async function apiGetOfficialIdentity(): Promise<OfficialIdentityData> {
  const res = await fetch('/api/official-identity');
  return parseApiResponse<OfficialIdentityData>(res);
}

export interface PublicTeamJoinStatus {
  isMember: boolean;
  role: TeamMemberRole | null;
  requestStatus: 'pending' | 'approved' | null;
  allowJoinRequests: boolean;
}

export async function apiGetPublicTeamJoinStatus(
  token: string,
  slug: string
): Promise<PublicTeamJoinStatus> {
  const res = await fetch(`/api/public-teams/${encodeURIComponent(slug)}/join-status`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseApiResponse<PublicTeamJoinStatus>(res);
}

export async function apiRequestJoinTeam(
  token: string,
  slug: string,
  message?: string
): Promise<{ request: TeamJoinRequest }> {
  const res = await fetch(`/api/public-teams/${encodeURIComponent(slug)}/join-requests`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ message }),
  });
  return parseApiResponse(res);
}

export async function apiGetTeamJoinRequests(
  token: string,
  teamId: string
): Promise<TeamJoinRequest[]> {
  const res = await fetch(`/api/teams/${encodeURIComponent(teamId)}/join-requests`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseApiResponse<{ requests: TeamJoinRequest[] }>(res);
  return data.requests || [];
}

export async function apiReviewTeamJoinRequest(
  token: string,
  teamId: string,
  requestId: string,
  action: 'approve' | 'decline',
  role: 'editor' | 'viewer' = 'editor'
): Promise<{ team: TeamWorkspace; request: TeamJoinRequest }> {
  const res = await fetch(
    `/api/teams/${encodeURIComponent(teamId)}/join-requests/${encodeURIComponent(requestId)}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action, role }),
    }
  );
  return parseApiResponse(res);
}

export interface AdminManagedTeam {
  id: string;
  name: string;
  slug: string;
  ownerId: string;
  ownerUsername: string;
  ownerPlan: WorkspacePlanTier;
  memberCount: number;
  memberLimit: number;
  baseMemberLimit?: number;
  extraSeats?: number;
  officialSeatLimit?: number;
  cardCount: number;
  publicCardCount: number;
  isPublic: boolean;
  isOfficial?: boolean;
  officialBadge?: 'gold' | 'silver';
  officialFunction?: OfficialTeamFunction;
  isAutoOfficial?: boolean;
  ownedByLogtocard?: boolean;
  isVerified: boolean;
  rawIsVerified: boolean;
  verifiedSinceLabel?: string;
  foundedLabel?: string;
  createdAtMs: number;
}

// --- Public Creator Profiles ---
export async function apiGetCreatorProfile(username: string): Promise<CreatorProfileData> {
  const res = await fetch(`/api/creators/${encodeURIComponent(username)}`);
  return parseApiResponse<CreatorProfileData>(res);
}

export async function apiGetCloseFriendOverview(
  token: string
): Promise<CloseFriendOverview> {
  const res = await fetch('/api/close-friends', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseApiResponse<CloseFriendOverview>(res);
}

export async function apiUpdateCloseFriendSettings(
  token: string,
  patch: {
    requestsEnabled?: boolean;
    remixThreshold?: number;
    requireRecommendation?: boolean;
    showFriendsPublicly?: boolean;
  }
): Promise<{
  requestsEnabled: boolean;
  remixThreshold: number;
  requireRecommendation: boolean;
  showFriendsPublicly: boolean;
}> {
  const res = await fetch('/api/close-friends/settings', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(patch),
  });
  const data = await parseApiResponse<{
    settings: {
      requestsEnabled: boolean;
      remixThreshold: number;
      requireRecommendation: boolean;
      showFriendsPublicly: boolean;
    };
  }>(res);
  return data.settings;
}

export async function apiAddCloseFriend(
  token: string,
  username: string
): Promise<{ friend: CloseFriendUser }> {
  const res = await fetch('/api/close-friends/add', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ username }),
  });
  return parseApiResponse<{ friend: CloseFriendUser }>(res);
}

export async function apiSubmitReport(
  input: {
    targetType: ReportTargetType;
    targetId: string;
    reason: ReportReason;
    details: string;
  },
  token?: string | null
): Promise<{ id: string; autoSuspended?: boolean; reportCount?: number }> {
  const res = await fetch('/api/reports', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(input),
  });
  return parseApiResponse<{ id: string; autoSuspended?: boolean; reportCount?: number }>(res);
}

export async function apiGetMyAppeals(token: string): Promise<AppealRecord[]> {
  const res = await fetch('/api/appeals/me', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseApiResponse<{ appeals: AppealRecord[] }>(res);
  return data.appeals;
}

export async function apiSubmitAppeal(
  token: string,
  message: string
): Promise<AppealRecord> {
  const res = await fetch('/api/appeals', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ message }),
  });
  const data = await parseApiResponse<{ appeal: AppealRecord }>(res);
  return data.appeal;
}

export async function apiOwnerGetReports(
  token: string
): Promise<{ reports: SafetyReportRecord[]; autoSuspendThreshold: number }> {
  const res = await fetch('/api/owner/reports', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseApiResponse<{ reports: SafetyReportRecord[]; autoSuspendThreshold: number }>(res);
}

export async function apiOwnerUpdateReportStatus(
  token: string,
  reportId: string,
  status: SafetyReportRecord['status']
): Promise<SafetyReportRecord> {
  const res = await fetch(`/api/owner/reports/${encodeURIComponent(reportId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ status }),
  });
  const data = await parseApiResponse<{ report: SafetyReportRecord }>(res);
  return data.report;
}

export async function apiOwnerDeleteReport(
  token: string,
  reportId: string
): Promise<{ ok: boolean; removedId: string }> {
  const res = await fetch(`/api/owner/reports/${encodeURIComponent(reportId)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return parseApiResponse<{ ok: boolean; removedId: string }>(res);
}

export async function apiOwnerBulkDeleteReports(
  token: string,
  reportIds: string[]
): Promise<{ ok: boolean; removedCount: number }> {
  const res = await fetch('/api/owner/reports/bulk-delete', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ reportIds }),
  });
  return parseApiResponse<{ ok: boolean; removedCount: number }>(res);
}

export async function apiOwnerAdjustUserReports(
  token: string,
  userId: string,
  payload: {
    action: 'add' | 'remove' | 'clear';
    count?: number;
    reason?: string;
    details?: string;
  }
): Promise<{
  userId: string;
  username: string;
  openReportCount: number;
  addedCount: number;
  removedCount: number;
  autoSuspended: boolean;
}> {
  const res = await fetch(
    `/api/owner/users/${encodeURIComponent(userId)}/reports/adjust`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    }
  );
  return parseApiResponse<{
    userId: string;
    username: string;
    openReportCount: number;
    addedCount: number;
    removedCount: number;
    autoSuspended: boolean;
  }>(res);
}

export async function apiOwnerGetUsers(
  token: string,
  query?: string
): Promise<{ users: AdminManagedUser[]; autoSuspendThreshold: number }> {
  const suffix = query?.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
  const res = await fetch(`/api/owner/users${suffix}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseApiResponse<{ users: AdminManagedUser[]; autoSuspendThreshold: number }>(res);
}

export async function apiOwnerModerateUser(
  token: string,
  userId: string,
  payload: {
    action: 'suspend' | 'ban' | 'reinstate';
    reason?: string;
    durationDays?: number | null;
    resetReports?: boolean;
  }
): Promise<{ user: Partial<AdminManagedUser> & { id: string; accountStatus: 'active' | 'suspended' | 'banned' } }> {
  const res = await fetch(
    `/api/owner/users/${encodeURIComponent(userId)}/moderation`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    }
  );
  return parseApiResponse(res);
}

export async function apiOwnerSetUserRole(
  token: string,
  userIdentifier: string,
  roleOrIsAdmin: boolean | UserRole
): Promise<{
  user: {
    id: string;
    username: string;
    fullName: string;
    email: string;
    role: UserRole;
    isOwner: boolean;
    isPrimaryOwner: boolean;
    isAdmin: boolean;
    accountStatus: 'active' | 'suspended' | 'banned';
  };
}> {
  const payload =
    typeof roleOrIsAdmin === 'boolean'
      ? { isAdmin: roleOrIsAdmin, role: roleOrIsAdmin ? 'admin' : 'user' }
      : { role: roleOrIsAdmin, isAdmin: roleOrIsAdmin === 'admin' };
  const res = await fetch(
    `/api/owner/users/${encodeURIComponent(userIdentifier.trim())}/role`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    }
  );
  return parseApiResponse(res);
}

export async function apiOwnerSetUserPlan(
  token: string,
  userIdentifier: string,
  plan: WorkspacePlanTier
): Promise<{
  user: {
    id: string;
    username: string;
    fullName: string;
    email: string;
    plan: WorkspacePlanTier;
    basePlan: WorkspacePlanTier;
    isOwner: boolean;
    isPrimaryOwner: boolean;
    isAdmin: boolean;
    accountStatus: 'active' | 'suspended' | 'banned';
  };
}> {
  const res = await fetch(
    `/api/owner/users/${encodeURIComponent(userIdentifier.trim())}/plan`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ plan }),
    }
  );
  return parseApiResponse(res);
}

export async function apiOwnerSetUserVerification(
  token: string,
  userIdentifier: string,
  payload: boolean | { isVerified?: boolean; verifiedSinceLabel?: string }
): Promise<{
  user: {
    id: string;
    username: string;
    fullName: string;
    email: string;
    isVerified: boolean;
    verifiedSinceLabel?: string;
    accountStatus: 'active' | 'suspended' | 'banned';
  };
}> {
  const body = typeof payload === 'boolean' ? { isVerified: payload } : payload;
  const res = await fetch(
    `/api/owner/users/${encodeURIComponent(userIdentifier.trim())}/verification`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    }
  );
  return parseApiResponse(res);
}

export interface OfficialAffiliationTeamOption {
  id: string;
  name: string;
  slug: string;
  logoUrl: string;
  isOfficial: boolean;
  isVerified: boolean;
  officialBadge: 'gold' | 'silver';
  ownedByLogtocard: boolean;
}

export interface OfficialAccountProfile {
  id: string;
  username: string;
  fullName: string;
  email: string;
  bio: string;
  customWatermark: string;
  profilePhotoUrl: string;
  coverPhotoUrl: string;
  coverPhotoPosition: 'top' | 'center' | 'bottom';
  socialLinks: CreatorSocialLinks;
  isVerified: boolean;
  verifiedSinceLabel: string;
  preferredCardBadge: 'official' | 'verified' | 'pro' | 'none' | null;
  affiliatedTeamIds: string[];
  affiliations: Array<{
    teamId: string;
    teamName: string;
    teamSlug: string;
    teamLogoUrl: string;
    isOfficial: boolean;
    officialBadge?: 'gold' | 'silver';
    isVerified: boolean;
  }>;
}

export async function apiOwnerGetOfficialAccount(
  token: string
): Promise<{
  account: OfficialAccountProfile;
  availableTeams: OfficialAffiliationTeamOption[];
}> {
  const res = await fetch('/api/owner/official-account', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseApiResponse(res);
}

export async function apiOwnerUpdateOfficialAccount(
  token: string,
  payload: {
    fullName?: string;
    bio?: string;
    customWatermark?: string;
    profilePhotoUrl?: string;
    coverPhotoUrl?: string;
    coverPhotoPosition?: 'top' | 'center' | 'bottom';
    socialLinks?: CreatorSocialLinks;
    verifiedSinceLabel?: string;
    preferredCardBadge?: 'official' | 'verified' | 'pro' | 'none' | 'auto' | null;
    affiliatedTeamIds?: string[];
  }
): Promise<{
  account: OfficialAccountProfile;
  availableTeams: OfficialAffiliationTeamOption[];
}> {
  const res = await fetch('/api/owner/official-account', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return parseApiResponse(res);
}

export async function apiOwnerGetTeams(token: string): Promise<AdminManagedTeam[]> {
  const res = await fetch('/api/owner/teams', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseApiResponse<{ teams: AdminManagedTeam[] }>(res);
  return data.teams || [];
}

export async function apiOwnerSetTeamVerification(
  token: string,
  teamId: string,
  payload: {
    isVerified?: boolean;
    verifiedSinceLabel?: string;
    foundedLabel?: string;
    isOfficial?: boolean;
    officialBadge?: 'gold' | 'silver';
    officialFunction?: OfficialTeamFunction | null;
    assignToLogtocard?: boolean;
  }
): Promise<{
  team: {
    id: string;
    name: string;
    slug: string;
    ownerId?: string;
    ownerUsername?: string;
    ownerPlan: WorkspacePlanTier;
    isOfficial: boolean;
    officialBadge: 'gold' | 'silver';
    officialFunction?: OfficialTeamFunction;
    isAutoOfficial?: boolean;
    ownedByLogtocard?: boolean;
    isVerified: boolean;
    verifiedSinceLabel?: string;
    foundedLabel?: string;
  };
}> {
  const res = await fetch(
    `/api/owner/teams/${encodeURIComponent(teamId)}/verification`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    }
  );
  return parseApiResponse(res);
}

export async function apiOwnerCreateOfficialTeam(
  token: string,
  payload: {
    name: string;
    slug?: string;
    bio?: string;
    officialFunction?: OfficialTeamFunction;
    officialBadge?: 'gold' | 'silver';
    assignToLogtocard?: boolean;
  }
): Promise<{ team: AdminManagedTeam; workspaceTeam: TeamWorkspace }> {
  const res = await fetch('/api/owner/teams/official', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return parseApiResponse(res);
}

export async function apiOwnerUpdateTeamSeats(
  token: string,
  teamId: string,
  payload: {
    officialSeatLimit?: number | null;
    extraSeats?: number;
  }
): Promise<{ team: AdminManagedTeam }> {
  const res = await fetch(
    `/api/owner/teams/${encodeURIComponent(teamId)}/seats`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    }
  );
  return parseApiResponse(res);
}

export async function apiOwnerGetAppeals(token: string): Promise<AppealRecord[]> {
  const res = await fetch('/api/owner/appeals', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseApiResponse<{ appeals: AppealRecord[] }>(res);
  return data.appeals;
}

export async function apiOwnerReviewAppeal(
  token: string,
  appealId: string,
  decision: 'approved' | 'rejected',
  adminNote?: string
): Promise<AppealRecord> {
  const res = await fetch(`/api/owner/appeals/${encodeURIComponent(appealId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ decision, adminNote }),
  });
  const data = await parseApiResponse<{ appeal: AppealRecord }>(res);
  return data.appeal;
}

export async function apiGetCloseFriendStatus(
  token: string,
  username: string
): Promise<CloseFriendStatus> {
  const res = await fetch(
    `/api/close-friends/status/${encodeURIComponent(username)}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  return parseApiResponse<CloseFriendStatus>(res);
}

export async function apiRecommendCloseFriend(
  token: string,
  creatorUsername: string,
  candidateUsername: string
): Promise<void> {
  const res = await fetch(
    `/api/creators/${encodeURIComponent(creatorUsername)}/close-friend-recommendations`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ candidateUsername }),
    }
  );
  await parseApiResponse<{ recommendation: unknown }>(res);
}

export async function apiRequestCloseFriend(
  token: string,
  creatorUsername: string
): Promise<void> {
  const res = await fetch(
    `/api/creators/${encodeURIComponent(creatorUsername)}/close-friend-requests`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  await parseApiResponse<{ request: CloseFriendRequestRecord }>(res);
}

export async function apiDecideCloseFriendRequest(
  token: string,
  requestId: string,
  decision: 'accept' | 'decline'
): Promise<void> {
  const res = await fetch(
    `/api/close-friend-requests/${encodeURIComponent(requestId)}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ decision }),
    }
  );
  await parseApiResponse<{ request: CloseFriendRequestRecord }>(res);
}

export async function apiRemoveCloseFriend(
  token: string,
  username: string
): Promise<void> {
  const res = await fetch(`/api/close-friends/${encodeURIComponent(username)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  await parseApiResponse<{ removed: boolean }>(res);
}

export async function apiGetCloseFriendFeed(
  token: string
): Promise<{ cards: ServerCard[]; scratchCards: ScratchCardFeedRecord[] }> {
  const res = await fetch('/api/close-friends/feed', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseApiResponse<{ cards: ServerCard[]; scratchCards: ScratchCardFeedRecord[] }>(res);
}

export async function apiGetPublicCard(cardId: string): Promise<ServerCard & { hasImageSnapshot: boolean }> {
  const res = await fetch(`/api/public-cards/${encodeURIComponent(cardId)}`);
  const data = await parseApiResponse<{ card: ServerCard & { hasImageSnapshot: boolean } }>(res);
  return data.card;
}

export interface PublicCardComment {
  id: string;
  authorUsername: string;
  text: string;
  createdAtMs: number;
}

export async function apiGetPublicCardComments(cardId: string): Promise<PublicCardComment[]> {
  const res = await fetch(`/api/public-cards/${encodeURIComponent(cardId)}/comments`);
  const data = await parseApiResponse<{ comments: PublicCardComment[] }>(res);
  return data.comments;
}

export async function apiCreatePublicCardComment(
  token: string,
  cardId: string,
  text: string
): Promise<PublicCardComment> {
  const res = await fetch(`/api/public-cards/${encodeURIComponent(cardId)}/comments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ text }),
  });
  const data = await parseApiResponse<{ comment: PublicCardComment }>(res);
  return data.comment;
}

// --- Template Marketplace ---
export async function apiGetMarketplaceTemplates(): Promise<CommunityTemplate[]> {
  const res = await fetch('/api/templates');
  const data = await parseApiResponse<{ templates: CommunityTemplate[] }>(res);
  return data.templates || [];
}

export async function apiPublishTemplate(
  token: string,
  payload: {
    name: string;
    category: string;
    description: string;
    cardState: CardState;
  }
): Promise<CommunityTemplate> {
  const res = await fetch('/api/templates', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await parseApiResponse<{ template: CommunityTemplate }>(res);
  return data.template;
}

export async function apiTrackTemplateInstall(templateId: string): Promise<CommunityTemplate> {
  const res = await fetch(`/api/templates/${encodeURIComponent(templateId)}/install`, {
    method: 'POST',
  });
  const data = await parseApiResponse<{ template: CommunityTemplate }>(res);
  return data.template;
}

export async function apiDeleteTemplate(token: string, templateId: string): Promise<void> {
  const res = await fetch(`/api/templates/${encodeURIComponent(templateId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  await parseApiResponse<{ deleted: boolean }>(res);
}

// --- Collective Feedback System ---
export async function apiGetFeedback(): Promise<FeedbackItem[]> {
  const res = await fetch('/api/feedback');
  const data = await parseApiResponse<{ feedback: FeedbackItem[] }>(res);
  return data.feedback || [];
}

export async function apiCreateFeedback(
  token: string,
  payload: { title: string; category: FeedbackCategory; description: string }
): Promise<FeedbackItem> {
  const res = await fetch('/api/feedback', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await parseApiResponse<{ item: FeedbackItem }>(res);
  return data.item;
}

export async function apiVoteFeedback(token: string, feedbackId: string): Promise<FeedbackItem> {
  const res = await fetch(`/api/feedback/${encodeURIComponent(feedbackId)}/vote`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseApiResponse<{ item: FeedbackItem }>(res);
  return data.item;
}

export async function apiCommentFeedback(
  token: string,
  feedbackId: string,
  text: string
): Promise<FeedbackItem> {
  const res = await fetch(`/api/feedback/${encodeURIComponent(feedbackId)}/comments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ text }),
  });
  const data = await parseApiResponse<{ item: FeedbackItem }>(res);
  return data.item;
}

export async function apiSendDirectFeedbackMessage(
  token: string,
  payload: { title: string; category: string; description: string }
): Promise<{ ok: boolean; id: string }> {
  const res = await fetch('/api/feedback/direct', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return parseApiResponse<{ ok: boolean; id: string }>(res);
}

export async function apiSendSupportMessage(payload: {
  email: string;
  message: string;
}): Promise<{ ok: boolean; id: string }> {
  const res = await fetch('/api/support', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseApiResponse<{ ok: boolean; id: string }>(res);
}

export interface MySupportMessage {
  id: string;
  title: string;
  body: string;
  status: 'unread' | 'read' | 'replied';
  ownerReply: string | null;
  createdAtMs: number;
  repliedAtMs: number | null;
}

export async function apiGetMySupportMessages(
  token: string
): Promise<MySupportMessage[]> {
  const res = await fetch('/api/support/my-messages', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseApiResponse<{ messages: MySupportMessage[] }>(res);
  return data.messages || [];
}

export interface ExtractedLinkResult {
  url: string;
  title: string;
  excerpt: string;
  siteName: string;
}

export async function apiExtractLinkMeta(
  token: string,
  url: string
): Promise<ExtractedLinkResult> {
  const res = await fetch('/api/utils/extract-link', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ url }),
  });
  return parseApiResponse<ExtractedLinkResult>(res);
}

export async function apiGetOwnerMessages(
  token: string
): Promise<{ messages: OwnerMessage[]; recipientEmail: string }> {
  const res = await fetch('/api/owner/messages', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseApiResponse<{ messages: OwnerMessage[]; recipientEmail: string }>(res);
}

export async function apiUpdateOwnerMessage(
  token: string,
  messageId: string,
  patch: { status?: 'unread' | 'read' | 'replied'; feedbackStatus?: FeedbackStatus }
): Promise<OwnerMessage> {
  const res = await fetch(`/api/owner/messages/${encodeURIComponent(messageId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(patch),
  });
  const data = await parseApiResponse<{ message: OwnerMessage }>(res);
  return data.message;
}

export async function apiReplyOwnerMessage(
  token: string,
  messageId: string,
  reply: string
): Promise<{ message: OwnerMessage; feedbackItem?: FeedbackItem }> {
  const res = await fetch(`/api/owner/messages/${encodeURIComponent(messageId)}/reply`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ reply }),
  });
  return parseApiResponse<{ message: OwnerMessage; feedbackItem?: FeedbackItem }>(res);
}

export async function apiMarkAllOwnerMessagesRead(
  token: string
): Promise<OwnerMessage[]> {
  const res = await fetch('/api/owner/messages/mark-all-read', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseApiResponse<{ messages: OwnerMessage[] }>(res);
  return data.messages || [];
}

export async function apiDeleteOwnerMessage(
  token: string,
  messageId: string
): Promise<void> {
  const res = await fetch(`/api/owner/messages/${encodeURIComponent(messageId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  await parseApiResponse<{ deleted: boolean }>(res);
}

export async function apiGetChangelogs(): Promise<ChangelogRelease[]> {
  const res = await fetch('/api/changelogs');
  const data = await parseApiResponse<{ changelogs: ChangelogRelease[] }>(res);
  return data.changelogs || [];
}

export async function apiPublishChangelog(
  token: string,
  payload: {
    version: string;
    title: string;
    summary: string;
    cardQuote?: string;
    theme?: CardThemeId;
    font?: CardFontId;
  }
): Promise<{ release: ChangelogRelease; card?: ServerCard }> {
  const res = await fetch('/api/owner/changelogs', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return parseApiResponse<{ release: ChangelogRelease; card?: ServerCard }>(res);
}

export async function apiUpdateWorkspace(
  token: string,
  patch: { plan: WorkspacePlanTier; customWatermark: string; brandKit?: BrandKitConfig }
): Promise<ServerUser> {
  const res = await fetch('/api/workspace', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(patch),
  });
  const data = await parseApiResponse<{ user: ServerUser }>(res);
  return data.user;
}

export async function apiGetStorageStatus(): Promise<StorageStatus> {
  const res = await fetch('/api/storage/status');
  return parseApiResponse<StorageStatus>(res);
}

export async function apiUploadCardPng(
  bearerToken: string,
  pngBase64: string
): Promise<{ imageKey: string; imageUrl: string; storage: 'r2' | 'local' }> {
  const res = await fetch('/api/media/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearerToken}`,
    },
    body: JSON.stringify({ pngBase64 }),
  });
  return parseApiResponse<{ imageKey: string; imageUrl: string; storage: 'r2' | 'local' }>(res);
}

export async function apiUploadCardAsset(
  bearerToken: string,
  imageBase64: string
): Promise<{ assetKey: string; assetUrl: string; storage: 'r2' | 'local' }> {
  const res = await fetch('/api/media/upload-asset', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearerToken}`,
    },
    body: JSON.stringify({ imageBase64 }),
  });
  return parseApiResponse<{ assetKey: string; assetUrl: string; storage: 'r2' | 'local' }>(res);
}

export async function apiDeleteMedia(
  bearerToken: string,
  imageKey: string
): Promise<void> {
  const res = await fetch('/api/media/delete', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearerToken}`,
    },
    body: JSON.stringify({ imageKey }),
  });
  await parseApiResponse<{ deleted: boolean }>(res);
}

export async function apiGetBackgrounds(): Promise<BackgroundLibraryItem[]> {
  const res = await fetch('/api/backgrounds');
  const data = await parseApiResponse<{ backgrounds: BackgroundLibraryItem[] }>(res);
  return data.backgrounds || [];
}

export async function apiGetAdminBackgrounds(token: string): Promise<BackgroundLibraryItem[]> {
  const res = await fetch('/api/backgrounds/admin', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseApiResponse<{ backgrounds: BackgroundLibraryItem[] }>(res);
  return data.backgrounds || [];
}

export async function apiCreateBackground(
  token: string,
  payload: { title: string; altText: string; category: string; imageBase64: string }
): Promise<BackgroundLibraryItem> {
  const res = await fetch('/api/backgrounds/admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const data = await parseApiResponse<{ background: BackgroundLibraryItem }>(res);
  return data.background;
}

export async function apiUpdateBackground(
  token: string,
  id: string,
  patch: { title?: string; altText?: string; category?: string; published?: boolean }
): Promise<BackgroundLibraryItem> {
  const res = await fetch(`/api/backgrounds/admin/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(patch),
  });
  const data = await parseApiResponse<{ background: BackgroundLibraryItem }>(res);
  return data.background;
}

export async function apiReplaceBackground(
  token: string,
  id: string,
  imageBase64: string
): Promise<BackgroundLibraryItem> {
  const res = await fetch(`/api/backgrounds/admin/${encodeURIComponent(id)}/replace`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ imageBase64 }),
  });
  const data = await parseApiResponse<{ background: BackgroundLibraryItem }>(res);
  return data.background;
}

export async function apiDeleteBackground(token: string, id: string): Promise<void> {
  const res = await fetch(`/api/backgrounds/admin/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  await parseApiResponse<{ deleted: boolean }>(res);
}

export type ScratchFoilStyle =
  | 'silver'
  | 'brass'
  | 'obsidian'
  | 'sparkle'
  | 'rose-gold'
  | 'emerald';
export type ScratchLogoVariant = 'fan' | 'stack' | 'fold' | 'seal';

export type ScratchPanelShape = 'rounded' | 'circle' | 'ticket';

export interface ScratchCardRecord {
  id: string;
  ownerId?: string;
  ownerUsername?: string;
  isGuest: boolean;
  visibility: CardVisibility;
  coverPrompt: string;
  headerBadge?: string;
  title?: string;
  scratchInstructions?: string;
  panelShape?: ScratchPanelShape;
  panelCount?: number;
  backgroundColor?: string;
  illustrationDataUrl?: string;
  foilTexture?: string;
  foilStyle: ScratchFoilStyle;
  logoVariant: ScratchLogoVariant;
  revealMessage: string;
  redeemCode?: string;
  redeemMeta?: {
    creditReward: number;
    active: boolean;
    remainingUses: number;
    expiresAtMs: number | null;
  };
  attribution: string;
  theme: CardThemeId;
  font: CardFontId;
  aspectRatio: CardAspectRatio;
  layout?: Partial<CardLayoutConfig>;
  scratchedCount: number;
  createdAtMs: number;
  updatedAtMs?: number;
  expiresAtMs: number | null;
  editToken?: string;
}

export interface PublicScratchCardRecord extends ScratchCardRecord {
  ownerIsPro?: boolean;
  ownerIsVerified?: boolean;
}

export interface ScratchHistoryEntry {
  scratchCard: ScratchCardRecord;
  canEdit: boolean;
  canManageVisibility: boolean;
  isExpired: boolean;
}

export interface ScratchCardFeedRecord {
  id: string;
  ownerUsername: string;
  coverPrompt: string;
  headerBadge?: string;
  theme: CardThemeId;
  visibility: CardVisibility;
  foilStyle: ScratchFoilStyle;
  createdAtMs: number;
}

const GUEST_SCRATCH_HISTORY_KEY = 'logtocard_guest_scratch_history';

export function getStoredGuestScratchTokens(): Array<{ id: string; editToken: string }> {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GUEST_SCRATCH_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is { id: string; editToken: string } =>
        Boolean(item && typeof item.id === 'string' && typeof item.editToken === 'string')
    );
  } catch {
    return [];
  }
}

export function saveStoredGuestScratchToken(id: string, editToken: string): void {
  if (typeof window === 'undefined' || !id || !editToken) return;
  try {
    const current = getStoredGuestScratchTokens().filter((entry) => entry.id !== id);
    const next = [{ id, editToken }, ...current].slice(0, 40);
    window.localStorage.setItem(GUEST_SCRATCH_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage write errors
  }
}

export function removeStoredGuestScratchToken(id: string): void {
  if (typeof window === 'undefined' || !id) return;
  try {
    const next = getStoredGuestScratchTokens().filter((entry) => entry.id !== id);
    window.localStorage.setItem(GUEST_SCRATCH_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage write errors
  }
}

export class ScratchCardFetchError extends Error {
  status: number;
  expired: boolean;
  isGuest?: boolean;
  expiresAtMs?: number | null;

  constructor(
    message: string,
    status: number,
    options?: { expired?: boolean; isGuest?: boolean; expiresAtMs?: number | null }
  ) {
    super(message);
    this.status = status;
    this.expired = Boolean(options?.expired);
    this.isGuest = options?.isGuest;
    this.expiresAtMs = options?.expiresAtMs;
  }
}

export interface ScratchCardPayload {
  visibility?: CardVisibility;
  coverPrompt: string;
  headerBadge?: string;
  title?: string;
  scratchInstructions?: string;
  panelShape?: ScratchPanelShape;
  panelCount?: number;
  backgroundColor?: string;
  illustrationDataUrl?: string;
  foilTexture?: string;
  foilStyle: ScratchFoilStyle;
  logoVariant: ScratchLogoVariant;
  revealMessage: string;
  redeemCode?: string;
  attribution?: string;
  theme: CardThemeId;
  font: CardFontId;
  aspectRatio: CardAspectRatio;
  layout?: Partial<CardLayoutConfig>;
  guestHours?: number;
}

export async function apiCreateScratchCard(
  payload: ScratchCardPayload,
  token?: string | null
): Promise<ScratchCardRecord> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch('/api/scratch', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await parseApiResponse<{
    scratchCard: ScratchCardRecord;
    editToken?: string;
  }>(res);
  if (data.editToken) {
    saveStoredGuestScratchToken(data.scratchCard.id, data.editToken);
  }
  return {
    ...data.scratchCard,
    ...(data.editToken ? { editToken: data.editToken } : {}),
  };
}

export async function apiUpdateScratchCard(
  id: string,
  payload: Omit<ScratchCardPayload, 'guestHours'>,
  options?: { token?: string | null; editToken?: string | null }
): Promise<ScratchCardRecord> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options?.token) headers['Authorization'] = `Bearer ${options.token}`;
  const resolvedEditToken =
    options?.editToken ||
    getStoredGuestScratchTokens().find((entry) => entry.id === id)?.editToken;
  if (resolvedEditToken) headers['X-Scratch-Edit-Token'] = resolvedEditToken;
  const res = await fetch(`/api/scratch/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await parseApiResponse<{ scratchCard: ScratchCardRecord }>(res);
  return data.scratchCard;
}

export async function apiDeleteScratchCard(
  id: string,
  options?: { token?: string | null; editToken?: string | null }
): Promise<void> {
  const headers: Record<string, string> = {};
  if (options?.token) headers['Authorization'] = `Bearer ${options.token}`;
  const resolvedEditToken =
    options?.editToken ||
    getStoredGuestScratchTokens().find((entry) => entry.id === id)?.editToken;
  if (resolvedEditToken) headers['X-Scratch-Edit-Token'] = resolvedEditToken;
  const res = await fetch(`/api/scratch/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers,
  });
  await parseApiResponse<{ deleted: boolean }>(res);
  removeStoredGuestScratchToken(id);
}

export async function apiSetScratchCardVisibility(
  token: string,
  id: string,
  visibility: CardVisibility
): Promise<ScratchCardRecord> {
  const res = await fetch(`/api/scratch/${encodeURIComponent(id)}/visibility`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ visibility }),
  });
  const data = await parseApiResponse<{ scratchCard: ScratchCardRecord }>(res);
  return data.scratchCard;
}

export async function apiGetScratchHistory(
  token?: string | null
): Promise<ScratchHistoryEntry[]> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const guestTokens = getStoredGuestScratchTokens();
  const res = await fetch('/api/scratch/history', {
    method: 'POST',
    headers,
    body: JSON.stringify({ items: guestTokens }),
  });
  const data = await parseApiResponse<{ entries: ScratchHistoryEntry[] }>(res);
  return data.entries || [];
}

export async function apiGetScratchCard(
  id: string,
  token?: string | null
): Promise<ScratchCardRecord> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`/api/scratch/${encodeURIComponent(id)}`, { headers });
  let payload: Record<string, unknown> = {};
  try {
    payload = (await res.json()) as Record<string, unknown>;
  } catch {
    payload = {};
  }
  if (!res.ok) {
    throw new ScratchCardFetchError(
      typeof payload['error'] === 'string'
        ? payload['error']
        : 'Scratch card could not be loaded.',
      res.status,
      {
        expired: res.status === 410 || Boolean(payload['expired']),
        isGuest: typeof payload['isGuest'] === 'boolean' ? payload['isGuest'] : undefined,
        expiresAtMs:
          typeof payload['expiresAtMs'] === 'number' ? payload['expiresAtMs'] : null,
      }
    );
  }
  return payload['scratchCard'] as ScratchCardRecord;
}

export async function apiTrackScratchReveal(
  id: string,
  token?: string | null
): Promise<number> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`/api/scratch/${encodeURIComponent(id)}/reveal`, {
    method: 'POST',
    headers,
  });
  if (!res.ok) return 0;
  const data = (await res.json()) as { scratchedCount?: number };
  return typeof data.scratchedCount === 'number' ? data.scratchedCount : 0;
}

export async function apiGetMyScratchCards(token: string): Promise<ScratchCardRecord[]> {
  const res = await fetch('/api/scratch', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseApiResponse<{ scratchCards: ScratchCardRecord[] }>(res);
  return data.scratchCards || [];
}

export async function apiRenewScratchCard(
  token: string,
  id: string,
  idempotencyKey?: string
): Promise<{
  scratchCard: ScratchCardRecord;
  creditSummary?: CreditSummary;
  transaction?: CreditTransaction;
  deduplicated?: boolean;
}> {
  const res = await fetch(`/api/scratch/${encodeURIComponent(id)}/renew`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(idempotencyKey ? { idempotencyKey } : {}),
  });
  return parseApiResponse<{
    scratchCard: ScratchCardRecord;
    creditSummary?: CreditSummary;
    transaction?: CreditTransaction;
    deduplicated?: boolean;
  }>(res);
}

