import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';
import {
  getRedirectUri,
  isAllowedRequestOrigin,
  consumeOAuthState,
  createOAuthSessionCookie,
  createOAuthState,
  readOAuthSessionCookie,
  renderOAuthCallbackHtml,
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
} from './oauthHelpers.ts';
import { extractLinkMetadata } from './linkExtractor.ts';
import {
  deleteCardPng,
  deleteCardAssetObject,
  ensurePublicBrandAsset,
  ensureStorageFolderInitialized,
  getR2PublicMeta,
  isOwnedImageKey,
  getR2FolderPrefix,
  readCardAsset,
  readCardPng,
  sanitizeSegment,
  uploadCardAsset,
  uploadCardPng,
  isR2Configured,
  readR2Json,
  readR2JsonStrict,
  writeR2Json,
} from './r2Storage.ts';
import { CHANGELOG_RELEASES } from '../src/data/changelogs.ts';
import type { ChangelogRelease } from '../src/data/changelogs.ts';
import { LEGAL_DOCUMENT_VERSION } from '../src/data/legalVersions.ts';
import {
  BUSINESS_EXTRA_SEAT_PRICE_NGN,
  BUSINESS_EXTRA_SEAT_PRICE_USD,
  BUSINESS_SAVED_CARD_LIMIT,
  BUSINESS_TEAM_MEMBER_LIMIT,
  PRO_MONTHLY_PRICE_NGN,
  BUSINESS_MONTHLY_PRICE_NGN,
  PRO_MONTHLY_PRICE_USD,
  BUSINESS_MONTHLY_PRICE_USD,
  STARTER_SAVED_CARD_LIMIT,
  type WorkspacePlanTier,
} from '../src/types/credits.ts';
import {
  normalizeCardImageLayers,
  normalizeCardShapes,
  normalizeCardTextLayers,
} from '../src/types/card.ts';
import {
  BOTTOM_NAV_OPTIONS,
  MAX_BOTTOM_NAV_ITEMS,
  MIN_BOTTOM_NAV_ITEMS,
  normalizeBottomNavItems,
  type BottomNavItemId,
} from '../src/utils/bottomNav.ts';
import {
  CARD_CREATE_COST,
  chargeUserCredits,
  createNotification,
  ensureAllUsersCreditsInitialized,
  ensureUserCreditsInitialized,
  getDefaultPlatformConfig,
  getEffectiveProTrialExpiresAtMs,
  getEffectiveUserPlan,
  getPlanStorageLimit,
  getUserCreditSummary,
  grantPurchasedCredits,
  isOwnerUser,
  isPrimaryOwnerUser,
  isPaidPlan,
  normalizePlatformConfig,
  OFFICIAL_SYSTEM_USER_ID,
  resolveUserRole,
  syncUserCreditBuckets,
} from './creditsService.ts';
import type { UserRole } from '../src/types/roles.ts';
import { registerCreditRoutes } from './creditsRoutes.ts';
import { registerRenderApiRoutes } from './renderApiRoutes.ts';
import {
  applyUserPlanChange,
  computeInitialCardRetention,
  processCardRetention,
  renewCardRetention,
  renewScratchCardRetention,
  syncUserCardsRetentionOnPlanChange,
} from './retentionService.ts';
import { sanitizeSvgPayload } from './svgSanitizer.ts';
import { isOwnedCardImageLayer } from './cardImageLayers.ts';
import type {
  StoreData,
  StoredBrandKit,
  StoredCard,
  StoredCardAspectRatio,
  StoredCardComment,
  StoredCardFont,
  StoredCardLayout,
  StoredCardMedia,
  StoredCardMode,
  StoredCardModeMeta,
  StoredCardTheme,
  StoredCardVersion,
  StoredChangelogRelease,
  StoredFeedback,
  StoredFeedbackComment,
  StoredFolder,
  StoredLibraryBackground,
  StoredLogoVariant,
  StoredMarketplaceTemplate,
  StoredOwnerMessage,
  StoredAppeal,
  StoredRetentionCleanupJob,
  StoredSafetyReport,
  StoredScratchCard,
  StoredScratchFoilStyle,
  StoredTeam,
  StoredTeamMember,
  StoredUser,
} from './storeTypes.ts';
import {
  normalizeBackgroundCategory,
  parseBackgroundCategory,
  UNCATEGORIZED_BACKGROUND_CATEGORY,
} from './backgroundLibrary.ts';

export type {
  StoreData,
  StoredBrandKit,
  StoredCard,
  StoredCardAspectRatio,
  StoredCardComment,
  StoredCardFont,
  StoredCardLayout,
  StoredCardMedia,
  StoredCardMode,
  StoredCardModeMeta,
  StoredCardTheme,
  StoredCardVersion,
  StoredChangelogRelease,
  StoredFeedback,
  StoredFeedbackComment,
  StoredFolder,
  StoredLibraryBackground,
  StoredLogoVariant,
  StoredMarketplaceTemplate,
  StoredOwnerMessage,
  StoredScratchCard,
  StoredScratchFoilStyle,
  StoredTeam,
  StoredTeamMember,
  StoredUser,
} from './storeTypes.ts';

const DATA_DIR = process.env['VERCEL']
  ? path.resolve(os.tmpdir(), 'logtocard-data')
  : path.resolve(process.cwd(), '.data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid data store path');
}

const OWNER_FEEDBACK_EMAIL = (
  process.env['FEEDBACK_RECIPIENT_EMAIL'] || 'oladoyeheritage445@gmail.com'
)
  .trim()
  .toLowerCase();
const BACKGROUND_LIBRARY_ADMIN_EMAIL = 'oladoyeheritage445@gmail.com';
const BACKGROUND_LIBRARY_KEY = 'background-library/catalog.json';

const SESSION_SECRET: string = (() => {
  const explicit = (process.env['SESSION_SECRET'] || '').trim();
  if (explicit.length >= 16) return explicit;
  const seed =
    process.env['KONTYRA_CLIENT_SECRET'] ||
    process.env['R2_SECRET_ACCESS_KEY'] ||
    process.env['R2_API_TOKEN'] ||
    '';
  if (seed) {
    return crypto
      .createHmac('sha256', seed)
      .update('logtocard-session-v1')
      .digest('hex');
  }
  return crypto.randomBytes(32).toString('hex');
})();

function getFirebaseProjectId(): string {
  const envId = (process.env['FIREBASE_PROJECT_ID'] || '').trim();
  if (envId) return envId;

  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'firebase-applet-config.json'),
  ];
  for (const cfgPath of candidates) {
    try {
      if (fs.existsSync(cfgPath)) {
        const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
          projectId?: string;
        };
        if (parsed.projectId) return parsed.projectId;
      }
    } catch {
      // Try next candidate
    }
  }
  return '';
}

const FIREBASE_PROJECT_ID = getFirebaseProjectId();
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> = {};
let cachedCertsExpiresAt = 0;

async function getGoogleCerts(): Promise<Record<string, string>> {
  if (Date.now() < cachedCertsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(GOOGLE_CERTS_URL, {
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) {
    throw new Error('Could not fetch Google public certs');
  }
  const cc = resp.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cc);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  cachedCertsExpiresAt = Date.now() + Math.max(60, maxAgeSec) * 1000;
  return cachedCerts;
}

interface VerifiedFirebaseClaims {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseClaims | null> {
  if (!FIREBASE_PROJECT_ID) return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  try {
    const header = JSON.parse(
      Buffer.from(headerB64, 'base64url').toString('utf8')
    ) as { alg?: string; kid?: string };
    if (header.alg !== 'RS256' || !header.kid) return null;

    const certs = await getGoogleCerts();
    const certPem = certs[header.kid];
    if (!certPem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const sigBuf = Buffer.from(sigB64, 'base64url');
    if (!verifier.verify(certPem, sigBuf)) {
      return null;
    }

    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (
      payload.aud !== FIREBASE_PROJECT_ID ||
      payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}` ||
      !payload.sub ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec
    ) {
      return null;
    }

    const uid = sanitizeSegment(payload.sub);
    if (!uid) return null;

    return {
      uid,
      email: typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '',
      emailVerified: Boolean(payload.email_verified),
      name: typeof payload.name === 'string' ? payload.name.trim().slice(0, 100) : '',
    };
  } catch {
    return null;
  }
}

// Kontyra Identity Configuration (child app: logtocard)
const KONTYRA_AUTHORIZE_URL = 'https://accounts.kontyra.name.ng/oauth/authorize';
const KONTYRA_TOKEN_URL = 'https://accounts.kontyra.name.ng/oauth/token';
const KONTYRA_USERINFO_URL = 'https://accounts.kontyra.name.ng/api/oauth/userinfo';
const KONTYRA_SCOPE = 'openid profile email';

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

// Domain interfaces moved to ./storeTypes.ts and re-exported above.

function normalizeLayout(raw: unknown): StoredCardLayout {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const fontScale =
    typeof src['fontScale'] === 'number' && Number.isFinite(src['fontScale'])
      ? Math.min(1.25, Math.max(0.85, src['fontScale']))
      : 1;
  const backdropStrength =
    typeof src['backdropStrength'] === 'number' && Number.isFinite(src['backdropStrength'])
      ? Math.min(100, Math.max(0, src['backdropStrength']))
      : 50;
  const headlineAlign =
    src['headlineAlign'] === 'left' ||
    src['headlineAlign'] === 'center' ||
    src['headlineAlign'] === 'right'
      ? src['headlineAlign']
      : undefined;
  const bodyAlign =
    src['bodyAlign'] === 'left' ||
    src['bodyAlign'] === 'center' ||
    src['bodyAlign'] === 'right'
      ? src['bodyAlign']
      : undefined;
  return {
    textAlign:
      src['textAlign'] === 'center' || src['textAlign'] === 'right'
        ? src['textAlign']
        : 'left',
    ...(headlineAlign ? { headlineAlign } : {}),
    ...(bodyAlign ? { bodyAlign } : {}),
    ...(src['showHeadlineDivider'] === true ? { showHeadlineDivider: true } : {}),
    verticalAlign:
      src['verticalAlign'] === 'top' || src['verticalAlign'] === 'bottom'
        ? src['verticalAlign']
        : 'center',
    paddingScale:
      src['paddingScale'] === 'compact' || src['paddingScale'] === 'airy'
        ? src['paddingScale']
        : 'balanced',
    fontScale,
    accentStyle:
      src['accentStyle'] === 'quotes' ||
      src['accentStyle'] === 'frame' ||
      src['accentStyle'] === 'none'
        ? src['accentStyle']
        : 'bar',
    backdropStrength,
    patternOverlay:
      src['patternOverlay'] === 'snow' ||
      src['patternOverlay'] === 'sparkles' ||
      src['patternOverlay'] === 'grid' ||
      src['patternOverlay'] === 'none'
        ? src['patternOverlay']
        : 'auto',
  };
}

function normalizeLegacyMediaUrl(rawUrl: string, fallbackKey = ''): string {
  const url = rawUrl.trim();
  const deriveFromKey = (key: string): string => {
    const parts = key.split('/').filter(Boolean);
    if (parts.length === 3) {
      const [, ownerSeg, file] = parts;
      if (ownerSeg.startsWith('assets_')) {
        return `/api/assets/${ownerSeg.slice('assets_'.length)}/${file}`;
      }
      return `/api/media/${ownerSeg}/${file}`;
    }
    return '';
  };

  if (url && /^https:\/\/[^/]*\.r2\.cloudflarestorage\.com\//i.test(url)) {
    const fromKey = fallbackKey ? deriveFromKey(fallbackKey) : '';
    if (fromKey) return fromKey;
    try {
      const parsed = new URL(url);
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length >= 3) {
        const file = parts[parts.length - 1];
        const ownerSeg = parts[parts.length - 2];
        if (ownerSeg.startsWith('assets_')) {
          return `/api/assets/${ownerSeg.slice('assets_'.length)}/${file}`;
        }
        return `/api/media/${ownerSeg}/${file}`;
      }
    } catch {
      // Ignore malformed legacy URL
    }
    return '';
  }

  if (!url && fallbackKey) {
    return deriveFromKey(fallbackKey);
  }
  return url;
}

function stripAttributionAt(value: unknown, max = 48): string {
  return String(value || '')
    .replace(/@/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
    .slice(0, max);
}

function normalizeBrandKit(raw: unknown, fallbackWatermark = ''): StoredBrandKit {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const accentRaw = typeof src['accentColor'] === 'string' ? src['accentColor'].trim() : '';
  const accentColor = /^#[0-9A-Fa-f]{6}$/.test(accentRaw) ? accentRaw : '#D4AF37';
  const defaultTheme =
    typeof src['defaultTheme'] === 'string' && VALID_THEMES.has(src['defaultTheme'])
      ? (src['defaultTheme'] as StoredCardTheme)
      : 'midnight-dark';
  const defaultFont =
    typeof src['defaultFont'] === 'string' && VALID_FONTS.has(src['defaultFont'])
      ? (src['defaultFont'] as StoredCardFont)
      : 'sans';
  const watermarkText =
    typeof src['watermarkText'] === 'string'
      ? stripAttributionAt(src['watermarkText'])
      : stripAttributionAt(fallbackWatermark);
  const logoRaw =
    typeof src['logoUrl'] === 'string'
      ? normalizeLegacyMediaUrl(src['logoUrl']).slice(0, 512)
      : '';
  return {
    brandName:
      typeof src['brandName'] === 'string' ? src['brandName'].trim().slice(0, 48) : '',
    watermarkText,
    accentColor,
    defaultTheme,
    defaultFont,
    logoUrl: isSafeImageUrl(logoRaw) ? logoRaw : '',
  };
}

function normalizeModeMeta(raw: unknown): StoredCardModeMeta | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const src = raw as Record<string, unknown>;
  const headline = typeof src['headline'] === 'string' ? src['headline'].trim().slice(0, 90) : '';
  const rawHandle = typeof src['authorHandle'] === 'string' ? src['authorHandle'].trim() : '';
  const authorHandle = rawHandle.replace(/^@+/, '').replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 32);
  const rawAvatarUrl = typeof src['authorAvatarUrl'] === 'string' ? src['authorAvatarUrl'].trim().slice(0, 400) : '';
  let authorAvatarUrl = '';
  if (rawAvatarUrl) {
    if (rawAvatarUrl.startsWith('/') && !rawAvatarUrl.startsWith('//')) {
      authorAvatarUrl = rawAvatarUrl;
    } else {
      try {
        const parsed = new URL(rawAvatarUrl);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          authorAvatarUrl = parsed.toString().slice(0, 400);
        }
      } catch {
        authorAvatarUrl = '';
      }
    }
  }
  const occasion = typeof src['occasion'] === 'string' ? src['occasion'].trim().slice(0, 48) : '';
  const recipient = typeof src['recipient'] === 'string' ? src['recipient'].trim().slice(0, 48) : '';
  const sender = typeof src['sender'] === 'string' ? src['sender'].trim().slice(0, 48) : '';
  const badge = typeof src['badge'] === 'string' ? src['badge'].trim().slice(0, 40) : '';
  const ctaText = typeof src['ctaText'] === 'string' ? src['ctaText'].trim().slice(0, 60) : '';
  const rawCtaUrl = typeof src['ctaUrl'] === 'string' ? src['ctaUrl'].trim().slice(0, 300) : '';
  let ctaUrl = '';
  if (rawCtaUrl) {
    if (rawCtaUrl.startsWith('/') && !rawCtaUrl.startsWith('//')) {
      ctaUrl = rawCtaUrl;
    } else {
      try {
        const parsed = new URL(rawCtaUrl);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          ctaUrl = parsed.toString().slice(0, 300);
        }
      } catch {
        ctaUrl = '';
      }
    }
  }
  if (
    !headline &&
    !authorHandle &&
    !authorAvatarUrl &&
    !occasion &&
    !recipient &&
    !sender &&
    !badge &&
    !ctaText &&
    !ctaUrl
  ) {
    return undefined;
  }
  return {
    ...(headline ? { headline } : {}),
    ...(authorHandle ? { authorHandle } : {}),
    ...(authorAvatarUrl ? { authorAvatarUrl } : {}),
    occasion,
    recipient,
    sender,
    badge,
    ctaText,
    ...(ctaUrl ? { ctaUrl } : {}),
  };
}

function isOwnedAssetReference(
  imageUrl: unknown,
  assetKey: unknown,
  ownerId: string
): boolean {
  return isOwnedCardImageLayer(imageUrl, assetKey, ownerId, getR2FolderPrefix());
}

type AllowedLayerRef = { imageUrl: string; assetKey: string };

function isAllowedImageLayer(
  imageUrl: unknown,
  assetKey: unknown,
  ownerId: string,
  allowedExternalLayers: AllowedLayerRef[] = []
): boolean {
  if (isOwnedAssetReference(imageUrl, assetKey, ownerId)) return true;
  if (typeof imageUrl !== 'string' || typeof assetKey !== 'string') return false;
  return allowedExternalLayers.some(
    (allowed) => allowed.imageUrl === imageUrl && allowed.assetKey === assetKey
  );
}

function hasInvalidImageLayerOwnership(
  raw: unknown,
  ownerId: string,
  allowedExternalLayers: AllowedLayerRef[] = []
): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const layers = (raw as Record<string, unknown>)['imageLayers'];
  if (layers === undefined) return false;
  if (!Array.isArray(layers)) return true;
  return layers.some((layer) => {
    if (!layer || typeof layer !== 'object') return true;
    const value = layer as Record<string, unknown>;
    return !isAllowedImageLayer(
      value['imageUrl'],
      value['assetKey'],
      ownerId,
      allowedExternalLayers
    );
  });
}

function normalizeImageMedia(
  raw: unknown,
  ownerId = '',
  allowedExternalLayers: AllowedLayerRef[] = []
): StoredCardMedia | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const src = raw as Record<string, unknown>;
  const bg =
    typeof src['backgroundImageUrl'] === 'string'
      ? normalizeLegacyMediaUrl(src['backgroundImageUrl']).slice(0, 512)
      : '';
  const logo =
    typeof src['logoImageUrl'] === 'string'
      ? normalizeLegacyMediaUrl(src['logoImageUrl']).slice(0, 512)
      : '';
  const safeBg = bg && isSafeImageUrl(bg) ? bg : '';
  const safeLogo = logo && isSafeImageUrl(logo) ? logo : '';
  const imageLayers = normalizeCardImageLayers(src['imageLayers']).filter((layer) =>
    isAllowedImageLayer(layer.imageUrl, layer.assetKey, ownerId, allowedExternalLayers)
  );
  const overlayOpacity =
    typeof src['overlayOpacity'] === 'number' && Number.isFinite(src['overlayOpacity'])
      ? Math.min(90, Math.max(0, Math.round(src['overlayOpacity'])))
      : 55;
  if (!safeBg && !safeLogo && imageLayers.length === 0) return undefined;
  return {
    backgroundImageUrl: safeBg || undefined,
    logoImageUrl: safeLogo || undefined,
    overlayOpacity,
    imageLayers,
  };
}

function normalizeCustomDimensions(
  raw: unknown
): { width: number; height: number } | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const src = raw as Record<string, unknown>;
  const width = Math.min(2400, Math.max(600, Math.round(Number(src['width']) || 1200)));
  const height = Math.min(2400, Math.max(600, Math.round(Number(src['height']) || 1200)));
  return { width, height };
}

function normalizeMode(raw: unknown): StoredCardMode {
  if (raw === 'greeting' || raw === 'announcement' || raw === 'qotd') return raw;
  return 'quote';
}

function normalizeCard(raw: Partial<StoredCard>): StoredCard {
  const ownerId = String(raw.ownerId || '');
  const theme =
    typeof raw.theme === 'string' && VALID_THEMES.has(raw.theme)
      ? (raw.theme as StoredCardTheme)
      : 'midnight-dark';
  const font =
    typeof raw.font === 'string' && VALID_FONTS.has(raw.font)
      ? (raw.font as StoredCardFont)
      : 'sans';
  const aspectRatio =
    typeof raw.aspectRatio === 'string' && VALID_RATIOS.has(raw.aspectRatio)
      ? (raw.aspectRatio as StoredCardAspectRatio)
      : '1:1';
  const versions = Array.isArray(raw.versions)
    ? raw.versions
        .slice(0, 15)
        .map((v) => ({
          versionId: String(v.versionId || ''),
          savedAtMs: typeof v.savedAtMs === 'number' ? v.savedAtMs : Date.now(),
          quote: String(v.quote || '').slice(0, 260),
          author: String(v.author || '').slice(0, 48),
          theme:
            typeof v.theme === 'string' && VALID_THEMES.has(v.theme)
              ? (v.theme as StoredCardTheme)
              : 'midnight-dark',
          font:
            typeof v.font === 'string' && VALID_FONTS.has(v.font)
              ? (v.font as StoredCardFont)
              : 'sans',
          customFontFamily:
            typeof v.customFontFamily === 'string'
              ? v.customFontFamily.trim().slice(0, 80)
              : '',
          aspectRatio:
            typeof v.aspectRatio === 'string' && VALID_RATIOS.has(v.aspectRatio)
              ? (v.aspectRatio as StoredCardAspectRatio)
              : '1:1',
          customDimensions: normalizeCustomDimensions(v.customDimensions),
          mode: normalizeMode(v.mode),
          modeMeta: normalizeModeMeta(v.modeMeta),
          imageMedia: normalizeImageMedia(v.imageMedia, ownerId),
          layout: normalizeLayout(v.layout),
          textLayers: normalizeCardTextLayers(v.textLayers),
          shapes: normalizeCardShapes(v.shapes),
        }))
    : [];

  return {
    id: String(raw.id || ''),
    ownerId,
    ownerUsername: typeof raw.ownerUsername === 'string' ? raw.ownerUsername : undefined,
    teamId: typeof raw.teamId === 'string' && raw.teamId ? raw.teamId.slice(0, 64) : undefined,
    folderId:
      typeof raw.folderId === 'string' && raw.folderId ? raw.folderId.slice(0, 64) : undefined,
    quote: String(raw.quote || ''),
    author: stripAttributionAt(raw.author),
    theme,
    font,
    customFontFamily:
      typeof raw.customFontFamily === 'string'
        ? raw.customFontFamily.trim().slice(0, 80)
        : '',
    aspectRatio,
    customDimensions:
      aspectRatio === 'custom' ? normalizeCustomDimensions(raw.customDimensions) : undefined,
    mode: normalizeMode(raw.mode),
    modeMeta: normalizeModeMeta(raw.modeMeta),
    imageMedia: normalizeImageMedia(raw.imageMedia, ownerId),
    showWatermark: true,
    archived: Boolean(raw.archived),
    visibility:
      raw.visibility === 'public' ||
      raw.visibility === 'close_friends' ||
      raw.visibility === 'early_access'
        ? raw.visibility
        : 'private',
    imageKey: typeof raw.imageKey === 'string' ? raw.imageKey : '',
    imageUrl: normalizeLegacyMediaUrl(
      typeof raw.imageUrl === 'string' ? raw.imageUrl : '',
      typeof raw.imageKey === 'string' ? raw.imageKey : ''
    ),
    layout: normalizeLayout(raw.layout),
    textLayers: normalizeCardTextLayers(raw.textLayers),
    shapes: normalizeCardShapes(raw.shapes),
    versions,
    likedBy: Array.isArray(raw.likedBy)
      ? raw.likedBy.filter((id): id is string => typeof id === 'string')
      : [],
    bookmarkedBy: Array.isArray(raw.bookmarkedBy)
      ? raw.bookmarkedBy.filter((id): id is string => typeof id === 'string')
      : [],
    remixCount:
      typeof raw.remixCount === 'number' && Number.isFinite(raw.remixCount)
        ? Math.max(0, Math.floor(raw.remixCount))
        : 0,
    remixedFrom:
      typeof raw.remixedFrom === 'string' && raw.remixedFrom
        ? raw.remixedFrom.slice(0, 64)
        : undefined,
    exportCount:
      typeof raw.exportCount === 'number' && Number.isFinite(raw.exportCount)
        ? Math.max(0, Math.floor(raw.exportCount))
        : 0,
    viewCount:
      typeof raw.viewCount === 'number' && Number.isFinite(raw.viewCount)
        ? Math.max(0, Math.floor(raw.viewCount))
        : 0,
    lastExportedAtMs:
      typeof raw.lastExportedAtMs === 'number' && Number.isFinite(raw.lastExportedAtMs)
        ? raw.lastExportedAtMs
        : 0,
    createdAtMs: typeof raw.createdAtMs === 'number' ? raw.createdAtMs : Date.now(),
    updatedAtMs: typeof raw.updatedAtMs === 'number' ? raw.updatedAtMs : Date.now(),
    expiresAtMs:
      raw.expiresAtMs === null
        ? null
        : typeof raw.expiresAtMs === 'number' && Number.isFinite(raw.expiresAtMs)
          ? raw.expiresAtMs
          : undefined,
    retentionDays:
      raw.retentionDays === null
        ? null
        : typeof raw.retentionDays === 'number' && Number.isFinite(raw.retentionDays)
          ? Math.max(0, Math.round(raw.retentionDays))
          : undefined,
    lastRenewedAtMs:
      typeof raw.lastRenewedAtMs === 'number' && Number.isFinite(raw.lastRenewedAtMs)
        ? raw.lastRenewedAtMs
        : undefined,
    expirationWarningsSent: Array.isArray(raw.expirationWarningsSent)
      ? raw.expirationWarningsSent.filter(
          (n): n is number => typeof n === 'number' && Number.isFinite(n)
        )
      : undefined,
  };
}

function normalizeScratchFoilStyle(value: unknown): StoredScratchFoilStyle {
  if (
    value === 'brass' ||
    value === 'obsidian' ||
    value === 'sparkle' ||
    value === 'rose-gold' ||
    value === 'emerald'
  ) {
    return value;
  }
  return 'silver';
}

function normalizeScratchOptions(raw: Record<string, unknown>): Pick<StoredScratchCard, 'title' | 'scratchInstructions' | 'panelShape' | 'panelCount' | 'backgroundColor' | 'illustrationDataUrl' | 'foilTexture'> {
  const image = typeof raw.illustrationDataUrl === 'string' ? raw.illustrationDataUrl : '';
  return {
    title: typeof raw.title === 'string' ? raw.title.trim().slice(0, 80) : undefined,
    scratchInstructions: typeof raw.scratchInstructions === 'string' ? raw.scratchInstructions.trim().slice(0, 120) : undefined,
    panelShape: raw.panelShape === 'circle' || raw.panelShape === 'ticket' ? raw.panelShape : 'rounded',
    panelCount: typeof raw.panelCount === 'number' ? Math.min(4, Math.max(1, Math.floor(raw.panelCount))) : 1,
    backgroundColor: typeof raw.backgroundColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.backgroundColor) ? raw.backgroundColor : undefined,
    illustrationDataUrl: image.length <= 48_000 && /^data:image\/(png|jpeg|webp);base64,/.test(image) ? image : undefined,
    foilTexture: typeof raw.foilTexture === 'string' && ['brushed', 'sparkle', 'rainbow', 'custom'].includes(raw.foilTexture) ? raw.foilTexture : 'brushed',
  };
}

function normalizeScratchRedeemCode(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 40);
  return cleaned.length >= 2 ? cleaned : undefined;
}

function normalizeScratchCard(raw: Partial<StoredScratchCard>): StoredScratchCard {
  const foilStyle = normalizeScratchFoilStyle(raw.foilStyle);
  const logoVariant: StoredLogoVariant =
    raw.logoVariant === 'stack' || raw.logoVariant === 'fold' || raw.logoVariant === 'seal'
      ? raw.logoVariant
      : 'fan';
  return {
    id: typeof raw.id === 'string' ? raw.id : `scr_${crypto.randomBytes(6).toString('hex')}`,
    ownerId: typeof raw.ownerId === 'string' && raw.ownerId ? raw.ownerId : undefined,
    ownerUsername:
      typeof raw.ownerUsername === 'string' && raw.ownerUsername ? raw.ownerUsername : undefined,
    isGuest: typeof raw.isGuest === 'boolean' ? raw.isGuest : !raw.ownerId,
    visibility:
      raw.visibility === 'private' ||
      raw.visibility === 'close_friends' ||
      raw.visibility === 'early_access'
        ? raw.visibility
        : 'public',
    editKey: typeof raw.editKey === 'string' && raw.editKey ? raw.editKey : undefined,
    coverPrompt:
      typeof raw.coverPrompt === 'string' && raw.coverPrompt.trim()
        ? raw.coverPrompt.trim().slice(0, 90)
        : 'Scratch to reveal',
    headerBadge:
      typeof raw.headerBadge === 'string' && raw.headerBadge.trim()
        ? raw.headerBadge.trim().slice(0, 40)
        : undefined,
    title: typeof raw.title === 'string' ? raw.title.trim().slice(0, 80) : undefined,
    scratchInstructions:
      typeof raw.scratchInstructions === 'string' ? raw.scratchInstructions.trim().slice(0, 120) : undefined,
    panelShape: raw.panelShape === 'circle' || raw.panelShape === 'ticket' ? raw.panelShape : 'rounded',
    panelCount: typeof raw.panelCount === 'number' ? Math.min(4, Math.max(1, Math.floor(raw.panelCount))) : 1,
    backgroundColor: typeof raw.backgroundColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.backgroundColor) ? raw.backgroundColor : undefined,
    illustrationDataUrl:
      typeof raw.illustrationDataUrl === 'string' && raw.illustrationDataUrl.length <= 48_000 && /^data:image\/(png|jpeg|webp);base64,/.test(raw.illustrationDataUrl)
        ? raw.illustrationDataUrl
        : undefined,
    foilTexture: typeof raw.foilTexture === 'string' && ['brushed', 'sparkle', 'rainbow', 'custom'].includes(raw.foilTexture) ? raw.foilTexture : 'brushed',
    foilStyle,
    logoVariant,
    revealMessage: typeof raw.revealMessage === 'string' ? raw.revealMessage.slice(0, 600) : '',
    redeemCode: normalizeScratchRedeemCode(raw.redeemCode),
    attribution: typeof raw.attribution === 'string' ? raw.attribution.slice(0, 64) : '',
    theme: typeof raw.theme === 'string' && VALID_THEMES.has(raw.theme) ? raw.theme : 'midnight-dark',
    font: typeof raw.font === 'string' && VALID_FONTS.has(raw.font) ? raw.font : 'sans',
    aspectRatio:
      raw.aspectRatio === '16:9' || raw.aspectRatio === '4:5' || raw.aspectRatio === '9:16'
        ? raw.aspectRatio
        : '1:1',
    layout: raw.layout ? normalizeLayout(raw.layout) : undefined,
    scratchedCount:
      typeof raw.scratchedCount === 'number' && Number.isFinite(raw.scratchedCount)
        ? Math.max(0, Math.floor(raw.scratchedCount))
        : 0,
    createdAtMs: typeof raw.createdAtMs === 'number' ? raw.createdAtMs : Date.now(),
    updatedAtMs:
      typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs)
        ? raw.updatedAtMs
        : undefined,
    expiresAtMs:
      raw.expiresAtMs === null
        ? null
        : typeof raw.expiresAtMs === 'number' && Number.isFinite(raw.expiresAtMs)
          ? raw.expiresAtMs
          : Date.now() + 24 * 60 * 60 * 1000,
  };
}

function sanitizeScratchCardForResponse(
  card: StoredScratchCard,
  store?: StoreData
): Omit<StoredScratchCard, 'editKey'> & {
  redeemMeta?: {
    creditReward: number;
    active: boolean;
    remainingUses: number;
    expiresAtMs: number | null;
  };
} {
  const { editKey: _omit, ...rest } = card;
  if (store && rest.redeemCode) {
    const match = (store.redeemCodes || []).find((c) => c.code === rest.redeemCode);
    if (match) {
      return {
        ...rest,
        redeemMeta: {
          creditReward: match.creditReward,
          active: match.active,
          remainingUses: Math.max(0, match.maxUses - match.usedCount),
          expiresAtMs: match.expiresAtMs ?? null,
        },
      };
    }
  }
  return rest;
}

function scratchEditTokenMatches(storedKey: string | undefined, providedToken: unknown): boolean {
  if (!storedKey || typeof providedToken !== 'string' || !providedToken) return false;
  const a = Buffer.from(storedKey, 'utf8');
  const b = Buffer.from(providedToken.trim(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function normalizeStore(parsed: Partial<StoreData> | null | undefined): StoreData {
  return {
    users: Array.isArray(parsed?.users) ? parsed.users : [],
    cards: Array.isArray(parsed?.cards) ? parsed.cards.map(normalizeCard) : [],
    scratchCards: Array.isArray(parsed?.scratchCards)
      ? parsed.scratchCards.map(normalizeScratchCard)
      : [],
    cardComments: Array.isArray(parsed?.cardComments) ? parsed.cardComments : [],
    folders: Array.isArray(parsed?.folders) ? parsed.folders : [],
    teams: Array.isArray(parsed?.teams) ? parsed.teams : [],
    templates: Array.isArray(parsed?.templates) ? parsed.templates : [],
    feedback: Array.isArray(parsed?.feedback) ? parsed.feedback : [],
    ownerMessages: Array.isArray(parsed?.ownerMessages) ? parsed.ownerMessages : [],
    reports: Array.isArray(parsed?.reports) ? parsed.reports : [],
    appeals: Array.isArray(parsed?.appeals) ? parsed.appeals : [],
    customChangelogs: Array.isArray(parsed?.customChangelogs) ? parsed.customChangelogs : [],
    creditLedger: Array.isArray(parsed?.creditLedger) ? parsed.creditLedger : [],
    redeemCodes: Array.isArray(parsed?.redeemCodes) ? parsed.redeemCodes : [],
    redemptionAttempts: Array.isArray(parsed?.redemptionAttempts)
      ? parsed.redemptionAttempts
      : [],
    notifications: Array.isArray(parsed?.notifications) ? parsed.notifications : [],
    closeFriendRecommendations: Array.isArray(parsed?.closeFriendRecommendations)
      ? parsed.closeFriendRecommendations
      : [],
    closeFriendRequests: Array.isArray(parsed?.closeFriendRequests)
      ? parsed.closeFriendRequests
      : [],
    closeFriendFeed: Array.isArray(parsed?.closeFriendFeed) ? parsed.closeFriendFeed : [],
    retentionCleanupJobs: Array.isArray(parsed?.retentionCleanupJobs)
      ? parsed.retentionCleanupJobs
          .filter((job): job is StoredRetentionCleanupJob => Boolean(job && typeof job === 'object'))
          .map((job) => ({
            ...job,
            status:
              job.status === 'completed' || job.status === 'failed'
                ? job.status
                : 'pending',
            attempts:
              typeof job.attempts === 'number' && Number.isFinite(job.attempts)
                ? Math.max(0, Math.floor(job.attempts))
                : 0,
            nextAttemptAtMs:
              typeof job.nextAttemptAtMs === 'number' && Number.isFinite(job.nextAttemptAtMs)
                ? job.nextAttemptAtMs
                : Date.now(),
          }))
      : [],
    processedBillingEvents: Array.isArray(parsed?.processedBillingEvents)
      ? parsed.processedBillingEvents.filter((id): id is string => typeof id === 'string').slice(0, 5000)
      : [],
    platformConfig: normalizePlatformConfig(parsed?.platformConfig || getDefaultPlatformConfig()),
  };
}

const OFFICIAL_CHANGELOG_USER_ID = 'usr_logtocard_official';
const OFFICIAL_CHANGELOG_USERNAME = 'logtocard';

function buildChangelogCardId(version: string): string {
  const slug = version.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return `card_changelog_${slug || 'release'}`;
}

function getAllMergedChangelogs(store: StoreData): ChangelogRelease[] {
  const byVersion = new Map<string, ChangelogRelease>();
  for (const rel of CHANGELOG_RELEASES) {
    byVersion.set(rel.version.toLowerCase(), rel);
  }
  for (const custom of store.customChangelogs || []) {
    byVersion.set(custom.version.toLowerCase(), custom);
  }
  return Array.from(byVersion.values()).sort((a, b) => b.releasedAtMs - a.releasedAtMs);
}

function ensureOfficialLogtocardAccount(store: StoreData): { user: StoredUser; created: boolean } {
  const existing = store.users.find((u) => u.id === OFFICIAL_CHANGELOG_USER_ID);
  if (existing) {
    return { user: existing, created: false };
  }
  const created: StoredUser = {
    id: OFFICIAL_CHANGELOG_USER_ID,
    username: OFFICIAL_CHANGELOG_USERNAME,
    fullName: 'LogToCard · Kontyra',
    email: 'hello@kontyra.name.ng',
    bio: 'Official LogToCard product changelogs, release announcements, and design system dispatches.',
    provider: 'kontyra',
    plan: 'pro',
    customWatermark: 'LogToCard · Kontyra',
    salt: '',
    passwordHash: '',
    createdAt: 1765430400000,
  };
  store.users.push(created);
  return { user: created, created: true };
}

function syncChangelogCardsIntoStore(store: StoreData): boolean {
  let dirty = false;

  if (ensureOfficialLogtocardAccount(store).created) {
    dirty = true;
  }

  const changelogTeam =
    store.teams.find((t) => {
      const owner = store.users.find((u) => u.id === t.ownerId);
      return isOfficialTeamAccount(t, owner) && t.officialFunction === 'changelogs';
    }) ||
    store.teams.find(
      (t) =>
        t.ownerId === OFFICIAL_CHANGELOG_USER_ID &&
        (t.officialFunction === 'platform' || !t.officialFunction)
    );
  const targetTeamId = changelogTeam?.id;

  const byCardId = new Map(store.cards.map((c, idx) => [c.id, idx]));
  const releases = getAllMergedChangelogs(store);

  for (const rel of releases) {
    const cardId = buildChangelogCardId(rel.version);
    const targetQuote = rel.cardQuote.slice(0, 260);
    const targetTheme = VALID_THEMES.has(rel.cardTheme)
      ? rel.cardTheme
      : 'pro-obsidian-brass';
    const targetFont = VALID_FONTS.has(rel.cardFont) ? rel.cardFont : 'fraunces';
    const targetBadge = rel.cardBadge.slice(0, 40);
    const targetCtaUrl = `/changelog/${encodeURIComponent(rel.version)}`;

    const existingIdx = byCardId.get(cardId);
    if (existingIdx !== undefined) {
      const existing = store.cards[existingIdx];
      if (
        existing.quote !== targetQuote ||
        existing.theme !== targetTheme ||
        existing.font !== targetFont ||
        existing.modeMeta?.badge !== targetBadge ||
        (existing.modeMeta?.ctaUrl || '') !== targetCtaUrl ||
        existing.teamId !== targetTeamId ||
        existing.expiresAtMs !== null
      ) {
        store.cards[existingIdx] = {
          ...existing,
          teamId: targetTeamId,
          quote: targetQuote,
          theme: targetTheme,
          font: targetFont,
          modeMeta: {
            ...(existing.modeMeta || {}),
            badge: targetBadge,
            ctaText: existing.modeMeta?.ctaText || 'Read Changelog',
            ctaUrl: targetCtaUrl,
          },
          expiresAtMs: null,
          retentionDays: null,
          updatedAtMs: Math.max(existing.updatedAtMs || 0, rel.releasedAtMs),
        };
        dirty = true;
      }
      continue;
    }

    const newCard = normalizeCard({
      id: cardId,
      ownerId: OFFICIAL_CHANGELOG_USER_ID,
      ownerUsername: OFFICIAL_CHANGELOG_USERNAME,
      teamId: targetTeamId,
      quote: targetQuote,
      author: 'Kontyra Engineering',
      theme: targetTheme,
      font: targetFont,
      aspectRatio: '1:1',
      mode: 'announcement',
      modeMeta: {
        badge: targetBadge,
        ctaText: 'Read Changelog',
        ctaUrl: targetCtaUrl,
      },
      showWatermark: true,
      archived: false,
      visibility: 'public',
      imageKey: '',
      imageUrl: '',
      layout: {
        textAlign: 'left',
        verticalAlign: 'center',
        paddingScale: 'balanced',
        fontScale: 1,
        accentStyle: 'bar',
        backdropStrength: 55,
        patternOverlay: 'auto',
      },
      createdAtMs: rel.releasedAtMs,
      updatedAtMs: rel.releasedAtMs,
      expiresAtMs: null,
      retentionDays: null,
    });
    store.cards.push(newCard);
    byCardId.set(cardId, store.cards.length - 1);
    dirty = true;
  }

  return dirty;
}

function readStore(storePath = STORE_PATH): StoreData {
  try {
    if (!fs.existsSync(storePath)) {
      return normalizeStore(null);
    }
    const raw = fs.readFileSync(storePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return normalizeStore(parsed);
  } catch {
    return normalizeStore(null);
  }
}

function writeStore(data: StoreData, storePath = STORE_PATH): void {
  try {
    const dir = path.dirname(storePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(storePath, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.warn('Could not write local store:', err);
  }
}

const R2_STORE_KEY = 'store/users-store.json';

function createStoreManager(options?: { storePath?: string; disableR2?: boolean }) {
  const storePath = options?.storePath ? path.resolve(options.storePath) : STORE_PATH;
  const useR2 = !options?.disableR2 && isR2Configured();
  let lockChain: Promise<void> = Promise.resolve();

  const readStoreAsync = async (): Promise<StoreData> => {
    if (useR2) {
      const remote = await readR2Json<Partial<StoreData>>(R2_STORE_KEY);
      if (remote && Array.isArray(remote.users) && Array.isArray(remote.cards)) {
        const normalized = normalizeStore(remote);
        writeStore(normalized, storePath);
        return normalized;
      }
    }
    return readStore(storePath);
  };

  const writeStoreAsync = async (data: StoreData): Promise<void> => {
    writeStore(data, storePath);
    if (useR2) {
      await writeR2Json(R2_STORE_KEY, data);
    }
  };

  const withStoreLock = <T>(
    fn: (store: StoreData) => Promise<T> | T
  ): Promise<T> => {
    const run = async () => {
      const store = await readStoreAsync();
      const beforeSnapshot = JSON.stringify(store);
      const result = await fn(store);
      const afterSnapshot = JSON.stringify(store);
      if (beforeSnapshot !== afterSnapshot) {
        await writeStoreAsync(store);
      }
      return result;
    };

    const next = lockChain.then(run, run);
    lockChain = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  };

  return { readStoreAsync, writeStoreAsync, withStoreLock };
}

function hashPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  if (!salt || !expectedHash) return false;
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

interface TokenPayload {
  uid: string;
  un?: string;
  fn?: string;
  em?: string;
  pr?: 'local' | 'kontyra' | 'google';
  pl?: WorkspacePlanTier;
  cw?: string;
  exp: number;
}

function signToken(user: StoredUser): string {
  const payload: TokenPayload = {
    uid: user.id,
    un: user.username,
    fn: user.fullName,
    em: user.email,
    pr: user.provider,
    pl: user.plan,
    cw: user.customWatermark,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as TokenPayload;
    if (!payload.uid || typeof payload.exp !== 'number' || payload.exp < Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function hydrateUserFromToken(payload: TokenPayload): StoredUser {
  return {
    id: payload.uid,
    username: payload.un || 'creator',
    fullName: payload.fn || 'Creator',
    email: payload.em || '',
    provider:
      payload.pr === 'kontyra'
        ? 'kontyra'
        : payload.pr === 'google'
          ? 'google'
          : 'local',
    plan:
      payload.pl === 'business'
        ? 'business'
        : payload.pl === 'pro'
          ? 'pro'
          : 'starter',
    customWatermark: stripAttributionAt(payload.cw || ''),
    salt: '',
    passwordHash: '',
    createdAt: Date.now(),
  };
}

function isOwnerAccount(user?: StoredUser | null): boolean {
  return isOwnerUser(user);
}

function isVerifiedUserAccount(user?: StoredUser | null): boolean {
  if (!user) return false;
  if (user.isVerified === true) return true;
  if (user.isVerified === false) return false;
  return user.id === OFFICIAL_CHANGELOG_USER_ID || isPrimaryOwnerUser(user);
}

function sanitizeVerifiedSinceLabel(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 24);
  return cleaned || undefined;
}

function sanitizeFoundedLabel(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 32);
  return cleaned || undefined;
}

function hashRecoveryToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function ensureMissingPasswordNotification(store: StoreData, user: StoredUser) {
  if (user.passwordHash || user.id === OFFICIAL_CHANGELOG_USER_ID) return;
  const existing = store.notifications.some(
    (n) => n.userId === user.id && n.referenceId === 'set_password_reminder'
  );
  if (existing) return;
  createNotification(store, {
    userId: user.id,
    type: 'account_security',
    title: 'Set an account password',
    message: `You signed in without a password. Add a backup password in Account so you can also sign in anytime using @${user.username}.`,
    referenceId: 'set_password_reminder',
  });
}

function clearMissingPasswordNotification(store: StoreData, userId: string) {
  store.notifications = store.notifications.filter(
    (n) => !(n.userId === userId && n.referenceId === 'set_password_reminder')
  );
}

function slugifyTeamName(raw: string): string {
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/^@/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || 'team';
}

function getTeamSlugBase(team: StoredTeam): string {
  return team.slug ? slugifyTeamName(team.slug) : slugifyTeamName(team.name);
}

function ensureUniqueTeamSlug(store: StoreData, desired: string, excludeTeamId?: string): string {
  const base = slugifyTeamName(desired);
  let candidate = base;
  let suffix = 2;
  const taken = (slug: string) =>
    store.teams.some(
      (t) => t.id !== excludeTeamId && getTeamSlugBase(t) === slug
    );
  while (taken(candidate)) {
    const tail = `-${suffix}`;
    candidate = `${base.slice(0, Math.max(1, 40 - tail.length))}${tail}`;
    suffix += 1;
  }
  return candidate;
}

const RESERVED_TEAM_SLUGS = new Set([
  'admin',
  'api',
  'app',
  'account',
  'brand-kit',
  'changelog',
  'close-friends',
  'credits',
  'dashboard',
  'docs',
  'embed',
  'explore',
  'feedback',
  'help',
  'home',
  'inbox',
  'kontyra',
  'logtocard',
  'marketplace',
  'official',
  'owner',
  'pricing',
  'privacy',
  'scratch',
  'settings',
  'signin',
  'signup',
  'studio',
  'support',
  'team',
  'teams',
  'terms',
]);

function checkTeamAvailability(
  store: StoreData,
  rawName: string,
  rawSlug: string,
  excludeTeamId?: string,
  options?: { allowReserved?: boolean; skipSlugReservedCheck?: boolean }
): {
  nameValid: boolean;
  nameAvailable: boolean;
  slugValid: boolean;
  slugAvailable: boolean;
  normalizedSlug: string;
  available: boolean;
  error?: string;
} {
  const name = rawName.trim().replace(/\s+/g, ' ');
  const normalizedSlug = rawSlug.trim()
    ? slugifyTeamName(rawSlug)
    : name
      ? slugifyTeamName(name)
      : '';

  const excludedTeam = excludeTeamId
    ? store.teams.find((t) => t.id === excludeTeamId)
    : undefined;
  const isKeepingSameSlug = Boolean(
    excludedTeam && normalizedSlug && getTeamSlugBase(excludedTeam) === normalizedSlug
  );
  const reservedBlocked = Boolean(
    normalizedSlug &&
      !options?.skipSlugReservedCheck &&
      RESERVED_TEAM_SLUGS.has(normalizedSlug) &&
      !options?.allowReserved &&
      !isKeepingSameSlug
  );

  if (name && name.length < 2) {
    return {
      nameValid: false,
      nameAvailable: false,
      slugValid: false,
      slugAvailable: false,
      normalizedSlug,
      available: false,
      error: 'Team name must be at least 2 characters.',
    };
  }
  if (name.length > 60) {
    return {
      nameValid: false,
      nameAvailable: false,
      slugValid: false,
      slugAvailable: false,
      normalizedSlug,
      available: false,
      error: 'Team name must be 60 characters or fewer.',
    };
  }
  if (normalizedSlug && normalizedSlug.length < 2) {
    return {
      nameValid: true,
      nameAvailable: true,
      slugValid: false,
      slugAvailable: false,
      normalizedSlug,
      available: false,
      error: 'Team handle must be at least 2 characters.',
    };
  }
  if (reservedBlocked) {
    return {
      nameValid: true,
      nameAvailable: true,
      slugValid: false,
      slugAvailable: false,
      normalizedSlug,
      available: false,
      error: `"${normalizedSlug}" is a reserved name. Choose another.`,
    };
  }
  const lowerName = name.toLowerCase();
  const nameTaken = Boolean(
    name &&
      store.teams.some(
        (t) => t.id !== excludeTeamId && t.name.trim().toLowerCase() === lowerName
      )
  );
  const slugTaken = Boolean(
    normalizedSlug &&
      !options?.skipSlugReservedCheck &&
      store.teams.some(
        (t) => t.id !== excludeTeamId && getTeamSlugBase(t) === normalizedSlug
      )
  );

  let error: string | undefined;
  if (nameTaken) error = `Team name "${name}" is already taken.`;
  else if (slugTaken) error = `Team handle "/team/${normalizedSlug}" is already taken.`;

  return {
    nameValid: !name || name.length >= 2,
    nameAvailable: !nameTaken,
    slugValid: !normalizedSlug || (normalizedSlug.length >= 2 && !reservedBlocked),
    slugAvailable: !slugTaken,
    normalizedSlug,
    available:
      !nameTaken &&
      !slugTaken &&
      (!name || name.length >= 2) &&
      (!normalizedSlug || !reservedBlocked),
    error,
  };
}

function isTeamVerifiedAccount(
  team: StoredTeam,
  owner?: StoredUser | null,
  now = Date.now(),
  globalTrialExpiry?: number | null
): boolean {
  if (!team.isVerified || !owner) return false;
  return getEffectiveUserPlan(owner, now, globalTrialExpiry) === 'business';
}

type OfficialTeamFunctionValue = 'platform' | 'changelogs' | 'background_designer' | 'brand';

function normalizeOfficialTeamFunction(value: unknown): OfficialTeamFunctionValue | undefined {
  if (
    value === 'platform' ||
    value === 'changelogs' ||
    value === 'background_designer' ||
    value === 'brand'
  ) {
    return value;
  }
  return undefined;
}

function isAutoOfficialTeam(team: StoredTeam, owner?: StoredUser | null): boolean {
  if (!owner || team.ownerId !== owner.id) return false;
  return isPrimaryOwnerUser(owner) || owner.id === OFFICIAL_CHANGELOG_USER_ID;
}

function isOfficialTeamAccount(team: StoredTeam, owner?: StoredUser | null): boolean {
  return Boolean(team.officialBadge) || isAutoOfficialTeam(team, owner);
}

function getTeamOfficialBadge(team: StoredTeam): 'gold' | 'silver' {
  return team.officialBadge === 'silver' ? 'silver' : 'gold';
}

function isLogtocardTeamAdmin(
  user: StoredUser | null | undefined,
  team: StoredTeam
): boolean {
  return Boolean(user && team.ownerId === OFFICIAL_CHANGELOG_USER_ID && isPrimaryOwnerUser(user));
}

function getTeamMemberRoleForUser(
  user: StoredUser | null | undefined,
  team: StoredTeam
): 'owner' | 'editor' | 'viewer' | null {
  if (!user) return null;
  if (isLogtocardTeamAdmin(user, team)) return 'owner';
  if (team.ownerId === user.id) return 'owner';
  const member = team.members.find((m) => m.userId === user.id);
  return member?.role || null;
}

function canAccessTeamWorkspace(
  user: StoredUser | null | undefined,
  team: StoredTeam
): boolean {
  return getTeamMemberRoleForUser(user, team) !== null;
}

function canEditTeamWorkspace(
  user: StoredUser | null | undefined,
  team: StoredTeam
): boolean {
  const role = getTeamMemberRoleForUser(user, team);
  return role === 'owner' || role === 'editor';
}

function canActAsTeamOwner(
  user: StoredUser | null | undefined,
  team: StoredTeam
): boolean {
  return getTeamMemberRoleForUser(user, team) === 'owner';
}

interface ResolvedCreatorAffiliation {
  teamId: string;
  teamName: string;
  teamSlug: string;
  badgeVariant: 'official' | 'officialSilver' | 'business';
  officialFunction?: OfficialTeamFunctionValue;
  avatarUrl?: string;
}

function isTeamEligibleForAffiliation(
  store: StoreData,
  team: StoredTeam,
  now = Date.now()
): boolean {
  if (team.isPublic === false) return false;
  const cfg = normalizePlatformConfig(store.platformConfig);
  const owner = store.users.find((u) => u.id === team.ownerId);
  return (
    isOfficialTeamAccount(team, owner) ||
    isTeamVerifiedAccount(team, owner, now, cfg.globalProTrialExpiresAtMs)
  );
}

function userIsActiveAffiliateMember(user: StoredUser, team: StoredTeam): boolean {
  return getTeamMemberRoleForUser(user, team) !== null;
}

const MAX_TEAM_AFFILIATIONS = 10;

function getUserRawAffiliatedTeamIds(user?: StoredUser | null): string[] {
  if (!user) return [];
  if (Array.isArray(user.affiliatedTeamIds)) {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const id of user.affiliatedTeamIds) {
      if (typeof id === 'string') {
        const clean = id.trim();
        if (clean && !seen.has(clean)) {
          seen.add(clean);
          out.push(clean);
        }
      }
    }
    return out;
  }
  return user.affiliatedTeamId ? [user.affiliatedTeamId] : [];
}

function buildResolvedAffiliation(
  store: StoreData,
  team: StoredTeam
): ResolvedCreatorAffiliation {
  const owner = store.users.find((u) => u.id === team.ownerId);
  const isOfficial = isOfficialTeamAccount(team, owner);
  const badgeVariant: ResolvedCreatorAffiliation['badgeVariant'] = isOfficial
    ? getTeamOfficialBadge(team) === 'silver'
      ? 'officialSilver'
      : 'official'
    : 'business';
  const officialFunction = isOfficial
    ? normalizeOfficialTeamFunction(team.officialFunction)
    : undefined;
  return {
    teamId: team.id,
    teamName: team.name,
    teamSlug: getTeamSlugBase(team),
    badgeVariant,
    ...(officialFunction ? { officialFunction } : {}),
    ...(team.avatarUrl ? { avatarUrl: team.avatarUrl } : {}),
  };
}

function resolveUserAffiliations(
  store: StoreData,
  user?: StoredUser | null,
  now = Date.now()
): ResolvedCreatorAffiliation[] {
  if (!user) return [];
  const rawIds = getUserRawAffiliatedTeamIds(user);
  if (rawIds.length === 0) return [];
  const seen = new Set<string>();
  const resolved: ResolvedCreatorAffiliation[] = [];
  for (const teamId of rawIds) {
    const team = store.teams.find((t) => t.id === teamId);
    if (!team || seen.has(team.id)) continue;
    if (!isTeamEligibleForAffiliation(store, team, now)) continue;
    if (user.id !== OFFICIAL_CHANGELOG_USER_ID && !userIsActiveAffiliateMember(user, team)) continue;
    seen.add(team.id);
    resolved.push(buildResolvedAffiliation(store, team));
    if (resolved.length >= MAX_TEAM_AFFILIATIONS) break;
  }
  return resolved;
}

function resolveUserAffiliation(
  store: StoreData,
  user?: StoredUser | null,
  now = Date.now()
): ResolvedCreatorAffiliation | null {
  return resolveUserAffiliations(store, user, now)[0] ?? null;
}

type CardBadgePreference = 'official' | 'verified' | 'pro' | 'none';

function normalizeCardBadgePreference(value: unknown): CardBadgePreference | undefined {
  return value === 'official' || value === 'verified' || value === 'pro' || value === 'none'
    ? value
    : undefined;
}

function resolveTeamSeatPolicy(
  store: StoreData,
  team: StoredTeam,
  now = Date.now()
): {
  ownerPlan: WorkspacePlanTier;
  isOfficial: boolean;
  baseMemberLimit: number;
  extraSeats: number;
  officialSeatLimit?: number;
  memberLimit: number;
  canExpandSeats: boolean;
  extraSeatPriceNgn: number;
  extraSeatPriceUsd: number;
} {
  const cfg = normalizePlatformConfig(store.platformConfig);
  const owner = store.users.find((u) => u.id === team.ownerId);
  const ownerPlan = owner
    ? getEffectiveUserPlan(
        owner,
        now,
        cfg.globalProTrialExpiresAtMs,
        cfg.globalBusinessTrialExpiresAtMs
      )
    : 'starter';
  const isOfficial = isOfficialTeamAccount(team, owner);
  const defaultOfficialLimit = Math.max(1, cfg.officialTeamMemberLimit ?? 25);
  const officialSeatLimit =
    isOfficial &&
    typeof team.officialSeatLimit === 'number' &&
    Number.isInteger(team.officialSeatLimit) &&
    team.officialSeatLimit >= 1
      ? Math.min(500, team.officialSeatLimit)
      : undefined;
  const extraSeats =
    !isOfficial &&
    typeof team.extraSeats === 'number' &&
    Number.isInteger(team.extraSeats) &&
    team.extraSeats > 0
      ? team.extraSeats
      : 0;
  const baseMemberLimit = isOfficial
    ? defaultOfficialLimit
    : ownerPlan === 'business'
      ? Math.max(2, cfg.businessTeamMemberLimit || 5)
      : ownerPlan === 'pro'
        ? Math.max(1, cfg.proTeamMemberLimit ?? 1)
        : 1;
  const memberLimit = isOfficial
    ? officialSeatLimit ?? defaultOfficialLimit
    : ownerPlan === 'business'
      ? baseMemberLimit + extraSeats
      : baseMemberLimit;

  return {
    ownerPlan,
    isOfficial,
    baseMemberLimit,
    extraSeats,
    officialSeatLimit,
    memberLimit,
    canExpandSeats: !isOfficial && ownerPlan === 'business',
    extraSeatPriceNgn: cfg.businessExtraSeatPriceNgn ?? BUSINESS_EXTRA_SEAT_PRICE_NGN,
    extraSeatPriceUsd: cfg.businessExtraSeatPriceUsd ?? BUSINESS_EXTRA_SEAT_PRICE_USD,
  };
}

function serializeTeamForWorkspace(
  store: StoreData,
  team: StoredTeam,
  now = Date.now(),
  viewerUser?: StoredUser | null
) {
  const cfg = normalizePlatformConfig(store.platformConfig);
  const owner = store.users.find((u) => u.id === team.ownerId);
  const seatPolicy = resolveTeamSeatPolicy(store, team, now);
  const ownerPlan: 'free' | 'pro' | 'business' = owner
    ? seatPolicy.ownerPlan === 'starter'
      ? 'free'
      : seatPolicy.ownerPlan
    : 'free';
  const isOfficial = seatPolicy.isOfficial;
  const officialFunction = isOfficial ? normalizeOfficialTeamFunction(team.officialFunction) : undefined;
  const teamCards = store.cards.filter((c) => c.teamId === team.id);
  const folderCount = store.folders.filter((f) => f.teamId === team.id).length;
  const publicCardCount = teamCards.filter((c) => c.visibility === 'public' && !c.archived).length;
  const pendingJoinRequestsCount = (team.joinRequests || []).filter(
    (r) => r.status === 'pending'
  ).length;
  return {
    ...team,
    slug: getTeamSlugBase(team),
    bio: team.bio || '',
    avatarUrl: team.avatarUrl || '',
    coverPhotoUrl: team.coverPhotoUrl || '',
    coverPhotoPosition:
      team.coverPhotoPosition === 'top' || team.coverPhotoPosition === 'bottom'
        ? team.coverPhotoPosition
        : 'center',
    socialLinks: team.socialLinks || {},
    isPublic: team.isPublic !== false,
    showMembersPublicly: team.showMembersPublicly !== false,
    allowJoinRequests: !isOfficial && team.allowJoinRequests !== false,
    pendingJoinRequestsCount,
    ownerPlan,
    baseMemberLimit: seatPolicy.baseMemberLimit,
    extraSeats: seatPolicy.extraSeats,
    officialSeatLimit: seatPolicy.officialSeatLimit,
    memberLimit: seatPolicy.memberLimit,
    canExpandSeats: seatPolicy.canExpandSeats,
    extraSeatPriceNgn: seatPolicy.extraSeatPriceNgn,
    extraSeatPriceUsd: seatPolicy.extraSeatPriceUsd,
    ownerUsername: owner?.username || '',
    ownedByLogtocard: team.ownerId === OFFICIAL_CHANGELOG_USER_ID,
    canManage: viewerUser ? canActAsTeamOwner(viewerUser, team) : undefined,
    isOfficial,
    officialBadge: getTeamOfficialBadge(team),
    officialFunction,
    isVerified: isTeamVerifiedAccount(team, owner, now, cfg.globalProTrialExpiresAtMs),
    verifiedAtMs: team.verifiedAtMs,
    verifiedSinceLabel: team.verifiedSinceLabel || undefined,
    foundedLabel: team.foundedLabel || undefined,
    cardCount: teamCards.length,
    folderCount,
    publicCardCount,
  };
}

const AUTO_SUSPEND_REPORT_THRESHOLD = 15;
const RESTRICTED_ACCOUNT_ALLOWED_PATHS = new Set([
  '/api/auth/me',
  '/api/appeals',
  '/api/appeals/me',
  '/api/auth/kontyra/logout',
]);

function getEffectiveAccountStatus(
  user?: StoredUser | null,
  now = Date.now()
): 'active' | 'suspended' | 'banned' {
  if (!user || isPrimaryOwnerUser(user)) return 'active';
  if (user.accountStatus === 'banned') return 'banned';
  if (user.accountStatus === 'suspended') {
    if (
      typeof user.suspendedUntilMs === 'number' &&
      user.suspendedUntilMs > 0 &&
      now >= user.suspendedUntilMs
    ) {
      return 'active';
    }
    return 'suspended';
  }
  return 'active';
}

function getRequestPathname(req: Request): string {
  const raw = (req.originalUrl || req.url || req.path || '').split('?')[0];
  return raw.length > 1 && raw.endsWith('/') ? raw.slice(0, -1) : raw;
}

function countActiveReportsForUser(store: StoreData, targetUser: StoredUser): number {
  const reports = store.reports || [];
  const resetAt = targetUser.reportsResetAtMs || 0;
  const targetHandle = targetUser.username.toLowerCase();
  const seenReporters = new Set<string>();
  for (const r of reports) {
    if (r.status === 'dismissed') continue;
    if (r.createdAtMs <= resetAt) continue;
    const matchesUser =
      r.targetUserId === targetUser.id ||
      (r.targetType === 'user' && r.targetId.replace(/^@/, '').toLowerCase() === targetHandle);
    if (!matchesUser) continue;
    // Deduplicate by signed-in reporter so one user cannot mass-report to trigger auto-suspension.
    // Guest reports remain visible in the admin inbox for manual review.
    if (r.reporterUserId) {
      seenReporters.add(`u:${r.reporterUserId}`);
    }
  }
  return seenReporters.size;
}

function toPublicUser(
  user: StoredUser,
  proStorageLimit = 500,
  starterStorageLimit = STARTER_SAVED_CARD_LIMIT,
  globalProTrialExpiresAtMs?: number | null,
  businessStorageLimit = BUSINESS_SAVED_CARD_LIMIT,
  affiliation?: ResolvedCreatorAffiliation | ResolvedCreatorAffiliation[] | null
) {
  const resolvedAffiliations = Array.isArray(affiliation)
    ? affiliation
    : affiliation
      ? [affiliation]
      : [];
  const primaryAffiliation = resolvedAffiliations[0] ?? null;
  const now = Date.now();
  const plan = getEffectiveUserPlan(user, now, globalProTrialExpiresAtMs);
  const proTrialExpiresAtMs =
    getEffectiveProTrialExpiresAtMs(user, now, globalProTrialExpiresAtMs) ??
    user.proTrialExpiresAtMs;
  const storageLimit =
    plan === 'business'
      ? businessStorageLimit
      : plan === 'pro'
        ? proStorageLimit
        : starterStorageLimit;
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    email: user.email,
    bio: user.bio || '',
    profilePhotoUrl: user.profilePhotoUrl || '',
    coverPhotoUrl: user.coverPhotoUrl || '',
    coverPhotoPosition:
      user.coverPhotoPosition === 'top' || user.coverPhotoPosition === 'bottom'
        ? user.coverPhotoPosition
        : 'center',
    socialLinks: user.socialLinks || {},
    featuredCardIds: user.featuredCardIds || [],
    preferredCardBadge: user.preferredCardBadge ?? null,
    affiliatedTeamId: primaryAffiliation ? primaryAffiliation.teamId : null,
    affiliatedTeamIds: resolvedAffiliations.map((a) => a.teamId),
    affiliation: primaryAffiliation,
    affiliations: resolvedAffiliations,
    provider: user.provider,
    hasPassword: Boolean(user.passwordHash),
    plan,
    basePlan: user.plan,
    customWatermark: user.customWatermark,
    brandKit: normalizeBrandKit(user.brandKit, user.customWatermark),
    storageLimit,
    proTrialExpiresAtMs,
    businessTrialExpiresAtMs:
      (user.businessTrialExpiresAtMs ?? 0) > now ? user.businessTrialExpiresAtMs : undefined,
    downgradeGraceExpiresAtMs: user.downgradeGraceExpiresAtMs ?? null,
    downgradedFromPlan: user.downgradedFromPlan ?? null,
    downgradeKeepCardIds: Array.isArray(user.downgradeKeepCardIds)
      ? user.downgradeKeepCardIds
      : [],
    themePreference:
      user.themePreference === 'light' || user.themePreference === 'dark'
        ? user.themePreference
        : undefined,
    bottomNavItems: Array.isArray(user.bottomNavItems)
      ? normalizeBottomNavItems(user.bottomNavItems, resolveUserRole(user) !== 'user')
      : undefined,
    creditsBalance: typeof user.creditsBalance === 'number' ? user.creditsBalance : 30,
    promoCreditsBalance:
      typeof user.promoCreditsBalance === 'number' ? user.promoCreditsBalance : undefined,
    redeemedCreditsBalance:
      typeof user.redeemedCreditsBalance === 'number' ? user.redeemedCreditsBalance : undefined,
    purchasedCreditsBalance:
      typeof user.purchasedCreditsBalance === 'number' ? user.purchasedCreditsBalance : undefined,
    totalCreditsReceived:
      typeof user.totalCreditsReceived === 'number' ? user.totalCreditsReceived : 30,
    totalCreditsSpent:
      typeof user.totalCreditsSpent === 'number' ? user.totalCreditsSpent : 0,
    role: resolveUserRole(user),
    isOwner: isOwnerAccount(user),
    isPrimaryOwner: isPrimaryOwnerUser(user),
    isAdmin: user.isAdmin === true,
    isVerified: isVerifiedUserAccount(user),
    verifiedAtMs: isVerifiedUserAccount(user) ? user.verifiedAtMs || user.createdAt : undefined,
    verifiedSinceLabel: isVerifiedUserAccount(user) ? user.verifiedSinceLabel || undefined : undefined,
    accountStatus: getEffectiveAccountStatus(user, now),
    moderationReason:
      getEffectiveAccountStatus(user, now) !== 'active' ? user.moderationReason || '' : '',
    moderatedAtMs: user.moderatedAtMs,
    suspendedUntilMs:
      getEffectiveAccountStatus(user, now) === 'suspended' ? (user.suspendedUntilMs ?? null) : null,
    autoSuspended:
      getEffectiveAccountStatus(user, now) === 'suspended' && user.autoSuspended === true,
    createdAt: user.createdAt,
  };
}

interface AuthedRequest extends Request {
  authUser?: StoredUser;
  authIdentity?: { uid: string; kind: 'server' | 'firebase' };
}

function createAuthMiddlewares(storeManager: ReturnType<typeof createStoreManager>) {
  async function requireAuth(
    req: AuthedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const header = req.headers.authorization;
      if (!header || !header.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const token = header.slice(7).trim();
      const payload = verifyToken(token);
      if (!payload) {
        res.status(401).json({ error: 'Session expired or invalid.' });
        return;
      }

      const store = await storeManager.readStoreAsync();
      const cfg = normalizePlatformConfig(store.platformConfig);
      let user = store.users.find((u) => u.id === payload.uid);
      const needsGlobalTrialSync = Boolean(
        user &&
          user.id !== 'usr_logtocard_official' &&
          user.plan === 'starter' &&
          cfg.globalProTrialExpiresAtMs &&
          cfg.globalProTrialExpiresAtMs > Date.now() &&
          (user.proTrialExpiresAtMs ?? 0) < cfg.globalProTrialExpiresAtMs
      );
      if (!user && payload.un) {
        user = await storeManager.withStoreLock((lockedStore) => {
          let existing = lockedStore.users.find((u) => u.id === payload.uid);
          if (!existing) {
            existing = hydrateUserFromToken(payload);
            lockedStore.users.push(existing);
          }
          ensureUserCreditsInitialized(lockedStore, existing);
          return existing;
        });
      } else if (
        user &&
        user.id !== 'usr_logtocard_official' &&
        (typeof user.creditsInitializedAt !== 'number' || needsGlobalTrialSync)
      ) {
        user = await storeManager.withStoreLock((lockedStore) => {
          const existing = lockedStore.users.find((u) => u.id === payload.uid);
          if (existing) {
            ensureUserCreditsInitialized(lockedStore, existing);
          }
          return existing;
        });
      }
      if (!user) {
        res.status(401).json({ error: 'Account not found.' });
        return;
      }

      const effectiveStatus = getEffectiveAccountStatus(user, Date.now());
      if (effectiveStatus !== 'active') {
        const pathname = getRequestPathname(req);
        if (!RESTRICTED_ACCOUNT_ALLOWED_PATHS.has(pathname)) {
          res.status(403).json({
            error:
              effectiveStatus === 'banned'
                ? `Your account has been permanently banned.${user.moderationReason ? ` Reason: ${user.moderationReason}` : ''} You may submit an appeal for review.`
                : `Your account is currently suspended.${user.moderationReason ? ` Reason: ${user.moderationReason}` : ''} You may submit an appeal for review.`,
            accountStatus: effectiveStatus,
            moderationReason: user.moderationReason || '',
            suspendedUntilMs: user.suspendedUntilMs ?? null,
            autoSuspended: user.autoSuspended === true,
          });
          return;
        }
      }

      req.authUser = user;
      req.authIdentity = { uid: user.id, kind: 'server' };
      next();
    } catch (err) {
      console.error('Auth middleware error:', err);
      res.status(500).json({ error: 'Authentication check failed.' });
    }
  }

  async function requireAnyAuth(
    req: AuthedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const header = req.headers.authorization;
      if (!header || !header.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const token = header.slice(7).trim();

      // 1. Check server HMAC session token
      const serverPayload = verifyToken(token);
      if (serverPayload) {
        const store = await storeManager.readStoreAsync();
        const user =
          store.users.find((u) => u.id === serverPayload.uid) ||
          (serverPayload.un ? hydrateUserFromToken(serverPayload) : undefined);
        if (user) {
          const effectiveStatus = getEffectiveAccountStatus(user, Date.now());
          if (effectiveStatus !== 'active') {
            const pathname = getRequestPathname(req);
            if (!RESTRICTED_ACCOUNT_ALLOWED_PATHS.has(pathname)) {
              res.status(403).json({
                error:
                  effectiveStatus === 'banned'
                    ? `Your account has been permanently banned.${user.moderationReason ? ` Reason: ${user.moderationReason}` : ''}`
                    : `Your account is currently suspended.${user.moderationReason ? ` Reason: ${user.moderationReason}` : ''}`,
                accountStatus: effectiveStatus,
                moderationReason: user.moderationReason || '',
                suspendedUntilMs: user.suspendedUntilMs ?? null,
                autoSuspended: user.autoSuspended === true,
              });
              return;
            }
          }
          ensureUserCreditsInitialized(store, user);
          const cfg = normalizePlatformConfig(store.platformConfig);
          req.authUser = {
            ...user,
            plan: getEffectiveUserPlan(user, Date.now(), cfg.globalProTrialExpiresAtMs),
          };
          req.authIdentity = { uid: user.id, kind: 'server' };
          next();
          return;
        }
      }

      // 2. Check Firebase ID token (Google / Firebase Auth users)
      const verified = await verifyFirebaseIdToken(token);
      if (verified) {
        req.authIdentity = { uid: verified.uid, kind: 'firebase' };
        next();
        return;
      }

      res.status(401).json({ error: 'Invalid or expired authentication token.' });
    } catch (err) {
      console.error('AnyAuth middleware error:', err);
      res.status(500).json({ error: 'Authentication check failed.' });
    }
  }

  function isAuthorizedBackgroundDesigner(store: StoreData, user?: StoredUser | null): boolean {
    if (!user) return false;
    if (user.email?.trim().toLowerCase() === BACKGROUND_LIBRARY_ADMIN_EMAIL) {
      return true;
    }
    if (getEffectiveAccountStatus(user, Date.now()) !== 'active') {
      return false;
    }
    return store.teams.some((team) => {
      const owner = store.users.find((u) => u.id === team.ownerId);
      if (!isOfficialTeamAccount(team, owner)) return false;
      if (team.officialFunction !== 'background_designer') return false;
      return canEditTeamWorkspace(user, team);
    });
  }

  async function requireBackgroundAdminAuth(
    req: AuthedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const header = req.headers.authorization;
      if (!header?.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const token = header.slice(7).trim();
      const serverPayload = verifyToken(token);
      if (serverPayload) {
        const store = await storeManager.readStoreAsync();
        const user =
          store.users.find((candidate) => candidate.id === serverPayload.uid) ||
          (serverPayload.un ? hydrateUserFromToken(serverPayload) : undefined);
        if (isAuthorizedBackgroundDesigner(store, user)) {
          req.authUser = user;
          req.authIdentity = { uid: user!.id, kind: 'server' };
          next();
          return;
        }
        res.status(403).json({
          error:
            'Background Library access is restricted to the platform owner and Log To Card Background Designer team editors.',
        });
        return;
      }
      const verified = await verifyFirebaseIdToken(token);
      if (!verified) {
        res.status(401).json({ error: 'Invalid or expired authentication token.' });
        return;
      }
      const store = await storeManager.readStoreAsync();
      const normalizedVerifiedEmail = verified.email?.trim().toLowerCase() || '';
      const matchedUser = normalizedVerifiedEmail
        ? store.users.find((u) => u.email.trim().toLowerCase() === normalizedVerifiedEmail)
        : undefined;
      const isPrimaryEmail =
        verified.emailVerified && normalizedVerifiedEmail === BACKGROUND_LIBRARY_ADMIN_EMAIL;
      if (!isPrimaryEmail && !(verified.emailVerified && isAuthorizedBackgroundDesigner(store, matchedUser))) {
        res.status(403).json({
          error:
            'Background Library access is restricted to the platform owner and Log To Card Background Designer team editors.',
        });
        return;
      }
      req.authUser = matchedUser;
      req.authIdentity = { uid: verified.uid, kind: 'firebase' };
      next();
    } catch (err) {
      console.error('Background Library authorization failed:', err);
      res.status(500).json({ error: 'Could not verify Background Library access.' });
    }
  }

  function createRoleAuth(
    allowedRoles: readonly UserRole[],
    deniedMessage: string
  ) {
    return async function requireRoleAuth(
      req: AuthedRequest,
      res: Response,
      next: NextFunction
    ): Promise<void> {
      try {
        const header = req.headers.authorization;
        if (!header || !header.startsWith('Bearer ')) {
          res.status(401).json({ error: 'Authentication required.' });
          return;
        }
        const token = header.slice(7).trim();

        // 1. Check server HMAC session token
        const serverPayload = verifyToken(token);
        if (serverPayload) {
          const store = await storeManager.readStoreAsync();
          const user =
            store.users.find((u) => u.id === serverPayload.uid) ||
            (serverPayload.un ? hydrateUserFromToken(serverPayload) : undefined);
          if (user) {
            const role = resolveUserRole(user);
            const isPrimary = role === 'owner';
            if (
              !allowedRoles.includes(role) ||
              (!isPrimary && getEffectiveAccountStatus(user) !== 'active')
            ) {
              res.status(403).json({ error: deniedMessage });
              return;
            }
            req.authUser = user;
            req.authIdentity = { uid: user.id, kind: 'server' };
            next();
            return;
          }
        }

        // 2. Check verified Firebase ID token for Google sign-in
        const verified = await verifyFirebaseIdToken(token);
        if (verified) {
          const isPrimaryEmail = verified.emailVerified && verified.email === OWNER_FEEDBACK_EMAIL;
          if (!verified.emailVerified) {
            res.status(403).json({
              error: 'Verified email is required for staff access.',
            });
            return;
          }
          const adminCheck = await storeManager.withStoreLock((store) => {
            let existing = store.users.find(
              (u) => u.email.trim().toLowerCase() === verified.email.trim().toLowerCase()
            );
            if (isPrimaryEmail && !existing) {
              existing = {
                id: `usr_${crypto.createHash('sha256').update(`google:${verified.uid}`).digest('hex').slice(0, 24)}`,
                username: normalizeUsernameCandidate(
                  verified.email.split('@')[0] || verified.name || 'founder'
                ),
                fullName: verified.name || 'Founder',
                email: OWNER_FEEDBACK_EMAIL,
                provider: 'google',
                plan: 'pro',
                customWatermark: '',
                salt: '',
                passwordHash: '',
                createdAt: Date.now(),
              };
              store.users.push(existing);
            }
            if (!existing) return null;
            const role = resolveUserRole(existing);
            if (
              !allowedRoles.includes(role) ||
              (role !== 'owner' && getEffectiveAccountStatus(existing) !== 'active')
            ) {
              return null;
            }
            ensureUserCreditsInitialized(store, existing);
            return existing;
          });
          if (!adminCheck) {
            res.status(403).json({ error: deniedMessage });
            return;
          }
          req.authUser = adminCheck;
          req.authIdentity = { uid: verified.uid, kind: 'firebase' };
          next();
          return;
        }

        res.status(401).json({ error: 'Invalid or expired authentication token.' });
      } catch (err) {
        console.error('RoleAuth middleware error:', err);
        res.status(500).json({ error: 'Authentication check failed.' });
      }
    };
  }

  const requirePrimaryOwnerAuth = createRoleAuth(
    ['owner'],
    'Owner access is required.'
  );
  const requireOwnerAuth = createRoleAuth(
    ['owner', 'admin'],
    'Administrator access is required.'
  );
  const requireModerationAuth = createRoleAuth(
    ['owner', 'admin', 'moderator'],
    'Moderator or administrator access is required.'
  );
  const requireSupportAuth = createRoleAuth(
    ['owner', 'admin', 'support'],
    'Support or administrator access is required.'
  );
  const requireStaffAuth = createRoleAuth(
    ['owner', 'admin', 'moderator', 'support'],
    'Staff access is required.'
  );

  return {
    requireAuth,
    requireAnyAuth,
    requireBackgroundAdminAuth,
    requirePrimaryOwnerAuth,
    requireOwnerAuth,
    requireModerationAuth,
    requireSupportAuth,
    requireStaffAuth,
  };
}

const USERNAME_RE = /^[a-z0-9_]{3,24}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'root',
  'support',
  'system',
  'kontyra',
  'logtocard',
  'api',
  'auth',
  'account',
  'dashboard',
  'docs',
  'help',
  'security',
  'staff',
  'official',
]);

function validateUsername(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = raw.trim().replace(/^@/, '').toLowerCase();
  if (!USERNAME_RE.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Username must be 3–24 characters using letters, numbers, or underscores.',
    };
  }
  if (RESERVED_USERNAMES.has(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'That username is reserved and cannot be used.',
    };
  }
  return { valid: true, normalized };
}

function validatePasswordStrength(password: string): string | null {
  if (password.length < 8 || password.length > 128) {
    return 'Password must be 8–128 characters.';
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password)) {
    return 'Password must include both uppercase and lowercase letters.';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password must include at least one number.';
  }
  return null;
}

const VALID_THEMES = new Set([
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
]);
const PRO_THEMES = new Set([
  'pro-obsidian-brass',
  'pro-nordic-frost',
  'pro-emerald-atelier',
  'pro-copper-slate',
]);
const VALID_FONTS = new Set([
  'sans',
  'serif',
  'mono',
  'book',
  'condensed',
  'fraunces',
  'cormorant',
  'bricolage',
  'ibm-mono',
]);
const PRO_FONTS = new Set(['fraunces', 'cormorant', 'bricolage', 'ibm-mono']);
const VALID_RATIOS = new Set(['1:1', '16:9', '4:5', '9:16', 'custom']);

function normalizeUsernameCandidate(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20);
  if (cleaned.length >= 3 && !RESERVED_USERNAMES.has(cleaned)) {
    return cleaned;
  }
  return `kontyra_${crypto.randomBytes(3).toString('hex')}`;
}

function isSafeImageUrl(url: string): boolean {
  if (!url) return true;
  return (
    url.startsWith('/api/media/') ||
    url.startsWith('/api/assets/') ||
    /^\/api\/backgrounds\/bg_[a-f0-9]{20}\/image$/.test(url) ||
    url.startsWith('https://')
  );
}

const DEFAULT_CLOSE_FRIEND_REMIX_THRESHOLD = 3;
const MAX_CLOSE_FRIEND_REMIX_THRESHOLD = 30;
const CLOSE_FRIEND_REQUEST_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

function isAcceptedCloseFriend(
  store: StoreData,
  userId: string,
  creatorId: string
): boolean {
  return store.closeFriendRequests.some(
    (request) =>
      request.status === 'accepted' &&
      ((request.requesterId === userId && request.recipientId === creatorId) ||
        (request.requesterId === creatorId && request.recipientId === userId))
  );
}

function getAcceptedCloseFriendsForUser(
  store: StoreData,
  userId: string
): Array<{
  id: string;
  username: string;
  fullName: string;
  profilePhotoUrl: string;
  isPro: boolean;
  isVerified: boolean;
}> {
  const userById = new Map(store.users.map((user) => [user.id, user]));
  const cfg = normalizePlatformConfig(store.platformConfig);
  const now = Date.now();
  const seen = new Set<string>();
  const result: Array<{
    id: string;
    username: string;
    fullName: string;
    profilePhotoUrl: string;
    isPro: boolean;
    isVerified: boolean;
  }> = [];

  for (const request of store.closeFriendRequests) {
    if (request.status !== 'accepted') continue;
    if (request.requesterId !== userId && request.recipientId !== userId) continue;
    const friendId =
      request.requesterId === userId ? request.recipientId : request.requesterId;
    if (friendId === userId || seen.has(friendId)) continue;
    const friend = userById.get(friendId);
    if (!friend) continue;
    seen.add(friendId);
    result.push({
      id: friend.id,
      username: friend.username,
      fullName: friend.fullName,
      profilePhotoUrl: friend.profilePhotoUrl || '',
      isPro: isPaidPlan(
        getEffectiveUserPlan(friend, now, cfg.globalProTrialExpiresAtMs)
      ),
      isVerified: isVerifiedUserAccount(friend),
    });
  }
  return result;
}

function canViewCard(
  store: StoreData,
  card: StoredCard,
  userId?: string
): boolean {
  if (card.visibility === 'public') return true;
  if (!userId) return false;
  if (card.ownerId === userId) return true;
  return (
    (card.visibility === 'close_friends' || card.visibility === 'early_access') &&
    isAcceptedCloseFriend(store, userId, card.ownerId)
  );
}

function canViewScratchCard(
  store: StoreData,
  card: StoredScratchCard,
  userId?: string
): boolean {
  if (card.visibility === 'public') return true;
  if (!userId) return false;
  if (card.ownerId === userId) return true;
  return (
    (card.visibility === 'close_friends' || card.visibility === 'early_access') &&
    Boolean(card.ownerId && isAcceptedCloseFriend(store, userId, card.ownerId))
  );
}

function countRemixesFromCreator(
  store: StoreData,
  requesterId: string,
  creatorId: string
): number {
  const creatorCardIds = new Set(
    store.cards
      .filter(
        (card) =>
        card.ownerId === creatorId &&
          (card.visibility === 'public' || canViewCard(store, card, requesterId)) &&
          !card.archived
      )
      .map((card) => card.id)
  );
  return store.cards.filter(
    (card) => card.ownerId === requesterId && card.remixedFrom && creatorCardIds.has(card.remixedFrom)
  ).length;
}

function addCloseFriendNotification(
  store: StoreData,
  userId: string,
  title: string,
  message: string,
  referenceId: string
): void {
  store.notifications.unshift({
    id: `ntf_${crypto.randomBytes(8).toString('hex')}`,
    userId,
    type: 'close_friend',
    title,
    message,
    read: false,
    referenceId,
    createdAtMs: Date.now(),
  });
}

function normalizePublicProfileLink(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value) return '';
  if (value.length > 2048) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname ? url.toString() : null;
  } catch {
    return null;
  }
}

function userCanEditCard(store: StoreData, card: StoredCard, userId: string): boolean {
  if (card.teamId) {
    const team = store.teams.find((t) => t.id === card.teamId);
    if (!team) return false;
    const user = store.users.find((u) => u.id === userId);
    return canEditTeamWorkspace(user, team);
  }
  return card.ownerId === userId;
}

function cardUsesProFeatures(input: {
  theme: StoredCardTheme;
  font: StoredCardFont;
  customFontFamily?: string;
  layout?: StoredCardLayout;
  textLayers?: ReturnType<typeof normalizeCardTextLayers>;
}): boolean {
  if (PRO_THEMES.has(input.theme) || PRO_FONTS.has(input.font)) return true;
  if (input.customFontFamily && input.customFontFamily.trim().length > 0) return true;
  if (
    input.textLayers?.some(
      (layer) => PRO_FONTS.has(layer.font) || Boolean(layer.customFontFamily?.trim())
    )
  ) {
    return true;
  }
  const layout = input.layout;
  if (!layout) return false;
  if (layout.textAlign === 'right') return true;
  if (layout.verticalAlign !== 'center') return true;
  if (layout.paddingScale !== 'balanced') return true;
  if (layout.accentStyle === 'quotes' || layout.accentStyle === 'frame') return true;
  if (Math.abs((layout.fontScale ?? 1) - 1) > 0.001) return true;
  return false;
}

function maybeGrantProCreditAllocation(store: StoreData, user: StoredUser, now = Date.now()) {
  if (!isPaidPlan(user.plan) || user.id === OFFICIAL_SYSTEM_USER_ID) return;
  const cfg = normalizePlatformConfig(store.platformConfig);
  const allocation = cfg.proCreditAllocation;
  if (!allocation || allocation <= 0) return;

  const refId = `pro_allocation_${user.id}`;
  const alreadyGranted = store.creditLedger.some(
    (t) => t.userId === user.id && t.referenceId === refId && t.status === 'completed'
  );
  if (alreadyGranted) return;

  ensureUserCreditsInitialized(store, user, now);
  syncUserCreditBuckets(store, user, now);
  const prevBalance = user.creditsBalance ?? 0;
  const nextBalance = prevBalance + allocation;
  user.redeemedCreditsBalance = (user.redeemedCreditsBalance ?? 0) + allocation;
  user.creditsBalance = nextBalance;
  user.totalCreditsReceived = (user.totalCreditsReceived ?? 0) + allocation;

  store.creditLedger.unshift({
    id: `txn_${crypto.randomBytes(8).toString('hex')}`,
    userId: user.id,
    type: 'admin_adjustment',
    amount: allocation,
    previousBalance: prevBalance,
    newBalance: nextBalance,
    description: `Pro workspace credit allocation (+${allocation} credits)`,
    referenceId: refId,
    idempotencyKey: refId,
    createdAtMs: now,
    status: 'completed',
  });

  createNotification(store, {
    userId: user.id,
    type: 'credit_admin_adjustment',
    title: `Pro workspace credits (+${allocation})`,
    message: `Added ${allocation} Pro workspace credits to your account. New balance: ${nextBalance}.`,
    referenceId: refId,
    now,
  });
}

function wrapExpressAsyncHandlers(app: Express): void {
  const methods = ['get', 'post', 'put', 'patch', 'delete'] as const;
  for (const method of methods) {
    const original = (app[method] as (...args: unknown[]) => unknown).bind(app);
    (app as unknown as Record<string, (...args: unknown[]) => unknown>)[method] = (
      pathArg: unknown,
      ...handlers: unknown[]
    ) => {
      if (handlers.length === 0) {
        return original(pathArg);
      }
      const wrapped = handlers.map((fn) => {
        if (typeof fn !== 'function') return fn;
        return function wrappedHandler(
          req: Request,
          res: Response,
          next: NextFunction
        ) {
          try {
            const out = (fn as (r: Request, s: Response, n: NextFunction) => unknown)(
              req,
              res,
              next
            );
            if (out && typeof (out as Promise<unknown>).catch === 'function') {
              (out as Promise<unknown>).catch((err) => {
                if (!res.headersSent) {
                  next(err);
                } else {
                  console.error('Async route error after headers sent:', err);
                }
              });
            }
          } catch (err) {
            next(err);
          }
        };
      });
      return original(pathArg, ...wrapped);
    };
  }
}

export function createApiApp(options?: { storePath?: string; disableR2?: boolean }): Express {
  const storeManager = createStoreManager(options);
  const { readStoreAsync, withStoreLock } = storeManager;
  const {
    requireAuth,
    requireAnyAuth,
    requireBackgroundAdminAuth,
    requirePrimaryOwnerAuth,
    requireOwnerAuth,
    requireModerationAuth,
    requireSupportAuth,
    requireStaffAuth,
  } = createAuthMiddlewares(storeManager);

  const app = express();
  const enqueueRetentionCleanup = (
    store: StoreData,
    deleted: ReturnType<typeof processCardRetention>['deletedCards'][number],
    createdAtMs: number
  ): StoredRetentionCleanupJob => {
    const existing = store.retentionCleanupJobs.find(
      (job) => job.cardId === deleted.id
    );
    if (existing) return existing;
    const job: StoredRetentionCleanupJob = {
      id: `ret_${crypto.randomBytes(8).toString('hex')}`,
      cardId: deleted.id,
      ownerId: deleted.ownerId,
      imageKey: deleted.imageKey,
      createdAtMs,
      attempts: 0,
      nextAttemptAtMs: createdAtMs,
      status: deleted.imageKey ? 'pending' : 'completed',
      completedAtMs: deleted.imageKey ? undefined : createdAtMs,
    };
    store.retentionCleanupJobs.unshift(job);
    return job;
  };
  const isValidRetentionImageKey = (job: StoredRetentionCleanupJob) =>
    job.imageKey.endsWith('.png') && isOwnedImageKey(job.imageKey, job.ownerId);
  const runRetentionMaintenance = async (): Promise<void> => {
    const now = Date.now();
    const jobs = await withStoreLock((store) => {
      const outcome = processCardRetention(store, { now });
      for (const deleted of outcome.deletedCards) {
        enqueueRetentionCleanup(store, deleted, now);
      }

      // Purge guest scratch cards expired for over 7 days (keeps recent expired links informative)
      if (Array.isArray(store.scratchCards)) {
        const purgeCutoff = now - 7 * 24 * 60 * 60 * 1000;
        store.scratchCards = store.scratchCards.filter(
          (item) => !item.isGuest || item.expiresAtMs === null || item.expiresAtMs > purgeCutoff
        );
      }

      const pending = store.retentionCleanupJobs.filter((job) => job.status === 'pending');
      const completed = store.retentionCleanupJobs
        .filter((job) => job.status !== 'pending')
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .slice(0, Math.max(0, 5000 - pending.length));
      store.retentionCleanupJobs = [...pending, ...completed].sort(
        (a, b) => b.createdAtMs - a.createdAtMs
      );

      const dueJobs = store.retentionCleanupJobs
        .filter((job) => job.status === 'pending' && job.nextAttemptAtMs <= now)
        .slice(0, 20);
      for (const job of dueJobs) {
        job.attempts += 1;
        job.nextAttemptAtMs = now + 5 * 60 * 1000;
      }
      return dueJobs;
    });

    await Promise.all(
      jobs.map(async (job) => {
        try {
          if (!isValidRetentionImageKey(job)) {
            throw new Error('Stored card image key does not belong to the expired card owner.');
          }
          await deleteCardPng(job.imageKey);
          await withStoreLock((store) => {
            const current = store.retentionCleanupJobs.find((item) => item.id === job.id);
            if (!current) return;
            current.status = 'completed';
            current.completedAtMs = Date.now();
            current.lastError = undefined;
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          await withStoreLock((store) => {
            const current = store.retentionCleanupJobs.find((item) => item.id === job.id);
            if (!current) return;
            const invalidKey = !isValidRetentionImageKey(current);
            current.status = invalidKey || current.attempts >= 8 ? 'failed' : 'pending';
            current.nextAttemptAtMs =
              Date.now() + Math.min(7 * 24 * 60 * 60 * 1000, 15 * 60 * 1000 * 2 ** (current.attempts - 1));
            current.lastError = message.slice(0, 500);
          });
          console.error(`Expired-card cleanup failed for ${job.cardId}:`, message);
        }
      })
    );
  };
  app.use('/embed', (_req: Request, res: Response, next: NextFunction) => {
    res.removeHeader('X-Frame-Options');
    res.setHeader('Content-Security-Policy', 'frame-ancestors *');
    next();
  });

  app.locals['runRetentionMaintenance'] = runRetentionMaintenance;
  app.set('trust proxy', 1);
  wrapExpressAsyncHandlers(app);
  app.use(cookieParser());

  // Large JSON limit ONLY for R2 image uploads; 256kb everywhere else for rich card payloads
  app.use('/api/media/upload', express.json({ limit: '8mb' }));
  app.use('/api/media/upload-asset', express.json({ limit: '8mb' }));
  app.use('/api/backgrounds/admin', express.json({ limit: '8mb' }));
  app.use(
    express.json({
      limit: '256kb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );
  app.use((req: Request, _res: Response, next: NextFunction) => {
    if (req.body === undefined || req.body === null || typeof req.body !== 'object' || Array.isArray(req.body)) {
      req.body = {};
    }
    next();
  });

  // --- Kontyra Identity Callback & Auth ---
  app.get('/api/auth/kontyra/url', (req: Request, res: Response) => {
    const clientId = process.env['KONTYRA_CLIENT_ID'] || 'logtocard';
    const acceptedLegalDocuments = req.query['legalAccepted'] === 'true';
    const { state, cookieValue, codeChallenge } = createOAuthState(
      SESSION_SECRET,
      acceptedLegalDocuments
    );

    res.cookie(STATE_COOKIE_NAME, cookieValue, {
      ...STATE_COOKIE_BASE,
      maxAge: 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: getRedirectUri('/auth/callback', req),
      response_type: 'code',
      scope: KONTYRA_SCOPE,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });

    res.json({ url: `${KONTYRA_AUTHORIZE_URL}?${params.toString()}` });
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req: Request, res: Response) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const errorDesc =
      typeof req.query['error_description'] === 'string'
        ? req.query['error_description']
        : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateCookie = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

    const stateCheck = consumeOAuthState(state, stateCookie, SESSION_SECRET);
    if (error || !code || !stateCheck.valid || !stateCheck.codeVerifier) {
      res
        .status(400)
        .type('html')
        .send(
          renderOAuthCallbackHtml(false, errorDesc || error || 'Invalid or expired state')
        );
      return;
    }

    try {
      const clientId = process.env['KONTYRA_CLIENT_ID'] || 'logtocard';
      const clientSecret = process.env['KONTYRA_CLIENT_SECRET'] || '';

      const tokenBody = new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        code,
        redirect_uri: getRedirectUri('/auth/callback', req),
        code_verifier: stateCheck.codeVerifier,
      });
      if (clientSecret) {
        tokenBody.set('client_secret', clientSecret);
      }

      const tokenResp = await fetch(KONTYRA_TOKEN_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: tokenBody,
      });

      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        error?: string;
        error_description?: string;
      };

      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(
          tokenData.error_description || tokenData.error || 'Kontyra token exchange failed'
        );
      }

      const userInfoResp = await fetch(KONTYRA_USERINFO_URL, {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${tokenData.access_token}`,
        },
      });

      if (!userInfoResp.ok) {
        throw new Error('Could not fetch Kontyra user profile');
      }

      const claims = (await userInfoResp.json()) as {
        sub?: string;
        name?: string;
        preferred_username?: string;
        email?: string;
      };

      const sub = typeof claims.sub === 'string' ? claims.sub : '';
      if (!sub) {
        throw new Error('Kontyra profile missing subject identifier');
      }

      const email =
        typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
      const fullName =
        typeof claims.name === 'string' && claims.name.trim()
          ? claims.name.trim().slice(0, 100)
          : 'Kontyra User';
      const baseUsername = normalizeUsernameCandidate(
        claims.preferred_username || (email ? email.split('@')[0] : '') || sub
      );

      const user = await withStoreLock((store) => {
        let matched = store.users.find(
          (u) => u.kontyraSub === sub || (email && u.email === email)
        );

        if (!matched && !stateCheck.legalAccepted) return null;

        if (!matched) {
          let uniqueUsername = baseUsername;
          let suffix = 1;
          while (store.users.some((u) => u.username === uniqueUsername)) {
            uniqueUsername = `${baseUsername.slice(0, 18)}_${suffix++}`;
          }
          matched = {
            id: `usr_${crypto.createHash('sha256').update(sub).digest('hex').slice(0, 24)}`,
            username: uniqueUsername,
            fullName,
            email,
            provider: 'kontyra',
            kontyraSub: sub,
            plan: 'starter',
            customWatermark: '',
            salt: '',
            passwordHash: '',
            createdAt: Date.now(),
            legalDocumentsAcceptedAt: Date.now(),
            legalTermsVersion: LEGAL_DOCUMENT_VERSION,
            privacyPolicyVersion: LEGAL_DOCUMENT_VERSION,
          };
          store.users.push(matched);
        } else {
          matched.kontyraSub = sub;
          matched.provider = 'kontyra';
          if (fullName) matched.fullName = fullName;
          if (email && !matched.email) matched.email = email;
        }

        ensureUserCreditsInitialized(store, matched);
        ensureMissingPasswordNotification(store, matched);
        return matched;
      });

      if (!user) {
        res
          .status(400)
          .type('html')
          .send(renderOAuthCallbackHtml(false, 'Please accept the Terms of Service and Privacy Policy before creating an account.'));
        return;
      }

      const sessionCookie = createOAuthSessionCookie(
        {
          userId: user.id,
          username: user.username,
          fullName: user.fullName,
          email: user.email,
          plan: user.plan,
          customWatermark: user.customWatermark,
          hasPassword: Boolean(user.passwordHash),
        },
        SESSION_SECRET
      );
      res.cookie(SESSION_COOKIE_NAME, sessionCookie, {
        ...BASE_COOKIE_OPTIONS,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error('Kontyra auth callback error:', err);
      const message =
        err instanceof Error ? err.message : 'Kontyra authentication failed';
      res.status(500).type('html').send(renderOAuthCallbackHtml(false, message));
    }
  });

  app.get('/api/auth/kontyra/status', async (req: Request, res: Response) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = readOAuthSessionCookie(sid, SESSION_SECRET);
    if (!session) {
      res.json({ connected: false });
      return;
    }

    const {
      user,
      proStorageLimit,
      starterStorageLimit,
      globalProTrialExpiresAtMs,
      businessStorageLimit,
      affiliation,
    } = await withStoreLock((store) => {
      let existing = store.users.find((u) => u.id === session.userId);
      if (!existing) {
        existing = {
          id: session.userId,
          username: session.username,
          fullName: session.fullName,
          email: session.email,
          provider: 'kontyra',
          plan: session.plan,
          customWatermark: session.customWatermark,
          salt: '',
          passwordHash: '',
          createdAt: Date.now(),
        };
        store.users.push(existing);
      }
      ensureUserCreditsInitialized(store, existing);
      const cfg = normalizePlatformConfig(store.platformConfig);
      return {
        user: existing,
        proStorageLimit: cfg.proStorageLimit,
        starterStorageLimit: cfg.starterSavedCardLimit,
        globalProTrialExpiresAtMs: cfg.globalProTrialExpiresAtMs,
        businessStorageLimit: cfg.businessStorageLimit,
        affiliation: resolveUserAffiliations(store, existing),
      };
    });

    const token = signToken(user);
    res.json({
      connected: true,
      token,
      user: toPublicUser(
        user,
        proStorageLimit,
        starterStorageLimit,
        globalProTrialExpiresAtMs,
        businessStorageLimit,
        affiliation
      ),
    });
  });

  app.post('/api/auth/kontyra/logout', (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req.headers.origin, req)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
    res.json({ ok: true });
  });

  // --- Live Username Availability & Format Verification ---
  app.get('/api/auth/check-username', async (req: Request, res: Response) => {
    const raw = typeof req.query['username'] === 'string' ? req.query['username'] : '';
    const check = validateUsername(raw);
    if (!check.valid) {
      res.json({
        valid: false,
        available: false,
        normalized: check.normalized,
        message: check.error || 'Invalid username.',
      });
      return;
    }

    let currentUserId: string | null = null;
    const header = req.headers.authorization;
    if (header && header.startsWith('Bearer ')) {
      const payload = verifyToken(header.slice(7).trim());
      if (payload?.uid) {
        currentUserId = payload.uid;
      }
    }

    const store = await readStoreAsync();
    const existing = store.users.find((u) => u.username === check.normalized);
    if (existing && existing.id !== currentUserId) {
      res.json({
        valid: true,
        available: false,
        normalized: check.normalized,
        message: `@${check.normalized} is already taken.`,
      });
      return;
    }

    const isOwn = Boolean(existing && existing.id === currentUserId);
    res.json({
      valid: true,
      available: true,
      normalized: check.normalized,
      message: isOwn
        ? `@${check.normalized} is your current username.`
        : `@${check.normalized} is available.`,
    });
  });

  // --- Sign Up: username, fullName, email, password, confirmPassword ---
  app.post('/api/auth/signup', async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const usernameCheck = validateUsername(
      typeof body['username'] === 'string' ? body['username'] : ''
    );
    const rawUsername = usernameCheck.normalized;
    const fullName = typeof body['fullName'] === 'string' ? body['fullName'].trim() : '';
    const email =
      typeof body['email'] === 'string' ? body['email'].trim().toLowerCase() : '';
    const password = typeof body['password'] === 'string' ? body['password'] : '';
    const confirmPassword =
      typeof body['confirmPassword'] === 'string' ? body['confirmPassword'] : '';
    const acceptedLegalDocuments = body['acceptedLegalDocuments'] === true;

    if (!acceptedLegalDocuments) {
      res.status(400).json({
        error: 'Agree to the Terms of Service and Privacy Policy to create an account.',
      });
      return;
    }
    if (!usernameCheck.valid) {
      res.status(400).json({ error: usernameCheck.error });
      return;
    }
    if (fullName.length < 2 || fullName.length > 100) {
      res.status(400).json({ error: 'Full name must be between 2 and 100 characters.' });
      return;
    }
    if (!EMAIL_RE.test(email) || email.length > 254) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    const passwordError = validatePasswordStrength(password);
    if (passwordError) {
      res.status(400).json({ error: passwordError });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }

    const signupResult = await withStoreLock((store) => {
      if (store.users.some((u) => u.username === rawUsername)) {
        return { errorStatus: 409, error: 'That username is already taken.' } as const;
      }
      if (store.users.some((u) => u.email === email)) {
        return { errorStatus: 409, error: 'An account with this email already exists.' } as const;
      }

      const { salt, hash } = hashPassword(password);
      const created: StoredUser = {
        id: `usr_${crypto.randomBytes(12).toString('hex')}`,
        username: rawUsername,
        fullName,
        email,
        provider: 'local',
        plan: 'starter',
        customWatermark: '',
        salt,
        passwordHash: hash,
        createdAt: Date.now(),
        legalDocumentsAcceptedAt: Date.now(),
        legalTermsVersion: LEGAL_DOCUMENT_VERSION,
        privacyPolicyVersion: LEGAL_DOCUMENT_VERSION,
      };

      store.users.push(created);

      ensureUserCreditsInitialized(store, created);
      const cfg = normalizePlatformConfig(store.platformConfig);
      return {
        user: created,
        proStorageLimit: cfg.proStorageLimit,
        starterStorageLimit: cfg.starterSavedCardLimit,
        globalProTrialExpiresAtMs: cfg.globalProTrialExpiresAtMs,
        businessStorageLimit: cfg.businessStorageLimit,
      } as const;
    });

    if ('error' in signupResult) {
      res.status(signupResult.errorStatus ?? 400).json({ error: signupResult.error });
      return;
    }

    const token = signToken(signupResult.user);
    res.status(201).json({
      token,
      user: toPublicUser(
        signupResult.user,
        signupResult.proStorageLimit,
        signupResult.starterStorageLimit,
        signupResult.globalProTrialExpiresAtMs,
        signupResult.businessStorageLimit
      ),
    });
  });

  // --- Sign In: username + password OR email + password ---
  app.post('/api/auth/signin', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const mode = body['mode'] === 'email' ? 'email' : 'username';
      const rawIdentifier =
        typeof body['identifier'] === 'string'
          ? body['identifier'].trim().toLowerCase()
          : '';
      const password = typeof body['password'] === 'string' ? body['password'] : '';

      if (!rawIdentifier || !password) {
        res.status(400).json({ error: 'Enter your credentials and password.' });
        return;
      }

      const cleanUsername = rawIdentifier.replace(/^@/, '');
      const store = await readStoreAsync();
      let user =
        mode === 'username'
          ? store.users.find((u) => u.username === cleanUsername)
          : store.users.find((u) => u.email === rawIdentifier);

      if (!user) {
        res.status(401).json({ error: 'Invalid credentials or password.' });
        return;
      }

      if (!user.passwordHash || !user.salt) {
        res.status(400).json({
          error:
            'This account uses Google or Kontyra sign-in and has no password yet. Sign in with Google or Kontyra, then set a password in Account Settings.',
        });
        return;
      }

      if (!verifyPassword(password, user.salt, user.passwordHash)) {
        res.status(401).json({ error: 'Invalid credentials or password.' });
        return;
      }

      const targetId = user.id;
      const currentConfig = normalizePlatformConfig(store.platformConfig);
      let proStorageLimit = currentConfig.proStorageLimit;
      let starterStorageLimit = currentConfig.starterSavedCardLimit;
      let globalProTrialExpiresAtMs = currentConfig.globalProTrialExpiresAtMs;
      let businessStorageLimit = currentConfig.businessStorageLimit;
      let affiliation = resolveUserAffiliations(store, user);
      const needsGlobalTrialSync = Boolean(
        user.plan === 'starter' &&
          globalProTrialExpiresAtMs &&
          globalProTrialExpiresAtMs > Date.now() &&
          (user.proTrialExpiresAtMs ?? 0) < globalProTrialExpiresAtMs
      );
      if (typeof user.creditsInitializedAt !== 'number' || needsGlobalTrialSync) {
        const synced = await withStoreLock((lockedStore) => {
          const matched = lockedStore.users.find((u) => u.id === targetId);
          if (matched) {
            ensureUserCreditsInitialized(lockedStore, matched);
          }
          const lockedCfg = normalizePlatformConfig(lockedStore.platformConfig);
          return {
            user: matched,
            proStorageLimit: lockedCfg.proStorageLimit,
            starterStorageLimit: lockedCfg.starterSavedCardLimit,
            globalProTrialExpiresAtMs: lockedCfg.globalProTrialExpiresAtMs,
            businessStorageLimit: lockedCfg.businessStorageLimit,
            affiliation: resolveUserAffiliations(lockedStore, matched),
          };
        });
        if (synced.user) user = synced.user;
        proStorageLimit = synced.proStorageLimit;
        starterStorageLimit = synced.starterStorageLimit;
        globalProTrialExpiresAtMs = synced.globalProTrialExpiresAtMs;
        businessStorageLimit = synced.businessStorageLimit;
        affiliation = synced.affiliation;
      }

      const token = signToken(user);
      res.json({
        token,
        user: toPublicUser(
          user,
          proStorageLimit,
          starterStorageLimit,
          globalProTrialExpiresAtMs,
          businessStorageLimit,
          affiliation
        ),
      });
    } catch (err) {
      console.error('Signin error:', err);
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to sign in right now. Please try again.',
      });
    }
  });

  app.post('/api/auth/oauth-profile', async (req: Request, res: Response) => {
    try {
      const header = req.headers.authorization;
      if (!header || !header.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Verified Google ID token required.' });
        return;
      }
      const idToken = header.slice(7).trim();
      const verified = await verifyFirebaseIdToken(idToken);
      if (!verified || !verified.email || !verified.emailVerified || !EMAIL_RE.test(verified.email)) {
        res.status(401).json({ error: 'Invalid or unverified Google session.' });
        return;
      }

      const email = verified.email;
      const body = (req.body || {}) as Record<string, unknown>;
      const fallbackName =
        typeof body['fullName'] === 'string' ? body['fullName'].trim().slice(0, 100) : '';
      const fullName = verified.name || fallbackName || 'Google User';
      const rawUsername = typeof body['username'] === 'string' ? body['username'] : '';
      const acceptedLegalDocuments = body['acceptedLegalDocuments'] === true;

      const oauthResult = await withStoreLock((store) => {
        const cfg = normalizePlatformConfig(store.platformConfig);
        const existing = store.users.find((u) => u.email === email);
        if (existing) {
          ensureUserCreditsInitialized(store, existing);
          ensureMissingPasswordNotification(store, existing);
          return {
            user: existing,
            proStorageLimit: cfg.proStorageLimit,
            starterStorageLimit: cfg.starterSavedCardLimit,
            businessStorageLimit: cfg.businessStorageLimit,
            globalProTrialExpiresAtMs: cfg.globalProTrialExpiresAtMs,
          } as const;
        }
        if (!acceptedLegalDocuments) {
          return {
            errorStatus: 400,
            error: 'Agree to the Terms of Service and Privacy Policy to create an account.',
          } as const;
        }

        let resolvedUsername = '';
        if (rawUsername) {
          const check = validateUsername(rawUsername);
          if (!check.valid) {
            return { errorStatus: 400, error: check.error || 'Invalid username.' } as const;
          }
          if (store.users.some((u) => u.username === check.normalized)) {
            return { errorStatus: 409, error: 'That username is already taken.' } as const;
          }
          resolvedUsername = check.normalized;
        } else {
          const baseUsername = normalizeUsernameCandidate(
            email.split('@')[0] || fullName || verified.uid
          );
          resolvedUsername = baseUsername;
          let suffix = 1;
          while (store.users.some((u) => u.username === resolvedUsername)) {
            resolvedUsername = `${baseUsername.slice(0, 18)}_${suffix++}`;
          }
        }

        const newUser: StoredUser = {
          id: `usr_${crypto.createHash('sha256').update(`google:${verified.uid}`).digest('hex').slice(0, 24)}`,
          username: resolvedUsername,
          fullName: fullName || resolvedUsername,
          email,
          provider: 'google',
          plan: 'starter',
          customWatermark: '',
          salt: '',
          passwordHash: '',
          createdAt: Date.now(),
          legalDocumentsAcceptedAt: Date.now(),
          legalTermsVersion: LEGAL_DOCUMENT_VERSION,
          privacyPolicyVersion: LEGAL_DOCUMENT_VERSION,
        };
        store.users.push(newUser);
        ensureUserCreditsInitialized(store, newUser);
        ensureMissingPasswordNotification(store, newUser);
        return {
          user: newUser,
          proStorageLimit: cfg.proStorageLimit,
          starterStorageLimit: cfg.starterSavedCardLimit,
          businessStorageLimit: cfg.businessStorageLimit,
          globalProTrialExpiresAtMs: cfg.globalProTrialExpiresAtMs,
          affiliation: resolveUserAffiliations(store, newUser),
        } as const;
      });

      if ('error' in oauthResult) {
        res.status(oauthResult.errorStatus ?? 400).json({ error: oauthResult.error });
        return;
      }

      const token = signToken(oauthResult.user);
      res.json({
        needsUsername: false,
        token,
        user: toPublicUser(
          oauthResult.user,
          oauthResult.proStorageLimit,
          oauthResult.starterStorageLimit,
          oauthResult.globalProTrialExpiresAtMs,
          oauthResult.businessStorageLimit,
          oauthResult.affiliation
        ),
      });
    } catch (err) {
      console.error('OAuth profile sync error:', err);
      res.status(500).json({ error: 'Unable to sync profile.' });
    }
  });

  app.get('/api/auth/recovery-link/validate', async (req: Request, res: Response) => {
    const rawToken = typeof req.query['token'] === 'string' ? req.query['token'].trim() : '';
    if (!rawToken || rawToken.length < 16) {
      res.status(400).json({ error: 'Invalid or incomplete recovery link.' });
      return;
    }
    const tokenHash = hashRecoveryToken(rawToken);
    const store = await readStoreAsync();
    const now = Date.now();
    const matched = store.users.find(
      (u) =>
        u.passwordResetTokenHash === tokenHash &&
        typeof u.passwordResetExpiresAtMs === 'number' &&
        u.passwordResetExpiresAtMs > now
    );
    if (!matched) {
      res.status(404).json({
        error: 'This recovery link is invalid or has expired. Ask support for a fresh recovery link.',
      });
      return;
    }
    res.json({
      valid: true,
      username: matched.username,
      fullName: matched.fullName,
      expiresAtMs: matched.passwordResetExpiresAtMs,
    });
  });

  app.post('/api/auth/recovery-link/complete', async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawToken = typeof body['token'] === 'string' ? body['token'].trim() : '';
    const newPassword = typeof body['newPassword'] === 'string' ? body['newPassword'] : '';
    const confirmPassword =
      typeof body['confirmPassword'] === 'string' ? body['confirmPassword'] : '';

    if (!rawToken || rawToken.length < 16) {
      res.status(400).json({ error: 'Invalid or incomplete recovery link.' });
      return;
    }
    const strengthError = validatePasswordStrength(newPassword);
    if (strengthError) {
      res.status(400).json({ error: strengthError });
      return;
    }
    if (newPassword !== confirmPassword) {
      res.status(400).json({ error: 'New passwords do not match.' });
      return;
    }

    const tokenHash = hashRecoveryToken(rawToken);
    const result = await withStoreLock((store) => {
      const now = Date.now();
      const idx = store.users.findIndex(
        (u) =>
          u.passwordResetTokenHash === tokenHash &&
          typeof u.passwordResetExpiresAtMs === 'number' &&
          u.passwordResetExpiresAtMs > now
      );
      if (idx === -1) {
        return {
          errorStatus: 404,
          error: 'This recovery link is invalid or has expired. Ask support for a fresh recovery link.',
        } as const;
      }

      const current = store.users[idx];
      const { salt, hash } = hashPassword(newPassword);
      store.users[idx] = {
        ...current,
        salt,
        passwordHash: hash,
        passwordResetTokenHash: undefined,
        passwordResetExpiresAtMs: undefined,
        passwordResetIssuedByUserId: undefined,
      };
      clearMissingPasswordNotification(store, current.id);
      ensureUserCreditsInitialized(store, store.users[idx]);
      const cfg = normalizePlatformConfig(store.platformConfig);
      return {
        user: store.users[idx],
        proStorageLimit: cfg.proStorageLimit,
        starterStorageLimit: cfg.starterSavedCardLimit,
        businessStorageLimit: cfg.businessStorageLimit,
        globalProTrialExpiresAtMs: cfg.globalProTrialExpiresAtMs,
        affiliation: resolveUserAffiliations(store, store.users[idx]),
      } as const;
    });

    if ('error' in result) {
      res.status(result.errorStatus ?? 400).json({ error: result.error });
      return;
    }

    const sessionToken = signToken(result.user);
    res.json({
      ok: true,
      token: sessionToken,
      user: toPublicUser(
        result.user,
        result.proStorageLimit,
        result.starterStorageLimit,
        result.globalProTrialExpiresAtMs,
        result.businessStorageLimit,
        result.affiliation
      ),
    });
  });

  app.get(
    '/api/auth/me',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const store = await readStoreAsync();
      const cfg = normalizePlatformConfig(store.platformConfig);
      const freshUser = store.users.find((u) => u.id === req.authUser?.id) || req.authUser;
      res.json({
        user: toPublicUser(
          freshUser,
          cfg.proStorageLimit,
          cfg.starterSavedCardLimit,
          cfg.globalProTrialExpiresAtMs,
          cfg.businessStorageLimit,
          resolveUserAffiliations(store, freshUser)
        ),
      });
    }
  );

  app.post(
    '/api/workspace',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const plan: WorkspacePlanTier =
        body['plan'] === 'business'
          ? 'business'
          : body['plan'] === 'pro'
            ? 'pro'
            : 'starter';
      const customWatermark =
        typeof body['customWatermark'] === 'string'
          ? stripAttributionAt(body['customWatermark'])
          : req.authUser.customWatermark;
      const brandKit = normalizeBrandKit(body['brandKit'] || req.authUser.brandKit, customWatermark);

      const userId = req.authUser.id;
      const result = await withStoreLock((store) => {
        const idx = store.users.findIndex((u) => u.id === userId);
        if (idx === -1) {
          return { errorStatus: 404, error: 'Account not found.' } as const;
        }
        const currentUser = store.users[idx];
        const nextPlan = isPrimaryOwnerUser(currentUser) ? plan : currentUser.plan;
        store.users[idx] = {
          ...currentUser,
          customWatermark: brandKit.watermarkText || customWatermark,
          brandKit,
        };
        applyUserPlanChange(store, store.users[idx], nextPlan);
        maybeGrantProCreditAllocation(store, store.users[idx]);
        const cfg = normalizePlatformConfig(store.platformConfig);
        return {
          user: store.users[idx],
          proStorageLimit: cfg.proStorageLimit,
          starterStorageLimit: cfg.starterSavedCardLimit,
          businessStorageLimit: cfg.businessStorageLimit,
          globalProTrialExpiresAtMs: cfg.globalProTrialExpiresAtMs,
          affiliation: resolveUserAffiliations(store, store.users[idx]),
        } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json({
        user: toPublicUser(
          result.user,
          result.proStorageLimit,
          result.starterStorageLimit,
          result.globalProTrialExpiresAtMs,
          result.businessStorageLimit,
          result.affiliation
        ),
      });
    }
  );

  app.patch(
    '/api/account',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const body = (req.body || {}) as Record<string, unknown>;
      const result = await withStoreLock((store) => {
        const idx = store.users.findIndex((u) => u.id === userId);
        if (idx === -1) {
          return { errorStatus: 404, error: 'Account not found.' } as const;
        }

        const current = store.users[idx];
        let nextUsername = current.username;
        if (typeof body['username'] === 'string') {
          const check = validateUsername(body['username']);
          if (!check.valid) {
            return { errorStatus: 400, error: check.error || 'Invalid username.' } as const;
          }
          if (
            check.normalized !== current.username &&
            store.users.some((u) => u.username === check.normalized && u.id !== current.id)
          ) {
            return { errorStatus: 409, error: 'That username is already taken.' } as const;
          }
          nextUsername = check.normalized;
        }

        let nextFullName = current.fullName;
        if (typeof body['fullName'] === 'string') {
          const trimmed = body['fullName'].trim();
          if (trimmed.length < 2 || trimmed.length > 100) {
            return { errorStatus: 400, error: 'Full name must be 2–100 characters.' } as const;
          }
          nextFullName = trimmed;
        }

        const nextPlan: WorkspacePlanTier =
          isPrimaryOwnerUser(current) &&
          (body['plan'] === 'business' || body['plan'] === 'pro' || body['plan'] === 'starter')
            ? body['plan']
            : current.plan;
        let nextThemePreference = current.themePreference;
        if (Object.hasOwn(body, 'themePreference')) {
          if (body['themePreference'] !== 'light' && body['themePreference'] !== 'dark') {
            return { errorStatus: 400, error: 'Theme preference must be light or dark.' } as const;
          }
          nextThemePreference = body['themePreference'];
        }
        let nextBottomNavItems = current.bottomNavItems;
        if (Object.hasOwn(body, 'bottomNavItems')) {
          const rawNav = body['bottomNavItems'];
          if (!Array.isArray(rawNav)) {
            return {
              errorStatus: 400,
              error: 'Bottom navigation items must be a list.',
            } as const;
          }
          const validNavIds = new Set<string>(BOTTOM_NAV_OPTIONS.map((opt) => opt.id));
          const staffOnlyNavIds = new Set<string>(
            BOTTOM_NAV_OPTIONS.filter((opt) => opt.ownerOnly).map((opt) => opt.id)
          );
          const hasStaffRole = resolveUserRole(current) !== 'user';
          const seenNav = new Set<BottomNavItemId>();
          const validatedNav: BottomNavItemId[] = [];
          for (const entry of rawNav) {
            if (typeof entry !== 'string' || !validNavIds.has(entry)) {
              return {
                errorStatus: 400,
                error: 'Invalid bottom navigation item.',
              } as const;
            }
            if (staffOnlyNavIds.has(entry) && !hasStaffRole) {
              return {
                errorStatus: 403,
                error: 'Admin shortcut is only available to staff accounts.',
              } as const;
            }
            const id = entry as BottomNavItemId;
            if (!seenNav.has(id)) {
              seenNav.add(id);
              validatedNav.push(id);
            }
          }
          if (
            validatedNav.length < MIN_BOTTOM_NAV_ITEMS ||
            validatedNav.length > MAX_BOTTOM_NAV_ITEMS
          ) {
            return {
              errorStatus: 400,
              error: `Choose between ${MIN_BOTTOM_NAV_ITEMS} and ${MAX_BOTTOM_NAV_ITEMS} bottom navigation items.`,
            } as const;
          }
          nextBottomNavItems = validatedNav;
        }
        const nextBio =

          typeof body['bio'] === 'string'
            ? body['bio'].trim().slice(0, 160)
            : current.bio || '';
        const nextProfilePhotoUrl =
          typeof body['profilePhotoUrl'] === 'string'
            ? body['profilePhotoUrl'].trim().slice(0, 2048)
            : current.profilePhotoUrl || '';
        if (nextProfilePhotoUrl && !isSafeImageUrl(nextProfilePhotoUrl)) {
          return {
            errorStatus: 400,
            error: 'Profile photo must use a secure HTTPS or LogToCard asset URL.',
          } as const;
        }
        const nextCoverPhotoUrl =
          typeof body['coverPhotoUrl'] === 'string'
            ? body['coverPhotoUrl'].trim().slice(0, 2048)
            : current.coverPhotoUrl || '';
        if (nextCoverPhotoUrl && !isSafeImageUrl(nextCoverPhotoUrl)) {
          return {
            errorStatus: 400,
            error: 'Cover image must use a secure HTTPS or LogToCard asset URL.',
          } as const;
        }
        let nextCoverPhotoPosition: 'top' | 'center' | 'bottom' =
          current.coverPhotoPosition === 'top' || current.coverPhotoPosition === 'bottom'
            ? current.coverPhotoPosition
            : 'center';
        if (Object.hasOwn(body, 'coverPhotoPosition')) {
          const rawPos = body['coverPhotoPosition'];
          if (rawPos !== 'top' && rawPos !== 'center' && rawPos !== 'bottom') {
            return {
              errorStatus: 400,
              error: 'Cover focus position must be top, center, or bottom.',
            } as const;
          }
          nextCoverPhotoPosition = rawPos;
        }
        let nextPreferredCardBadge = current.preferredCardBadge;
        if (Object.hasOwn(body, 'preferredCardBadge')) {
          const rawBadge = body['preferredCardBadge'];
          if (rawBadge === null || rawBadge === 'auto') {
            nextPreferredCardBadge = undefined;
          } else {
            const normalizedBadge = normalizeCardBadgePreference(rawBadge);
            if (!normalizedBadge) {
              return {
                errorStatus: 400,
                error: 'Badge preference must be official, verified, pro, or none.',
              } as const;
            }
            nextPreferredCardBadge = normalizedBadge;
          }
        }

        const socialLinksInput =
          typeof body['socialLinks'] === 'object' &&
          body['socialLinks'] !== null &&
          !Array.isArray(body['socialLinks'])
            ? (body['socialLinks'] as Record<string, unknown>)
            : null;
        if (Object.hasOwn(body, 'socialLinks') && !socialLinksInput) {
          return { errorStatus: 400, error: 'Social links must be an object.' } as const;
        }
        const normalizedSocialLinks = {
          website:
            socialLinksInput && Object.hasOwn(socialLinksInput, 'website')
              ? normalizePublicProfileLink(socialLinksInput['website'])
              : current.socialLinks?.website || '',
          x:
            socialLinksInput && Object.hasOwn(socialLinksInput, 'x')
              ? normalizePublicProfileLink(socialLinksInput['x'])
              : current.socialLinks?.x || '',
          linkedin:
            socialLinksInput && Object.hasOwn(socialLinksInput, 'linkedin')
              ? normalizePublicProfileLink(socialLinksInput['linkedin'])
              : current.socialLinks?.linkedin || '',
        };
        if (Object.values(normalizedSocialLinks).some((link) => link === null)) {
          return {
            errorStatus: 400,
            error: 'Social profile links must be valid HTTPS URLs.',
          } as const;
        }
        const socialLinks = {
          website: normalizedSocialLinks.website || '',
          x: normalizedSocialLinks.x || '',
          linkedin: normalizedSocialLinks.linkedin || '',
        };

        const publicCardIds = new Set(
          store.cards
            .filter(
              (card) =>
                card.ownerId === current.id &&
                card.visibility === 'public' &&
                !card.archived
            )
            .map((card) => card.id)
        );
        const featuredRequestProvided = Object.hasOwn(body, 'featuredCardIds');
        const requestedFeaturedIds = featuredRequestProvided
          ? body['featuredCardIds']
          : current.featuredCardIds || [];
        if (!Array.isArray(requestedFeaturedIds)) {
          return {
            errorStatus: 400,
            error: 'Featured card IDs must be a list.',
          } as const;
        }
        const uniqueFeaturedIds = [...new Set(
          requestedFeaturedIds.filter(
            (id): id is string => typeof id === 'string' && id.length <= 128
          )
        )];
        if (uniqueFeaturedIds.length > 3) {
          return {
            errorStatus: 400,
            error: 'Choose no more than 3 featured cards.',
          } as const;
        }
        if (
          featuredRequestProvided &&
          uniqueFeaturedIds.some((id) => !publicCardIds.has(id))
        ) {
          return {
            errorStatus: 400,
            error: 'Only your active public cards can be featured.',
          } as const;
        }
        const featuredCardIds = uniqueFeaturedIds.filter((id) => publicCardIds.has(id));
        let nextAffiliatedTeamIds = getUserRawAffiliatedTeamIds(current);
        const nowForAffiliation = Date.now();
        if (Object.hasOwn(body, 'affiliatedTeamIds')) {
          const rawList = body['affiliatedTeamIds'];
          if (!Array.isArray(rawList)) {
            return { errorStatus: 400, error: 'Invalid team affiliation selection.' } as const;
          }
          if (rawList.length > MAX_TEAM_AFFILIATIONS) {
            return {
              errorStatus: 400,
              error: `You can display up to ${MAX_TEAM_AFFILIATIONS} team affiliations.`,
            } as const;
          }
          const seenIds = new Set<string>();
          const validatedIds: string[] = [];
          for (const rawEntry of rawList) {
            if (typeof rawEntry !== 'string' || !rawEntry.trim()) {
              return { errorStatus: 400, error: 'Invalid team affiliation selection.' } as const;
            }
            const cleanTarget = rawEntry.trim();
            const targetTeam = store.teams.find(
              (t) => t.id === cleanTarget || getTeamSlugBase(t) === cleanTarget.toLowerCase()
            );
            if (!targetTeam) {
              return {
                errorStatus: 404,
                error: 'One or more selected affiliation teams were not found.',
              } as const;
            }
            if (!userIsActiveAffiliateMember(current, targetTeam)) {
              return {
                errorStatus: 403,
                error: 'You must be a member of a team to showcase it as your affiliation.',
              } as const;
            }
            if (!isTeamEligibleForAffiliation(store, targetTeam, nowForAffiliation)) {
              return {
                errorStatus: 400,
                error:
                  'Only public Official Teams and Verified Business Teams can be selected for affiliation.',
              } as const;
            }
            if (!seenIds.has(targetTeam.id)) {
              seenIds.add(targetTeam.id);
              validatedIds.push(targetTeam.id);
            }
          }
          nextAffiliatedTeamIds = validatedIds;
        } else if (Object.hasOwn(body, 'affiliatedTeamId')) {
          const rawAffiliate = body['affiliatedTeamId'];
          if (rawAffiliate === null || rawAffiliate === '') {
            nextAffiliatedTeamIds = [];
          } else if (typeof rawAffiliate === 'string') {
            const cleanTarget = rawAffiliate.trim();
            const targetTeam = store.teams.find(
              (t) => t.id === cleanTarget || getTeamSlugBase(t) === cleanTarget.toLowerCase()
            );
            if (!targetTeam) {
              return { errorStatus: 404, error: 'Selected affiliation team was not found.' } as const;
            }
            if (!userIsActiveAffiliateMember(current, targetTeam)) {
              return {
                errorStatus: 403,
                error: 'You must be a member of a team to showcase it as your affiliation.',
              } as const;
            }
            if (!isTeamEligibleForAffiliation(store, targetTeam, nowForAffiliation)) {
              return {
                errorStatus: 400,
                error:
                  'Only public Official Teams and Verified Business Teams can be selected for affiliation.',
              } as const;
            }
            nextAffiliatedTeamIds = [targetTeam.id];
          } else {
            return { errorStatus: 400, error: 'Invalid team affiliation selection.' } as const;
          }
        }
        const nextAffiliatedTeamId = nextAffiliatedTeamIds[0] ?? null;

        const nextWatermark =
          typeof body['customWatermark'] === 'string'
            ? stripAttributionAt(body['customWatermark'])
            : current.customWatermark;
        const nextBrandKit = body['brandKit']
          ? normalizeBrandKit(body['brandKit'], nextWatermark)
          : normalizeBrandKit(current.brandKit, nextWatermark);

        store.users[idx] = {
          ...current,
          username: nextUsername,
          fullName: nextFullName,
          themePreference: nextThemePreference,
          bottomNavItems: nextBottomNavItems,
          bio: nextBio,
          profilePhotoUrl: nextProfilePhotoUrl,
          coverPhotoUrl: nextCoverPhotoUrl,
          coverPhotoPosition: nextCoverPhotoPosition,
          socialLinks,
          featuredCardIds,
          preferredCardBadge: nextPreferredCardBadge,
          affiliatedTeamId: nextAffiliatedTeamId,
          affiliatedTeamIds: nextAffiliatedTeamIds,
          customWatermark: nextBrandKit.watermarkText || nextWatermark,
          brandKit: nextBrandKit,
        };
        if (nextPlan !== current.plan) {
          applyUserPlanChange(store, store.users[idx], nextPlan);
        }
        maybeGrantProCreditAllocation(store, store.users[idx]);
        const cfg = normalizePlatformConfig(store.platformConfig);
        return {
          user: store.users[idx],
          proStorageLimit: cfg.proStorageLimit,
          starterStorageLimit: cfg.starterSavedCardLimit,
          businessStorageLimit: cfg.businessStorageLimit,
          globalProTrialExpiresAtMs: cfg.globalProTrialExpiresAtMs,
          affiliation: resolveUserAffiliations(store, store.users[idx]),
        } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json({
        user: toPublicUser(
          result.user,
          result.proStorageLimit,
          result.starterStorageLimit,
          result.globalProTrialExpiresAtMs,
          result.businessStorageLimit,
          result.affiliation
        ),
      });
    }
  );

  app.post(
    '/api/account/password',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const body = (req.body || {}) as Record<string, unknown>;
      const currentPassword =
        typeof body['currentPassword'] === 'string' ? body['currentPassword'] : '';
      const newPassword =
        typeof body['newPassword'] === 'string' ? body['newPassword'] : '';
      const confirmPassword =
        typeof body['confirmPassword'] === 'string' ? body['confirmPassword'] : '';

      const strengthError = validatePasswordStrength(newPassword);
      if (strengthError) {
        res.status(400).json({ error: strengthError });
        return;
      }
      if (newPassword !== confirmPassword) {
        res.status(400).json({ error: 'New passwords do not match.' });
        return;
      }

      const result = await withStoreLock((store) => {
        const idx = store.users.findIndex((u) => u.id === userId);
        if (idx === -1) {
          return { errorStatus: 404, error: 'Account not found.' } as const;
        }

        const current = store.users[idx];
        if (current.passwordHash) {
          if (
            !currentPassword ||
            !verifyPassword(currentPassword, current.salt, current.passwordHash)
          ) {
            return { errorStatus: 401, error: 'Current password is incorrect.' } as const;
          }
        }

        const { salt, hash } = hashPassword(newPassword);
        store.users[idx] = {
          ...current,
          salt,
          passwordHash: hash,
          passwordResetTokenHash: undefined,
          passwordResetExpiresAtMs: undefined,
          passwordResetIssuedByUserId: undefined,
        };
        clearMissingPasswordNotification(store, current.id);
        const cfg = normalizePlatformConfig(store.platformConfig);
        return {
          user: store.users[idx],
          proStorageLimit: cfg.proStorageLimit,
          starterStorageLimit: cfg.starterSavedCardLimit,
          businessStorageLimit: cfg.businessStorageLimit,
          globalProTrialExpiresAtMs: cfg.globalProTrialExpiresAtMs,
          affiliation: resolveUserAffiliations(store, store.users[idx]),
        } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json({
        ok: true,
        user: toPublicUser(
          result.user,
          result.proStorageLimit,
          result.starterStorageLimit,
          result.globalProTrialExpiresAtMs,
          result.businessStorageLimit,
          result.affiliation
        ),
      });
    }
  );

  // --- Cloudflare R2 / Media Endpoints ---
  app.get('/api/storage/status', (_req: Request, res: Response) => {
    res.json(getR2PublicMeta());
  });

  // Social share card: serves the bundled 1200x630 PNG from the app origin and
  // mirrors it into R2 so link-preview crawlers never hit a cross-origin host.
  const OG_CARD_RELATIVE_KEY = 'brand/og-card.png';
  const OG_CARD_FILE_CANDIDATES = [
    path.resolve(process.cwd(), 'public', 'og-card.png'),
    path.resolve(process.cwd(), 'dist', 'og-card.png'),
  ];
  let ogCardPromise: Promise<{ buffer: Buffer; r2Url: string | null } | null> | null = null;

  const loadOgCard = () => {
    if (!ogCardPromise) {
      ogCardPromise = (async () => {
        const filePath = OG_CARD_FILE_CANDIDATES.find((candidate) => fs.existsSync(candidate));
        if (!filePath) return null;
        const buffer = fs.readFileSync(filePath);
        const published = await ensurePublicBrandAsset(
          OG_CARD_RELATIVE_KEY,
          buffer,
          'image/png'
        ).catch((err) => {
          console.warn('OG card mirror failed:', err);
          return null;
        });
        return { buffer, r2Url: published?.publicUrl ?? null };
      })();
    }
    return ogCardPromise;
  };

  app.get(['/social/og-card.png', '/social/og-card'], async (_req: Request, res: Response) => {
    const card = await loadOgCard();
    if (!card) {
      res.status(404).json({ error: 'Social card image not found.' });
      return;
    }
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Length', String(card.buffer.length));
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (card.r2Url) res.setHeader('X-OG-Card-Origin', card.r2Url);
    res.end(card.buffer);
  });

  const readBackgroundCatalog = async (): Promise<StoredLibraryBackground[]> => {
    const catalog = await readR2JsonStrict<StoredLibraryBackground[]>(BACKGROUND_LIBRARY_KEY);
    return Array.isArray(catalog)
      ? catalog.map((item) => ({ ...item, category: normalizeBackgroundCategory(item.category) }))
      : [];
  };
  const presentBackground = (item: StoredLibraryBackground) => ({
    id: item.id,
    title: item.title,
    altText: item.altText,
    category: normalizeBackgroundCategory(item.category),
    imageUrl: `/api/backgrounds/${encodeURIComponent(item.id)}/image`,
    published: item.published,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  });

  app.get('/api/backgrounds', async (_req: Request, res: Response) => {
    try {
      const backgrounds = await readBackgroundCatalog();
      res.json({ backgrounds: backgrounds.filter((item) => item.published).map(presentBackground) });
    } catch (err) {
      console.error('Background catalog read failed:', err);
      res.status(503).json({ error: 'Background Library is temporarily unavailable.' });
    }
  });

  app.get(
    '/api/backgrounds/admin',
    (req, res, next) => void requireBackgroundAdminAuth(req as AuthedRequest, res, next),
    async (_req: AuthedRequest, res: Response) => {
      try {
        res.json({ backgrounds: (await readBackgroundCatalog()).map(presentBackground) });
      } catch (err) {
        console.error('Background catalog admin read failed:', err);
        res.status(503).json({ error: 'Background Library is temporarily unavailable.' });
      }
    }
  );

  app.post(
    '/api/backgrounds/admin',
    (req, res, next) => void requireBackgroundAdminAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!isR2Configured()) {
        res.status(503).json({ error: 'Cloudflare R2 is not configured.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const title = typeof body['title'] === 'string' ? body['title'].trim().slice(0, 72) : '';
      const altText = typeof body['altText'] === 'string' ? body['altText'].trim().slice(0, 160) : '';
      const category = body['category'] === undefined
        ? UNCATEGORIZED_BACKGROUND_CATEGORY
        : parseBackgroundCategory(body['category']);
      const raw = typeof body['imageBase64'] === 'string' ? body['imageBase64'].trim() : '';
      const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(raw);
      if (title.length < 2 || !altText || !match || category === null) {
        res.status(400).json({ error: 'Provide a title, descriptive alt text, a valid category, and a PNG, JPEG, or WebP image.' });
        return;
      }
      const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase() as 'png' | 'webp';
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length < 16 || buffer.length > 3.5 * 1024 * 1024) {
        res.status(400).json({ error: 'Image must be between 16 bytes and 3.5 MB.' });
        return;
      }
      const validImage = ext === 'png'
        ? buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
        : ext === 'jpg'
          ? buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
          : buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
      if (!validImage) {
        res.status(400).json({ error: 'Image data does not match its file type.' });
        return;
      }
      let uploaded: Awaited<ReturnType<typeof uploadCardAsset>> | null = null;
      try {
        uploaded = await uploadCardAsset('background-library', buffer, ext);
        if (uploaded.storage !== 'r2') throw new Error('Background images must be stored in Cloudflare R2.');
        const backgrounds = await readBackgroundCatalog();
        const background: StoredLibraryBackground = {
          id: `bg_${crypto.randomBytes(10).toString('hex')}`,
          title,
          altText,
          category,
          assetUrl: uploaded.assetUrl,
          assetKey: uploaded.assetKey,
          published: false,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        if (!(await writeR2Json(BACKGROUND_LIBRARY_KEY, [background, ...backgrounds]))) {
          throw new Error('Could not save Background Library metadata.');
        }
        res.status(201).json({ background: presentBackground(background) });
      } catch (err) {
        if (uploaded?.storage === 'r2') await deleteCardAssetObject(uploaded.assetKey);
        console.error('Background Library upload failed:', err);
        res.status(503).json({ error: err instanceof Error ? err.message : 'Could not upload background.' });
      }
    }
  );

  app.patch(
    '/api/backgrounds/admin/:id',
    (req, res, next) => void requireBackgroundAdminAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const id = String(req.params['id'] || '');
      const backgrounds = await readBackgroundCatalog();
      const index = backgrounds.findIndex((item) => item.id === id);
      if (index < 0) {
        res.status(404).json({ error: 'Background not found.' });
        return;
      }
      if (typeof body['title'] === 'string') {
        const title = body['title'].trim();
        if (title.length < 2 || title.length > 72) {
          res.status(400).json({ error: 'Title must be 2–72 characters.' });
          return;
        }
        backgrounds[index].title = title;
      }
      if (typeof body['altText'] === 'string') {
        const altText = body['altText'].trim();
        if (!altText || altText.length > 160) {
          res.status(400).json({ error: 'Alt text must be 1–160 characters.' });
          return;
        }
        backgrounds[index].altText = altText;
      }
      if (body['category'] !== undefined) {
        const category = parseBackgroundCategory(body['category']);
        if (category === null) {
          res.status(400).json({ error: 'Category must be 1–40 characters.' });
          return;
        }
        backgrounds[index].category = category;
      }
      if (typeof body['published'] === 'boolean') backgrounds[index].published = body['published'];
      backgrounds[index].updatedAt = Date.now();
      if (!(await writeR2Json(BACKGROUND_LIBRARY_KEY, backgrounds))) {
        res.status(503).json({ error: 'Could not save Background Library metadata.' });
        return;
      }
      res.json({ background: presentBackground(backgrounds[index]) });
    }
  );

  app.post(
    '/api/backgrounds/admin/:id/replace',
    (req, res, next) => void requireBackgroundAdminAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!isR2Configured()) {
        res.status(503).json({ error: 'Cloudflare R2 is not configured.' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const raw = typeof body['imageBase64'] === 'string' ? body['imageBase64'].trim() : '';
      const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(raw);
      if (!match) {
        res.status(400).json({ error: 'Choose a PNG, JPEG, or WebP image.' });
        return;
      }
      const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase() as 'png' | 'webp';
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length < 16 || buffer.length > 3.5 * 1024 * 1024) {
        res.status(400).json({ error: 'Image must be between 16 bytes and 3.5 MB.' });
        return;
      }
      const isPng = buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      const isJpg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
      const isWebp = buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
      if ((ext === 'png' && !isPng) || (ext === 'jpg' && !isJpg) || (ext === 'webp' && !isWebp)) {
        res.status(400).json({ error: 'Image data does not match its file type.' });
        return;
      }
      const backgrounds = await readBackgroundCatalog();
      const index = backgrounds.findIndex((item) => item.id === String(req.params['id'] || ''));
      if (index < 0) {
        res.status(404).json({ error: 'Background not found.' });
        return;
      }
      let uploaded: Awaited<ReturnType<typeof uploadCardAsset>> | null = null;
      try {
        uploaded = await uploadCardAsset('background-library', buffer, ext);
        if (uploaded.storage !== 'r2') throw new Error('Background images must be stored in Cloudflare R2.');
        const oldKey = backgrounds[index].assetKey;
        backgrounds[index] = { ...backgrounds[index], assetUrl: uploaded.assetUrl, assetKey: uploaded.assetKey, updatedAt: Date.now() };
        if (!(await writeR2Json(BACKGROUND_LIBRARY_KEY, backgrounds))) throw new Error('Could not save Background Library metadata.');
        if (oldKey !== uploaded.assetKey) await deleteCardAssetObject(oldKey);
        res.json({ background: presentBackground(backgrounds[index]) });
      } catch (err) {
        if (uploaded?.storage === 'r2') await deleteCardAssetObject(uploaded.assetKey);
        console.error('Background replacement failed:', err);
        res.status(503).json({ error: err instanceof Error ? err.message : 'Could not replace background.' });
      }
    }
  );

  app.delete(
    '/api/backgrounds/admin/:id',
    (req, res, next) => void requireBackgroundAdminAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      const id = String(req.params['id'] || '');
      const backgrounds = await readBackgroundCatalog();
      const background = backgrounds.find((item) => item.id === id);
      if (!background) {
        res.status(404).json({ error: 'Background not found.' });
        return;
      }
      if (!(await writeR2Json(BACKGROUND_LIBRARY_KEY, backgrounds.filter((item) => item.id !== id)))) {
        res.status(503).json({ error: 'Could not update Background Library metadata.' });
        return;
      }
      await deleteCardAssetObject(background.assetKey);
      res.json({ deleted: true });
    }
  );

  app.get('/api/backgrounds/:id/image', async (req: Request, res: Response) => {
    try {
      const backgrounds = await readBackgroundCatalog();
      const background = backgrounds.find((item) => item.id === String(req.params['id'] || '') && item.published);
      if (!background) {
        res.status(404).type('text/plain').send('Background not found.');
        return;
      }
      const filename = background.assetKey.split('/').pop() || '';
      const asset = await readCardAsset('background-library', filename);
      if (!asset) {
        res.status(404).type('text/plain').send('Background image not found.');
        return;
      }
      res.setHeader('Content-Type', asset.contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.send(asset.buffer);
    } catch (err) {
      console.error('Background image delivery failed:', err);
      res.status(503).type('text/plain').send('Background Library is temporarily unavailable.');
    }
  });

  app.post(
    '/api/storage/init-folder',
    (req, res, next) => void requireAnyAuth(req as AuthedRequest, res, next),
    async (_req: AuthedRequest, res: Response) => {
      const result = await ensureStorageFolderInitialized();
      res.json(result);
    }
  );

  app.post(
    '/api/owner/users/:userId/recovery-link',
    (req, res, next) => void requireSupportAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const actor = req.authUser;
      const actorRole = resolveUserRole(actor);
      const targetParam = String(req.params['userId'] || '').trim();
      const rawToken = crypto.randomBytes(32).toString('base64url');
      const tokenHash = hashRecoveryToken(rawToken);
      const expiresAtMs = Date.now() + 60 * 60 * 1000;

      const result = await withStoreLock((store) => {
        const cleanHandle = targetParam.replace(/^@/, '').toLowerCase();
        const user = store.users.find(
          (u) => u.id === targetParam || u.username.toLowerCase() === cleanHandle
        );
        if (!user) {
          return { errorStatus: 404, error: 'User account not found.' } as const;
        }
        if (
          user.id === OFFICIAL_CHANGELOG_USER_ID ||
          user.username.toLowerCase() === OFFICIAL_CHANGELOG_USERNAME
        ) {
          return {
            errorStatus: 400,
            error: 'Recovery links cannot be generated for the official system account.',
          } as const;
        }
        const targetRole = resolveUserRole(user);
        if (isPrimaryOwnerUser(user) && !isPrimaryOwnerUser(actor)) {
          return {
            errorStatus: 403,
            error: 'Only the primary owner can generate a recovery link for the owner account.',
          } as const;
        }
        if (actorRole === 'support' && targetRole !== 'user') {
          return {
            errorStatus: 403,
            error: 'Support staff can only generate recovery links for standard member accounts.',
          } as const;
        }
        if (actorRole === 'admin' && (targetRole === 'owner' || targetRole === 'admin') && user.id !== actor.id) {
          return {
            errorStatus: 403,
            error: 'Admins cannot generate recovery links for the owner or other admins.',
          } as const;
        }

        user.passwordResetTokenHash = tokenHash;
        user.passwordResetExpiresAtMs = expiresAtMs;
        user.passwordResetIssuedByUserId = actor.id;

        return {
          username: user.username,
          fullName: user.fullName,
          expiresAtMs,
        } as const;
      });

      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }

      const resetUrl = `${getRedirectUri('/recover', req)}?token=${encodeURIComponent(rawToken)}`;
      res.json({
        ok: true,
        username: result.username,
        fullName: result.fullName,
        resetUrl,
        expiresAtMs: result.expiresAtMs,
      });
    }
  );

  app.post(
    '/api/media/upload',
    (req, res, next) => void requireAnyAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authIdentity) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const rawBase64 = typeof body['pngBase64'] === 'string' ? body['pngBase64'].trim() : '';
      const cleanBase64 = rawBase64.replace(/^data:image\/png;base64,/i, '');
      if (!cleanBase64) {
        res.status(400).json({ error: 'Missing PNG image payload.' });
        return;
      }

      try {
        const buffer = Buffer.from(cleanBase64, 'base64');
        const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
        if (
          buffer.length < 16 ||
          buffer.length > 4 * 1024 * 1024 ||
          !buffer.subarray(0, 8).equals(pngMagic)
        ) {
          res.status(400).json({ error: 'Invalid PNG image payload.' });
          return;
        }

        const result = await uploadCardPng(req.authIdentity.uid, buffer);
        res.status(201).json(result);
      } catch (err) {
        console.error('Media upload failed:', err);
        res.status(503).json({
          error:
            err instanceof Error && err.message
              ? `Storage service temporarily unavailable: ${err.message}`
              : 'Storage service temporarily unavailable. Could not upload card PNG.',
        });
      }
    }
  );

  app.get(
    '/api/media/:ownerId/:filename',
    (req, res, next) => void requireAnyAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authIdentity) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const ownerId = sanitizeSegment(String(req.params['ownerId'] || ''));
      const filename = String(req.params['filename'] || '');
      if (!ownerId || ownerId !== req.authIdentity.uid) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      const buffer = await readCardPng(ownerId, filename);
      if (!buffer) {
        res.status(404).json({ error: 'Image not found.' });
        return;
      }

      res.setHeader('Content-Type', 'image/png');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.send(buffer);
    }
  );

  app.get('/image/:id', async (req: Request, res: Response) => {
    const cardId = String(req.params['id'] || '').trim();
    const store = await readStoreAsync();
    const card = store.cards.find((candidate) => candidate.id === cardId);
    if (!card || card.visibility !== 'public' || card.archived || !card.imageKey) {
      res.status(404).type('text/plain').send('Image not found.');
      return;
    }

    const filename = card.imageKey.split('/').pop() || '';
    const buffer = await readCardPng(card.ownerId, filename);
    if (!buffer) {
      res.status(404).type('text/plain').send('Image not found.');
      return;
    }

    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(buffer);
  });

  app.post(
    '/api/media/delete',
    (req, res, next) => void requireAnyAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authIdentity) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const imageKey = typeof body['imageKey'] === 'string' ? body['imageKey'] : '';
      if (!isOwnedImageKey(imageKey, req.authIdentity.uid)) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      await deleteCardPng(imageKey);
      res.json({ deleted: true });
    }
  );

  app.post(
    '/api/media/upload-asset',
    (req, res, next) => void requireAnyAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authIdentity) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const rawDataUrl =
        typeof body['imageBase64'] === 'string' ? body['imageBase64'].trim() : '';
      if (!rawDataUrl) {
        res.status(400).json({ error: 'Missing image payload.' });
        return;
      }

      const isSvgInput =
        /^data:image\/svg\+xml/i.test(rawDataUrl) || rawDataUrl.startsWith('<svg');

      try {
        if (isSvgInput) {
          const sanitized = sanitizeSvgPayload(rawDataUrl);
          if (!sanitized.ok) {
            res.status(400).json({ error: sanitized.error });
            return;
          }
          const result = await uploadCardAsset(req.authIdentity.uid, sanitized.buffer, 'svg');
          res.status(201).json(result);
          return;
        }

        const cleanBase64 = rawDataUrl.replace(/^data:image\/[a-zA-Z0-9.+_-]+;base64,/i, '');
        const buffer = Buffer.from(cleanBase64, 'base64');
        if (buffer.length < 16 || buffer.length > 3.5 * 1024 * 1024) {
          res.status(400).json({ error: 'Image must be between 16 bytes and 3.5 MB.' });
          return;
        }

        const isPng = buffer
          .subarray(0, 8)
          .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
        const isJpg =
          buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
        const isWebp =
          buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
          buffer.subarray(8, 12).toString('ascii') === 'WEBP';

        if (!isPng && !isJpg && !isWebp) {
          res
            .status(400)
            .json({ error: 'Only PNG, JPEG, WebP, or SVG images are supported.' });
          return;
        }

        const ext: 'png' | 'jpg' | 'webp' = isPng ? 'png' : isJpg ? 'jpg' : 'webp';
        const result = await uploadCardAsset(req.authIdentity.uid, buffer, ext);
        res.status(201).json(result);
      } catch (err) {
        console.error('Asset upload failed:', err);
        res.status(503).json({
          error:
            err instanceof Error && err.message
              ? `Storage service temporarily unavailable: ${err.message}`
              : 'Storage service temporarily unavailable. Could not upload card image asset.',
        });
      }
    }
  );

  app.get('/api/assets/:ownerId/:filename', async (req: Request, res: Response) => {
    const ownerId = sanitizeSegment(String(req.params['ownerId'] || ''));
    const filename = String(req.params['filename'] || '');
    if (!ownerId || !filename) {
      res.status(404).json({ error: 'Asset not found.' });
      return;
    }
    const found = await readCardAsset(ownerId, filename);
    if (!found) {
      res.status(404).json({ error: 'Asset not found.' });
      return;
    }
    res.setHeader('Content-Type', found.contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (found.contentType.includes('svg')) {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; style-src 'unsafe-inline'; sandbox"
      );
      res.setHeader('Content-Disposition', 'inline');
    }
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(found.buffer);
  });

  // --- Changelogs API (Auto-synced to public Explore cards) ---
  app.get('/api/changelogs', async (_req: Request, res: Response) => {
    let store = await readStoreAsync();
    if (syncChangelogCardsIntoStore(store)) {
      store = await withStoreLock((locked) => {
        syncChangelogCardsIntoStore(locked);
        return locked;
      });
    }
    res.json({ changelogs: getAllMergedChangelogs(store) });
  });

  // --- Cards API ---
  app.get('/api/explore', async (req: Request, res: Response) => {
    let store = await readStoreAsync();
    if (syncChangelogCardsIntoStore(store)) {
      store = await withStoreLock((locked) => {
        syncChangelogCardsIntoStore(locked);
        return locked;
      });
    }
    const globalTrialExpiry = normalizePlatformConfig(store.platformConfig).globalProTrialExpiresAtMs;
    const now = Date.now();
    const userById = new Map(store.users.map((u) => [u.id, u]));
    const privateTeamIds = new Set(
      store.teams.filter((t) => t.isPublic === false).map((t) => t.id)
    );
    const cards = store.cards
      .filter((c) => c.visibility === 'public' && !c.archived && (!c.teamId || !privateTeamIds.has(c.teamId)))
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .slice(0, 100)
      .map((c) => {
        const owner = userById.get(c.ownerId);
        return {
          ...c,
          ownerUsername: c.ownerUsername || owner?.username || undefined,
          ownerIsPro: Boolean(owner && isPaidPlan(getEffectiveUserPlan(owner, now, globalTrialExpiry))),
          ownerIsVerified: isVerifiedUserAccount(owner),
          ownerIsOfficial: owner?.username === OFFICIAL_CHANGELOG_USERNAME,
          ownerPreferredBadge: owner?.preferredCardBadge,
          ownerAffiliation: resolveUserAffiliation(store, owner, now),
          ownerAffiliations: resolveUserAffiliations(store, owner, now),
        };
      });

    const scratchCards = (store.scratchCards || [])
      .filter(
        (s) =>
          !s.isGuest &&
          s.visibility === 'public' &&
          (s.expiresAtMs === null || s.expiresAtMs > now)
      )
      .sort((a, b) => (b.updatedAtMs || b.createdAtMs) - (a.updatedAtMs || a.createdAtMs))
      .slice(0, 60)
      .map((s) => {
        const owner = s.ownerId ? userById.get(s.ownerId) : undefined;
        return {
          ...sanitizeScratchCardForResponse(s),
          ownerUsername: s.ownerUsername || owner?.username || undefined,
          ownerIsPro: Boolean(owner && isPaidPlan(getEffectiveUserPlan(owner, now, globalTrialExpiry))),
          ownerIsVerified: isVerifiedUserAccount(owner),
          ownerIsOfficial: owner?.username === OFFICIAL_CHANGELOG_USERNAME,
          ownerPreferredBadge: owner?.preferredCardBadge,
          ownerAffiliation: resolveUserAffiliation(store, owner, now),
          ownerAffiliations: resolveUserAffiliations(store, owner, now),
        };
      });

    void req;
    res.json({ cards, scratchCards });
  });

  app.get('/api/public-cards/:id', async (req: Request, res: Response) => {
    const id = String(req.params['id'] || '');
    let store = await readStoreAsync();
    if (
      id.startsWith('card_changelog_') &&
      !store.cards.some((item) => item.id === id) &&
      syncChangelogCardsIntoStore(store)
    ) {
      store = await withStoreLock((locked) => {
        syncChangelogCardsIntoStore(locked);
        return locked;
      });
    }
    const card = store.cards.find((item) => item.id === id && item.visibility === 'public' && !item.archived);
    const belongsToPrivateTeam = Boolean(
      card?.teamId && store.teams.some((t) => t.id === card.teamId && t.isPublic === false)
    );
    if (!card || belongsToPrivateTeam) {
      res.status(404).json({ error: 'This card is private, archived, or unavailable.' });
      return;
    }
    const owner = store.users.find((user) => user.id === card.ownerId);
    const globalTrialExpiry = normalizePlatformConfig(store.platformConfig).globalProTrialExpiresAtMs;
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.json({ card: {
      id: card.id,
      ownerUsername: card.ownerUsername || owner?.username || '',
      ownerIsPro: Boolean(owner && isPaidPlan(getEffectiveUserPlan(owner, Date.now(), globalTrialExpiry))),
      ownerIsVerified: isVerifiedUserAccount(owner),
      ownerIsOfficial: owner?.username === OFFICIAL_CHANGELOG_USERNAME,
      ownerPreferredBadge: owner?.preferredCardBadge,
      ownerAffiliation: resolveUserAffiliation(store, owner),
      ownerAffiliations: resolveUserAffiliations(store, owner),
      hasImageSnapshot: Boolean(card.imageKey),
      quote: card.quote,
      author: card.author,
      theme: card.theme,
      font: card.font,
      customFontFamily: card.customFontFamily,
      aspectRatio: card.aspectRatio,
      customDimensions: card.customDimensions,
      mode: card.mode,
      modeMeta: card.modeMeta,
      imageMedia: card.imageMedia,
      layout: card.layout,
      textLayers: card.textLayers,
      shapes: card.shapes,
      showWatermark: true,
      visibility: 'public',
    } });
  });

  app.get('/api/public-cards/:id/comments', async (req: Request, res: Response) => {
    const cardId = String(req.params['id'] || '');
    let store = await readStoreAsync();
    if (
      cardId.startsWith('card_changelog_') &&
      !store.cards.some((item) => item.id === cardId) &&
      syncChangelogCardsIntoStore(store)
    ) {
      store = await withStoreLock((locked) => {
        syncChangelogCardsIntoStore(locked);
        return locked;
      });
    }
    const card = store.cards.find(
      (item) => item.id === cardId && item.visibility === 'public' && !item.archived
    );
    if (!card) {
      res.status(404).json({ error: 'This card is private, archived, or unavailable.' });
      return;
    }

    const comments = store.cardComments
      .filter((comment) => comment.cardId === card.id)
      .sort((a, b) => a.createdAtMs - b.createdAtMs)
      .slice(-100)
      .map(({ id, authorUsername, text, createdAtMs }) => ({
        id,
        authorUsername,
        text,
        createdAtMs,
      }));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ comments });
  });

  app.post(
    '/api/public-cards/:id/comments',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const cardId = String(req.params['id'] || '');
      const authorId = req.authUser.id;
      const authorUsername = req.authUser.username;
      const body = (req.body || {}) as Record<string, unknown>;
      const text = typeof body['text'] === 'string' ? body['text'].trim() : '';
      if (!text || text.length > 280) {
        res.status(400).json({ error: 'Comment text must be between 1 and 280 characters.' });
        return;
      }

      const result = await withStoreLock((store) => {
        const card = store.cards.find(
          (item) => item.id === cardId && item.visibility === 'public' && !item.archived
        );
        if (!card) {
          return { error: 'This card is private, archived, or unavailable.' } as const;
        }

        const comment: StoredCardComment = {
          id: `cc_${crypto.randomBytes(8).toString('hex')}`,
          cardId: card.id,
          authorId,
          authorUsername,
          text,
          createdAtMs: Date.now(),
        };
        store.cardComments.push(comment);
        return { comment } as const;
      });

      if ('error' in result) {
        res.status(404).json({ error: result.error });
        return;
      }
      const {
        id,
        authorUsername: savedAuthorUsername,
        text: savedText,
        createdAtMs,
      } = result.comment;
      res.status(201).json({
        comment: { id, authorUsername: savedAuthorUsername, text: savedText, createdAtMs },
      });
    }
  );

  app.get(
    '/api/close-friends',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const store = await readStoreAsync();
      const userId = req.authUser.id;
      const userById = new Map(store.users.map((user) => [user.id, user]));
      const relatedRequests = store.closeFriendRequests.filter(
        (request) =>
          request.requesterId === userId || request.recipientId === userId
      );
      const friends = getAcceptedCloseFriendsForUser(store, userId);
      const requests = relatedRequests.map((request) => {
        const otherUserId =
          request.requesterId === userId ? request.recipientId : request.requesterId;
        const otherUser = userById.get(otherUserId);
        return {
          ...request,
          direction:
            request.recipientId === userId ? ('incoming' as const) : ('outgoing' as const),
          otherUser: otherUser
            ? {
                id: otherUser.id,
                username: otherUser.username,
                fullName: otherUser.fullName,
                profilePhotoUrl: otherUser.profilePhotoUrl || '',
              }
            : null,
        };
      });
      const recommendations = store.closeFriendRecommendations
        .filter(
          (recommendation) =>
            recommendation.creatorId === userId || recommendation.candidateId === userId
        )
        .map((recommendation) => {
          const otherUserId =
            recommendation.creatorId === userId
              ? recommendation.candidateId
              : recommendation.creatorId;
          const otherUser = userById.get(otherUserId);
          const recommender = userById.get(recommendation.recommenderId);
          return {
            ...recommendation,
            otherUser: otherUser
              ? {
                  id: otherUser.id,
                  username: otherUser.username,
                  fullName: otherUser.fullName,
                  profilePhotoUrl: otherUser.profilePhotoUrl || '',
                }
              : null,
            recommendedBy: recommender?.username || '',
          };
        });
      const feed = store.cards
        .filter(
          (card) =>
            (card.visibility === 'close_friends' || card.visibility === 'early_access') &&
            !card.archived &&
            card.ownerId !== userId &&
            isAcceptedCloseFriend(store, userId, card.ownerId)
        )
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
        .map((card) => {
          const creator = userById.get(card.ownerId);
          return {
            id: card.id,
            ownerId: card.ownerId,
            ownerUsername: creator?.username || card.ownerUsername,
            quote: card.quote,
            author: card.author,
            theme: card.theme,
            font: card.font,
            customFontFamily: card.customFontFamily,
            aspectRatio: card.aspectRatio,
            customDimensions: card.customDimensions,
            mode: card.mode,
            modeMeta: card.modeMeta,
            showWatermark: true,
            visibility: card.visibility,
            remixCount: card.remixCount || 0,
            exportCount: card.exportCount || 0,
            viewCount: card.viewCount || 0,
            layout: card.layout,
            textLayers: card.textLayers || [],
            shapes: card.shapes || [],
          };
        });
      const ownUser = userById.get(userId);
      res.json({
        settings: {
          requestsEnabled: ownUser?.closeFriendRequestsEnabled !== false,
          remixThreshold: Math.min(
            MAX_CLOSE_FRIEND_REMIX_THRESHOLD,
            Math.max(
              1,
              Math.floor(
                ownUser?.closeFriendRemixThreshold ||
                  DEFAULT_CLOSE_FRIEND_REMIX_THRESHOLD
              )
            )
          ),
          requireRecommendation: ownUser?.closeFriendRequireRecommendation === true,
          showFriendsPublicly: ownUser?.closeFriendPublicList !== false,
        },
        friends,
        requests,
        recommendations,
        feed,
      });
    }
  );

  app.patch(
    '/api/close-friends/settings',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      if (
        body['requestsEnabled'] !== undefined &&
        typeof body['requestsEnabled'] !== 'boolean'
      ) {
        res.status(400).json({ error: 'requestsEnabled must be a boolean.' });
        return;
      }
      if (
        body['requireRecommendation'] !== undefined &&
        typeof body['requireRecommendation'] !== 'boolean'
      ) {
        res.status(400).json({ error: 'requireRecommendation must be a boolean.' });
        return;
      }
      if (
        body['showFriendsPublicly'] !== undefined &&
        typeof body['showFriendsPublicly'] !== 'boolean'
      ) {
        res.status(400).json({ error: 'showFriendsPublicly must be a boolean.' });
        return;
      }
      const threshold = body['remixThreshold'];
      if (
        threshold !== undefined &&
        (!Number.isInteger(threshold) ||
          Number(threshold) < 1 ||
          Number(threshold) > MAX_CLOSE_FRIEND_REMIX_THRESHOLD)
      ) {
        res.status(400).json({ error: 'Remix threshold must be between 1 and 30.' });
        return;
      }
      const settings = await withStoreLock((store) => {
        const user = store.users.find((item) => item.id === req.authUser?.id);
        if (!user) return null;
        if (typeof body['requestsEnabled'] === 'boolean') {
          user.closeFriendRequestsEnabled = body['requestsEnabled'];
        }
        if (typeof body['requireRecommendation'] === 'boolean') {
          user.closeFriendRequireRecommendation = body['requireRecommendation'];
        }
        if (typeof body['showFriendsPublicly'] === 'boolean') {
          user.closeFriendPublicList = body['showFriendsPublicly'];
        }
        if (typeof threshold === 'number') {
          user.closeFriendRemixThreshold = threshold;
        }
        return {
          requestsEnabled: user.closeFriendRequestsEnabled !== false,
          remixThreshold:
            user.closeFriendRemixThreshold || DEFAULT_CLOSE_FRIEND_REMIX_THRESHOLD,
          requireRecommendation: user.closeFriendRequireRecommendation === true,
          showFriendsPublicly: user.closeFriendPublicList !== false,
        };
      });
      if (!settings) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }
      res.json({ settings });
    }
  );

  app.post(
    '/api/close-friends/add',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const targetUsername =
        typeof body['username'] === 'string'
          ? body['username'].trim().replace(/^@/, '').toLowerCase()
          : '';
      if (!targetUsername || !/^[a-z0-9_.-]{2,32}$/.test(targetUsername)) {
        res.status(400).json({ error: 'Enter a valid username to add.' });
        return;
      }
      const result = await withStoreLock((store) => {
        const actorId = req.authUser?.id || '';
        const actor = store.users.find((user) => user.id === actorId);
        const target = store.users.find((user) => user.username === targetUsername);
        if (!actor || !target) {
          return { errorStatus: 404, error: 'Creator account not found.' } as const;
        }
        if (target.id === actorId) {
          return { errorStatus: 400, error: 'You cannot add yourself as a Close Friend.' } as const;
        }
        if (isAcceptedCloseFriend(store, actorId, target.id)) {
          return { errorStatus: 409, error: `@${target.username} is already your Close Friend.` } as const;
        }
        const now = Date.now();
        const existingPending = store.closeFriendRequests.find(
          (request) =>
            request.status === 'pending' &&
            ((request.requesterId === actorId && request.recipientId === target.id) ||
              (request.requesterId === target.id && request.recipientId === actorId))
        );
        let referenceId: string;
        if (existingPending) {
          existingPending.status = 'accepted';
          existingPending.decidedAtMs = now;
          referenceId = existingPending.id;
        } else {
          const relation: StoreData['closeFriendRequests'][number] = {
            id: `cfrq_${crypto.randomBytes(8).toString('hex')}`,
            requesterId: actorId,
            recipientId: target.id,
            status: 'accepted',
            createdAtMs: now,
            decidedAtMs: now,
          };
          store.closeFriendRequests.unshift(relation);
          referenceId = relation.id;
        }
        addCloseFriendNotification(
          store,
          target.id,
          'Added as Close Friend',
          `@${actor.username} added you as a Close Friend.`,
          referenceId
        );
        const cfg = normalizePlatformConfig(store.platformConfig);
        return {
          friend: {
            id: target.id,
            username: target.username,
            fullName: target.fullName,
            profilePhotoUrl: target.profilePhotoUrl || '',
            isPro: isPaidPlan(
              getEffectiveUserPlan(target, now, cfg.globalProTrialExpiresAtMs)
            ),
          },
        } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.status(201).json(result);
    }
  );

  app.post(
    '/api/creators/:username/close-friend-recommendations',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const creatorUsername = String(req.params['username'] || '')
        .trim()
        .replace(/^@/, '')
        .toLowerCase();
      const body = (req.body || {}) as Record<string, unknown>;
      const candidateUsername =
        typeof body['candidateUsername'] === 'string'
          ? body['candidateUsername'].trim().replace(/^@/, '').toLowerCase()
          : '';
      const result = await withStoreLock((store) => {
        const creator = store.users.find((user) => user.username === creatorUsername);
        const candidate = store.users.find((user) => user.username === candidateUsername);
        const actorId = req.authUser?.id || '';
        if (!creator || !candidate) {
          return { errorStatus: 404, error: 'Creator or recommended user not found.' } as const;
        }
        if (creator.id === candidate.id) {
          return { errorStatus: 400, error: 'You cannot recommend a creator to themselves.' } as const;
        }
        if (
          actorId !== creator.id &&
          !isAcceptedCloseFriend(store, actorId, creator.id)
        ) {
          return {
            errorStatus: 403,
            error: 'Only the creator or one of their Close Friends can recommend someone.',
          } as const;
        }
        if (isAcceptedCloseFriend(store, candidate.id, creator.id)) {
          return { errorStatus: 409, error: 'They are already Close Friends.' } as const;
        }
        const existing = store.closeFriendRecommendations.find(
          (item) =>
            item.creatorId === creator.id && item.candidateId === candidate.id
        );
        if (existing) {
          return { errorStatus: 409, error: 'This person has already been recommended.' } as const;
        }
        const recommendation: StoreData['closeFriendRecommendations'][number] = {
          id: `cfr_${crypto.randomBytes(8).toString('hex')}`,
          creatorId: creator.id,
          candidateId: candidate.id,
          recommenderId: actorId,
          createdAtMs: Date.now(),
        };
        store.closeFriendRecommendations.unshift(recommendation);
        addCloseFriendNotification(
          store,
          candidate.id,
          'Close Friend recommendation',
          `@${req.authUser?.username} recommended you to @${creator.username}.`,
          recommendation.id
        );
        return { recommendation } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.status(201).json(result);
    }
  );

  app.post(
    '/api/creators/:username/close-friend-requests',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const creatorUsername = String(req.params['username'] || '')
        .trim()
        .replace(/^@/, '')
        .toLowerCase();
      const result = await withStoreLock((store) => {
        const creator = store.users.find((user) => user.username === creatorUsername);
        const requesterId = req.authUser?.id || '';
        const requester = store.users.find((user) => user.id === requesterId);
        if (!creator || !requester) {
          return { errorStatus: 404, error: 'Creator not found.' } as const;
        }
        if (creator.id === requesterId) {
          return { errorStatus: 400, error: 'You cannot request to be your own Close Friend.' } as const;
        }
        if (creator.closeFriendRequestsEnabled === false) {
          return { errorStatus: 403, error: 'This creator is not accepting Close Friend requests.' } as const;
        }
        if (isAcceptedCloseFriend(store, requesterId, creator.id)) {
          return { errorStatus: 409, error: 'You are already Close Friends.' } as const;
        }
        const threshold = Math.min(
          MAX_CLOSE_FRIEND_REMIX_THRESHOLD,
          Math.max(
            1,
            Math.floor(creator.closeFriendRemixThreshold || DEFAULT_CLOSE_FRIEND_REMIX_THRESHOLD)
          )
        );
        const remixCount = countRemixesFromCreator(store, requesterId, creator.id);
        if (remixCount < threshold) {
          return {
            errorStatus: 403,
            error: `Remix at least ${threshold} of @${creator.username}'s cards first (${remixCount}/${threshold}).`,
          } as const;
        }
        if (creator.closeFriendRequireRecommendation === true) {
          const recommended = store.closeFriendRecommendations.some(
            (item) =>
              item.creatorId === creator.id &&
              item.candidateId === requesterId &&
              (item.recommenderId === creator.id ||
                isAcceptedCloseFriend(store, item.recommenderId, creator.id))
          );
          if (!recommended) {
            return {
              errorStatus: 403,
              error: 'You need a recommendation from this creator or one of their Close Friends.',
            } as const;
          }
        }
        const priorRequests = store.closeFriendRequests
          .filter(
            (request) =>
              request.requesterId === requesterId && request.recipientId === creator.id
          )
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        if (priorRequests[0]?.status === 'pending') {
          return { errorStatus: 409, error: 'You already have a pending request.' } as const;
        }
        if (priorRequests[0]?.status === 'declined') {
          const declinedAt = priorRequests[0].decidedAtMs || priorRequests[0].createdAtMs;
          const remaining = declinedAt + CLOSE_FRIEND_REQUEST_COOLDOWN_MS - Date.now();
          if (remaining > 0) {
            const days = Math.ceil(remaining / (24 * 60 * 60 * 1000));
            return {
              errorStatus: 429,
              error: `You can request again in ${days} day${days === 1 ? '' : 's'}.`,
            } as const;
          }
        }
        const closeFriendRequest: StoreData['closeFriendRequests'][number] = {
          id: `cfrq_${crypto.randomBytes(8).toString('hex')}`,
          requesterId,
          recipientId: creator.id,
          status: 'pending',
          createdAtMs: Date.now(),
        };
        store.closeFriendRequests.unshift(closeFriendRequest);
        addCloseFriendNotification(
          store,
          creator.id,
          'Close Friend request',
          `@${requester.username} requested to become your Close Friend.`,
          closeFriendRequest.id
        );
        return { request: closeFriendRequest } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.status(201).json(result);
    }
  );

  app.patch(
    '/api/close-friend-requests/:id',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const decision = (req.body as Record<string, unknown> | undefined)?.['decision'];
      if (decision !== 'accept' && decision !== 'decline') {
        res.status(400).json({ error: 'Decision must be accept or decline.' });
        return;
      }
      const requestId = String(req.params['id'] || '');
      const result = await withStoreLock((store) => {
        const request = store.closeFriendRequests.find(
          (item) => item.id === requestId && item.recipientId === req.authUser?.id
        );
        if (!request || request.status !== 'pending') {
          return { errorStatus: 404, error: 'Pending Close Friend request not found.' } as const;
        }
        request.status = decision === 'accept' ? 'accepted' : 'declined';
        request.decidedAtMs = Date.now();
        const requester = store.users.find((user) => user.id === request.requesterId);
        const recipient = store.users.find((user) => user.id === request.recipientId);
        if (decision === 'accept') {
          addCloseFriendNotification(
            store,
            request.requesterId,
            'Close Friend request accepted',
            `@${recipient?.username || 'A creator'} accepted your request.`,
            request.id
          );
        } else {
          addCloseFriendNotification(
            store,
            request.requesterId,
            'Close Friend request declined',
            `@${recipient?.username || 'A creator'} declined your request.`,
            request.id
          );
        }
        return { request, requesterUsername: requester?.username || '' } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json(result);
    }
  );

  app.delete(
    '/api/close-friends/:username',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const username = String(req.params['username'] || '')
        .trim()
        .replace(/^@/, '')
        .toLowerCase();
      const result = await withStoreLock((store) => {
        const other = store.users.find((user) => user.username === username);
        if (!other || other.id === req.authUser?.id) {
          return { errorStatus: 404, error: 'Close Friend not found.' } as const;
        }
        const relationship = store.closeFriendRequests.find(
          (request) =>
            request.status === 'accepted' &&
            ((request.requesterId === req.authUser?.id &&
              request.recipientId === other.id) ||
              (request.requesterId === other.id &&
                request.recipientId === req.authUser?.id))
        );
        if (!relationship) {
          return { errorStatus: 404, error: 'Close Friend relationship not found.' } as const;
        }
        relationship.status = 'removed';
        relationship.decidedAtMs = Date.now();
        return { removed: true } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json(result);
    }
  );

  app.get(
    '/api/close-friends/status/:username',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const username = String(req.params['username'] || '')
        .trim()
        .replace(/^@/, '')
        .toLowerCase();
      const store = await readStoreAsync();
      const creator = store.users.find((user) => user.username === username);
      if (!creator) {
        res.status(404).json({ error: 'Creator not found.' });
        return;
      }
      const requesterId = req.authUser.id;
      const remixCount = countRemixesFromCreator(store, requesterId, creator.id);
      const request = store.closeFriendRequests
        .filter(
          (item) =>
            item.requesterId === requesterId && item.recipientId === creator.id
        )
        .sort((a, b) => b.createdAtMs - a.createdAtMs)[0];
      const remixThreshold = Math.min(
        MAX_CLOSE_FRIEND_REMIX_THRESHOLD,
        Math.max(
          1,
          Math.floor(creator.closeFriendRemixThreshold || DEFAULT_CLOSE_FRIEND_REMIX_THRESHOLD)
        )
      );
      const retryAfterMs =
        request?.status === 'declined'
          ? Math.max(
              0,
              (request.decidedAtMs || request.createdAtMs) +
                CLOSE_FRIEND_REQUEST_COOLDOWN_MS -
                Date.now()
            )
          : 0;
      const requireRecommendation = creator.closeFriendRequireRecommendation === true;
      const recommendationAvailable = store.closeFriendRecommendations.some(
        (item) =>
          item.creatorId === creator.id &&
          item.candidateId === requesterId &&
          (item.recommenderId === creator.id ||
            isAcceptedCloseFriend(store, item.recommenderId, creator.id))
      );
      const isCloseFriend = isAcceptedCloseFriend(store, requesterId, creator.id);
      const isOwnProfile = requesterId === creator.id;
      res.json({
        requestsEnabled: creator.closeFriendRequestsEnabled !== false,
        remixThreshold,
        remixCount,
        retryAfterMs,
        requireRecommendation,
        recommendationAvailable,
        isCloseFriend,
        isOwnProfile,
        canRecommend: isOwnProfile || isCloseFriend,
        requestStatus: request?.status || null,
        canRequest:
          !isOwnProfile &&
          creator.closeFriendRequestsEnabled !== false &&
          !isCloseFriend &&
          remixCount >= remixThreshold &&
          (!requireRecommendation || recommendationAvailable) &&
          request?.status !== 'pending' &&
          retryAfterMs === 0,
      });
    }
  );

  app.get(
    '/api/close-friends/feed',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const store = await readStoreAsync();
      const userId = req.authUser.id;
      const userById = new Map(store.users.map((user) => [user.id, user]));
      const now = Date.now();
      const globalTrialExpiry = normalizePlatformConfig(store.platformConfig).globalProTrialExpiresAtMs;
      const cards = store.cards
        .filter(
          (card) =>
            (card.visibility === 'close_friends' || card.visibility === 'early_access') &&
            !card.archived &&
            card.ownerId !== userId &&
            isAcceptedCloseFriend(store, userId, card.ownerId)
        )
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
        .map((card) => {
          const owner = userById.get(card.ownerId);
          return {
            id: card.id,
            ownerUsername: owner?.username || card.ownerUsername || '',
            ownerIsPro: Boolean(owner && isPaidPlan(getEffectiveUserPlan(owner, now, globalTrialExpiry))),
            ownerIsVerified: isVerifiedUserAccount(owner),
            ownerIsOfficial: owner?.username === OFFICIAL_CHANGELOG_USERNAME,
            ownerPreferredBadge: owner?.preferredCardBadge,
            ownerAffiliation: resolveUserAffiliation(store, owner, now),
            ownerAffiliations: resolveUserAffiliations(store, owner, now),
            quote: card.quote,
            author: card.author,
            theme: card.theme,
            font: card.font,
            customFontFamily: card.customFontFamily,
            aspectRatio: card.aspectRatio,
            customDimensions: card.customDimensions,
            mode: card.mode,
            modeMeta: card.modeMeta,
            showWatermark: true,
            visibility: card.visibility,
            remixCount: card.remixCount || 0,
            exportCount: card.exportCount || 0,
            viewCount: card.viewCount || 0,
            layout: card.layout,
            textLayers: card.textLayers || [],
            shapes: card.shapes || [],
          };
        });
      const scratchCards = (store.scratchCards || [])
        .filter(
          (card) =>
            (card.visibility === 'close_friends' || card.visibility === 'early_access') &&
            Boolean(card.ownerId) &&
            card.ownerId !== userId &&
            !card.isGuest &&
            (card.expiresAtMs === null || card.expiresAtMs > now) &&
            isAcceptedCloseFriend(store, userId, card.ownerId as string)
        )
        .sort((a, b) => (b.updatedAtMs || b.createdAtMs) - (a.updatedAtMs || a.createdAtMs))
        .map((card) => ({
          id: card.id,
          ownerUsername: userById.get(card.ownerId as string)?.username || card.ownerUsername || '',
          coverPrompt: card.coverPrompt,
          headerBadge: card.headerBadge,
          theme: card.theme,
          visibility: card.visibility,
          foilStyle: card.foilStyle,
          createdAtMs: card.createdAtMs,
        }));
      res.setHeader('Cache-Control', 'private, no-store');
      res.json({ cards, scratchCards });
    }
  );

  app.get(
    '/api/cards',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const teamId = typeof req.query['teamId'] === 'string' ? req.query['teamId'].trim() : '';
      await runRetentionMaintenance();
      const store = await readStoreAsync();

      if (teamId) {
        const team = store.teams.find(
          (t) => t.id === teamId && canAccessTeamWorkspace(req.authUser, t)
        );
        if (!team) {
          res.status(403).json({ error: 'You do not have access to this team workspace.' });
          return;
        }
        const cards = store.cards
          .filter((c) => c.teamId === teamId)
          .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
          .slice(0, 500);
        res.json({ cards });
        return;
      }

      const cards = store.cards
        .filter((c) => c.ownerId === req.authUser?.id && !c.teamId)
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
        .slice(0, 500);
      res.json({ cards });
    }
  );

  app.post(
    '/api/cards',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const quote =
        typeof body['quote'] === 'string' ? body['quote'].trim().slice(0, 2400) : '';
      const author =
        typeof body['author'] === 'string' ? body['author'].trim().slice(0, 48) : '';
      const theme =
        typeof body['theme'] === 'string' && VALID_THEMES.has(body['theme'])
          ? (body['theme'] as StoredCard['theme'])
          : 'midnight-dark';
      const font =
        typeof body['font'] === 'string' && VALID_FONTS.has(body['font'])
          ? (body['font'] as StoredCard['font'])
          : 'sans';
      const customFontFamily =
        typeof body['customFontFamily'] === 'string'
          ? body['customFontFamily'].trim().slice(0, 80)
          : '';
      const aspectRatio =
        typeof body['aspectRatio'] === 'string' && VALID_RATIOS.has(body['aspectRatio'])
          ? (body['aspectRatio'] as StoredCardAspectRatio)
          : '1:1';
      const customDimensions =
        aspectRatio === 'custom'
          ? normalizeCustomDimensions(body['customDimensions'])
          : undefined;
      const mode = normalizeMode(body['mode']);
      const modeMeta = normalizeModeMeta(body['modeMeta']);
      const archived = Boolean(body['archived']);
      const visibility =
        body['visibility'] === 'public' ||
        body['visibility'] === 'close_friends' ||
        body['visibility'] === 'early_access'
          ? body['visibility']
          : 'private';
      const layout = normalizeLayout(body['layout']);
      if (body['textLayers'] !== undefined && !Array.isArray(body['textLayers'])) {
        res.status(400).json({ error: 'Text layers must be a list.' });
        return;
      }
      const textLayers = normalizeCardTextLayers(body['textLayers']);
      if (body['shapes'] !== undefined && !Array.isArray(body['shapes'])) {
        res.status(400).json({ error: 'Shapes must be a list.' });
        return;
      }
      const shapes = normalizeCardShapes(body['shapes']);
      const folderId =
        typeof body['folderId'] === 'string' && body['folderId'].trim()
          ? body['folderId'].trim().slice(0, 64)
          : undefined;
      const teamId =
        typeof body['teamId'] === 'string' && body['teamId'].trim()
          ? body['teamId'].trim().slice(0, 64)
          : undefined;
      const remixedFrom =
        typeof body['remixedFrom'] === 'string' && body['remixedFrom'].trim()
          ? body['remixedFrom'].trim().slice(0, 64)
          : undefined;
      const imageKey =
        typeof body['imageKey'] === 'string' &&
        isOwnedImageKey(body['imageKey'], req.authUser.id)
          ? body['imageKey'].slice(0, 200)
          : '';
      const rawUrl =
        typeof body['imageUrl'] === 'string' ? body['imageUrl'].trim().slice(0, 512) : '';
      const imageUrl = isSafeImageUrl(rawUrl) ? rawUrl : '';

      if (!quote) {
        res.status(400).json({ error: 'Card text cannot be empty.' });
        return;
      }

      const userId = req.authUser.id;
      const username = req.authUser.username;
      const idempotencyKey =
        typeof body['idempotencyKey'] === 'string' && body['idempotencyKey'].trim()
          ? body['idempotencyKey'].trim().slice(0, 128)
          : undefined;

      const createResult = await withStoreLock((store) => {
        const now = Date.now();
        const cfg = normalizePlatformConfig(store.platformConfig);
        const ownerUser = store.users.find((u) => u.id === userId) || req.authUser;
        const userPlan = getEffectiveUserPlan(
          ownerUser,
          now,
          cfg.globalProTrialExpiresAtMs
        );
        if (idempotencyKey) {
          const existingTxn = store.creditLedger.find(
            (t) =>
              t.userId === userId &&
              t.type === 'card_create' &&
              t.idempotencyKey === idempotencyKey &&
              t.status === 'completed'
          );
          if (existingTxn) {
            const existingCard = store.cards.find((c) => c.id === existingTxn.referenceId);
            if (existingCard) {
              return {
                card: existingCard,
                creditSummary: getUserCreditSummary(store, userId),
                transaction: existingTxn,
                deduplicated: true,
              } as const;
            }
          }
        }

        if (
          !isPaidPlan(userPlan) &&
          cardUsesProFeatures({ theme, font, customFontFamily, layout, textLayers })
        ) {
          return {
            errorStatus: 403,
            error:
              'Premium themes, fonts, custom font uploads, and Pro layout alignment options require a Pro or Business workspace.',
          } as const;
        }

        if (teamId) {
          const team = store.teams.find((t) => t.id === teamId);
          if (!team || !canEditTeamWorkspace(ownerUser, team)) {
            return {
              errorStatus: 403,
              error: 'You cannot add cards to this team workspace.',
            } as const;
          }
        }

        if (teamId && (visibility === 'close_friends' || visibility === 'early_access')) {
          return {
            errorStatus: 400,
            error: 'Close Friends sharing is available for personal cards only.',
          } as const;
        }

        let allowedRemixedLayers: AllowedLayerRef[] = [];
        if (remixedFrom) {
          const sourceCard = store.cards.find((card) => card.id === remixedFrom);
          if (!sourceCard || sourceCard.archived || !canViewCard(store, sourceCard, userId)) {
            return {
              errorStatus: 403,
              error: 'You cannot remix this card.',
            } as const;
          }
          allowedRemixedLayers = (sourceCard.imageMedia?.imageLayers || []).map((layer) => ({
            imageUrl: layer.imageUrl,
            assetKey: layer.assetKey,
          }));
        }

        if (hasInvalidImageLayerOwnership(body['imageMedia'], userId, allowedRemixedLayers)) {
          return {
            errorStatus: 400,
            error: 'Image layers must reference assets uploaded to your account.',
          } as const;
        }
        const imageMedia = normalizeImageMedia(
          body['imageMedia'],
          userId,
          allowedRemixedLayers
        );

        const personalCardCount = store.cards.filter((c) => c.ownerId === userId && !c.teamId).length;
        const personalScratchCount = (store.scratchCards || []).filter(
          (s) => !s.isGuest && s.ownerId === userId
        ).length;
        const userCardCount = personalCardCount + personalScratchCount;
        const limit = getPlanStorageLimit(userPlan, cfg);
        if (!teamId && userCardCount >= limit) {
          const planName =
            userPlan === 'business' ? 'Business' : userPlan === 'pro' ? 'Pro' : 'Free';
          return {
            errorStatus: 403,
            error:
              isPaidPlan(userPlan)
                ? `You have reached the ${limit}-card ${planName} storage limit.`
                : `Free supports up to ${limit} saved cards. Remove an older card or upgrade to Pro/Business to store more.`,
          } as const;
        }

        const newCardId = `crd_${crypto.randomBytes(10).toString('hex')}`;
        const charge = chargeUserCredits(store, {
          userId,
          amount: cfg.cardCreateCost,
          type: 'card_create',
          description: 'Created new card',
          referenceId: newCardId,
          idempotencyKey,
        });
        if (!charge.ok) {
          return { errorStatus: charge.status, error: charge.error } as const;
        }

        if (remixedFrom) {
          const srcIdx = store.cards.findIndex((c) => c.id === remixedFrom);
          store.cards[srcIdx] = {
            ...store.cards[srcIdx],
            remixCount: (store.cards[srcIdx].remixCount || 0) + 1,
          };
        }

        const retention = computeInitialCardRetention(store, ownerUser, now);
        const newCard: StoredCard = {
          id: newCardId,
          ownerId: userId,
          ownerUsername: username,
          teamId,
          folderId,
          quote,
          author,
          theme,
          font,
          customFontFamily,
          aspectRatio,
          customDimensions,
          mode,
          modeMeta,
          imageMedia,
          showWatermark: true,
          archived,
          visibility,
          imageKey,
          imageUrl,
          layout,
          textLayers,
          shapes,
          versions: [],
          likedBy: [],
          bookmarkedBy: [],
          remixCount: 0,
          remixedFrom,
          exportCount: 0,
          viewCount: 0,
          lastExportedAtMs: 0,
          createdAtMs: now,
          updatedAtMs: now,
          expiresAtMs: retention.expiresAtMs,
          retentionDays: retention.retentionDays,
          proTrialExpiresAtMs: getEffectiveProTrialExpiresAtMs(
            ownerUser,
            now,
            cfg.globalProTrialExpiresAtMs
          ),
          expirationWarningsSent: [],
        };

        store.cards.unshift(newCard);
        return {
          card: newCard,
          creditSummary: getUserCreditSummary(store, userId),
          transaction: charge.transaction,
          deduplicated: false,
        } as const;
      });

      if ('error' in createResult) {
        res.status(createResult.errorStatus ?? 400).json({ error: createResult.error });
        return;
      }

      res.status(createResult.deduplicated ? 200 : 201).json({
        card: createResult.card,
        creditSummary: createResult.creditSummary,
        transaction: createResult.transaction,
        deduplicated: createResult.deduplicated,
      });
    }
  );

  app.put(
    '/api/cards/:id',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const cardId = String(req.params['id'] || '');
      const body = (req.body || {}) as Record<string, unknown>;

      const updateResult = await withStoreLock((store) => {
        const idx = store.cards.findIndex((c) => c.id === cardId);
        if (idx === -1 || !userCanEditCard(store, store.cards[idx], userId)) {
          return { errorStatus: 404, error: 'Card not found or access denied.' } as const;
        }

        const current = store.cards[idx];
        const cfg = normalizePlatformConfig(store.platformConfig);
        const ownerUser = store.users.find((u) => u.id === userId) || req.authUser;
        const callerPlan = getEffectiveUserPlan(
          ownerUser,
          Date.now(),
          cfg.globalProTrialExpiresAtMs
        );
        const quote =
          typeof body['quote'] === 'string' && body['quote'].trim()
            ? body['quote'].trim().slice(0, 2400)
            : current.quote;
        const author =
          typeof body['author'] === 'string'
            ? body['author'].trim().slice(0, 48)
            : current.author;
        const theme =
          typeof body['theme'] === 'string' && VALID_THEMES.has(body['theme'])
            ? (body['theme'] as StoredCardTheme)
            : current.theme;
        const font =
          typeof body['font'] === 'string' && VALID_FONTS.has(body['font'])
            ? (body['font'] as StoredCardFont)
            : current.font;
        const customFontFamily =
          typeof body['customFontFamily'] === 'string'
            ? body['customFontFamily'].trim().slice(0, 80)
            : current.customFontFamily || '';
        const aspectRatio =
          typeof body['aspectRatio'] === 'string' && VALID_RATIOS.has(body['aspectRatio'])
            ? (body['aspectRatio'] as StoredCardAspectRatio)
            : current.aspectRatio;
        const customDimensions =
          aspectRatio === 'custom'
            ? normalizeCustomDimensions(body['customDimensions'] || current.customDimensions)
            : undefined;
        const mode = body['mode'] !== undefined ? normalizeMode(body['mode']) : current.mode;
        const modeMeta =
          body['modeMeta'] !== undefined ? normalizeModeMeta(body['modeMeta']) : current.modeMeta;
        const remixedSourceCard = current.remixedFrom
          ? store.cards.find((card) => card.id === current.remixedFrom)
          : undefined;
        const allowedExistingLayers: AllowedLayerRef[] = [
          ...(current.imageMedia?.imageLayers || []).map((layer) => ({
            imageUrl: layer.imageUrl,
            assetKey: layer.assetKey,
          })),
          ...(remixedSourceCard &&
          !remixedSourceCard.archived &&
          canViewCard(store, remixedSourceCard, userId)
            ? (remixedSourceCard.imageMedia?.imageLayers || []).map((layer) => ({
                imageUrl: layer.imageUrl,
                assetKey: layer.assetKey,
              }))
            : []),
        ];
        if (
          body['imageMedia'] !== undefined &&
          hasInvalidImageLayerOwnership(
            body['imageMedia'],
            userId,
            allowedExistingLayers
          )
        ) {
          return {
            errorStatus: 400,
            error: 'Image layers must reference assets uploaded to your account.',
          } as const;
        }
        const imageMedia =
          body['imageMedia'] !== undefined
            ? normalizeImageMedia(body['imageMedia'], userId, allowedExistingLayers)
            : current.imageMedia;
        const layout =
          body['layout'] !== undefined ? normalizeLayout(body['layout']) : current.layout;
        if (body['textLayers'] !== undefined && !Array.isArray(body['textLayers'])) {
          return { errorStatus: 400, error: 'Text layers must be a list.' } as const;
        }
        const textLayers =
          body['textLayers'] !== undefined
            ? normalizeCardTextLayers(body['textLayers'])
            : current.textLayers || [];
        if (body['shapes'] !== undefined && !Array.isArray(body['shapes'])) {
          return { errorStatus: 400, error: 'Shapes must be a list.' } as const;
        }
        const shapes =
          body['shapes'] !== undefined ? normalizeCardShapes(body['shapes']) : current.shapes || [];

        if (
          !isPaidPlan(callerPlan) &&
          cardUsesProFeatures({ theme, font, customFontFamily, layout, textLayers })
        ) {
          return {
            errorStatus: 403,
            error:
              'Premium themes, fonts, custom font uploads, and Pro layout alignment options require a Pro or Business workspace.',
          } as const;
        }

        const visibility =
          body['visibility'] === 'public' ||
          body['visibility'] === 'private' ||
          body['visibility'] === 'close_friends' ||
          body['visibility'] === 'early_access'
            ? body['visibility']
            : current.visibility;
        if (
          current.teamId &&
          (visibility === 'close_friends' || visibility === 'early_access')
        ) {
          return {
            errorStatus: 400,
            error: 'Close Friends sharing is available for personal cards only.',
          } as const;
        }
        const nextImageKey =
          typeof body['imageKey'] === 'string' &&
          (body['imageKey'] === '' || isOwnedImageKey(body['imageKey'], userId))
            ? body['imageKey'].slice(0, 200)
            : current.imageKey;
        const nextImageUrl =
          typeof body['imageUrl'] === 'string' && isSafeImageUrl(body['imageUrl'].trim())
            ? body['imageUrl'].trim().slice(0, 512)
            : current.imageUrl;

        const snapshot: StoredCardVersion = {
          versionId: `ver_${crypto.randomBytes(6).toString('hex')}`,
          savedAtMs: current.updatedAtMs || Date.now(),
          quote: current.quote,
          author: current.author,
          theme: current.theme,
          font: current.font,
          customFontFamily: current.customFontFamily,
          aspectRatio: current.aspectRatio,
          customDimensions: current.customDimensions,
          mode: current.mode,
          modeMeta: current.modeMeta,
          imageMedia: current.imageMedia,
          layout: current.layout,
          textLayers: current.textLayers || [],
          shapes: current.shapes || [],
        };

        const nextVersions = [snapshot, ...(current.versions || [])].slice(0, 15);
        store.cards[idx] = {
          ...current,
          quote,
          author,
          theme,
          font,
          customFontFamily,
          aspectRatio,
          customDimensions,
          mode,
          modeMeta,
          imageMedia,
          layout,
          textLayers,
          shapes,
          visibility,
          imageKey: nextImageKey,
          imageUrl: nextImageUrl,
          versions: nextVersions,
          updatedAtMs: Date.now(),
        };
        return { card: store.cards[idx] } as const;
      });

      if ('error' in updateResult) {
        res.status(updateResult.errorStatus ?? 400).json({ error: updateResult.error });
        return;
      }
      res.json({ card: updateResult.card });
    }
  );

  app.patch(
    '/api/cards/:id',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const cardId = String(req.params['id'] || '');
      const body = (req.body || {}) as Record<string, unknown>;

      const patchResult = await withStoreLock((store) => {
        const idx = store.cards.findIndex((c) => c.id === cardId);
        if (idx === -1 || !userCanEditCard(store, store.cards[idx], userId)) {
          return { errorStatus: 404, error: 'Card not found.' } as const;
        }

        const current = store.cards[idx];
        const nextArchived =
          typeof body['archived'] === 'boolean' ? body['archived'] : current.archived;
        const nextVisibility =
          body['visibility'] === 'public' ||
          body['visibility'] === 'private' ||
          body['visibility'] === 'close_friends' ||
          body['visibility'] === 'early_access'
            ? body['visibility']
            : current.visibility;
        if (
          current.teamId &&
          (nextVisibility === 'close_friends' || nextVisibility === 'early_access')
        ) {
          return {
            errorStatus: 400,
            error: 'Close Friends sharing is available for personal cards only.',
          } as const;
        }
        const nextFolderId =
          body['folderId'] === null || body['folderId'] === ''
            ? undefined
            : typeof body['folderId'] === 'string'
              ? body['folderId'].trim().slice(0, 64)
              : current.folderId;
        const nextImageKey =
          typeof body['imageKey'] === 'string' &&
          (body['imageKey'] === '' || isOwnedImageKey(body['imageKey'], userId))
            ? body['imageKey'].slice(0, 200)
            : current.imageKey;
        const nextImageUrl =
          typeof body['imageUrl'] === 'string' && isSafeImageUrl(body['imageUrl'].trim())
            ? body['imageUrl'].trim().slice(0, 512)
            : current.imageUrl;

        store.cards[idx] = {
          ...current,
          archived: nextArchived,
          visibility: nextVisibility,
          folderId: nextFolderId,
          imageKey: nextImageKey,
          imageUrl: nextImageUrl,
          updatedAtMs: Date.now(),
        };
        return { card: store.cards[idx] } as const;
      });

      if ('error' in patchResult) {
        res.status(patchResult.errorStatus ?? 400).json({ error: patchResult.error });
        return;
      }
      res.json({ card: patchResult.card });
    }
  );

  app.post(
    '/api/cards/:id/duplicate',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const username = req.authUser.username;
      const cardId = String(req.params['id'] || '');
      const body = (req.body || {}) as Record<string, unknown>;
      const idempotencyKey =
        typeof body['idempotencyKey'] === 'string' && body['idempotencyKey'].trim()
          ? body['idempotencyKey'].trim().slice(0, 128)
          : undefined;

      const dupResult = await withStoreLock((store) => {
        const now = Date.now();
        const cfg = normalizePlatformConfig(store.platformConfig);
        const ownerUser = store.users.find((u) => u.id === userId) || req.authUser;
        const userPlan = getEffectiveUserPlan(
          ownerUser,
          now,
          cfg.globalProTrialExpiresAtMs
        );
        if (idempotencyKey) {
          const existingTxn = store.creditLedger.find(
            (t) =>
              t.userId === userId &&
              t.type === 'card_create' &&
              t.idempotencyKey === idempotencyKey &&
              t.status === 'completed'
          );
          if (existingTxn) {
            const existingCard = store.cards.find((c) => c.id === existingTxn.referenceId);
            if (existingCard) {
              return {
                card: existingCard,
                creditSummary: getUserCreditSummary(store, userId),
                transaction: existingTxn,
                deduplicated: true,
              } as const;
            }
          }
        }

        const source = store.cards.find((c) => c.id === cardId);
        if (!source || !userCanEditCard(store, source, userId)) {
          return { errorStatus: 404, error: 'Card not found.' } as const;
        }

        if (
          !isPaidPlan(userPlan) &&
          cardUsesProFeatures({
            theme: source.theme,
            font: source.font,
            customFontFamily: source.customFontFamily,
            layout: source.layout,
            textLayers: source.textLayers,
          })
        ) {
          return {
            errorStatus: 403,
            error:
              'This card uses Pro typography or theme settings and cannot be duplicated on a Free plan.',
          } as const;
        }

        const limit = getPlanStorageLimit(userPlan, cfg);
        const personalCardCount = store.cards.filter((c) => c.ownerId === userId && !c.teamId).length;
        const personalScratchCount = (store.scratchCards || []).filter(
          (s) => !s.isGuest && s.ownerId === userId
        ).length;
        const userCardCount = personalCardCount + personalScratchCount;
        if (!source.teamId && userCardCount >= limit) {
          return {
            errorStatus: 403,
            error: `Storage limit reached (${limit} saved cards). Remove an older card or upgrade your plan to make room.`,
          } as const;
        }

        const cloneId = `crd_${crypto.randomBytes(10).toString('hex')}`;
        const charge = chargeUserCredits(store, {
          userId,
          amount: cfg.cardCreateCost,
          type: 'card_create',
          description: 'Duplicated card',
          referenceId: cloneId,
          idempotencyKey,
        });
        if (!charge.ok) {
          return { errorStatus: charge.status, error: charge.error } as const;
        }

        const retention = computeInitialCardRetention(store, ownerUser, now);
        const clone: StoredCard = {
          ...source,
          id: cloneId,
          ownerId: userId,
          ownerUsername: username,
          archived: false,
          visibility: 'private',
          imageKey: '',
          imageUrl: '',
          versions: [],
          likedBy: [],
          bookmarkedBy: [],
          remixCount: 0,
          exportCount: 0,
          viewCount: 0,
          lastExportedAtMs: 0,
          createdAtMs: now,
          updatedAtMs: now,
          expiresAtMs: retention.expiresAtMs,
          retentionDays: retention.retentionDays,
          proTrialExpiresAtMs: getEffectiveProTrialExpiresAtMs(
            ownerUser,
            now,
            cfg.globalProTrialExpiresAtMs
          ),
          lastRenewedAtMs: undefined,
          expirationWarningsSent: [],
        };
        store.cards.unshift(clone);
        return {
          card: clone,
          creditSummary: getUserCreditSummary(store, userId),
          transaction: charge.transaction,
          deduplicated: false,
        } as const;
      });

      if ('error' in dupResult) {
        res.status(dupResult.errorStatus ?? 400).json({ error: dupResult.error });
        return;
      }

      res.status(dupResult.deduplicated ? 200 : 201).json({
        card: dupResult.card,
        creditSummary: dupResult.creditSummary,
        transaction: dupResult.transaction,
        deduplicated: dupResult.deduplicated,
      });
    }
  );

  app.post(
    '/api/cards/:id/renew',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const cardId = String(req.params['id'] || '');
      const body = (req.body || {}) as Record<string, unknown>;
      const idempotencyKey =
        typeof body['idempotencyKey'] === 'string' && body['idempotencyKey'].trim()
          ? body['idempotencyKey'].trim().slice(0, 128)
          : undefined;

      const result = await withStoreLock((store) =>
        renewCardRetention(store, {
          userId,
          cardId,
          canEdit: userCanEditCard,
          idempotencyKey,
        })
      );

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      res.json({
        card: result.card,
        creditSummary: result.creditSummary,
        transaction: result.transaction,
        deduplicated: result.deduplicated,
      });
    }
  );

  app.post(
    '/api/cards/:id/restore-version',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const cardId = String(req.params['id'] || '');
      const body = (req.body || {}) as Record<string, unknown>;
      const versionId = typeof body['versionId'] === 'string' ? body['versionId'] : '';

      const result = await withStoreLock((store) => {
        const idx = store.cards.findIndex((c) => c.id === cardId);
        if (idx === -1 || !userCanEditCard(store, store.cards[idx], userId)) {
          return { errorStatus: 404, error: 'Card not found.' } as const;
        }

        const current = store.cards[idx];
        const targetVersion = (current.versions || []).find((v) => v.versionId === versionId);
        if (!targetVersion) {
          return { errorStatus: 404, error: 'Version snapshot not found.' } as const;
        }
        const cfg = normalizePlatformConfig(store.platformConfig);
        const ownerUser = store.users.find((u) => u.id === userId) || req.authUser;
        const callerPlan = getEffectiveUserPlan(
          ownerUser,
          Date.now(),
          cfg.globalProTrialExpiresAtMs
        );
        if (
          !isPaidPlan(callerPlan) &&
          cardUsesProFeatures({
            theme: targetVersion.theme,
            font: targetVersion.font,
            customFontFamily: targetVersion.customFontFamily,
            layout: targetVersion.layout,
            textLayers: targetVersion.textLayers,
          })
        ) {
          return {
            errorStatus: 403,
            error: 'This version uses Pro typography or theme settings.',
          } as const;
        }

        const prevSnapshot: StoredCardVersion = {
          versionId: `ver_${crypto.randomBytes(6).toString('hex')}`,
          savedAtMs: current.updatedAtMs || Date.now(),
          quote: current.quote,
          author: current.author,
          theme: current.theme,
          font: current.font,
          customFontFamily: current.customFontFamily,
          aspectRatio: current.aspectRatio,
          customDimensions: current.customDimensions,
          mode: current.mode,
          modeMeta: current.modeMeta,
          imageMedia: current.imageMedia,
          layout: current.layout,
          textLayers: current.textLayers || [],
          shapes: current.shapes || [],
        };

        const remaining = (current.versions || []).filter((v) => v.versionId !== versionId);
        store.cards[idx] = {
          ...current,
          quote: targetVersion.quote,
          author: targetVersion.author,
          theme: targetVersion.theme,
          font: targetVersion.font,
          customFontFamily: targetVersion.customFontFamily,
          aspectRatio: targetVersion.aspectRatio,
          customDimensions: targetVersion.customDimensions,
          mode: targetVersion.mode,
          modeMeta: targetVersion.modeMeta,
          imageMedia: targetVersion.imageMedia,
          layout: targetVersion.layout,
          textLayers: targetVersion.textLayers || [],
          shapes: targetVersion.shapes || [],
          versions: [prevSnapshot, ...remaining].slice(0, 15),
          updatedAtMs: Date.now(),
        };
        return { card: store.cards[idx] } as const;
      });

      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json({ card: result.card });
    }
  );

  app.delete(
    '/api/cards/:id',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const cardId = String(req.params['id'] || '');
      const delResult = await withStoreLock((store) => {
        const target = store.cards.find((c) => c.id === cardId);
        if (!target || !userCanEditCard(store, target, userId)) {
          return { errorStatus: 404, error: 'Card not found.' } as const;
        }
        store.cards = store.cards.filter((c) => c.id !== cardId);
        const cleanupJob = enqueueRetentionCleanup(
          store,
          {
            id: target.id,
            ownerId: target.ownerId,
            imageKey: target.imageKey,
          },
          Date.now()
        );
        return { cleanupJob } as const;
      });

      if ('error' in delResult) {
        res.status(delResult.errorStatus ?? 400).json({ error: delResult.error });
        return;
      }

      if (delResult.cleanupJob.status === 'pending') {
        await runRetentionMaintenance();
        const store = await readStoreAsync();
        const cleanupJob =
          store.retentionCleanupJobs.find(
            (job) => job.id === delResult.cleanupJob.id
          ) || delResult.cleanupJob;
        if (cleanupJob.status !== 'completed') {
          res.status(202).json({
            deleted: true,
            cleanupPending: true,
            cleanupStatus: cleanupJob.status,
          });
          return;
        }
      }

      res.json({ deleted: true });
    }
  );

  app.post('/api/cards/:id/track', async (req: Request, res: Response) => {
    const cardId = String(req.params['id'] || '');
    const body = (req.body || {}) as Record<string, unknown>;
    const eventType =
      body['type'] === 'export' ? 'export' : body['type'] === 'view' ? 'view' : null;
    if (!cardId || !eventType) {
      res.status(400).json({ error: 'Invalid analytics event.' });
      return;
    }

    const header = req.headers.authorization;
    const token = header && header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const payload = token ? verifyToken(token) : null;

    const trackResult = await withStoreLock((store) => {
      const idx = store.cards.findIndex((c) => c.id === cardId);
      if (idx === -1) {
        return { errorStatus: 404, error: 'Card not found.' } as const;
      }
      const target = store.cards[idx];
      if (target.visibility !== 'public') {
        if (!payload || !userCanEditCard(store, target, payload.uid)) {
          return { errorStatus: 403, error: 'Forbidden' } as const;
        }
      }
      const now = Date.now();
      store.cards[idx] = {
        ...target,
        exportCount: eventType === 'export' ? (target.exportCount || 0) + 1 : target.exportCount || 0,
        viewCount: eventType === 'view' ? (target.viewCount || 0) + 1 : target.viewCount || 0,
        lastExportedAtMs: eventType === 'export' ? now : target.lastExportedAtMs || 0,
      };
      return {
        exportCount: store.cards[idx].exportCount,
        viewCount: store.cards[idx].viewCount,
        lastExportedAtMs: store.cards[idx].lastExportedAtMs,
      } as const;
    });

    if ('error' in trackResult) {
      res.status(trackResult.errorStatus ?? 400).json({ error: trackResult.error });
      return;
    }
    res.json({ ok: true, ...trackResult });
  });

  app.post(
    '/api/cards/:id/like',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const cardId = String(req.params['id'] || '');
      const result = await withStoreLock((store) => {
        const idx = store.cards.findIndex(
          (c) => c.id === cardId && c.visibility === 'public' && !c.archived
        );
        if (idx === -1) {
          return { errorStatus: 404, error: 'Public card not found.' } as const;
        }
        const likes = new Set(store.cards[idx].likedBy || []);
        if (likes.has(userId)) {
          likes.delete(userId);
        } else {
          likes.add(userId);
        }
        store.cards[idx] = {
          ...store.cards[idx],
          likedBy: Array.from(likes),
        };
        return { likedBy: store.cards[idx].likedBy } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json({ likedBy: result.likedBy });
    }
  );

  app.post(
    '/api/cards/:id/bookmark',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const cardId = String(req.params['id'] || '');
      const result = await withStoreLock((store) => {
        const idx = store.cards.findIndex(
          (c) => c.id === cardId && c.visibility === 'public' && !c.archived
        );
        if (idx === -1) {
          return { errorStatus: 404, error: 'Public card not found.' } as const;
        }
        const bookmarks = new Set(store.cards[idx].bookmarkedBy || []);
        if (bookmarks.has(userId)) {
          bookmarks.delete(userId);
        } else {
          bookmarks.add(userId);
        }
        store.cards[idx] = {
          ...store.cards[idx],
          bookmarkedBy: Array.from(bookmarks),
        };
        return { bookmarkedBy: store.cards[idx].bookmarkedBy } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json({ bookmarkedBy: result.bookmarkedBy });
    }
  );

  app.post('/api/cards/:id/remix', async (req: Request, res: Response) => {
    const cardId = String(req.params['id'] || '');
    const result = await withStoreLock((store) => {
      const idx = store.cards.findIndex(
        (c) => c.id === cardId && c.visibility === 'public' && !c.archived
      );
      if (idx === -1) {
        return { errorStatus: 404, error: 'Public card not found.' } as const;
      }
      store.cards[idx] = {
        ...store.cards[idx],
        remixCount: (store.cards[idx].remixCount || 0) + 1,
      };
      return { remixCount: store.cards[idx].remixCount } as const;
    });
    if ('error' in result) {
      res.status(result.errorStatus ?? 400).json({ error: result.error });
      return;
    }
    res.json({ remixCount: result.remixCount });
  });

  // --- Folders / Collections API ---
  app.get(
    '/api/folders',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const teamId = typeof req.query['teamId'] === 'string' ? req.query['teamId'].trim() : '';
      const store = await readStoreAsync();
      if (teamId) {
        const team = store.teams.find(
          (t) => t.id === teamId && canAccessTeamWorkspace(req.authUser, t)
        );
        if (!team) {
          res.status(403).json({ error: 'You do not have access to this team workspace.' });
          return;
        }
        res.json({ folders: store.folders.filter((f) => f.teamId === teamId) });
        return;
      }
      const folders = store.folders.filter((f) => f.ownerId === req.authUser?.id && !f.teamId);
      res.json({ folders });
    }
  );

  app.post(
    '/api/folders',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const body = (req.body || {}) as Record<string, unknown>;
      const name = typeof body['name'] === 'string' ? body['name'].trim().slice(0, 40) : '';
      const teamId =
        typeof body['teamId'] === 'string' && body['teamId'].trim()
          ? body['teamId'].trim().slice(0, 64)
          : undefined;
      if (!name) {
        res.status(400).json({ error: 'Folder name is required.' });
        return;
      }

      const result = await withStoreLock((store) => {
        const actorUser = store.users.find((u) => u.id === userId) || req.authUser;
        if (teamId) {
          const team = store.teams.find((t) => t.id === teamId);
          if (!team || !canEditTeamWorkspace(actorUser, team)) {
            return { errorStatus: 403, error: 'Forbidden' } as const;
          }
        }

        const folder: StoredFolder = {
          id: `fld_${crypto.randomBytes(8).toString('hex')}`,
          ownerId: userId,
          teamId,
          name,
          createdAtMs: Date.now(),
        };
        store.folders.push(folder);
        return { folder } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.status(201).json({ folder: result.folder });
    }
  );

  app.delete(
    '/api/folders/:id',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const folderId = String(req.params['id'] || '');
      const result = await withStoreLock((store) => {
        const target = store.folders.find((f) => f.id === folderId);
        if (!target) {
          return { errorStatus: 404, error: 'Folder not found.' } as const;
        }
        const actorUser = store.users.find((u) => u.id === userId) || req.authUser;
        const targetTeam = target.teamId
          ? store.teams.find((t) => t.id === target.teamId)
          : undefined;
        const canDelete = target.teamId
          ? Boolean(targetTeam && canEditTeamWorkspace(actorUser, targetTeam))
          : target.ownerId === userId;
        if (!canDelete) {
          return { errorStatus: 403, error: 'Forbidden' } as const;
        }
        store.folders = store.folders.filter((f) => f.id !== folderId);
        store.cards = store.cards.map((c) =>
          c.folderId === folderId ? { ...c, folderId: undefined } : c
        );
        return { deleted: true } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json({ deleted: true });
    }
  );

  // --- Team Workspaces API ---
  app.get(
    '/api/teams',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const store = await readStoreAsync();
      const now = Date.now();
      const actor = store.users.find((u) => u.id === req.authUser?.id) || req.authUser;
      const teams = store.teams
        .filter((t) => canAccessTeamWorkspace(actor, t))
        .map((t) => serializeTeamForWorkspace(store, t, now, actor));
      res.json({ teams });
    }
  );

  app.get('/api/teams/check-availability', async (req: Request, res: Response) => {
    const rawName = typeof req.query['name'] === 'string' ? req.query['name'] : '';
    const rawSlug = typeof req.query['slug'] === 'string' ? req.query['slug'] : '';
    const excludeTeamId =
      typeof req.query['excludeTeamId'] === 'string' ? req.query['excludeTeamId'] : undefined;
    const store = await readStoreAsync();
    const authHeader = req.headers.authorization;
    const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const payload = bearer ? verifyToken(bearer) : null;
    const tokenUser = payload ? store.users.find((u) => u.id === payload.uid) : null;
    const excludedTeam = excludeTeamId ? store.teams.find((t) => t.id === excludeTeamId) : undefined;
    const excludedOwner = excludedTeam
      ? store.users.find((u) => u.id === excludedTeam.ownerId)
      : undefined;
    const allowReserved = Boolean(
      (tokenUser && isPrimaryOwnerUser(tokenUser)) ||
        (excludedTeam && isOfficialTeamAccount(excludedTeam, excludedOwner))
    );
    const result = checkTeamAvailability(store, rawName, rawSlug, excludeTeamId, {
      allowReserved,
    });
    res.json(result);
  });

  app.post(
    '/api/teams',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const username = req.authUser.username;
      const fullName = req.authUser.fullName;
      const body = (req.body || {}) as Record<string, unknown>;
      const name = typeof body['name'] === 'string' ? body['name'].trim().replace(/\s+/g, ' ').slice(0, 60) : '';
      if (name.length < 2) {
        res.status(400).json({ error: 'Team name must be at least 2 characters.' });
        return;
      }
      const requestedSlug =
        typeof body['slug'] === 'string' && body['slug'].trim()
          ? body['slug'].trim()
          : name;
      const bio =
        typeof body['bio'] === 'string' ? body['bio'].trim().slice(0, 280) : '';
      const isOfficialOwner = isPrimaryOwnerUser(req.authUser);

      const result = await withStoreLock((store) => {
        const now = Date.now();
        const cfg = normalizePlatformConfig(store.platformConfig);
        const actor = store.users.find((u) => u.id === userId) || req.authUser;
        const actorPlan = actor
          ? getEffectiveUserPlan(actor, now, cfg.globalProTrialExpiresAtMs, cfg.globalBusinessTrialExpiresAtMs)
          : 'free';
        const requestedPublic = body['isPublic'] !== false;
        if (!requestedPublic && !isPaidPlan(actorPlan) && !isOwnerAccount(actor)) {
          return {
            errorStatus: 403,
            error: 'Private teams require a Pro or Business plan. Free accounts can only create public teams.',
          } as const;
        }
        const availability = checkTeamAvailability(store, name, requestedSlug, undefined, {
          allowReserved: isPrimaryOwnerUser(actor),
        });
        if (!availability.available) {
          return {
            errorStatus: availability.nameAvailable && availability.slugAvailable ? 400 : 409,
            error: availability.error || 'Team name or handle is unavailable.',
          } as const;
        }
        const ownerRecord = store.users.find((u) => u.id === userId);
        const prepaidExtra =
          !isOfficialOwner &&
          ownerRecord &&
          typeof ownerRecord.prepaidBusinessExtraSeats === 'number' &&
          Number.isInteger(ownerRecord.prepaidBusinessExtraSeats) &&
          ownerRecord.prepaidBusinessExtraSeats > 0
            ? ownerRecord.prepaidBusinessExtraSeats
            : 0;
        const created: StoredTeam = {
          id: `team_${crypto.randomBytes(8).toString('hex')}`,
          name,
          slug: availability.normalizedSlug,
          bio,
          isPublic: requestedPublic,
          showMembersPublicly: body['showMembersPublicly'] !== false,
          allowJoinRequests:
            !isOfficialOwner &&
            requestedPublic &&
            body['allowJoinRequests'] !== false,
          joinRequests: [],
          ownerId: userId,
          ...(prepaidExtra > 0 ? { extraSeats: prepaidExtra } : {}),
          members: [
            {
              userId,
              username,
              fullName,
              role: 'owner',
            },
          ],
          brandKit: normalizeBrandKit({ brandName: name }, ''),
          createdAtMs: Date.now(),
        };
        if (prepaidExtra > 0 && ownerRecord) {
          ownerRecord.prepaidBusinessExtraSeats = 0;
        }
        store.teams.push(created);
        return { team: serializeTeamForWorkspace(store, created) } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.status(201).json(result);
    }
  );

  app.patch(
    '/api/teams/:id',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const teamId = String(req.params['id'] || '');
      const body = (req.body || {}) as Record<string, unknown>;

      const result = await withStoreLock((store) => {
        const team = store.teams.find((t) => t.id === teamId);
        if (!team) {
          return { errorStatus: 404, error: 'Team not found.' } as const;
        }
        const actorUser = store.users.find((u) => u.id === userId) || req.authUser;
        if (!canActAsTeamOwner(actorUser, team)) {
          return { errorStatus: 403, error: 'Only team owners can update team profile settings.' } as const;
        }
        const teamOwner = store.users.find((u) => u.id === team.ownerId);
        const allowReserved =
          isPrimaryOwnerUser(actorUser) || isOfficialTeamAccount(team, teamOwner);

        if (Object.hasOwn(body, 'name')) {
          const nextName =
            typeof body['name'] === 'string' ? body['name'].trim().replace(/\s+/g, ' ').slice(0, 60) : '';
          const check = checkTeamAvailability(store, nextName, '', team.id, {
            allowReserved,
            skipSlugReservedCheck: true,
          });
          if (!check.nameValid || !check.nameAvailable) {
            return {
              errorStatus: check.nameAvailable ? 400 : 409,
              error: check.error || 'Team name is unavailable.',
            } as const;
          }
          team.name = nextName;
        }

        if (Object.hasOwn(body, 'slug')) {
          const rawSlug =
            typeof body['slug'] === 'string' ? body['slug'].trim().replace(/^@/, '') : '';
          if (rawSlug.length < 2) {
            return { errorStatus: 400, error: 'Team handle must be at least 2 characters.' } as const;
          }
          const check = checkTeamAvailability(store, '', rawSlug, team.id, {
            allowReserved,
          });
          if (!check.slugValid || !check.slugAvailable) {
            return {
              errorStatus: check.slugAvailable ? 400 : 409,
              error: check.error || `The team handle "/team/${check.normalizedSlug}" is unavailable.`,
            } as const;
          }
          team.slug = check.normalizedSlug;
        } else if (!team.slug) {
          team.slug = ensureUniqueTeamSlug(store, team.name, team.id);
        }

        if (typeof body['allowJoinRequests'] === 'boolean') {
          team.allowJoinRequests = body['allowJoinRequests'];
        }

        if (Object.hasOwn(body, 'bio')) {
          team.bio = typeof body['bio'] === 'string' ? body['bio'].trim().slice(0, 280) : '';
        }

        if (Object.hasOwn(body, 'avatarUrl')) {
          const nextAvatar =
            typeof body['avatarUrl'] === 'string' ? body['avatarUrl'].trim().slice(0, 2048) : '';
          if (nextAvatar && !isSafeImageUrl(nextAvatar)) {
            return {
              errorStatus: 400,
              error: 'Team logo must use a secure HTTPS or LogToCard asset URL.',
            } as const;
          }
          team.avatarUrl = nextAvatar;
        }

        if (Object.hasOwn(body, 'coverPhotoUrl')) {
          const nextCover =
            typeof body['coverPhotoUrl'] === 'string'
              ? body['coverPhotoUrl'].trim().slice(0, 2048)
              : '';
          if (nextCover && !isSafeImageUrl(nextCover)) {
            return {
              errorStatus: 400,
              error: 'Cover image must use a secure HTTPS or LogToCard asset URL.',
            } as const;
          }
          team.coverPhotoUrl = nextCover;
        }

        if (Object.hasOwn(body, 'coverPhotoPosition')) {
          const rawPos = body['coverPhotoPosition'];
          if (rawPos !== 'top' && rawPos !== 'center' && rawPos !== 'bottom') {
            return {
              errorStatus: 400,
              error: 'Cover focus position must be top, center, or bottom.',
            } as const;
          }
          team.coverPhotoPosition = rawPos;
        }

        if (Object.hasOwn(body, 'socialLinks')) {
          const input =
            typeof body['socialLinks'] === 'object' &&
            body['socialLinks'] !== null &&
            !Array.isArray(body['socialLinks'])
              ? (body['socialLinks'] as Record<string, unknown>)
              : null;
          if (!input) {
            return { errorStatus: 400, error: 'Invalid social links.' } as const;
          }
          const website = Object.hasOwn(input, 'website')
            ? normalizePublicProfileLink(input['website'])
            : team.socialLinks?.website || '';
          const x = Object.hasOwn(input, 'x')
            ? normalizePublicProfileLink(input['x'])
            : team.socialLinks?.x || '';
          const linkedin = Object.hasOwn(input, 'linkedin')
            ? normalizePublicProfileLink(input['linkedin'])
            : team.socialLinks?.linkedin || '';
          if (website === null || x === null || linkedin === null) {
            return {
              errorStatus: 400,
              error: 'Social links must use valid http:// or https:// URLs.',
            } as const;
          }
          team.socialLinks = { website, x, linkedin };
        }

        if (typeof body['isPublic'] === 'boolean') {
          if (body['isPublic'] === false && team.isPublic !== false) {
            const now = Date.now();
            const cfg = normalizePlatformConfig(store.platformConfig);
            const actorPlan = actorUser
              ? getEffectiveUserPlan(actorUser, now, cfg.globalProTrialExpiresAtMs)
              : 'free';
            if (!isPaidPlan(actorPlan) && !isOwnerAccount(actorUser)) {
              return {
                errorStatus: 403,
                error:
                  'Private teams require a Pro or Business plan. Upgrade to make a team private.',
              } as const;
            }
          }
          team.isPublic = body['isPublic'];
          if (!team.isPublic) {
            team.allowJoinRequests = false;
          }
        }
        if (typeof body['showMembersPublicly'] === 'boolean') {
          team.showMembersPublicly = body['showMembersPublicly'];
        }
        if (isOfficialTeamAccount(team, store.users.find((u) => u.id === team.ownerId))) {
          team.allowJoinRequests = false;
        }

        return {
          team: serializeTeamForWorkspace(
            store,
            team,
            Date.now(),
            store.users.find((u) => u.id === userId) || req.authUser
          ),
        } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json(result);
    }
  );

  app.delete(
    '/api/teams/:id',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const teamId = String(req.params['id'] || '');
      const body = (req.body || {}) as Record<string, unknown>;
      const rawAction =
        typeof body['cardAction'] === 'string'
          ? body['cardAction']
          : typeof req.query['cardAction'] === 'string'
            ? String(req.query['cardAction'])
            : 'move';
      if (rawAction !== 'move' && rawAction !== 'delete') {
        res.status(400).json({ error: 'cardAction must be "move" or "delete".' });
        return;
      }
      const cardAction: 'move' | 'delete' = rawAction;

      const result = await withStoreLock((store) => {
        const idx = store.teams.findIndex((t) => t.id === teamId);
        if (idx === -1) {
          return { errorStatus: 404, error: 'Team not found.' } as const;
        }
        const team = store.teams[idx];
        if (team.ownerId !== userId) {
          return { errorStatus: 403, error: 'Only the team owner can delete this team.' } as const;
        }
        if (isOfficialTeamAccount(team, store.users.find((u) => u.id === team.ownerId))) {
          return {
            errorStatus: 403,
            error: 'The official LogToCard team is managed by the platform owner and cannot be deleted.',
          } as const;
        }

        const teamCards = store.cards.filter((c) => c.teamId === team.id);
        const teamFolders = store.folders.filter((f) => f.teamId === team.id);
        const deletedImageKeys: string[] = [];

        if (cardAction === 'delete') {
          for (const card of teamCards) {
            if (card.imageKey) deletedImageKeys.push(card.imageKey);
          }
          store.cards = store.cards.filter((c) => c.teamId !== team.id);
          store.folders = store.folders.filter((f) => f.teamId !== team.id);
        } else {
          for (const card of teamCards) {
            delete card.teamId;
            card.ownerId = team.ownerId;
          }
          for (const folder of teamFolders) {
            delete folder.teamId;
            folder.ownerId = team.ownerId;
          }
        }

        store.teams.splice(idx, 1);

        const actorName = req.authUser?.fullName || req.authUser?.username || 'The owner';
        for (const member of team.members) {
          if (member.userId === userId) continue;
          createNotification(store, {
            userId: member.userId,
            type: 'team_membership',
            title: `${team.name} was deleted`,
            message: `${actorName} deleted the ${team.name} team workspace.`,
            referenceId: team.id,
          });
        }

        return {
          deleted: true,
          teamId: team.id,
          cardAction,
          affectedCards: teamCards.length,
          affectedFolders: teamFolders.length,
          deletedImageKeys,
        } as const;
      });

      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }

      if (result.deletedImageKeys.length > 0 && !options?.disableR2) {
        for (const key of result.deletedImageKeys) {
          try {
            await deleteCardAssetObject(key);
          } catch {
            // Best-effort cleanup after team deletion.
          }
        }
      }

      res.json({
        deleted: result.deleted,
        teamId: result.teamId,
        cardAction: result.cardAction,
        affectedCards: result.affectedCards,
        affectedFolders: result.affectedFolders,
      });
    }
  );

  app.post(
    '/api/teams/:id/members',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const teamId = String(req.params['id'] || '');
      const body = (req.body || {}) as Record<string, unknown>;
      const identifier =
        typeof body['identifier'] === 'string'
          ? body['identifier'].trim().toLowerCase().replace(/^@/, '')
          : '';
      const role: 'editor' | 'viewer' = body['role'] === 'viewer' ? 'viewer' : 'editor';
      if (!identifier) {
        res.status(400).json({ error: 'Enter a member @username or email.' });
        return;
      }

      const result = await withStoreLock((store) => {
        const idx = store.teams.findIndex((t) => t.id === teamId);
        if (idx === -1) {
          return { errorStatus: 404, error: 'Team not found.' } as const;
        }
        const team = store.teams[idx];
        const actorUser = store.users.find((u) => u.id === userId) || req.authUser;
        if (!canActAsTeamOwner(actorUser, team)) {
          return { errorStatus: 403, error: 'Only team owners can invite members.' } as const;
        }

        const now = Date.now();
        const seatPolicy = resolveTeamSeatPolicy(store, team, now);
        if (team.members.length >= seatPolicy.memberLimit) {
          if (seatPolicy.isOfficial) {
            return {
              errorStatus: 403,
              error: `This official team has reached its admin seat limit (${seatPolicy.memberLimit} seats). Increase its seat limit in Admin Console.`,
            } as const;
          }
          if (seatPolicy.ownerPlan === 'business') {
            return {
              errorStatus: 403,
              error: `Team seat limit reached (${seatPolicy.memberLimit} seats: ${seatPolicy.baseMemberLimit} included + ${seatPolicy.extraSeats} extra). Purchase additional seats to expand your team.`,
            } as const;
          }
          return {
            errorStatus: 403,
            error: `Your current plan supports up to ${seatPolicy.memberLimit} team seat${seatPolicy.memberLimit === 1 ? '' : 's'}. Upgrade to Business (5 base seats + paid seat expansion) to invite more members.`,
          } as const;
        }

        const invited = store.users.find(
          (u) => u.username === identifier || u.email === identifier
        );
        if (!invited) {
          return { errorStatus: 404, error: `No account found for "${identifier}".` } as const;
        }
        if (team.members.some((m) => m.userId === invited.id)) {
          return {
            errorStatus: 409,
            error: `@${invited.username} is already on this team.`,
          } as const;
        }

        team.members.push({
          userId: invited.id,
          username: invited.username,
          fullName: invited.fullName,
          role,
        });
        createNotification(store, {
          userId: invited.id,
          type: 'team_membership',
          title: `Added to ${team.name}`,
          message: `${req.authUser?.fullName || req.authUser?.username} added you to ${team.name} as a ${role}.`,
          referenceId: team.id,
        });
        return { team: serializeTeamForWorkspace(store, team, Date.now(), actorUser) } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json({ team: result.team });
    }
  );

  app.delete(
    '/api/teams/:id/members/:memberId',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const teamId = String(req.params['id'] || '');
      const memberId = String(req.params['memberId'] || '');
      const result = await withStoreLock((store) => {
        const idx = store.teams.findIndex((t) => t.id === teamId);
        if (idx === -1) {
          return { errorStatus: 404, error: 'Team not found.' } as const;
        }
        const team = store.teams[idx];
        const actorUser = store.users.find((u) => u.id === userId) || req.authUser;
        if (!canActAsTeamOwner(actorUser, team) && memberId !== userId) {
          return { errorStatus: 403, error: 'Forbidden' } as const;
        }
        if (memberId === team.ownerId) {
          return {
            errorStatus: 400,
            error: 'The workspace owner cannot be removed.',
          } as const;
        }
        const removedMember = team.members.find((member) => member.userId === memberId);
        if (!removedMember) {
          return { errorStatus: 404, error: 'Team member not found.' } as const;
        }
        team.members = team.members.filter((m) => m.userId !== memberId);
        const actorName = req.authUser?.fullName || req.authUser?.username || 'A team owner';
        createNotification(store, {
          userId: removedMember.userId,
          type: 'team_membership',
          title: `Removed from ${team.name}`,
          message:
            removedMember.userId === userId
              ? `You left ${team.name}.`
              : `${actorName} removed you from ${team.name}.`,
          referenceId: team.id,
        });
        return { team: serializeTeamForWorkspace(store, team, Date.now(), actorUser) } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json({ team: result.team });
    }
  );

  app.patch(
    '/api/teams/:id/brand-kit',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const teamId = String(req.params['id'] || '');
      const body = (req.body || {}) as Record<string, unknown>;
      const result = await withStoreLock((store) => {
        const idx = store.teams.findIndex((t) => t.id === teamId);
        if (idx === -1) {
          return { errorStatus: 404, error: 'Team not found.' } as const;
        }
        const team = store.teams[idx];
        const actorUser = store.users.find((u) => u.id === userId) || req.authUser;
        if (!canEditTeamWorkspace(actorUser, team)) {
          return { errorStatus: 403, error: 'Forbidden' } as const;
        }
        team.brandKit = normalizeBrandKit(body['brandKit'] || body, '');
        for (const member of team.members) {
          if (member.userId === userId) continue;
          createNotification(store, {
            userId: member.userId,
            type: 'team_updated',
            title: `${team.name} Brand Kit updated`,
            message: `${req.authUser?.fullName || req.authUser?.username} updated the shared Brand Kit.`,
            referenceId: team.id,
          });
        }
        return { team: serializeTeamForWorkspace(store, team, Date.now(), actorUser) } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json({ team: result.team });
    }
  );

  app.post(
    '/api/teams/:id/brand-kit/presets',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const teamId = String(req.params['id'] || '');
      const body = (req.body || {}) as Record<string, unknown>;
      const presetName =
        typeof body['name'] === 'string' ? body['name'].trim().slice(0, 40) : '';
      if (!presetName) {
        res.status(400).json({ error: 'Enter a name for this preset.' });
        return;
      }
      const result = await withStoreLock((store) => {
        const idx = store.teams.findIndex((t) => t.id === teamId);
        if (idx === -1) {
          return { errorStatus: 404, error: 'Team not found.' } as const;
        }
        const team = store.teams[idx];
        const actorUser = store.users.find((u) => u.id === userId) || req.authUser;
        if (!canEditTeamWorkspace(actorUser, team)) {
          return { errorStatus: 403, error: 'Forbidden' } as const;
        }
        const normalizedKit = normalizeBrandKit(body['kit'] || team.brandKit, '');
        const existing = Array.isArray(team.brandKitPresets) ? [...team.brandKitPresets] : [];
        const matchIdx = existing.findIndex(
          (p) => p.name.toLowerCase() === presetName.toLowerCase()
        );
        const now = Date.now();
        if (matchIdx >= 0) {
          existing[matchIdx] = {
            ...existing[matchIdx],
            name: presetName,
            kit: normalizedKit,
          };
        } else {
          if (existing.length >= 12) {
            return {
              errorStatus: 400,
              error: 'Teams can save up to 12 Brand Kit presets. Delete one first.',
            } as const;
          }
          existing.push({
            id: `bkp_${crypto.randomBytes(6).toString('hex')}`,
            name: presetName,
            kit: normalizedKit,
            createdAtMs: now,
          });
        }
        team.brandKitPresets = existing;
        return { team: serializeTeamForWorkspace(store, team, now, actorUser) } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.status(201).json({ team: result.team });
    }
  );

  app.delete(
    '/api/teams/:id/brand-kit/presets/:presetId',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const teamId = String(req.params['id'] || '');
      const presetId = String(req.params['presetId'] || '');
      const result = await withStoreLock((store) => {
        const idx = store.teams.findIndex((t) => t.id === teamId);
        if (idx === -1) {
          return { errorStatus: 404, error: 'Team not found.' } as const;
        }
        const team = store.teams[idx];
        const actorUser = store.users.find((u) => u.id === userId) || req.authUser;
        if (!canEditTeamWorkspace(actorUser, team)) {
          return { errorStatus: 403, error: 'Forbidden' } as const;
        }
        const existing = Array.isArray(team.brandKitPresets) ? team.brandKitPresets : [];
        team.brandKitPresets = existing.filter((p) => p.id !== presetId);
        return { team: serializeTeamForWorkspace(store, team, Date.now(), actorUser) } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json({ team: result.team });
    }
  );

  app.patch(
    '/api/teams/:id/members/:memberId',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const teamId = String(req.params['id'] || '');
      const memberId = String(req.params['memberId'] || '');
      const body = (req.body || {}) as Record<string, unknown>;
      const role = body['role'] === 'viewer' ? 'viewer' : body['role'] === 'editor' ? 'editor' : null;
      if (!role) {
        res.status(400).json({ error: 'Role must be "editor" or "viewer".' });
        return;
      }

      const result = await withStoreLock((store) => {
        const team = store.teams.find((t) => t.id === teamId);
        if (!team) {
          return { errorStatus: 404, error: 'Team not found.' } as const;
        }
        const actorUser = store.users.find((u) => u.id === userId) || req.authUser;
        if (!canActAsTeamOwner(actorUser, team)) {
          return { errorStatus: 403, error: 'Only the team owner can change member roles.' } as const;
        }
        if (memberId === team.ownerId) {
          return { errorStatus: 400, error: 'The workspace owner role cannot be changed.' } as const;
        }
        const member = team.members.find((m) => m.userId === memberId);
        if (!member) {
          return { errorStatus: 404, error: 'Team member not found.' } as const;
        }
        member.role = role;
        createNotification(store, {
          userId: member.userId,
          type: 'team_membership',
          title: `Role updated in ${team.name}`,
          message: `Your role in ${team.name} was changed to ${role}.`,
          referenceId: team.id,
        });
        return { team: serializeTeamForWorkspace(store, team, Date.now(), actorUser) } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json({ team: result.team });
    }
  );

  // --- Public Team Profiles API ---
  app.get('/api/public-teams', async (req: Request, res: Response) => {
    let store = await readStoreAsync();
    const hasOfficialAccount = store.users.some(
      (u) =>
        u.id === OFFICIAL_CHANGELOG_USER_ID ||
        u.username.toLowerCase() === OFFICIAL_CHANGELOG_USERNAME
    );
    if (!hasOfficialAccount && syncChangelogCardsIntoStore(store)) {
      store = await withStoreLock((locked) => {
        syncChangelogCardsIntoStore(locked);
        return locked;
      });
    }

    let viewerUserId: string | null = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const payload = verifyToken(authHeader.slice(7).trim());
      if (payload?.uid) viewerUserId = payload.uid;
    }

    const rawQuery = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
    const searchQuery = rawQuery.replace(/^@/, '').toLowerCase();
    const rawFilter = typeof req.query['filter'] === 'string' ? req.query['filter'].trim().toLowerCase() : 'all';
    const filter =
      rawFilter === 'official' || rawFilter === 'verified' || rawFilter === 'open'
        ? rawFilter
        : 'all';

    const now = Date.now();
    const cfg = normalizePlatformConfig(store.platformConfig);
    const officialFunctionText: Record<string, string> = {
      platform: 'platform hq official',
      changelogs: 'changelogs releases',
      background_designer: 'background designer studio',
      brand: 'official brand',
    };

    const items = store.teams
      .filter((team) => team.isPublic !== false)
      .map((team) => {
        const owner = store.users.find((u) => u.id === team.ownerId);
        const slug = getTeamSlugBase(team);
        const isTeamVerified = isTeamVerifiedAccount(
          team,
          owner,
          now,
          cfg.globalProTrialExpiresAtMs
        );
        const isTeamOfficial = isOfficialTeamAccount(team, owner);
        const officialFunction = isTeamOfficial
          ? normalizeOfficialTeamFunction(team.officialFunction)
          : undefined;
        const publicCount = store.cards.filter(
          (c) => c.teamId === team.id && c.visibility === 'public' && !c.archived
        ).length;
        const allowJoinRequests = !isTeamOfficial && team.allowJoinRequests !== false;
        const viewerIsMember = viewerUserId
          ? team.members.some((m) => m.userId === viewerUserId)
          : false;
        const viewerRequestPending =
          Boolean(viewerUserId) &&
          !viewerIsMember &&
          (team.joinRequests || []).some(
            (r) => r.userId === viewerUserId && r.status === 'pending'
          );

        return {
          id: team.id,
          name: team.name,
          slug,
          bio: team.bio || '',
          avatarUrl: team.avatarUrl || '',
          coverPhotoUrl: team.coverPhotoUrl || '',
          coverPhotoPosition: (
            team.coverPhotoPosition === 'top' || team.coverPhotoPosition === 'bottom'
              ? team.coverPhotoPosition
              : 'center'
          ) as 'top' | 'center' | 'bottom',
          isVerified: isTeamVerified,
          isOfficial: isTeamOfficial,
          officialBadge: getTeamOfficialBadge(team),
          officialFunction,
          ownedByLogtocard: team.ownerId === OFFICIAL_CHANGELOG_USER_ID,
          verifiedSinceLabel: isTeamVerified ? team.verifiedSinceLabel || undefined : undefined,
          ownerUsername: owner?.username || '',
          memberCount: team.members.length,
          publicCount,
          allowJoinRequests,
          createdAtMs: team.createdAtMs,
          ...(viewerUserId
            ? {
                viewerIsMember,
                viewerRequestStatus: viewerRequestPending ? ('pending' as const) : null,
              }
            : {}),
        };
      })
      .filter((item) => {
        if (filter === 'official' && !item.isOfficial) return false;
        if (filter === 'verified' && !item.isVerified && !item.isOfficial) return false;
        if (filter === 'open' && !item.allowJoinRequests) return false;
        if (!searchQuery) return true;
        const fnKeywords = item.officialFunction
          ? officialFunctionText[item.officialFunction] || ''
          : '';
        return (
          item.name.toLowerCase().includes(searchQuery) ||
          item.slug.toLowerCase().includes(searchQuery) ||
          item.bio.toLowerCase().includes(searchQuery) ||
          item.ownerUsername.toLowerCase().includes(searchQuery) ||
          fnKeywords.includes(searchQuery)
        );
      })
      .sort((a, b) => {
        if (a.isOfficial !== b.isOfficial) return a.isOfficial ? -1 : 1;
        if (a.ownedByLogtocard !== b.ownedByLogtocard) return a.ownedByLogtocard ? -1 : 1;
        if (a.isVerified !== b.isVerified) return a.isVerified ? -1 : 1;
        if (b.publicCount !== a.publicCount) return b.publicCount - a.publicCount;
        if (b.memberCount !== a.memberCount) return b.memberCount - a.memberCount;
        return b.createdAtMs - a.createdAtMs;
      });

    res.json({
      teams: items.slice(0, 60),
      total: items.length,
    });
  });

  app.get('/api/public-teams/:slug', async (req: Request, res: Response) => {
    const clean = slugifyTeamName(String(req.params['slug'] || ''));
    if (!clean) {
      res.status(400).json({ error: 'Team handle required.' });
      return;
    }
    let store = await readStoreAsync();
    const matchedInitial = store.teams.find(
      (t) => getTeamSlugBase(t) === clean || t.id === req.params['slug']
    );
    if (
      matchedInitial &&
      (matchedInitial.officialFunction === 'changelogs' ||
        matchedInitial.ownerId === OFFICIAL_CHANGELOG_USER_ID) &&
      syncChangelogCardsIntoStore(store)
    ) {
      store = await withStoreLock((locked) => {
        syncChangelogCardsIntoStore(locked);
        return locked;
      });
    }
    const now = Date.now();
    const team = store.teams.find(
      (t) => getTeamSlugBase(t) === clean || t.id === req.params['slug']
    );
    if (!team || team.isPublic === false) {
      res.status(404).json({ error: 'Team profile not found.' });
      return;
    }
    const cfg = normalizePlatformConfig(store.platformConfig);
    const owner = store.users.find((u) => u.id === team.ownerId);
    const ownerPlan = owner
      ? getEffectiveUserPlan(owner, now, cfg.globalProTrialExpiresAtMs)
      : 'free';
    const isTeamVerified = isTeamVerifiedAccount(team, owner, now, cfg.globalProTrialExpiresAtMs);
    const isTeamOfficial = isOfficialTeamAccount(team, owner);
    const officialFunction = isTeamOfficial
      ? normalizeOfficialTeamFunction(team.officialFunction)
      : undefined;
    const publicCards = store.cards
      .filter((c) => c.teamId === team.id && c.visibility === 'public' && !c.archived)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .map((c) => {
        const cardOwner = store.users.find((u) => u.id === c.ownerId);
        return {
          ...c,
          ownerUsername: cardOwner?.username || c.ownerUsername || owner?.username || '',
          ownerIsPro: cardOwner
            ? isPaidPlan(getEffectiveUserPlan(cardOwner, now, cfg.globalProTrialExpiresAtMs))
            : false,
          ownerIsVerified: isVerifiedUserAccount(cardOwner),
          ownerIsOfficial: cardOwner?.username === OFFICIAL_CHANGELOG_USERNAME,
          ownerPreferredBadge: cardOwner?.preferredCardBadge,
          ownerAffiliation: resolveUserAffiliation(store, cardOwner, now),
          ownerAffiliations: resolveUserAffiliations(store, cardOwner, now),
        };
      });

    const members =
      team.showMembersPublicly === false
        ? []
        : team.members.map((m) => {
            const u = store.users.find((usr) => usr.id === m.userId);
            return {
              username: u?.username || m.username,
              fullName: u?.fullName || m.fullName,
              profilePhotoUrl: u?.profilePhotoUrl || '',
              role: m.role,
              isVerified: isVerifiedUserAccount(u),
              isPro: u
                ? isPaidPlan(getEffectiveUserPlan(u, now, cfg.globalProTrialExpiresAtMs))
                : false,
            };
          });

    const totalLikes = publicCards.reduce((acc, c) => acc + (c.likedBy?.length || 0), 0);
    const totalViews = publicCards.reduce((acc, c) => acc + (c.viewCount || 0), 0);

    res.json({
      team: {
        id: team.id,
        name: team.name,
        slug: getTeamSlugBase(team),
        bio: team.bio || '',
        avatarUrl: team.avatarUrl || '',
        coverPhotoUrl: team.coverPhotoUrl || '',
        coverPhotoPosition:
          team.coverPhotoPosition === 'top' || team.coverPhotoPosition === 'bottom'
            ? team.coverPhotoPosition
            : 'center',
        socialLinks: team.socialLinks || {},
        isVerified: isTeamVerified,
        isOfficial: isTeamOfficial,
        officialBadge: getTeamOfficialBadge(team),
        officialFunction,
        ownedByLogtocard: team.ownerId === OFFICIAL_CHANGELOG_USER_ID,
        verifiedAtMs: isTeamVerified ? team.verifiedAtMs : undefined,
        verifiedSinceLabel: isTeamVerified ? team.verifiedSinceLabel || undefined : undefined,
        foundedLabel: team.foundedLabel || undefined,
        ownerPlan,
        ownerUsername: owner?.username || '',
        memberCount: team.members.length,
        showMembersPublicly: team.showMembersPublicly !== false,
        allowJoinRequests: !isTeamOfficial && team.allowJoinRequests !== false,
        publicCount: publicCards.length,
        totalLikes,
        totalViews,
        createdAtMs: team.createdAtMs,
        brandAccentColor: team.brandKit?.accentColor || '',
      },
      members,
      cards: publicCards,
    });
  });

  app.get('/api/official-identity', async (_req: Request, res: Response) => {
    let store = await readStoreAsync();
    const hasOfficialAccount = store.users.some(
      (u) =>
        u.id === OFFICIAL_CHANGELOG_USER_ID ||
        u.username.toLowerCase() === OFFICIAL_CHANGELOG_USERNAME
    );
    if (!hasOfficialAccount && syncChangelogCardsIntoStore(store)) {
      store = await withStoreLock((locked) => {
        syncChangelogCardsIntoStore(locked);
        return locked;
      });
    }

    // The official account is always the @logtocard system account, never the
    // personal account that happens to own an official team.
    const officialAccount =
      store.users.find((u) => u.id === OFFICIAL_CHANGELOG_USER_ID) ||
      store.users.find((u) => u.username.toLowerCase() === OFFICIAL_CHANGELOG_USERNAME) ||
      null;
    const findOwner = (team: StoredTeam) => store.users.find((u) => u.id === team.ownerId);
    const isOfficial = (team: StoredTeam) => isOfficialTeamAccount(team, findOwner(team));
    const isLogToCardTeam = (team: StoredTeam) => {
      const slug = getTeamSlugBase(team);
      return (
        slug === 'logtocard' ||
        slug.startsWith('logtocard-') ||
        slug === 'log-to-card' ||
        slug.startsWith('log-to-card-')
      );
    };
    const publicOfficialTeams = store.teams
      .filter((team) => isOfficial(team) && team.isPublic !== false)
      .sort((a, b) => {
        const rank = (t: StoredTeam) => {
          if (t.ownerId === OFFICIAL_CHANGELOG_USER_ID && (t.officialFunction === 'platform' || !t.officialFunction)) return 0;
          if (t.ownerId === OFFICIAL_CHANGELOG_USER_ID) return 1;
          if (isLogToCardTeam(t)) return 2;
          return 3;
        };
        const diff = rank(a) - rank(b);
        return diff !== 0 ? diff : a.createdAtMs - b.createdAtMs;
      });
    const officialTeam =
      publicOfficialTeams[0] ||
      store.teams.find(
        (team) => isOfficial(team) && team.ownerId === OFFICIAL_CHANGELOG_USER_ID
      ) ||
      store.teams.find((team) => isOfficial(team) && isLogToCardTeam(team)) ||
      store.teams.find((team) => isAutoOfficialTeam(team, findOwner(team))) ||
      store.teams.find(isOfficial);

    res.json({
      account: officialAccount
        ? { username: officialAccount.username, fullName: officialAccount.fullName || '' }
        : null,
      team:
        officialTeam && officialTeam.isPublic !== false
          ? {
              name: officialTeam.name,
              slug: getTeamSlugBase(officialTeam),
              badge: getTeamOfficialBadge(officialTeam),
              officialFunction: normalizeOfficialTeamFunction(officialTeam.officialFunction),
            }
          : null,
      teams: publicOfficialTeams.map((team) => ({
        name: team.name,
        slug: getTeamSlugBase(team),
        badge: getTeamOfficialBadge(team),
        officialFunction: normalizeOfficialTeamFunction(team.officialFunction),
        ownerUsername: findOwner(team)?.username || '',
      })),
    });
  });

  app.get(
    '/api/public-teams/:slug/join-status',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const clean = slugifyTeamName(String(req.params['slug'] || ''));
      const store = await readStoreAsync();
      const team = store.teams.find(
        (t) => getTeamSlugBase(t) === clean || t.id === req.params['slug']
      );
      if (!team || team.isPublic === false) {
        res.status(404).json({ error: 'Team profile not found.' });
        return;
      }
      const member = team.members.find((m) => m.userId === req.authUser?.id);
      const pending = (team.joinRequests || []).find(
        (r) => r.userId === req.authUser?.id && r.status === 'pending'
      );
      const teamOwner = store.users.find((u) => u.id === team.ownerId);
      res.json({
        isMember: Boolean(member),
        role: member?.role || null,
        requestStatus: member ? 'approved' : pending ? 'pending' : null,
        allowJoinRequests: !isOfficialTeamAccount(team, teamOwner) && team.allowJoinRequests !== false,
      });
    }
  );

  app.post(
    '/api/public-teams/:slug/join-requests',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const user = req.authUser;
      const clean = slugifyTeamName(String(req.params['slug'] || ''));
      const body = (req.body || {}) as Record<string, unknown>;
      const message =
        typeof body['message'] === 'string' ? body['message'].trim().slice(0, 200) : '';

      const result = await withStoreLock((store) => {
        const team = store.teams.find(
          (t) => getTeamSlugBase(t) === clean || t.id === req.params['slug']
        );
        if (!team || team.isPublic === false) {
          return { errorStatus: 404, error: 'Team profile not found.' } as const;
        }
        if (isOfficialTeamAccount(team, store.users.find((u) => u.id === team.ownerId))) {
          return {
            errorStatus: 403,
            error: 'The official LogToCard team is managed by its owners and does not accept join requests.',
          } as const;
        }
        if (team.allowJoinRequests === false) {
          return { errorStatus: 403, error: 'This team is not accepting join requests.' } as const;
        }
        if (team.members.some((m) => m.userId === user.id)) {
          return { errorStatus: 409, error: 'You are already a member of this team.' } as const;
        }
        if (!team.joinRequests) team.joinRequests = [];
        if (team.joinRequests.some((r) => r.userId === user.id && r.status === 'pending')) {
          return { errorStatus: 409, error: 'You already have a pending join request.' } as const;
        }
        const requestRecord = {
          id: `tjr_${crypto.randomBytes(8).toString('hex')}`,
          userId: user.id,
          username: user.username,
          fullName: user.fullName,
          profilePhotoUrl: user.profilePhotoUrl || '',
          message: message || undefined,
          status: 'pending' as const,
          createdAtMs: Date.now(),
        };
        team.joinRequests.unshift(requestRecord);
        createNotification(store, {
          userId: team.ownerId,
          type: 'team_membership',
          title: `Join request for ${team.name}`,
          message: `@${user.username} requested to join ${team.name}.`,
          referenceId: team.id,
        });
        return { request: requestRecord } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.status(201).json(result);
    }
  );

  app.get(
    '/api/teams/:id/join-requests',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const teamId = String(req.params['id'] || '');
      const store = await readStoreAsync();
      const team = store.teams.find((t) => t.id === teamId);
      if (!team) {
        res.status(404).json({ error: 'Team not found.' });
        return;
      }
      const actor = store.users.find((u) => u.id === req.authUser?.id) || req.authUser;
      if (!canActAsTeamOwner(actor, team)) {
        res.status(403).json({ error: 'Only the team owner can view join requests.' });
        return;
      }
      res.json({ requests: team.joinRequests || [] });
    }
  );

  app.patch(
    '/api/teams/:id/join-requests/:requestId',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const teamId = String(req.params['id'] || '');
      const requestId = String(req.params['requestId'] || '');
      const body = (req.body || {}) as Record<string, unknown>;
      const action = body['action'] === 'approve' ? 'approve' : body['action'] === 'decline' ? 'decline' : null;
      const role: 'editor' | 'viewer' = body['role'] === 'viewer' ? 'viewer' : 'editor';
      if (!action) {
        res.status(400).json({ error: 'Action must be "approve" or "decline".' });
        return;
      }

      const result = await withStoreLock((store) => {
        const team = store.teams.find((t) => t.id === teamId);
        if (!team) {
          return { errorStatus: 404, error: 'Team not found.' } as const;
        }
        const actorUser = store.users.find((u) => u.id === userId) || req.authUser;
        if (!canActAsTeamOwner(actorUser, team)) {
          return { errorStatus: 403, error: 'Only the team owner can review join requests.' } as const;
        }
        const reqItem = (team.joinRequests || []).find((r) => r.id === requestId);
        if (!reqItem || reqItem.status !== 'pending') {
          return { errorStatus: 404, error: 'Pending join request not found.' } as const;
        }
        const now = Date.now();
        if (action === 'approve') {
          const seatPolicy = resolveTeamSeatPolicy(store, team, now);
          if (!team.members.some((m) => m.userId === reqItem.userId)) {
            if (team.members.length >= seatPolicy.memberLimit) {
              if (seatPolicy.isOfficial) {
                return {
                  errorStatus: 403,
                  error: `This official team has reached its admin seat limit (${seatPolicy.memberLimit} seats).`,
                } as const;
              }
              if (seatPolicy.ownerPlan === 'business') {
                return {
                  errorStatus: 403,
                  error: `Team seat limit reached (${seatPolicy.memberLimit} seats). Purchase additional seats to expand your Business team.`,
                } as const;
              }
              return {
                errorStatus: 403,
                error: `Your current plan supports up to ${seatPolicy.memberLimit} team seat${seatPolicy.memberLimit === 1 ? '' : 's'}. Upgrade to Business to approve additional members.`,
              } as const;
            }
            const invited = store.users.find((u) => u.id === reqItem.userId);
            team.members.push({
              userId: reqItem.userId,
              username: invited?.username || reqItem.username,
              fullName: invited?.fullName || reqItem.fullName,
              role,
            });
          }
          reqItem.status = 'approved';
          reqItem.decidedAtMs = now;
          createNotification(store, {
            userId: reqItem.userId,
            type: 'team_membership',
            title: `Approved to join ${team.name}`,
            message: `Your request to join ${team.name} was approved as a ${role}.`,
            referenceId: team.id,
          });
        } else {
          reqItem.status = 'declined';
          reqItem.decidedAtMs = now;
          createNotification(store, {
            userId: reqItem.userId,
            type: 'team_membership',
            title: `Request declined for ${team.name}`,
            message: `Your request to join ${team.name} was declined.`,
            referenceId: team.id,
          });
        }
        return {
          team: serializeTeamForWorkspace(store, team, now),
          request: reqItem,
        } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json(result);
    }
  );

  // --- Public Creator Profiles API ---
  app.get('/api/creators/:username', async (req: Request, res: Response) => {
    const clean = String(req.params['username'] || '')
      .trim()
      .replace(/^@/, '')
      .toLowerCase();
    if (!clean) {
      res.status(400).json({ error: 'Username required.' });
      return;
    }

    let store = await readStoreAsync();
    if (clean === OFFICIAL_CHANGELOG_USERNAME && syncChangelogCardsIntoStore(store)) {
      store = await withStoreLock((locked) => {
        syncChangelogCardsIntoStore(locked);
        return locked;
      });
    }
    const user = store.users.find((u) => u.username === clean);
    if (!user) {
      res.status(404).json({ error: 'Creator not found.' });
      return;
    }

    const now = Date.now();
    const effectiveAccountStatus = getEffectiveAccountStatus(user, now);
    if (effectiveAccountStatus !== 'active') {
      res.json({
        creator: {
          username: user.username,
          fullName: user.fullName,
          isPro: false,
          bio: '',
          profilePhotoUrl: '',
          coverPhotoUrl: '',
          coverPhotoPosition: 'center',
          socialLinks: {},
          joinedAt: user.createdAt,
          publicCount: 0,
          publicScratchCount: 0,
          totalLikes: 0,
          totalViews: 0,
          totalRemixes: 0,
          featuredCardIds: [],
          closeFriendRequestsEnabled: false,
          closeFriendRemixThreshold: DEFAULT_CLOSE_FRIEND_REMIX_THRESHOLD,
          closeFriendRequireRecommendation: false,
          closeFriendsPublic: false,
          closeFriendsCount: 0,
          closeFriends: [],
          affiliation: null,
          affiliations: [],
          accountStatus: effectiveAccountStatus,
        },
        cards: [],
        scratchCards: [],
      });
      return;
    }

    const globalTrialExpiry = normalizePlatformConfig(store.platformConfig).globalProTrialExpiresAtMs;
    const isCreatorPro = isPaidPlan(getEffectiveUserPlan(user, now, globalTrialExpiry));
    const isCreatorVerified = isVerifiedUserAccount(user);
    const creatorAffiliations = resolveUserAffiliations(store, user, now);
    const creatorAffiliation = creatorAffiliations[0] ?? null;
    const privateTeamIds = new Set(
      store.teams.filter((t) => t.isPublic === false).map((t) => t.id)
    );
    const publicCards = store.cards
      .filter(
        (c) =>
          c.ownerId === user.id &&
          c.visibility === 'public' &&
          !c.archived &&
          (!c.teamId || !privateTeamIds.has(c.teamId))
      )
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .map((c) => ({
        ...c,
        customWatermark: user.customWatermark || user.brandKit?.watermarkText || undefined,
        ownerUsername: user.username,
        ownerIsPro: isCreatorPro,
        ownerIsVerified: isCreatorVerified,
        ownerIsOfficial: user.username === OFFICIAL_CHANGELOG_USERNAME,
        ownerPreferredBadge: user.preferredCardBadge,
        ownerAffiliation: creatorAffiliation,
        ownerAffiliations: creatorAffiliations,
      }));

    const publicScratchCards = (store.scratchCards || [])
      .filter(
        (s) =>
          !s.isGuest &&
          s.ownerId === user.id &&
          s.visibility === 'public' &&
          (s.expiresAtMs === null || s.expiresAtMs > now)
      )
      .sort((a, b) => (b.updatedAtMs || b.createdAtMs) - (a.updatedAtMs || a.createdAtMs))
      .map((s) => ({
        ...sanitizeScratchCardForResponse(s),
        ownerUsername: user.username,
        ownerIsPro: isCreatorPro,
        ownerIsVerified: isCreatorVerified,
        ownerIsOfficial: user.username === OFFICIAL_CHANGELOG_USERNAME,
        ownerPreferredBadge: user.preferredCardBadge,
        ownerAffiliation: creatorAffiliation,
        ownerAffiliations: creatorAffiliations,
      }));

    const totalLikes = publicCards.reduce((acc, c) => acc + (c.likedBy?.length || 0), 0);
    const totalViews = publicCards.reduce((acc, c) => acc + (c.viewCount || 0), 0);
    const totalRemixes = publicCards.reduce((acc, c) => acc + (c.remixCount || 0), 0);

    const closeFriendsPublic = user.closeFriendPublicList !== false;
    const allCloseFriends = getAcceptedCloseFriendsForUser(store, user.id);

    res.json({
      creator: {
        username: user.username,
        fullName: user.fullName,
        isPro: isCreatorPro,
        isVerified: isCreatorVerified,
        verifiedAtMs: isCreatorVerified ? user.verifiedAtMs || user.createdAt : undefined,
        verifiedSinceLabel: isCreatorVerified ? user.verifiedSinceLabel || undefined : undefined,
        affiliation: creatorAffiliation,
        affiliations: creatorAffiliations,
        customWatermark: user.customWatermark || undefined,
        bio: user.bio || '',
        profilePhotoUrl: user.profilePhotoUrl || '',
        coverPhotoUrl: user.coverPhotoUrl || '',
        coverPhotoPosition:
          user.coverPhotoPosition === 'top' || user.coverPhotoPosition === 'bottom'
            ? user.coverPhotoPosition
            : 'center',
        socialLinks: user.socialLinks || {},
        joinedAt: user.createdAt,
        publicCount: publicCards.length,
        publicScratchCount: publicScratchCards.length,
        totalLikes,
        totalViews,
        totalRemixes,
        featuredCardIds: (user.featuredCardIds || []).filter((id) =>
          publicCards.some((card) => card.id === id)
        ),
        closeFriendRequestsEnabled: user.closeFriendRequestsEnabled !== false,
        closeFriendRemixThreshold: Math.min(
          MAX_CLOSE_FRIEND_REMIX_THRESHOLD,
          Math.max(
            1,
            Math.floor(user.closeFriendRemixThreshold || DEFAULT_CLOSE_FRIEND_REMIX_THRESHOLD)
          )
        ),
        closeFriendRequireRecommendation: user.closeFriendRequireRecommendation === true,
        closeFriendsPublic,
        closeFriendsCount: allCloseFriends.length,
        closeFriends: closeFriendsPublic ? allCloseFriends : [],
        accountStatus: 'active',
      },
      cards: publicCards,
      scratchCards: publicScratchCards,
    });
  });

  // --- Community Template Marketplace API ---
  app.get('/api/templates', async (_req: Request, res: Response) => {
    const store = await readStoreAsync();
    const templates = [...store.templates].sort((a, b) => b.createdAtMs - a.createdAtMs);
    res.json({ templates });
  });

  app.post(
    '/api/templates',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const name = typeof body['name'] === 'string' ? body['name'].trim().slice(0, 48) : '';
      const category =
        typeof body['category'] === 'string' ? body['category'].trim().slice(0, 28) : 'Community';
      const description =
        typeof body['description'] === 'string'
          ? body['description'].trim().slice(0, 140)
          : '';
      const rawCard = (body['cardState'] || {}) as Record<string, unknown>;
      const quote =
        typeof rawCard['quote'] === 'string' ? rawCard['quote'].trim().slice(0, 260) : '';
      if (name.length < 2 || !quote) {
        res.status(400).json({ error: 'Template name and quote sample are required.' });
        return;
      }

      const theme =
        typeof rawCard['theme'] === 'string' && VALID_THEMES.has(rawCard['theme'])
          ? (rawCard['theme'] as StoredCardTheme)
          : 'midnight-dark';
      const font =
        typeof rawCard['font'] === 'string' && VALID_FONTS.has(rawCard['font'])
          ? (rawCard['font'] as StoredCardFont)
          : 'sans';
      const aspectRatio =
        typeof rawCard['aspectRatio'] === 'string' && VALID_RATIOS.has(rawCard['aspectRatio'])
          ? (rawCard['aspectRatio'] as StoredCardAspectRatio)
          : '1:1';

      const userId = req.authUser.id;
      const username = req.authUser.username;
      const tpl = await withStoreLock((store) => {
        const created: StoredMarketplaceTemplate = {
          id: `tpl_${crypto.randomBytes(8).toString('hex')}`,
          authorId: userId,
          authorUsername: username,
          name,
          category: category || 'Community',
          description,
          cardState: {
            quote,
            author:
              typeof rawCard['author'] === 'string'
                ? rawCard['author'].trim().slice(0, 48)
                : `@${username}`,
            theme,
            font,
            aspectRatio,
            customDimensions:
              aspectRatio === 'custom'
                ? normalizeCustomDimensions(rawCard['customDimensions'])
                : undefined,
            mode: normalizeMode(rawCard['mode']),
            modeMeta: normalizeModeMeta(rawCard['modeMeta']),
            imageMedia: normalizeImageMedia(rawCard['imageMedia']),
            layout: normalizeLayout(rawCard['layout']),
            textLayers: normalizeCardTextLayers(rawCard['textLayers']),
            shapes: normalizeCardShapes(rawCard['shapes']),
          },
          installCount: 0,
          createdAtMs: Date.now(),
        };
        store.templates.unshift(created);
        return created;
      });
      res.status(201).json({ template: tpl });
    }
  );

  app.delete(
    '/api/templates/:id',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const id = String(req.params['id'] || '');
      const result = await withStoreLock((store) => {
        const index = store.templates.findIndex((template) => template.id === id);
        if (index === -1) {
          return { errorStatus: 404, error: 'Template not found.' } as const;
        }
        if (store.templates[index].authorId !== userId) {
          return { errorStatus: 403, error: 'Only the template author can delete it.' } as const;
        }
        store.templates.splice(index, 1);
        return { deleted: true } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json({ deleted: true });
    }
  );

  app.post('/api/templates/:id/install', async (req: Request, res: Response) => {
    const id = String(req.params['id'] || '');
    const result = await withStoreLock((store) => {
      const idx = store.templates.findIndex((t) => t.id === id);
      if (idx === -1) {
        return { errorStatus: 404, error: 'Template not found.' } as const;
      }
      store.templates[idx] = {
        ...store.templates[idx],
        installCount: (store.templates[idx].installCount || 0) + 1,
      };
      return { template: store.templates[idx] } as const;
    });
    if ('error' in result) {
      res.status(result.errorStatus ?? 400).json({ error: result.error });
      return;
    }
    res.json({ template: result.template });
  });

  // --- Collective Feedback System API ---
  app.get('/api/feedback', async (_req: Request, res: Response) => {
    const store = await readStoreAsync();
    const items = [...store.feedback].sort(
      (a, b) => b.votes.length - a.votes.length || b.createdAtMs - a.createdAtMs
    );
    res.json({ feedback: items });
  });

  app.post(
    '/api/feedback',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const username = req.authUser.username;
      const userEmail = req.authUser.email || undefined;
      const body = (req.body || {}) as Record<string, unknown>;
      const title = typeof body['title'] === 'string' ? body['title'].trim().slice(0, 80) : '';
      const description =
        typeof body['description'] === 'string'
          ? body['description'].trim().slice(0, 400)
          : '';
      const rawCat = body['category'];
      const category: StoredFeedback['category'] =
        rawCat === 'Theme' || rawCat === 'Improvement' || rawCat === 'Bug'
          ? rawCat
          : 'Feature';

      if (title.length < 4 || description.length < 8) {
        res.status(400).json({
          error: 'Please enter a short title (4+ chars) and description (8+ chars).',
        });
        return;
      }

      const item = await withStoreLock((store) => {
        const created: StoredFeedback = {
          id: `fb_${crypto.randomBytes(8).toString('hex')}`,
          authorId: userId,
          authorUsername: username,
          title,
          category,
          description,
          status: 'open',
          votes: [userId],
          comments: [],
          createdAtMs: Date.now(),
        };
        store.feedback.unshift(created);

        const ownerMessage: StoredOwnerMessage = {
          id: `msg_${crypto.randomBytes(8).toString('hex')}`,
          recipientEmail: OWNER_FEEDBACK_EMAIL,
          feedbackId: created.id,
          source: 'feedback',
          category,
          title,
          body: description,
          senderUserId: userId,
          senderUsername: username,
          senderEmail: userEmail,
          status: 'unread',
          createdAtMs: created.createdAtMs,
        };
        store.ownerMessages.unshift(ownerMessage);
        return created;
      });

      res.status(201).json({ item });
    }
  );

  // Send a private direct message straight to founder inbox (oladoyeheritage445@gmail.com)
  app.post(
    '/api/feedback/direct',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const username = req.authUser.username;
      const userEmail = req.authUser.email || undefined;
      const body = (req.body || {}) as Record<string, unknown>;
      const title =
        typeof body['title'] === 'string' ? body['title'].trim().slice(0, 100) : '';
      const messageBody =
        typeof body['description'] === 'string'
          ? body['description'].trim().slice(0, 800)
          : typeof body['message'] === 'string'
            ? body['message'].trim().slice(0, 800)
            : '';
      const category =
        typeof body['category'] === 'string' && body['category'].trim()
          ? body['category'].trim().slice(0, 32)
          : 'Direct';

      if (title.length < 3 || messageBody.length < 6) {
        res.status(400).json({
          error: 'Please enter a short subject (3+ chars) and message (6+ chars).',
        });
        return;
      }

      const ownerMessage = await withStoreLock((store) => {
        const msg: StoredOwnerMessage = {
          id: `msg_${crypto.randomBytes(8).toString('hex')}`,
          recipientEmail: OWNER_FEEDBACK_EMAIL,
          source: 'direct',
          category,
          title,
          body: messageBody,
          senderUserId: userId,
          senderUsername: username,
          senderEmail: userEmail,
          status: 'unread',
          createdAtMs: Date.now(),
        };
        store.ownerMessages.unshift(msg);
        return msg;
      });
      res.status(201).json({ ok: true, id: ownerMessage.id });
    }
  );

  // Support inquiry endpoint -> routed directly to oladoyeheritage445@gmail.com in-app inbox
  app.post('/api/support', async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const email =
      typeof body['email'] === 'string' ? body['email'].trim().toLowerCase() : '';
    const message =
      typeof body['message'] === 'string' ? body['message'].trim().slice(0, 800) : '';

    if (!EMAIL_RE.test(email) || email.length > 254 || message.length < 8) {
      res.status(400).json({
        error: 'Enter a valid email address and message (8+ characters).',
      });
      return;
    }

    const ownerMessage = await withStoreLock((store) => {
      const matchedUser = store.users.find(
        (u) => (u.email || '').trim().toLowerCase() === email
      );
      const msg: StoredOwnerMessage = {
        id: `msg_${crypto.randomBytes(8).toString('hex')}`,
        recipientEmail: OWNER_FEEDBACK_EMAIL,
        source: 'support',
        category: 'Support',
        title: `Support inquiry from ${email}`,
        body: message,
        senderUserId: matchedUser?.id,
        senderUsername: matchedUser?.username || email.split('@')[0] || 'guest',
        senderEmail: email,
        status: 'unread',
        createdAtMs: Date.now(),
      };
      store.ownerMessages.unshift(msg);
      return msg;
    });
    res.status(201).json({ ok: true, id: ownerMessage.id });
  });

  app.get(
    '/api/support/my-messages',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const userEmail = (req.authUser.email || '').trim().toLowerCase();
      const messages = await withStoreLock((store) =>
        store.ownerMessages
          .filter(
            (m) =>
              m.source === 'support' &&
              (m.senderUserId === userId ||
                (Boolean(userEmail) && (m.senderEmail || '').trim().toLowerCase() === userEmail))
          )
          .slice(0, 25)
          .map((m) => ({
            id: m.id,
            title: m.title,
            body: m.body,
            status: m.status,
            ownerReply: m.ownerReply || null,
            createdAtMs: m.createdAtMs,
            repliedAtMs: m.repliedAtMs || null,
          }))
      );
      res.json({ messages });
    }
  );

  // Authenticated Link-to-Card metadata importer (SSRF-safe DNS + IP checks)
  const linkExtractHits = new Map<string, number[]>();
  app.post(
    '/api/utils/extract-link',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const now = Date.now();
      const key = req.authUser.id;
      const recent = (linkExtractHits.get(key) || []).filter((ts) => now - ts < 60_000);
      if (recent.length >= 15) {
        res.status(429).json({ error: 'Please wait a moment before importing more links.' });
        return;
      }
      recent.push(now);
      linkExtractHits.set(key, recent);

      const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
      if (!rawUrl || rawUrl.length > 1000) {
        res.status(400).json({ error: 'Enter a valid article URL to import.' });
        return;
      }
      try {
        const meta = await extractLinkMetadata(rawUrl);
        res.json(meta);
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Could not import that link.',
        });
      }
    }
  );

  app.post(
    '/api/feedback/:id/vote',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const id = String(req.params['id'] || '');
      const result = await withStoreLock((store) => {
        const idx = store.feedback.findIndex((f) => f.id === id);
        if (idx === -1) {
          return { errorStatus: 404, error: 'Feedback item not found.' } as const;
        }
        const votes = new Set(store.feedback[idx].votes || []);
        if (votes.has(userId)) {
          votes.delete(userId);
        } else {
          votes.add(userId);
        }
        store.feedback[idx] = {
          ...store.feedback[idx],
          votes: Array.from(votes),
        };
        return { item: store.feedback[idx] } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json({ item: result.item });
    }
  );

  app.post(
    '/api/feedback/:id/comments',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const username = req.authUser.username;
      const id = String(req.params['id'] || '');
      const body = (req.body || {}) as Record<string, unknown>;
      const text = typeof body['text'] === 'string' ? body['text'].trim().slice(0, 280) : '';
      if (!text) {
        res.status(400).json({ error: 'Comment text cannot be empty.' });
        return;
      }
      const result = await withStoreLock((store) => {
        const idx = store.feedback.findIndex((f) => f.id === id);
        if (idx === -1) {
          return { errorStatus: 404, error: 'Feedback item not found.' } as const;
        }
        store.feedback[idx].comments.push({
          id: `fbc_${crypto.randomBytes(6).toString('hex')}`,
          authorId: userId,
          authorUsername: username,
          text,
          createdAtMs: Date.now(),
        });
        return { item: store.feedback[idx] } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.status(201).json({ item: result.item });
    }
  );

  // --- Owner Inbox Endpoints (Strictly restricted to oladoyeheritage445@gmail.com) ---
  app.get(
    '/api/owner/messages',
    (req, res, next) => void requireSupportAuth(req as AuthedRequest, res, next),
    async (_req: AuthedRequest, res: Response) => {
      const store = await readStoreAsync();
      const messages = [...store.ownerMessages].sort(
        (a, b) => b.createdAtMs - a.createdAtMs
      );
      res.json({ messages, recipientEmail: OWNER_FEEDBACK_EMAIL });
    }
  );

  app.post(
    '/api/owner/messages/mark-all-read',
    (req, res, next) => void requireSupportAuth(req as AuthedRequest, res, next),
    async (_req: AuthedRequest, res: Response) => {
      const messages = await withStoreLock((store) => {
        store.ownerMessages = store.ownerMessages.map((m) =>
          m.status === 'unread' ? { ...m, status: 'read' as const } : m
        );
        return [...store.ownerMessages].sort((a, b) => b.createdAtMs - a.createdAtMs);
      });
      res.json({ messages });
    }
  );

  app.patch(
    '/api/owner/messages/:id',
    (req, res, next) => void requireSupportAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      const id = String(req.params['id'] || '');
      const body = (req.body || {}) as Record<string, unknown>;
      const result = await withStoreLock((store) => {
        const idx = store.ownerMessages.findIndex((m) => m.id === id);
        if (idx === -1) {
          return { errorStatus: 404, error: 'Message not found.' } as const;
        }

        const nextStatus =
          body['status'] === 'unread' || body['status'] === 'read' || body['status'] === 'replied'
            ? body['status']
            : store.ownerMessages[idx].status;
        store.ownerMessages[idx] = {
          ...store.ownerMessages[idx],
          status: nextStatus,
        };

        const linkedFeedbackId = store.ownerMessages[idx].feedbackId;
        const fbStatus = body['feedbackStatus'];
        if (
          linkedFeedbackId &&
          (fbStatus === 'open' || fbStatus === 'planned' || fbStatus === 'shipped')
        ) {
          const fbIdx = store.feedback.findIndex((f) => f.id === linkedFeedbackId);
          if (fbIdx !== -1) {
            store.feedback[fbIdx] = { ...store.feedback[fbIdx], status: fbStatus };
          }
        }
        return { message: store.ownerMessages[idx] } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json({ message: result.message });
    }
  );

  app.post(
    '/api/owner/messages/:id/reply',
    (req, res, next) => void requireSupportAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const username = req.authUser.username;
      const id = String(req.params['id'] || '');
      const body = (req.body || {}) as Record<string, unknown>;
      const reply =
        typeof body['reply'] === 'string' ? body['reply'].trim().slice(0, 500) : '';
      if (!reply) {
        res.status(400).json({ error: 'Reply text cannot be empty.' });
        return;
      }

      const result = await withStoreLock((store) => {
        const idx = store.ownerMessages.findIndex((m) => m.id === id);
        if (idx === -1) {
          return { errorStatus: 404, error: 'Message not found.' } as const;
        }

        store.ownerMessages[idx] = {
          ...store.ownerMessages[idx],
          status: 'replied',
          ownerReply: reply,
          repliedAtMs: Date.now(),
        };

        const linkedFeedbackId = store.ownerMessages[idx].feedbackId;
        let updatedFeedback: StoredFeedback | undefined;
        if (linkedFeedbackId) {
          const fbIdx = store.feedback.findIndex((f) => f.id === linkedFeedbackId);
          if (fbIdx !== -1) {
            store.feedback[fbIdx].comments.push({
              id: `fbc_${crypto.randomBytes(6).toString('hex')}`,
              authorId: userId,
              authorUsername: username,
              text: reply,
              createdAtMs: Date.now(),
            });
            updatedFeedback = store.feedback[fbIdx];
          }
        }
        const targetMsg = store.ownerMessages[idx];
        const recipientUser = targetMsg.senderUserId
          ? store.users.find((u) => u.id === targetMsg.senderUserId)
          : targetMsg.senderEmail
            ? store.users.find(
                (u) =>
                  (u.email || '').trim().toLowerCase() ===
                  targetMsg.senderEmail!.trim().toLowerCase()
              )
            : undefined;
        if (recipientUser) {
          createNotification(store, {
            userId: recipientUser.id,
            type: 'support_reply',
            title:
              targetMsg.source === 'support'
                ? 'Support replied to your message'
                : 'Founder replied to your note',
            message: reply,
            referenceId: targetMsg.id,
          });
        }
        return {
          message: targetMsg,
          feedbackItem: updatedFeedback,
          notifiedUser: Boolean(recipientUser),
        } as const;
      });

      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json({ message: result.message, feedbackItem: result.feedbackItem });
    }
  );

  app.delete(
    '/api/owner/messages/:id',
    (req, res, next) => void requireOwnerAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      const id = String(req.params['id'] || '');
      const deleted = await withStoreLock((store) => {
        const exists = store.ownerMessages.some((m) => m.id === id);
        if (!exists) return false;
        store.ownerMessages = store.ownerMessages.filter((m) => m.id !== id);
        return true;
      });
      if (!deleted) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }
      res.json({ deleted: true });
    }
  );

  // --- Safety Reporting API ---
  const VALID_REPORT_TARGET_TYPES = new Set(['user', 'card', 'scratch_card']);
  const VALID_REPORT_REASONS = new Set([
    'spam',
    'harassment',
    'impersonation',
    'inappropriate',
    'copyright',
    'other',
  ]);
  const VALID_REPORT_STATUSES = new Set(['open', 'reviewed', 'resolved', 'dismissed']);
  const REPORT_DUPLICATE_WINDOW_MS = 24 * 60 * 60 * 1000;

  app.post('/api/reports', async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const targetType = typeof body['targetType'] === 'string' ? body['targetType'].trim() : '';
    const rawTargetId = typeof body['targetId'] === 'string' ? body['targetId'].trim() : '';
    const reason = typeof body['reason'] === 'string' ? body['reason'].trim().toLowerCase() : '';
    const details =
      typeof body['details'] === 'string' ? body['details'].trim().slice(0, 600) : '';

    if (!VALID_REPORT_TARGET_TYPES.has(targetType)) {
      res.status(400).json({ error: 'Invalid report target type.' });
      return;
    }
    if (!rawTargetId || rawTargetId.length > 128) {
      res.status(400).json({ error: 'A valid report target is required.' });
      return;
    }
    if (!VALID_REPORT_REASONS.has(reason)) {
      res.status(400).json({ error: 'Please select a valid report reason.' });
      return;
    }

    let reporterUserId: string | undefined;
    let reporterUsername: string | undefined;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const payload = verifyToken(authHeader.slice(7).trim());
      if (payload) {
        reporterUserId = payload.uid;
        reporterUsername = payload.un;
      }
    }

    const result = await withStoreLock((store) => {
      if (!Array.isArray(store.reports)) store.reports = [];
      let normalizedTargetId = rawTargetId;
      let targetLabel = rawTargetId;
      let targetUserId: string | undefined;

      if (reporterUserId) {
        const reporterRecord = store.users.find((u) => u.id === reporterUserId);
        if (reporterRecord) {
          if (getEffectiveAccountStatus(reporterRecord, Date.now()) !== 'active') {
            return {
              errorStatus: 403,
              error: 'Restricted accounts cannot submit reports.',
            } as const;
          }
          if (reporterRecord.username) reporterUsername = reporterRecord.username;
        }
      }

      if (targetType === 'user') {
        const cleanHandle = rawTargetId.replace(/^@/, '').toLowerCase();
        const targetUser = store.users.find(
          (u) => u.username === cleanHandle || u.id === rawTargetId
        );
        if (!targetUser) {
          return { errorStatus: 404, error: 'Reported user account was not found.' } as const;
        }
        if (reporterUserId && targetUser.id === reporterUserId) {
          return { errorStatus: 400, error: 'You cannot report your own account.' } as const;
        }
        normalizedTargetId = targetUser.username;
        targetUserId = targetUser.id;
        targetLabel = `@${targetUser.username}`;
      } else if (targetType === 'card') {
        const targetCard = store.cards.find((c) => c.id === rawTargetId && !c.archived);
        if (!targetCard) {
          return { errorStatus: 404, error: 'Reported card was not found.' } as const;
        }
        normalizedTargetId = targetCard.id;
        targetUserId = targetCard.ownerId;
        targetLabel = `Card ${targetCard.id} by @${targetCard.ownerUsername || 'creator'}`;
      } else if (targetType === 'scratch_card') {
        const targetScratch = (store.scratchCards || []).find((s) => s.id === rawTargetId);
        if (!targetScratch) {
          return { errorStatus: 404, error: 'Reported scratch card was not found.' } as const;
        }
        normalizedTargetId = targetScratch.id;
        if (targetScratch.ownerId) targetUserId = targetScratch.ownerId;
        targetLabel = `Scratch card ${targetScratch.id}`;
      }

      const now = Date.now();
      if (reporterUserId) {
        const recentDuplicate = store.reports.find(
          (item) =>
            item.reporterUserId === reporterUserId &&
            item.targetType === targetType &&
            item.targetId === normalizedTargetId &&
            now - item.createdAtMs < REPORT_DUPLICATE_WINDOW_MS
        );
        if (recentDuplicate) {
          const targetNoun =
            targetType === 'user'
              ? 'person'
              : targetType === 'scratch_card'
                ? 'scratch card'
                : 'card';
          return {
            errorStatus: 429,
            error: `You already submitted a report for this ${targetNoun} in the last 24 hours.`,
          } as const;
        }
      }

      const report: StoredSafetyReport = {
        id: `rpt_${crypto.randomBytes(8).toString('hex')}`,
        targetType: targetType as StoredSafetyReport['targetType'],
        targetId: normalizedTargetId,
        ...(targetUserId ? { targetUserId } : {}),
        targetLabel,
        reason: reason as StoredSafetyReport['reason'],
        details,
        ...(reporterUserId ? { reporterUserId } : {}),
        ...(reporterUsername ? { reporterUsername } : {}),
        status: 'open',
        createdAtMs: now,
      };
      store.reports.unshift(report);

      let autoSuspended = false;
      let activeReportCount = 0;
      const targetUser = targetUserId
        ? store.users.find((u) => u.id === targetUserId)
        : undefined;

      if (targetUser) {
        activeReportCount = countActiveReportsForUser(store, targetUser);
        if (
          !isPrimaryOwnerUser(targetUser) &&
          getEffectiveAccountStatus(targetUser, now) === 'active' &&
          activeReportCount >= AUTO_SUSPEND_REPORT_THRESHOLD
        ) {
          targetUser.accountStatus = 'suspended';
          targetUser.autoSuspended = true;
          targetUser.moderatedAtMs = now;
          targetUser.suspendedUntilMs = null;
          targetUser.moderationReason = `Automatically suspended after reaching ${AUTO_SUSPEND_REPORT_THRESHOLD} community reports. You may submit an appeal for administrator review.`;
          autoSuspended = true;

          store.notifications.unshift({
            id: `ntf_${crypto.randomBytes(8).toString('hex')}`,
            userId: targetUser.id,
            type: 'system',
            title: 'Account automatically suspended',
            message: targetUser.moderationReason,
            read: false,
            referenceId: report.id,
            createdAtMs: now,
          });

          store.ownerMessages.unshift({
            id: `msg_${crypto.randomBytes(8).toString('hex')}`,
            recipientEmail: OWNER_FEEDBACK_EMAIL,
            source: 'direct',
            category: 'Moderation',
            title: `Auto-suspended @${targetUser.username} (${activeReportCount} reports)`,
            body: [
              `Account @${targetUser.username} reached ${activeReportCount} unique community reports and was automatically suspended.`,
              `Review open reports and any submitted appeal inside Admin → Moderation.`,
            ].join('\n'),
            senderUsername: 'system',
            status: 'unread',
            createdAtMs: now,
          });
        }
      }

      const inboxMessage: StoredOwnerMessage = {
        id: `msg_${crypto.randomBytes(8).toString('hex')}`,
        recipientEmail: OWNER_FEEDBACK_EMAIL,
        source: 'direct',
        category: 'Report',
        title: `Safety report: ${targetLabel} (${reason})`,
        body: [
          `Target: ${targetLabel} (${targetType})`,
          `Reason: ${reason}`,
          `Reported by: ${reporterUsername ? `@${reporterUsername}` : 'Guest visitor'}`,
          targetUser ? `Active unique reports on @${targetUser.username}: ${activeReportCount}/${AUTO_SUSPEND_REPORT_THRESHOLD}` : null,
          autoSuspended ? `Action taken: Auto-suspended pending review.` : null,
          details ? `Details: ${details}` : 'Details: None provided.',
        ]
          .filter(Boolean)
          .join('\n'),
        ...(reporterUserId ? { senderUserId: reporterUserId } : {}),
        senderUsername: reporterUsername || 'guest',
        status: 'unread',
        createdAtMs: now,
      };
      store.ownerMessages.unshift(inboxMessage);
      return {
        id: report.id,
        status: report.status,
        autoSuspended,
        reportCount: activeReportCount,
      } as const;
    });

    if ('error' in result) {
      res.status(result.errorStatus ?? 400).json({ error: result.error });
      return;
    }
    res.status(201).json(result);
  });

  // --- User Appeals API (Allowed even for suspended / banned accounts) ---
  app.get(
    '/api/appeals/me',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const store = await readStoreAsync();
      const appeals = (store.appeals || [])
        .filter((a) => a.userId === req.authUser?.id)
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      res.json({ appeals });
    }
  );

  app.post(
    '/api/appeals',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const rawMessage = (req.body as Record<string, unknown> | undefined)?.['message'];
      const message = typeof rawMessage === 'string' ? rawMessage.trim().slice(0, 1200) : '';
      if (message.length < 10) {
        res.status(400).json({
          error: 'Please explain your appeal in at least 10 characters.',
        });
        return;
      }

      const result = await withStoreLock((store) => {
        if (!Array.isArray(store.appeals)) store.appeals = [];
        const user = store.users.find((u) => u.id === userId);
        if (!user) return { errorStatus: 404, error: 'Account not found.' } as const;
        const status = getEffectiveAccountStatus(user, Date.now());
        if (status === 'active') {
          return {
            errorStatus: 400,
            error: 'Your account is active and does not need an appeal.',
          } as const;
        }
        const existingPending = store.appeals.find(
          (a) => a.userId === user.id && a.status === 'pending'
        );
        if (existingPending) {
          return {
            errorStatus: 409,
            error: 'You already have a pending appeal waiting for administrator review.',
          } as const;
        }

        const now = Date.now();
        const appeal: StoredAppeal = {
          id: `apl_${crypto.randomBytes(8).toString('hex')}`,
          userId: user.id,
          username: user.username,
          email: user.email,
          accountStatusAtAppeal: status,
          reasonAtAppeal: user.moderationReason || '',
          message,
          status: 'pending',
          createdAtMs: now,
        };
        store.appeals.unshift(appeal);

        store.ownerMessages.unshift({
          id: `msg_${crypto.randomBytes(8).toString('hex')}`,
          recipientEmail: OWNER_FEEDBACK_EMAIL,
          source: 'direct',
          category: 'Appeal',
          title: `Appeal request from @${user.username} (${status})`,
          body: [
            `Account: @${user.username} (${user.email})`,
            `Current status: ${status}`,
            user.moderationReason ? `Restriction reason: ${user.moderationReason}` : null,
            `Appeal message: ${message}`,
          ]
            .filter(Boolean)
            .join('\n'),
          senderUserId: user.id,
          senderUsername: user.username,
          senderEmail: user.email,
          status: 'unread',
          createdAtMs: now,
        });

        return { appeal } as const;
      });

      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.status(201).json(result);
    }
  );

  // --- Admin Reports, Users & Appeals Moderation API ---
  app.get(
    '/api/owner/reports',
    (req, res, next) => void requireStaffAuth(req as AuthedRequest, res, next),
    async (_req: AuthedRequest, res: Response) => {
      const store = await readStoreAsync();
      const now = Date.now();
      const reports = [...(store.reports || [])]
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .map((report) => {
          const targetUser = report.targetUserId
            ? store.users.find((u) => u.id === report.targetUserId)
            : report.targetType === 'user'
              ? store.users.find(
                  (u) => u.username.toLowerCase() === report.targetId.replace(/^@/, '').toLowerCase()
                )
              : undefined;
          return {
            ...report,
            targetUserId: targetUser?.id || report.targetUserId,
            targetUsername: targetUser?.username,
            targetAccountStatus: targetUser ? getEffectiveAccountStatus(targetUser, now) : undefined,
            targetActiveReportCount: targetUser ? countActiveReportsForUser(store, targetUser) : undefined,
          };
        });
      res.json({ reports, autoSuspendThreshold: AUTO_SUSPEND_REPORT_THRESHOLD });
    }
  );

  app.patch(
    '/api/owner/reports/:id',
    (req, res, next) => void requireModerationAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      const id = String(req.params['id'] || '');
      const statusRaw = (req.body as Record<string, unknown> | undefined)?.['status'];
      const status = typeof statusRaw === 'string' ? statusRaw.trim().toLowerCase() : '';
      if (!VALID_REPORT_STATUSES.has(status)) {
        res.status(400).json({ error: 'Invalid report status.' });
        return;
      }
      const updated = await withStoreLock((store) => {
        const report = (store.reports || []).find((item) => item.id === id);
        if (!report) return null;
        report.status = status as StoredSafetyReport['status'];
        if (status !== 'open') report.reviewedAtMs = Date.now();
        return report;
      });
      if (!updated) {
        res.status(404).json({ error: 'Report not found.' });
        return;
      }
      res.json({ report: updated });
    }
  );

  app.delete(
    '/api/owner/reports/:id',
    (req, res, next) => void requireModerationAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      const id = String(req.params['id'] || '').trim();
      if (!id) {
        res.status(400).json({ error: 'Invalid report ID.' });
        return;
      }
      const actor = req.authUser;
      const removed = await withStoreLock((store) => {
        const list = store.reports || [];
        const index = list.findIndex((item) => item.id === id);
        if (index === -1) return null;
        const [deleted] = list.splice(index, 1);
        store.reports = list;

        if (actor) {
          store.ownerMessages.unshift({
            id: `omsg_${crypto.randomBytes(8).toString('hex')}`,
            recipientEmail: OWNER_FEEDBACK_EMAIL,
            source: 'direct',
            category: 'moderation',
            title: `Report removed: ${deleted.targetLabel}`,
            body: `@${actor.username} (${actor.email}) removed a ${deleted.reason} report (${deleted.id}) targeting ${deleted.targetLabel}.`,
            senderUserId: actor.id,
            senderUsername: actor.username,
            senderEmail: actor.email,
            status: 'unread',
            createdAtMs: Date.now(),
          });
        }
        return deleted;
      });
      if (!removed) {
        res.status(404).json({ error: 'Report not found.' });
        return;
      }
      res.json({ ok: true, removedId: removed.id });
    }
  );

  app.post(
    '/api/owner/reports/bulk-delete',
    (req, res, next) => void requireModerationAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      const rawIds = (req.body as Record<string, unknown> | undefined)?.['reportIds'];
      if (!Array.isArray(rawIds) || rawIds.length === 0) {
        res.status(400).json({ error: 'Select at least one report to remove.' });
        return;
      }
      const uniqueIds = new Set(
        rawIds
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => item.trim())
          .slice(0, 100)
      );
      if (uniqueIds.size === 0) {
        res.status(400).json({ error: 'No valid report IDs provided.' });
        return;
      }
      const actor = req.authUser;
      const removedCount = await withStoreLock((store) => {
        const list = store.reports || [];
        const before = list.length;
        store.reports = list.filter((item) => !uniqueIds.has(item.id));
        const deleted = before - store.reports.length;
        if (deleted > 0 && actor) {
          store.ownerMessages.unshift({
            id: `omsg_${crypto.randomBytes(8).toString('hex')}`,
            recipientEmail: OWNER_FEEDBACK_EMAIL,
            source: 'direct',
            category: 'moderation',
            title: `Removed ${deleted} report${deleted === 1 ? '' : 's'}`,
            body: `@${actor.username} (${actor.email}) removed ${deleted} selected report${deleted === 1 ? '' : 's'} from the moderation queue.`,
            senderUserId: actor.id,
            senderUsername: actor.username,
            senderEmail: actor.email,
            status: 'unread',
            createdAtMs: Date.now(),
          });
        }
        return deleted;
      });
      res.json({ ok: true, removedCount });
    }
  );

  app.post(
    '/api/owner/users/:userId/reports/adjust',
    (req, res, next) => void requireModerationAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      const targetKey = String(req.params['userId'] || '').trim();
      const body = (req.body || {}) as Record<string, unknown>;
      const actionRaw = typeof body['action'] === 'string' ? body['action'].trim().toLowerCase() : '';
      if (actionRaw !== 'add' && actionRaw !== 'remove' && actionRaw !== 'clear') {
        res.status(400).json({ error: 'Invalid report adjustment action.' });
        return;
      }

      const rawCount = Number(body['count']);
      const count =
        actionRaw === 'clear'
          ? 0
          : Number.isInteger(rawCount) &&
              rawCount >= 1 &&
              rawCount <= AUTO_SUSPEND_REPORT_THRESHOLD
            ? rawCount
            : 0;
      if (actionRaw !== 'clear' && count === 0) {
        res.status(400).json({
          error: `Choose a whole number between 1 and ${AUTO_SUSPEND_REPORT_THRESHOLD}.`,
        });
        return;
      }

      const reasonRaw = typeof body['reason'] === 'string' ? body['reason'].trim().toLowerCase() : 'spam';
      const reason = VALID_REPORT_REASONS.has(reasonRaw) ? reasonRaw : 'spam';
      const details =
        typeof body['details'] === 'string'
          ? body['details'].trim().slice(0, 300)
          : '';

      const actor = req.authUser;
      const result = await withStoreLock((store) => {
        const lowerKey = targetKey.replace(/^@/, '').toLowerCase();
        const targetUser = store.users.find(
          (u) => u.id === targetKey || u.username.toLowerCase() === lowerKey
        );
        if (!targetUser || targetUser.id === OFFICIAL_CHANGELOG_USER_ID) {
          return { errorStatus: 404, error: 'User not found.' } as const;
        }
        if (actionRaw === 'add' && isPrimaryOwnerUser(targetUser)) {
          return {
            errorStatus: 400,
            error: 'Cannot add reports to the primary owner account.',
          } as const;
        }
        if (actionRaw === 'add' && actor && targetUser.id === actor.id) {
          return {
            errorStatus: 400,
            error: 'You cannot add reports to your own account.',
          } as const;
        }
        if (
          actionRaw === 'add' &&
          actor &&
          resolveUserRole(actor) === 'moderator' &&
          resolveUserRole(targetUser) !== 'user'
        ) {
          return {
            errorStatus: 403,
            error: 'Moderators cannot add reports to staff accounts.',
          } as const;
        }

        const now = Date.now();
        const targetHandle = targetUser.username.toLowerCase();
        const matchesUser = (r: StoredSafetyReport) =>
          r.targetUserId === targetUser.id ||
          (r.targetType === 'user' && r.targetId.replace(/^@/, '').toLowerCase() === targetHandle);

        let addedCount = 0;
        let removedCount = 0;
        let autoSuspended = false;

        if (actionRaw === 'add') {
          const noteText =
            details || `Added by admin @${actor?.username || 'admin'} (${count} report${count === 1 ? '' : 's'}).`;
          for (let i = 0; i < count; i += 1) {
            const report: StoredSafetyReport = {
              id: `rpt_${crypto.randomBytes(8).toString('hex')}`,
              targetType: 'user',
              targetId: targetUser.id,
              targetUserId: targetUser.id,
              targetLabel: `@${targetUser.username}`,
              reason: reason as StoredSafetyReport['reason'],
              details: noteText,
              reporterUserId: `admin_report:${actor?.id || 'owner'}:${crypto.randomBytes(6).toString('hex')}`,
              reporterUsername: actor?.username || 'admin',
              status: 'open',
              createdAtMs: now + i,
            };
            if (!store.reports) store.reports = [];
            store.reports.unshift(report);
            addedCount += 1;
          }

          const openReportCount = countActiveReportsForUser(store, targetUser);
          if (
            !isPrimaryOwnerUser(targetUser) &&
            getEffectiveAccountStatus(targetUser, now) === 'active' &&
            openReportCount >= AUTO_SUSPEND_REPORT_THRESHOLD
          ) {
            targetUser.accountStatus = 'suspended';
            targetUser.autoSuspended = true;
            targetUser.moderatedAtMs = now;
            targetUser.suspendedUntilMs = null;
            targetUser.moderationReason = `Automatically suspended after reaching ${AUTO_SUSPEND_REPORT_THRESHOLD} community reports. You may submit an appeal for administrator review.`;
            autoSuspended = true;

            store.notifications.unshift({
              id: `ntf_${crypto.randomBytes(8).toString('hex')}`,
              userId: targetUser.id,
              type: 'system',
              title: 'Account automatically suspended',
              message: targetUser.moderationReason,
              read: false,
              createdAtMs: now,
            });
          }

          if (actor) {
            store.ownerMessages.unshift({
              id: `omsg_${crypto.randomBytes(8).toString('hex')}`,
              recipientEmail: OWNER_FEEDBACK_EMAIL,
              source: 'direct',
              category: 'moderation',
              title: `Added ${addedCount} ${reason} report${addedCount === 1 ? '' : 's'} to @${targetUser.username}`,
              body: `@${actor.username} (${actor.email}) added ${addedCount} ${reason} report${addedCount === 1 ? '' : 's'} to @${targetUser.username}. Active count: ${openReportCount}/${AUTO_SUSPEND_REPORT_THRESHOLD}.${autoSuspended ? ' Account auto-suspended.' : ''}`,
              senderUserId: actor.id,
              senderUsername: actor.username,
              senderEmail: actor.email,
              status: 'unread',
              createdAtMs: now,
            });
          }

          return {
            userId: targetUser.id,
            username: targetUser.username,
            openReportCount,
            addedCount,
            removedCount: 0,
            autoSuspended,
          } as const;
        }

        const resetAt = targetUser.reportsResetAtMs || 0;
        const activeForUser = (store.reports || []).filter(
          (r) => matchesUser(r) && r.status !== 'dismissed' && r.createdAtMs > resetAt
        );

        if (actionRaw === 'clear') {
          const toDrop = new Set(activeForUser.map((r) => r.id));
          store.reports = (store.reports || []).filter((r) => !toDrop.has(r.id));
          removedCount = toDrop.size;
          targetUser.reportsResetAtMs = now;
        } else {
          // Remove the newest `count` distinct active reporter groups so openReportCount drops predictably
          const sorted = [...activeForUser].sort((a, b) => b.createdAtMs - a.createdAtMs);
          const reporterKeysToRemove = new Set<string>();
          const idsToRemove = new Set<string>();

          for (const r of sorted) {
            if (r.reporterUserId) {
              const key = `u:${r.reporterUserId}`;
              if (reporterKeysToRemove.has(key)) {
                idsToRemove.add(r.id);
              } else if (reporterKeysToRemove.size < count) {
                reporterKeysToRemove.add(key);
                idsToRemove.add(r.id);
              }
            }
          }
          // If fewer signed-in report groups existed than requested, also trim newest guest reports
          if (reporterKeysToRemove.size < count) {
            let remaining = count - reporterKeysToRemove.size;
            for (const r of sorted) {
              if (remaining <= 0) break;
              if (!r.reporterUserId && !idsToRemove.has(r.id)) {
                idsToRemove.add(r.id);
                remaining -= 1;
              }
            }
          }

          store.reports = (store.reports || []).filter((r) => !idsToRemove.has(r.id));
          removedCount = idsToRemove.size;
        }

        const openReportCount = countActiveReportsForUser(store, targetUser);
        if (actor && removedCount > 0) {
          store.ownerMessages.unshift({
            id: `omsg_${crypto.randomBytes(8).toString('hex')}`,
            recipientEmail: OWNER_FEEDBACK_EMAIL,
            source: 'direct',
            category: 'moderation',
            title:
              actionRaw === 'clear'
                ? `Cleared all reports for @${targetUser.username}`
                : `Removed ${removedCount} report${removedCount === 1 ? '' : 's'} for @${targetUser.username}`,
            body: `@${actor.username} (${actor.email}) ${
              actionRaw === 'clear' ? 'cleared all active reports' : `removed ${removedCount} report${removedCount === 1 ? '' : 's'}`
            } for @${targetUser.username}. Remaining active count: ${openReportCount}/${AUTO_SUSPEND_REPORT_THRESHOLD}.`,
            senderUserId: actor.id,
            senderUsername: actor.username,
            senderEmail: actor.email,
            status: 'unread',
            createdAtMs: now,
          });
        }

        return {
          userId: targetUser.id,
          username: targetUser.username,
          openReportCount,
          addedCount: 0,
          removedCount,
          autoSuspended: false,
        } as const;
      });

      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json(result);
    }
  );

  app.get(
    '/api/owner/users',
    (req, res, next) => void requireStaffAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      const query = String(req.query['q'] || '').trim().toLowerCase();
      const store = await readStoreAsync();
      const now = Date.now();
      const users = store.users
        .filter((u) => {
          if (u.id === OFFICIAL_CHANGELOG_USER_ID) return false;
          if (!query) return true;
          return (
            u.username.toLowerCase().includes(query) ||
            u.fullName.toLowerCase().includes(query) ||
            u.email.toLowerCase().includes(query)
          );
        })
        .map((u) => {
          const accountStatus = getEffectiveAccountStatus(u, now);
          const openReportCount = countActiveReportsForUser(store, u);
          const pendingAppealsCount = (store.appeals || []).filter(
            (a) => a.userId === u.id && a.status === 'pending'
          ).length;
          const publicCardCount = store.cards.filter(
            (c) => c.ownerId === u.id && !c.archived && c.visibility === 'public'
          ).length;
          return {
            id: u.id,
            username: u.username,
            fullName: u.fullName,
            email: u.email,
            profilePhotoUrl: u.profilePhotoUrl || '',
            plan: getEffectiveUserPlan(
              u,
              now,
              normalizePlatformConfig(store.platformConfig).globalProTrialExpiresAtMs,
              normalizePlatformConfig(store.platformConfig).globalBusinessTrialExpiresAtMs
            ),
            basePlan: u.plan,
            proTrialExpiresAtMs:
              (u.proTrialExpiresAtMs ?? 0) > now ? u.proTrialExpiresAtMs : undefined,
            businessTrialExpiresAtMs:
              (u.businessTrialExpiresAtMs ?? 0) > now ? u.businessTrialExpiresAtMs : undefined,
            role: resolveUserRole(u),
            isOwner: isOwnerAccount(u),
            isPrimaryOwner: isPrimaryOwnerUser(u),
            isAdmin: u.isAdmin === true,
            isVerified: isVerifiedUserAccount(u),
            verifiedAtMs: isVerifiedUserAccount(u) ? u.verifiedAtMs || u.createdAt : undefined,
            verifiedSinceLabel: isVerifiedUserAccount(u) ? u.verifiedSinceLabel || '' : '',
            hasPassword: Boolean(u.passwordHash),
            accountStatus,
            moderationReason: accountStatus !== 'active' ? u.moderationReason || '' : '',
            moderatedAtMs: u.moderatedAtMs,
            suspendedUntilMs: accountStatus === 'suspended' ? (u.suspendedUntilMs ?? null) : null,
            autoSuspended: accountStatus === 'suspended' && u.autoSuspended === true,
            openReportCount,
            pendingAppealsCount,
            publicCardCount,
            createdAt: u.createdAt,
          };
        })
        .sort((a, b) => {
          if (a.accountStatus !== b.accountStatus) {
            const rank = { suspended: 0, banned: 1, active: 2 } as const;
            return rank[a.accountStatus] - rank[b.accountStatus];
          }
          if (b.openReportCount !== a.openReportCount) return b.openReportCount - a.openReportCount;
          return b.createdAt - a.createdAt;
        });
      res.json({ users, autoSuspendThreshold: AUTO_SUSPEND_REPORT_THRESHOLD });
    }
  );

  app.patch(
    '/api/owner/users/:userId/moderation',
    (req, res, next) => void requireModerationAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const adminUserId = req.authUser.id;
      const actorRole = resolveUserRole(req.authUser);
      const targetParam = String(req.params['userId'] || '').trim();
      const body = (req.body || {}) as Record<string, unknown>;
      const action = typeof body['action'] === 'string' ? body['action'].trim().toLowerCase() : '';
      const reason =
        typeof body['reason'] === 'string' ? body['reason'].trim().slice(0, 400) : '';
      const durationRaw = body['durationDays'];
      const durationDays =
        typeof durationRaw === 'number' && Number.isFinite(durationRaw) && durationRaw > 0
          ? Math.min(365, Math.floor(durationRaw))
          : null;
      const resetReports = body['resetReports'] !== false;

      if (action !== 'suspend' && action !== 'ban' && action !== 'reinstate') {
        res.status(400).json({ error: 'Action must be suspend, ban, or reinstate.' });
        return;
      }

      const result = await withStoreLock((store) => {
        const cleanHandle = targetParam.replace(/^@/, '').toLowerCase();
        const user = store.users.find(
          (u) => u.id === targetParam || u.username.toLowerCase() === cleanHandle
        );
        if (!user) return { errorStatus: 404, error: 'User account not found.' } as const;
        if (isPrimaryOwnerUser(user) && action !== 'reinstate') {
          return {
            errorStatus: 400,
            error: 'The primary owner account cannot be suspended or banned.',
          } as const;
        }
        const targetRole = resolveUserRole(user);
        if (actorRole === 'moderator' && targetRole !== 'user' && action !== 'reinstate') {
          return {
            errorStatus: 403,
            error: 'Moderators cannot suspend or ban staff accounts.',
          } as const;
        }
        if (actorRole === 'admin' && targetRole === 'admin' && user.id !== adminUserId && action !== 'reinstate') {
          return {
            errorStatus: 403,
            error: 'Only the owner can suspend or ban another admin.',
          } as const;
        }
        const now = Date.now();
        if (action === 'suspend') {
          user.accountStatus = 'suspended';
          user.autoSuspended = false;
          user.moderationReason =
            reason || 'Suspended by an administrator pending review.';
          user.moderatedAtMs = now;
          user.moderatedByUserId = adminUserId;
          user.suspendedUntilMs = durationDays
            ? now + durationDays * 24 * 60 * 60 * 1000
            : null;
          store.notifications.unshift({
            id: `ntf_${crypto.randomBytes(8).toString('hex')}`,
            userId: user.id,
            type: 'system',
            title: 'Account suspended',
            message: user.moderationReason,
            read: false,
            createdAtMs: now,
          });
        } else if (action === 'ban') {
          user.accountStatus = 'banned';
          user.autoSuspended = false;
          user.moderationReason =
            reason || 'Permanently banned by an administrator for violating community guidelines.';
          user.moderatedAtMs = now;
          user.moderatedByUserId = adminUserId;
          user.suspendedUntilMs = null;
          store.notifications.unshift({
            id: `ntf_${crypto.randomBytes(8).toString('hex')}`,
            userId: user.id,
            type: 'system',
            title: 'Account banned',
            message: user.moderationReason,
            read: false,
            createdAtMs: now,
          });
        } else {
          user.accountStatus = 'active';
          user.autoSuspended = false;
          user.moderationReason = '';
          user.suspendedUntilMs = null;
          user.moderatedAtMs = now;
          user.moderatedByUserId = adminUserId;
          if (resetReports) {
            user.reportsResetAtMs = now;
            for (const r of store.reports || []) {
              const matches =
                r.targetUserId === user.id ||
                (r.targetType === 'user' &&
                  r.targetId.replace(/^@/, '').toLowerCase() === user.username.toLowerCase());
              if (matches && r.status === 'open') {
                r.status = 'resolved';
                r.reviewedAtMs = now;
              }
            }
          }
          store.notifications.unshift({
            id: `ntf_${crypto.randomBytes(8).toString('hex')}`,
            userId: user.id,
            type: 'system',
            title: 'Account reinstated',
            message: 'Your account has been restored by an administrator.',
            read: false,
            createdAtMs: now,
          });
        }
        return {
          user: {
            id: user.id,
            username: user.username,
            fullName: user.fullName,
            email: user.email,
            accountStatus: getEffectiveAccountStatus(user, now),
            moderationReason: user.moderationReason || '',
            suspendedUntilMs: user.suspendedUntilMs ?? null,
            autoSuspended: false,
            openReportCount: countActiveReportsForUser(store, user),
          },
        } as const;
      });

      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json(result);
    }
  );

  app.patch(
    '/api/owner/users/:userId/role',
    (req, res, next) => void requirePrimaryOwnerAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const actor = req.authUser;
      const targetParam = String(req.params['userId'] || '').trim();
      const body = (req.body || {}) as Record<string, unknown>;
      let nextRole: UserRole | null = null;
      if (typeof body['role'] === 'string') {
        const rawRole = body['role'].trim().toLowerCase();
        if (rawRole === 'admin' || rawRole === 'moderator' || rawRole === 'support' || rawRole === 'user') {
          nextRole = rawRole;
        } else {
          res.status(400).json({ error: 'Role must be admin, moderator, support, or user.' });
          return;
        }
      } else if (typeof body['isAdmin'] === 'boolean') {
        nextRole = body['isAdmin'] ? 'admin' : 'user';
      } else {
        res.status(400).json({ error: 'Provide role (admin, moderator, support, or user).' });
        return;
      }

      const result = await withStoreLock((store) => {
        const cleanQuery = targetParam.replace(/^@/, '').toLowerCase();
        const user = store.users.find(
          (u) =>
            u.id === targetParam ||
            u.username.toLowerCase() === cleanQuery ||
            u.email.trim().toLowerCase() === cleanQuery
        );
        if (!user) {
          return { errorStatus: 404, error: 'User account not found.' } as const;
        }
        if (user.id === OFFICIAL_CHANGELOG_USER_ID) {
          return { errorStatus: 400, error: 'System accounts cannot hold staff roles.' } as const;
        }
        if (isPrimaryOwnerUser(user)) {
          return {
            errorStatus: 400,
            error: 'The primary owner account role cannot be changed.',
          } as const;
        }
        if (user.id === actor.id && nextRole !== 'admin') {
          return {
            errorStatus: 400,
            error: 'You cannot remove your own owner access.',
          } as const;
        }
        const now = Date.now();
        if (nextRole !== 'user' && getEffectiveAccountStatus(user, now) !== 'active') {
          return {
            errorStatus: 400,
            error: 'Reinstate this account before assigning a staff role.',
          } as const;
        }

        const prevRole = resolveUserRole(user);
        user.role = nextRole;
        user.isAdmin = nextRole === 'admin';
        if (nextRole !== 'user') {
          user.adminGrantedAtMs = now;
          user.adminGrantedByUserId = actor.id;
        } else {
          user.adminGrantedAtMs = undefined;
          user.adminGrantedByUserId = undefined;
        }

        const roleLabel =
          nextRole === 'admin'
            ? 'Admin'
            : nextRole === 'moderator'
              ? 'Moderator'
              : nextRole === 'support'
                ? 'Support'
                : 'Member';
        store.notifications.unshift({
          id: `ntf_${crypto.randomBytes(8).toString('hex')}`,
          userId: user.id,
          type: 'system',
          title: nextRole === 'user' ? 'Staff role removed' : `${roleLabel} role granted`,
          message:
            nextRole === 'user'
              ? `@${actor.username} removed your staff role on LogToCard.`
              : `@${actor.username} assigned you the ${roleLabel} role on LogToCard.`,
          read: false,
          createdAtMs: now,
        });

        store.ownerMessages.unshift({
          id: `omsg_${crypto.randomBytes(8).toString('hex')}`,
          recipientEmail: OWNER_FEEDBACK_EMAIL,
          source: 'direct',
          category: 'admin_role',
          title: `Role updated: @${user.username} → ${roleLabel}`,
          body: `@${actor.username} (${actor.email}) changed @${user.username} (${user.email}) from ${prevRole} to ${nextRole}.`,
          senderUserId: actor.id,
          senderUsername: actor.username,
          senderEmail: actor.email,
          status: 'unread',
          createdAtMs: now,
        });

        return {
          user: {
            id: user.id,
            username: user.username,
            fullName: user.fullName,
            email: user.email,
            role: resolveUserRole(user),
            isOwner: isOwnerAccount(user),
            isPrimaryOwner: isPrimaryOwnerUser(user),
            isAdmin: user.isAdmin === true,
            accountStatus: getEffectiveAccountStatus(user, now),
          },
        } as const;
      });

      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json(result);
    }
  );

  app.patch(
    '/api/owner/users/:userId/plan',
    (req, res, next) => void requireOwnerAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const actor = req.authUser;
      const targetParam = String(req.params['userId'] || '').trim();
      const body = (req.body || {}) as Record<string, unknown>;
      const nextPlan = body['plan'];
      if (nextPlan !== 'starter' && nextPlan !== 'pro' && nextPlan !== 'business') {
        res.status(400).json({ error: 'Plan must be starter, pro, or business.' });
        return;
      }

      const result = await withStoreLock((store) => {
        const cleanQuery = targetParam.replace(/^@/, '').toLowerCase();
        const user = store.users.find(
          (u) =>
            u.id === targetParam ||
            u.username.toLowerCase() === cleanQuery ||
            u.email.trim().toLowerCase() === cleanQuery
        );
        if (!user) {
          return { errorStatus: 404, error: 'User account not found.' } as const;
        }
        if (user.id === OFFICIAL_CHANGELOG_USER_ID) {
          return { errorStatus: 400, error: 'System accounts cannot change plan.' } as const;
        }
        if (isPrimaryOwnerUser(user) && resolveUserRole(actor) !== 'owner') {
          return { errorStatus: 403, error: 'Only the owner can change the owner plan.' } as const;
        }

        const now = Date.now();
        const prevPlan = user.plan;
        user.plan = nextPlan;
        user.proTrialExpiresAtMs = undefined;
        user.businessTrialExpiresAtMs = undefined;
        syncUserCardsRetentionOnPlanChange(store, user, now);

        const planLabel =
          nextPlan === 'business' ? 'Business' : nextPlan === 'pro' ? 'Pro' : 'Free Starter';
        store.notifications.unshift({
          id: `ntf_${crypto.randomBytes(8).toString('hex')}`,
          userId: user.id,
          type: 'system',
          title:
            nextPlan === 'starter'
              ? 'Account plan updated to Free Starter'
              : `${planLabel} plan activated`,
          message:
            nextPlan === 'starter'
              ? `@${actor.username} updated your account plan to Free Starter.`
              : `@${actor.username} granted you the ${planLabel} plan on LogToCard.`,
          read: false,
          createdAtMs: now,
        });

        store.ownerMessages.unshift({
          id: `omsg_${crypto.randomBytes(8).toString('hex')}`,
          recipientEmail: OWNER_FEEDBACK_EMAIL,
          source: 'direct',
          category: 'plan_admin',
          title: `Plan updated: @${user.username} → ${planLabel}`,
          body: `@${actor.username} (${actor.email}) changed @${user.username} (${user.email}) from ${prevPlan} to ${nextPlan}.`,
          senderUserId: actor.id,
          senderUsername: actor.username,
          senderEmail: actor.email,
          status: 'unread',
          createdAtMs: now,
        });

        return {
          user: {
            id: user.id,
            username: user.username,
            fullName: user.fullName,
            email: user.email,
            plan: nextPlan,
            basePlan: nextPlan,
            isOwner: isOwnerAccount(user),
            isPrimaryOwner: isPrimaryOwnerUser(user),
            isAdmin: user.isAdmin === true,
            accountStatus: getEffectiveAccountStatus(user, now),
          },
        } as const;
      });

      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json(result);
    }
  );

  app.patch(
    '/api/owner/users/:userId/verification',
    (req, res, next) => void requireOwnerAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const actor = req.authUser;
      const targetParam = String(req.params['userId'] || '').trim();
      const body = (req.body || {}) as Record<string, unknown>;
      const hasIsVerified = typeof body['isVerified'] === 'boolean';
      const hasLabel = Object.hasOwn(body, 'verifiedSinceLabel');
      if (!hasIsVerified && !hasLabel) {
        res.status(400).json({ error: 'Provide isVerified or verifiedSinceLabel.' });
        return;
      }

      const result = await withStoreLock((store) => {
        const cleanQuery = targetParam.replace(/^@/, '').toLowerCase();
        const user = store.users.find(
          (u) =>
            u.id === targetParam ||
            u.username.toLowerCase() === cleanQuery ||
            u.email.trim().toLowerCase() === cleanQuery
        );
        if (!user) {
          return { errorStatus: 404, error: 'User account not found.' } as const;
        }
        const wasVerified = isVerifiedUserAccount(user);
        const nextVerified = hasIsVerified ? (body['isVerified'] as boolean) : wasVerified;
        if (user.id === OFFICIAL_CHANGELOG_USER_ID && !nextVerified) {
          return {
            errorStatus: 400,
            error: 'The official system account must remain verified.',
          } as const;
        }
        const now = Date.now();
        if (hasIsVerified) {
          user.isVerified = nextVerified;
          if (nextVerified && !wasVerified) {
            user.verifiedAtMs = now;
            user.verifiedByUserId = actor.id;
          } else if (!nextVerified) {
            user.verifiedAtMs = undefined;
            user.verifiedByUserId = undefined;
            user.verifiedSinceLabel = undefined;
          }
        }
        if (hasLabel) {
          user.verifiedSinceLabel = nextVerified
            ? sanitizeVerifiedSinceLabel(body['verifiedSinceLabel'])
            : undefined;
        }

        if (hasIsVerified && nextVerified !== wasVerified) {
          store.notifications.unshift({
            id: `ntf_${crypto.randomBytes(8).toString('hex')}`,
            userId: user.id,
            type: 'system',
            title: nextVerified ? 'Account verified' : 'Verification badge removed',
            message: nextVerified
              ? user.verifiedSinceLabel
                ? `Your profile now displays the blue Verified badge (${user.verifiedSinceLabel}).`
                : 'Your profile now displays the blue Verified badge.'
              : 'The blue Verified badge has been removed from your profile.',
            read: false,
            createdAtMs: now,
          });
        }

        return {
          user: {
            id: user.id,
            username: user.username,
            fullName: user.fullName,
            email: user.email,
            isVerified: isVerifiedUserAccount(user),
            verifiedAtMs: isVerifiedUserAccount(user) ? user.verifiedAtMs || user.createdAt : undefined,
            verifiedSinceLabel: isVerifiedUserAccount(user) ? user.verifiedSinceLabel || '' : '',
            accountStatus: getEffectiveAccountStatus(user, now),
          },
        } as const;
      });

      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json(result);
    }
  );

  const buildOfficialAccountPayload = (store: StoreData, official: StoredUser, now: number) => {
    const cfg = normalizePlatformConfig(store.platformConfig);
    const availableTeams = store.teams
      .filter((team) => isTeamEligibleForAffiliation(store, team, now))
      .map((team) => {
        const owner = store.users.find((u) => u.id === team.ownerId);
        const isOfficial = isOfficialTeamAccount(team, owner);
        const isVerified = isTeamVerifiedAccount(team, owner, now, cfg.globalProTrialExpiresAtMs);
        return {
          id: team.id,
          name: team.name,
          slug: getTeamSlugBase(team),
          logoUrl: team.avatarUrl || '',
          isOfficial,
          isVerified,
          officialBadge: getTeamOfficialBadge(team),
          ownedByLogtocard: team.ownerId === OFFICIAL_CHANGELOG_USER_ID,
        };
      })
      .sort((a, b) => {
        if (a.ownedByLogtocard !== b.ownedByLogtocard) return a.ownedByLogtocard ? -1 : 1;
        if (a.isOfficial !== b.isOfficial) return a.isOfficial ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

    const resolvedAffiliations = resolveUserAffiliations(store, official, now).map((aff) => {
      const team = store.teams.find((t) => t.id === aff.teamId);
      const owner = team ? store.users.find((u) => u.id === team.ownerId) : undefined;
      const isOfficial = team ? isOfficialTeamAccount(team, owner) : aff.badgeVariant !== 'business';
      const isVerified = team
        ? isTeamVerifiedAccount(team, owner, now, cfg.globalProTrialExpiresAtMs)
        : true;
      return {
        teamId: aff.teamId,
        teamName: aff.teamName,
        teamSlug: aff.teamSlug,
        teamLogoUrl: aff.avatarUrl || '',
        isOfficial,
        ...(isOfficial
          ? { officialBadge: aff.badgeVariant === 'officialSilver' ? ('silver' as const) : ('gold' as const) }
          : {}),
        isVerified,
      };
    });

    const affiliatedTeamIds = resolvedAffiliations.map((aff) => aff.teamId);

    return {
      account: {
        id: official.id,
        username: official.username,
        fullName: official.fullName,
        email: official.email,
        bio: official.bio || '',
        customWatermark: official.customWatermark || '',
        profilePhotoUrl: official.profilePhotoUrl || '',
        coverPhotoUrl: official.coverPhotoUrl || '',
        coverPhotoPosition:
          official.coverPhotoPosition === 'top' || official.coverPhotoPosition === 'bottom'
            ? official.coverPhotoPosition
            : 'center',
        socialLinks: {
          website: official.socialLinks?.website || '',
          x: official.socialLinks?.x || '',
          linkedin: official.socialLinks?.linkedin || '',
        },
        isVerified: true,
        verifiedSinceLabel: official.verifiedSinceLabel || '',
        preferredCardBadge: official.preferredCardBadge || null,
        affiliatedTeamIds,
        affiliations: resolvedAffiliations,
      },
      availableTeams,
    };
  };

  app.get(
    '/api/owner/official-account',
    (req, res, next) => void requirePrimaryOwnerAuth(req as AuthedRequest, res, next),
    async (_req: AuthedRequest, res: Response) => {
      const store = await withStoreLock((locked) => {
        ensureOfficialLogtocardAccount(locked);
        return locked;
      });
      const official = ensureOfficialLogtocardAccount(store).user;
      res.json(buildOfficialAccountPayload(store, official, Date.now()));
    }
  );

  app.patch(
    '/api/owner/official-account',
    (req, res, next) => void requirePrimaryOwnerAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const actor = req.authUser;
      const body = (req.body || {}) as Record<string, unknown>;

      const result = await withStoreLock((store) => {
        const official = ensureOfficialLogtocardAccount(store).user;
        const now = Date.now();

        const nextFullName = Object.hasOwn(body, 'fullName')
          ? typeof body['fullName'] === 'string'
            ? body['fullName'].trim().slice(0, 80)
            : ''
          : official.fullName;
        if (!nextFullName) {
          return { errorStatus: 400, error: 'Display name is required.' } as const;
        }

        const nextBio = Object.hasOwn(body, 'bio')
          ? typeof body['bio'] === 'string'
            ? body['bio'].trim().slice(0, 160)
            : ''
          : official.bio || '';

        const nextCustomWatermark = Object.hasOwn(body, 'customWatermark')
          ? typeof body['customWatermark'] === 'string'
            ? body['customWatermark'].trim().slice(0, 48)
            : ''
          : official.customWatermark || '';

        const nextProfilePhotoUrl = Object.hasOwn(body, 'profilePhotoUrl')
          ? typeof body['profilePhotoUrl'] === 'string'
            ? body['profilePhotoUrl'].trim().slice(0, 2048)
            : ''
          : official.profilePhotoUrl || '';
        if (nextProfilePhotoUrl && !isSafeImageUrl(nextProfilePhotoUrl)) {
          return {
            errorStatus: 400,
            error: 'Logo must use a secure HTTPS or LogToCard asset URL.',
          } as const;
        }

        const nextCoverPhotoUrl = Object.hasOwn(body, 'coverPhotoUrl')
          ? typeof body['coverPhotoUrl'] === 'string'
            ? body['coverPhotoUrl'].trim().slice(0, 2048)
            : ''
          : official.coverPhotoUrl || '';
        if (nextCoverPhotoUrl && !isSafeImageUrl(nextCoverPhotoUrl)) {
          return {
            errorStatus: 400,
            error: 'Cover image must use a secure HTTPS or LogToCard asset URL.',
          } as const;
        }

        let nextCoverPhotoPosition: 'top' | 'center' | 'bottom' =
          official.coverPhotoPosition === 'top' || official.coverPhotoPosition === 'bottom'
            ? official.coverPhotoPosition
            : 'center';
        if (Object.hasOwn(body, 'coverPhotoPosition')) {
          const rawPos = body['coverPhotoPosition'];
          if (rawPos !== 'top' && rawPos !== 'center' && rawPos !== 'bottom') {
            return {
              errorStatus: 400,
              error: 'Cover focus position must be top, center, or bottom.',
            } as const;
          }
          nextCoverPhotoPosition = rawPos;
        }

        let nextPreferredCardBadge = official.preferredCardBadge;
        if (Object.hasOwn(body, 'preferredCardBadge')) {
          const rawBadge = body['preferredCardBadge'];
          if (rawBadge === null || rawBadge === '' || rawBadge === 'auto') {
            nextPreferredCardBadge = undefined;
          } else {
            const normalizedBadge = normalizeCardBadgePreference(rawBadge);
            if (!normalizedBadge) {
              return {
                errorStatus: 400,
                error: 'Badge preference must be official, verified, pro, none, or auto.',
              } as const;
            }
            nextPreferredCardBadge = normalizedBadge;
          }
        }

        const socialLinksInput =
          typeof body['socialLinks'] === 'object' &&
          body['socialLinks'] !== null &&
          !Array.isArray(body['socialLinks'])
            ? (body['socialLinks'] as Record<string, unknown>)
            : null;
        if (Object.hasOwn(body, 'socialLinks') && !socialLinksInput) {
          return { errorStatus: 400, error: 'Social links must be an object.' } as const;
        }
        const normalizedSocialLinks = {
          website:
            socialLinksInput && Object.hasOwn(socialLinksInput, 'website')
              ? normalizePublicProfileLink(socialLinksInput['website'])
              : official.socialLinks?.website || '',
          x:
            socialLinksInput && Object.hasOwn(socialLinksInput, 'x')
              ? normalizePublicProfileLink(socialLinksInput['x'])
              : official.socialLinks?.x || '',
          linkedin:
            socialLinksInput && Object.hasOwn(socialLinksInput, 'linkedin')
              ? normalizePublicProfileLink(socialLinksInput['linkedin'])
              : official.socialLinks?.linkedin || '',
        };
        if (Object.values(normalizedSocialLinks).some((link) => link === null)) {
          return {
            errorStatus: 400,
            error: 'Social profile links must be valid HTTPS URLs.',
          } as const;
        }

        let nextAffiliatedTeamIds = getUserRawAffiliatedTeamIds(official);
        if (Object.hasOwn(body, 'affiliatedTeamIds')) {
          const rawTeamIds = body['affiliatedTeamIds'];
          if (!Array.isArray(rawTeamIds)) {
            return {
              errorStatus: 400,
              error: 'affiliatedTeamIds must be an array of team IDs.',
            } as const;
          }
          const seen = new Set<string>();
          const validated: string[] = [];
          for (const rawId of rawTeamIds) {
            if (typeof rawId !== 'string') continue;
            const cleanId = rawId.trim();
            if (!cleanId || seen.has(cleanId)) continue;
            const targetTeam = store.teams.find((t) => t.id === cleanId);
            if (!targetTeam) {
              return {
                errorStatus: 404,
                error: 'One or more selected teams could not be found.',
              } as const;
            }
            if (!isTeamEligibleForAffiliation(store, targetTeam, now)) {
              return {
                errorStatus: 400,
                error: `Team "${targetTeam.name}" must be a public Official or Verified Business team to affiliate.`,
              } as const;
            }
            seen.add(cleanId);
            validated.push(cleanId);
          }
          if (validated.length > MAX_TEAM_AFFILIATIONS) {
            return {
              errorStatus: 400,
              error: `You can attach up to ${MAX_TEAM_AFFILIATIONS} team affiliations.`,
            } as const;
          }
          nextAffiliatedTeamIds = validated;
        }

        official.fullName = nextFullName;
        official.bio = nextBio;
        official.customWatermark = nextCustomWatermark;
        official.profilePhotoUrl = nextProfilePhotoUrl;
        official.coverPhotoUrl = nextCoverPhotoUrl;
        official.coverPhotoPosition = nextCoverPhotoPosition;
        official.preferredCardBadge = nextPreferredCardBadge;
        official.socialLinks = {
          website: normalizedSocialLinks.website || '',
          x: normalizedSocialLinks.x || '',
          linkedin: normalizedSocialLinks.linkedin || '',
        };
        if (Object.hasOwn(body, 'verifiedSinceLabel')) {
          official.verifiedSinceLabel = sanitizeVerifiedSinceLabel(body['verifiedSinceLabel']);
        }
        official.isVerified = true;
        if (!official.verifiedAtMs) {
          official.verifiedAtMs = now;
        }
        official.verifiedByUserId = official.verifiedByUserId || actor.id;
        official.affiliatedTeamIds = nextAffiliatedTeamIds;
        official.affiliatedTeamId = nextAffiliatedTeamIds[0] || undefined;

        return buildOfficialAccountPayload(store, official, now);
      });

      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json(result);
    }
  );

  app.get(
    '/api/owner/teams',
    (req, res, next) => void requireOwnerAuth(req as AuthedRequest, res, next),
    async (_req: AuthedRequest, res: Response) => {
      const store = await readStoreAsync();
      const now = Date.now();
      const teams = store.teams
        .map((team) => {
          const owner = store.users.find((u) => u.id === team.ownerId);
          const seatPolicy = resolveTeamSeatPolicy(store, team, now);
          const serialized = serializeTeamForWorkspace(store, team, now);
          return {
            id: serialized.id,
            name: serialized.name,
            slug: serialized.slug,
            ownerId: serialized.ownerId,
            ownerUsername: owner?.username || '',
            ownedByLogtocard: team.ownerId === OFFICIAL_CHANGELOG_USER_ID,
            ownerPlan: seatPolicy.ownerPlan,
            memberCount: serialized.members.length,
            memberLimit: seatPolicy.memberLimit,
            baseMemberLimit: seatPolicy.baseMemberLimit,
            extraSeats: seatPolicy.extraSeats,
            officialSeatLimit: seatPolicy.officialSeatLimit,
            cardCount: serialized.cardCount,
            publicCardCount: serialized.publicCardCount,
            isPublic: serialized.isPublic,
            isOfficial: serialized.isOfficial,
            officialBadge: serialized.officialBadge,
            officialFunction: serialized.officialFunction,
            isAutoOfficial: isAutoOfficialTeam(team, owner),
            isVerified: serialized.isVerified,
            rawIsVerified: Boolean(team.isVerified),
            verifiedSinceLabel: team.verifiedSinceLabel || '',
            foundedLabel: team.foundedLabel || '',
            createdAtMs: team.createdAtMs,
          };
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      res.json({ teams });
    }
  );

  app.post(
    '/api/owner/teams/official',
    (req, res, next) => void requirePrimaryOwnerAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const actor = req.authUser;
      const body = (req.body || {}) as Record<string, unknown>;
      const name =
        typeof body['name'] === 'string'
          ? body['name'].trim().replace(/\s+/g, ' ').slice(0, 60)
          : '';
      if (name.length < 2) {
        res.status(400).json({ error: 'Official team name must be at least 2 characters.' });
        return;
      }
      const requestedSlug =
        typeof body['slug'] === 'string' && body['slug'].trim()
          ? body['slug'].trim()
          : name;
      const bio = typeof body['bio'] === 'string' ? body['bio'].trim().slice(0, 280) : '';
      const rawBadge = body['officialBadge'];
      if (rawBadge !== undefined && rawBadge !== 'gold' && rawBadge !== 'silver') {
        res.status(400).json({ error: 'Official seal color must be gold or silver.' });
        return;
      }
      const officialBadge: 'gold' | 'silver' = rawBadge === 'silver' ? 'silver' : 'gold';
      const hasFunction = Object.hasOwn(body, 'officialFunction') && body['officialFunction'] !== null && body['officialFunction'] !== '';
      const officialFunction = hasFunction
        ? normalizeOfficialTeamFunction(body['officialFunction'])
        : 'platform';
      if (hasFunction && !officialFunction) {
        res.status(400).json({
          error: 'Official function must be platform, changelogs, background_designer, or brand.',
        });
        return;
      }
      const assignToLogtocard = body['assignToLogtocard'] !== false;
      const hasCustomSeatLimit =
        Object.hasOwn(body, 'officialSeatLimit') &&
        body['officialSeatLimit'] !== undefined &&
        body['officialSeatLimit'] !== null &&
        body['officialSeatLimit'] !== '';
      const parsedSeatLimit = hasCustomSeatLimit ? Number(body['officialSeatLimit']) : undefined;
      if (
        hasCustomSeatLimit &&
        (!Number.isInteger(parsedSeatLimit) ||
          (parsedSeatLimit as number) < 1 ||
          (parsedSeatLimit as number) > 500)
      ) {
        res.status(400).json({ error: 'Official team seat limit must be a whole number between 1 and 500.' });
        return;
      }

      const result = await withStoreLock((store) => {
        const availability = checkTeamAvailability(store, name, requestedSlug, undefined, {
          allowReserved: true,
        });
        if (!availability.available) {
          return {
            errorStatus: availability.nameAvailable && availability.slugAvailable ? 400 : 409,
            error: availability.error || 'Team name or handle is unavailable.',
          } as const;
        }
        const now = Date.now();
        const ownerUser = assignToLogtocard
          ? ensureOfficialLogtocardAccount(store).user
          : store.users.find((u) => u.id === actor.id) || actor;

        const members: StoredTeam['members'] = [
          {
            userId: ownerUser.id,
            username: ownerUser.username,
            fullName: ownerUser.fullName,
            role: 'owner',
          },
        ];
        if (actor.id !== ownerUser.id) {
          members.push({
            userId: actor.id,
            username: actor.username,
            fullName: actor.fullName,
            role: 'owner',
          });
        }

        const created: StoredTeam = {
          id: `team_${crypto.randomBytes(8).toString('hex')}`,
          name,
          slug: availability.normalizedSlug,
          bio,
          isPublic: true,
          showMembersPublicly: true,
          allowJoinRequests: false,
          joinRequests: [],
          ownerId: ownerUser.id,
          members,
          ...(parsedSeatLimit ? { officialSeatLimit: parsedSeatLimit } : {}),
          brandKit: normalizeBrandKit({ brandName: name }, ''),
          officialBadge,
          officialFunction,
          createdAtMs: now,
        };
        store.teams.push(created);
        if (officialFunction === 'changelogs' || officialFunction === 'platform') {
          syncChangelogCardsIntoStore(store);
        }
        const seatPolicy = resolveTeamSeatPolicy(store, created, now);
        const serialized = serializeTeamForWorkspace(store, created, now, actor);
        return {
          team: {
            id: serialized.id,
            name: serialized.name,
            slug: serialized.slug,
            ownerId: serialized.ownerId,
            ownerUsername: ownerUser.username,
            ownedByLogtocard: ownerUser.id === OFFICIAL_CHANGELOG_USER_ID,
            ownerPlan: seatPolicy.ownerPlan,
            memberCount: serialized.members.length,
            memberLimit: seatPolicy.memberLimit,
            baseMemberLimit: seatPolicy.baseMemberLimit,
            extraSeats: seatPolicy.extraSeats,
            officialSeatLimit: seatPolicy.officialSeatLimit,
            cardCount: serialized.cardCount,
            publicCardCount: serialized.publicCardCount,
            isPublic: serialized.isPublic,
            isOfficial: serialized.isOfficial,
            officialBadge: serialized.officialBadge,
            officialFunction: serialized.officialFunction,
            isAutoOfficial: isAutoOfficialTeam(created, ownerUser),
            isVerified: serialized.isVerified,
            rawIsVerified: Boolean(created.isVerified),
            verifiedSinceLabel: created.verifiedSinceLabel || '',
            foundedLabel: created.foundedLabel || '',
            createdAtMs: created.createdAtMs,
          },
          workspaceTeam: serialized,
        } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.status(201).json(result);
    }
  );

  app.patch(
    '/api/owner/teams/:teamId/seats',
    (req, res, next) => void requireOwnerAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const actor = req.authUser;
      const teamId = String(req.params['teamId'] || '').trim();
      const body = (req.body || {}) as Record<string, unknown>;
      const hasOfficialLimit = Object.hasOwn(body, 'officialSeatLimit');
      const hasExtraSeats = Object.hasOwn(body, 'extraSeats');

      if (!hasOfficialLimit && !hasExtraSeats) {
        res.status(400).json({ error: 'Provide officialSeatLimit or extraSeats to update team seats.' });
        return;
      }

      if (hasOfficialLimit && body['officialSeatLimit'] !== null) {
        const val = Number(body['officialSeatLimit']);
        if (!Number.isInteger(val) || val < 1 || val > 500) {
          res.status(400).json({ error: 'Official team seat limit must be a whole number between 1 and 500.' });
          return;
        }
      }

      if (hasExtraSeats) {
        if (resolveUserRole(actor) !== 'owner') {
          res.status(403).json({ error: 'Only the primary platform owner can adjust paid extra seats.' });
          return;
        }
        const extraVal = Number(body['extraSeats']);
        if (!Number.isInteger(extraVal) || extraVal < 0 || extraVal > 500) {
          res.status(400).json({ error: 'Extra seats must be a whole number between 0 and 500.' });
          return;
        }
      }

      const result = await withStoreLock((store) => {
        const team = store.teams.find(
          (t) => t.id === teamId || getTeamSlugBase(t) === teamId.toLowerCase()
        );
        if (!team) {
          return { errorStatus: 404, error: 'Team not found.' } as const;
        }
        const now = Date.now();
        const owner = store.users.find((u) => u.id === team.ownerId);
        const isOfficial = isOfficialTeamAccount(team, owner);

        if (hasOfficialLimit) {
          if (!isOfficial) {
            return {
              errorStatus: 400,
              error: 'Admin-managed official seat caps only apply to Official Teams.',
            } as const;
          }
          const cfg = normalizePlatformConfig(store.platformConfig);
          const nextLimit =
            body['officialSeatLimit'] === null
              ? undefined
              : Number(body['officialSeatLimit']);
          const effectiveTarget = nextLimit ?? Math.max(1, cfg.officialTeamMemberLimit ?? 25);
          if (effectiveTarget < team.members.length) {
            return {
              errorStatus: 400,
              error: `Seat limit cannot be below the ${team.members.length} current team member${team.members.length === 1 ? '' : 's'}.`,
            } as const;
          }
          team.officialSeatLimit = nextLimit;
        }

        if (hasExtraSeats) {
          if (isOfficial) {
            return {
              errorStatus: 400,
              error: 'Official teams use officialSeatLimit rather than paid extra seats.',
            } as const;
          }
          const nextExtra = Number(body['extraSeats']);
          const cfg = normalizePlatformConfig(store.platformConfig);
          const base = Math.max(2, cfg.businessTeamMemberLimit || 5);
          if (base + nextExtra < team.members.length) {
            return {
              errorStatus: 400,
              error: `Seat capacity cannot be below the ${team.members.length} current team member${team.members.length === 1 ? '' : 's'}.`,
            } as const;
          }
          team.extraSeats = nextExtra;
        }

        const seatPolicy = resolveTeamSeatPolicy(store, team, now);
        const serialized = serializeTeamForWorkspace(store, team, now);
        return {
          team: {
            id: serialized.id,
            name: serialized.name,
            slug: serialized.slug,
            ownerId: serialized.ownerId,
            ownerUsername: owner?.username || '',
            ownedByLogtocard: team.ownerId === OFFICIAL_CHANGELOG_USER_ID,
            ownerPlan: seatPolicy.ownerPlan,
            memberCount: serialized.members.length,
            memberLimit: seatPolicy.memberLimit,
            baseMemberLimit: seatPolicy.baseMemberLimit,
            extraSeats: seatPolicy.extraSeats,
            officialSeatLimit: seatPolicy.officialSeatLimit,
            cardCount: serialized.cardCount,
            publicCardCount: serialized.publicCardCount,
            isPublic: serialized.isPublic,
            isOfficial: serialized.isOfficial,
            officialBadge: serialized.officialBadge,
            officialFunction: serialized.officialFunction,
            isAutoOfficial: isAutoOfficialTeam(team, owner),
            isVerified: serialized.isVerified,
            rawIsVerified: Boolean(team.isVerified),
            verifiedSinceLabel: team.verifiedSinceLabel || '',
            createdAtMs: team.createdAtMs,
          },
        } as const;
      });

      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json(result);
    }
  );

  app.patch(
    '/api/owner/teams/:teamId/verification',
    (req, res, next) => void requireOwnerAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const actor = req.authUser;
      const teamId = String(req.params['teamId'] || '').trim();
      const body = (req.body || {}) as Record<string, unknown>;
      const hasIsVerified = typeof body['isVerified'] === 'boolean';
      const hasLabel = Object.hasOwn(body, 'verifiedSinceLabel');
      const hasFoundedLabel = Object.hasOwn(body, 'foundedLabel');
      const hasIsOfficial = typeof body['isOfficial'] === 'boolean';
      const hasOfficialBadgeField = Object.hasOwn(body, 'officialBadge');
      const hasOfficialFunction = Object.hasOwn(body, 'officialFunction');
      const hasAssignToLogtocard = typeof body['assignToLogtocard'] === 'boolean';
      const rawOfficialBadge = body['officialBadge'];
      if (
        hasOfficialBadgeField &&
        rawOfficialBadge !== 'gold' &&
        rawOfficialBadge !== 'silver'
      ) {
        res.status(400).json({ error: 'Official seal color must be gold or silver.' });
        return;
      }
      let nextOfficialFunctionValue: OfficialTeamFunctionValue | undefined;
      if (hasOfficialFunction) {
        const rawFn = body['officialFunction'];
        if (rawFn !== null && rawFn !== '') {
          const parsedFn = normalizeOfficialTeamFunction(rawFn);
          if (!parsedFn) {
            res.status(400).json({
              error:
                'Official function must be platform, changelogs, background_designer, or brand.',
            });
            return;
          }
          nextOfficialFunctionValue = parsedFn;
        }
      }
      const hasOfficialBadge = rawOfficialBadge === 'gold' || rawOfficialBadge === 'silver';
      if (
        !hasIsVerified &&
        !hasLabel &&
        !hasFoundedLabel &&
        !hasIsOfficial &&
        !hasOfficialBadge &&
        !hasOfficialFunction &&
        !hasAssignToLogtocard
      ) {
        res.status(400).json({
          error:
            'Provide isVerified, verifiedSinceLabel, foundedLabel, isOfficial, officialBadge, officialFunction, or assignToLogtocard.',
        });
        return;
      }

      if (
        (hasIsOfficial || hasOfficialBadge || hasOfficialFunction || hasAssignToLogtocard) &&
        resolveUserRole(actor) !== 'owner'
      ) {
        res.status(403).json({
          error: 'Only the owner can change official team status or badges.',
        });
        return;
      }

      const result = await withStoreLock((store) => {
        const team = store.teams.find(
          (t) => t.id === teamId || getTeamSlugBase(t) === teamId.toLowerCase()
        );
        if (!team) {
          return { errorStatus: 404, error: 'Team not found.' } as const;
        }
        const now = Date.now();
        const cfg = normalizePlatformConfig(store.platformConfig);

        if (hasAssignToLogtocard) {
          if (body['assignToLogtocard'] === true) {
            const logtocardAccount = ensureOfficialLogtocardAccount(store).user;
            team.ownerId = OFFICIAL_CHANGELOG_USER_ID;
            if (!team.officialBadge) {
              team.officialBadge = 'gold';
            }
            team.allowJoinRequests = false;
            if (!team.members.some((m) => m.userId === OFFICIAL_CHANGELOG_USER_ID)) {
              team.members.unshift({
                userId: logtocardAccount.id,
                username: logtocardAccount.username,
                fullName: logtocardAccount.fullName,
                role: 'owner',
              });
            }
            if (!team.members.some((m) => m.userId === actor.id)) {
              team.members.push({
                userId: actor.id,
                username: actor.username,
                fullName: actor.fullName,
                role: 'owner',
              });
            }
          } else if (team.ownerId === OFFICIAL_CHANGELOG_USER_ID) {
            const fallbackOwner = store.users.find((u) => u.id === actor.id) || actor;
            team.ownerId = fallbackOwner.id;
            const actorMember = team.members.find((m) => m.userId === fallbackOwner.id);
            if (actorMember) {
              actorMember.role = 'owner';
            } else {
              team.members.unshift({
                userId: fallbackOwner.id,
                username: fallbackOwner.username,
                fullName: fallbackOwner.fullName,
                role: 'owner',
              });
            }
            team.members = team.members.filter((m) => m.userId !== OFFICIAL_CHANGELOG_USER_ID);
          }
        }

        const owner = store.users.find((u) => u.id === team.ownerId);
        const ownerPlan = owner
          ? getEffectiveUserPlan(owner, now, cfg.globalProTrialExpiresAtMs)
          : 'free';

        const nextVerified = hasIsVerified
          ? (body['isVerified'] as boolean)
          : Boolean(team.isVerified);

        if (nextVerified && ownerPlan !== 'business') {
          return {
            errorStatus: 400,
            error: 'Team verification requires the team owner to be on the Business plan.',
          } as const;
        }

        const autoOfficial = isAutoOfficialTeam(team, owner);
        const wasOfficial = isOfficialTeamAccount(team, owner);
        const previousBadgeColor = getTeamOfficialBadge(team);
        if (hasIsOfficial) {
          if (body['isOfficial'] === true) {
            team.officialBadge = (hasOfficialBadge ? rawOfficialBadge : previousBadgeColor) as
              | 'gold'
              | 'silver';
          } else if (autoOfficial) {
            return {
              errorStatus: 400,
              error:
                'The team owned by the primary platform owner account is always the Official Team.',
            } as const;
          } else {
            team.officialBadge = undefined;
            team.officialFunction = undefined;
          }
        } else if (hasOfficialBadge) {
          team.officialBadge = rawOfficialBadge as 'gold' | 'silver';
        }
        const nextOfficial = isOfficialTeamAccount(team, owner);
        const nextBadgeColor = getTeamOfficialBadge(team);

        if (hasOfficialFunction) {
          team.officialFunction = nextOfficial ? nextOfficialFunctionValue : undefined;
        }
        if (hasOfficialFunction || hasAssignToLogtocard || hasIsOfficial) {
          syncChangelogCardsIntoStore(store);
        }

        if (nextOfficial !== wasOfficial) {
          createNotification(store, {
            userId: team.ownerId,
            type: 'team_updated',
            title: nextOfficial
              ? `${team.name} is now an Official Team`
              : `${team.name} official status removed`,
            message: nextOfficial
              ? `${team.name} now displays the ${nextBadgeColor} official seal on its profile.`
              : `The official seal was removed from ${team.name}.`,
            referenceId: team.id,
          });
        } else if (nextOfficial && nextBadgeColor !== previousBadgeColor) {
          createNotification(store, {
            userId: team.ownerId,
            type: 'team_updated',
            title: `${team.name} official seal updated`,
            message: `${team.name} now displays the ${nextBadgeColor} official seal.`,
            referenceId: team.id,
          });
        }

        const wasVerified = Boolean(team.isVerified);
        if (hasIsVerified) {
          team.isVerified = nextVerified;
          if (nextVerified && !wasVerified) {
            team.verifiedAtMs = now;
            team.verifiedByUserId = actor.id;
          } else if (!nextVerified) {
            team.verifiedAtMs = undefined;
            team.verifiedByUserId = undefined;
            team.verifiedSinceLabel = undefined;
          }
        }
        if (hasLabel) {
          team.verifiedSinceLabel = nextVerified
            ? sanitizeVerifiedSinceLabel(body['verifiedSinceLabel'])
            : undefined;
        }
        if (hasFoundedLabel) {
          team.foundedLabel = sanitizeFoundedLabel(body['foundedLabel']);
        }

        if (hasIsVerified && nextVerified !== wasVerified) {
          createNotification(store, {
            userId: team.ownerId,
            type: 'team_updated',
            title: nextVerified ? `${team.name} verified` : `${team.name} verification removed`,
            message: nextVerified
              ? team.verifiedSinceLabel
                ? `${team.name} now displays the Verified Business Team badge (${team.verifiedSinceLabel}).`
                : `${team.name} now displays the Verified Business Team badge.`
              : `The Verified Business Team badge was removed from ${team.name}.`,
            referenceId: team.id,
          });
        }

        return {
          team: {
            id: team.id,
            name: team.name,
            slug: getTeamSlugBase(team),
            ownerUsername: owner?.username || '',
            ownedByLogtocard: team.ownerId === OFFICIAL_CHANGELOG_USER_ID,
            ownerPlan,
            isOfficial: isOfficialTeamAccount(team, owner),
            officialBadge: getTeamOfficialBadge(team),
            officialFunction: isOfficialTeamAccount(team, owner)
              ? normalizeOfficialTeamFunction(team.officialFunction)
              : undefined,
            isAutoOfficial: isAutoOfficialTeam(team, owner),
            isVerified: isTeamVerifiedAccount(team, owner, now, cfg.globalProTrialExpiresAtMs),
            verifiedSinceLabel: team.verifiedSinceLabel || '',
            foundedLabel: team.foundedLabel || '',
          },
        } as const;
      });

      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json(result);
    }
  );

  app.get(
    '/api/owner/appeals',
    (req, res, next) => void requireStaffAuth(req as AuthedRequest, res, next),
    async (_req: AuthedRequest, res: Response) => {
      const store = await readStoreAsync();
      const appeals = [...(store.appeals || [])].sort(
        (a, b) => b.createdAtMs - a.createdAtMs
      );
      res.json({ appeals });
    }
  );

  app.patch(
    '/api/owner/appeals/:id',
    (req, res, next) => void requireModerationAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const adminUserId = req.authUser.id;
      const id = String(req.params['id'] || '');
      const body = (req.body || {}) as Record<string, unknown>;
      const decision =
        typeof body['decision'] === 'string' ? body['decision'].trim().toLowerCase() : '';
      const adminNote =
        typeof body['adminNote'] === 'string' ? body['adminNote'].trim().slice(0, 400) : '';
      if (decision !== 'approved' && decision !== 'rejected') {
        res.status(400).json({ error: 'Decision must be approved or rejected.' });
        return;
      }

      const result = await withStoreLock((store) => {
        const appeal = (store.appeals || []).find((a) => a.id === id);
        if (!appeal) return { errorStatus: 404, error: 'Appeal not found.' } as const;
        if (appeal.status !== 'pending') {
          return { errorStatus: 409, error: 'This appeal has already been reviewed.' } as const;
        }
        const now = Date.now();
        appeal.status = decision;
        appeal.adminNote = adminNote || undefined;
        appeal.reviewedAtMs = now;
        appeal.reviewedByUserId = adminUserId;

        const targetUser = store.users.find((u) => u.id === appeal.userId);
        if (targetUser) {
          if (decision === 'approved') {
            targetUser.accountStatus = 'active';
            targetUser.autoSuspended = false;
            targetUser.moderationReason = '';
            targetUser.suspendedUntilMs = null;
            targetUser.moderatedAtMs = now;
            targetUser.moderatedByUserId = adminUserId;
            targetUser.reportsResetAtMs = now;
            for (const r of store.reports || []) {
              const matches =
                r.targetUserId === targetUser.id ||
                (r.targetType === 'user' &&
                  r.targetId.replace(/^@/, '').toLowerCase() === targetUser.username.toLowerCase());
              if (matches && r.status === 'open') {
                r.status = 'resolved';
                r.reviewedAtMs = now;
              }
            }
            store.notifications.unshift({
              id: `ntf_${crypto.randomBytes(8).toString('hex')}`,
              userId: targetUser.id,
              type: 'system',
              title: 'Appeal approved',
              message: adminNote
                ? `Your account has been reinstated. Note: ${adminNote}`
                : 'Your appeal was approved and your account has been reinstated.',
              read: false,
              referenceId: appeal.id,
              createdAtMs: now,
            });
          } else {
            store.notifications.unshift({
              id: `ntf_${crypto.randomBytes(8).toString('hex')}`,
              userId: targetUser.id,
              type: 'system',
              title: 'Appeal declined',
              message: adminNote
                ? `Your appeal was declined. Note: ${adminNote}`
                : 'Your appeal was declined after administrator review.',
              read: false,
              referenceId: appeal.id,
              createdAtMs: now,
            });
          }
        }
        return { appeal } as const;
      });

      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      res.json(result);
    }
  );

  // Publish a new Changelog release + automatically generate its public Explore Announcement Card
  app.post(
    '/api/owner/changelogs',
    (req, res, next) => void requirePrimaryOwnerAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const rawVersion =
        typeof body['version'] === 'string' ? body['version'].trim().slice(0, 20) : '';
      const title =
        typeof body['title'] === 'string' ? body['title'].trim().slice(0, 120) : '';
      const summary =
        typeof body['summary'] === 'string' ? body['summary'].trim().slice(0, 500) : '';
      const cardQuoteInput =
        typeof body['cardQuote'] === 'string' ? body['cardQuote'].trim().slice(0, 260) : '';
      const themeRaw = typeof body['theme'] === 'string' ? body['theme'] : 'pro-obsidian-brass';
      const fontRaw = typeof body['font'] === 'string' ? body['font'] : 'fraunces';

      if (rawVersion.length < 2 || title.length < 4 || summary.length < 8) {
        res.status(400).json({
          error: 'Version (e.g. v2.9), title (4+ chars), and summary (8+ chars) are required.',
        });
        return;
      }

      const version = rawVersion.startsWith('v') || rawVersion.startsWith('V')
        ? `v${rawVersion.slice(1)}`
        : `v${rawVersion}`;
      const cardTheme: StoredCardTheme = VALID_THEMES.has(themeRaw)
        ? (themeRaw as StoredCardTheme)
        : 'pro-obsidian-brass';
      const cardFont: StoredCardFont = VALID_FONTS.has(fontRaw)
        ? (fontRaw as StoredCardFont)
        : 'fraunces';

      const now = Date.now();
      const dateLabel = new Date(now).toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
      });
      const release: StoredChangelogRelease = {
        version,
        dateLabel,
        title,
        summary,
        cardQuote: (cardQuoteInput || `${title} — ${summary}`).slice(0, 260),
        cardTheme,
        cardFont,
        cardBadge: `RELEASE ${version.toUpperCase()}`,
        releasedAtMs: now,
      };

      const cardId = buildChangelogCardId(version);
      const publishedCard = await withStoreLock((store) => {
        store.customChangelogs = [
          release,
          ...(store.customChangelogs || []).filter(
            (c) => c.version.toLowerCase() !== version.toLowerCase()
          ),
        ];
        // Replace card with updated content if republishing same version
        store.cards = store.cards.filter((c) => c.id !== cardId);
        syncChangelogCardsIntoStore(store);
        return store.cards.find((c) => c.id === cardId);
      });

      res.status(201).json({ release, card: publishedCard });
    }
  );

  app.get(
    '/api/owner/retention/cleanup',
    (req, res, next) => void requirePrimaryOwnerAuth(req as AuthedRequest, res, next),
    async (_req: AuthedRequest, res: Response) => {
      const store = await readStoreAsync();
      res.json({
        jobs: store.retentionCleanupJobs.slice(0, 500),
      });
    }
  );

  app.post(
    '/api/owner/retention/cleanup/:id/retry',
    (req, res, next) => void requirePrimaryOwnerAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      const id = String(req.params['id'] || '');
      const result = await withStoreLock((store) => {
        const job = store.retentionCleanupJobs.find((item) => item.id === id);
        if (!job) return { errorStatus: 404, error: 'Cleanup job not found.' } as const;
        if (job.status !== 'failed') {
          return { errorStatus: 409, error: 'Only failed cleanup jobs can be retried.' } as const;
        }
        job.status = 'pending';
        job.attempts = 0;
        job.nextAttemptAtMs = Date.now();
        job.lastError = undefined;
        return { job } as const;
      });
      if ('error' in result) {
        res.status(result.errorStatus ?? 400).json({ error: result.error });
        return;
      }
      await runRetentionMaintenance();
      const store = await readStoreAsync();
      res.json({
        job: store.retentionCleanupJobs.find((item) => item.id === id) || result.job,
      });
    }
  );

  registerCreditRoutes(app, {
    readStoreAsync,
    withStoreLock,
    requireAuth,
    requireOwnerAuth,
    requirePrimaryOwnerAuth,
    runRetentionMaintenance,
  });

  // --- Public & Authenticated Scratch Cards API ---
  app.get(
    '/api/scratch',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      const store = await readStoreAsync();
      const now = Date.now();
      const list = (store.scratchCards || [])
        .filter(
          (item) =>
            item.ownerId === req.authUser?.id &&
            (item.expiresAtMs === null || item.expiresAtMs > now)
        )
        .sort((a, b) => (b.updatedAtMs || b.createdAtMs) - (a.updatedAtMs || a.createdAtMs))
        .slice(0, 50)
        .map((card) => sanitizeScratchCardForResponse(card, store));
      res.json({ scratchCards: list });
    }
  );

  app.post('/api/scratch/history', async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawItems = Array.isArray(body['items']) ? body['items'].slice(0, 50) : [];
    const tokensById = new Map<string, string[]>();
    for (const entry of rawItems) {
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as Record<string, unknown>;
      const id = typeof obj['id'] === 'string' ? obj['id'].replace(/[^a-zA-Z0-9_-]/g, '') : '';
      const editToken = typeof obj['editToken'] === 'string' ? obj['editToken'].trim() : '';
      if (id && editToken) {
        const list = tokensById.get(id) || [];
        if (list.length < 5) {
          list.push(editToken);
          tokensById.set(id, list);
        }
      }
    }

    let authedUserId: string | undefined;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const payload = verifyToken(authHeader.slice(7).trim());
      if (payload) authedUserId = payload.uid;
    }

    const store = await readStoreAsync();
    const now = Date.now();
    const results: Array<{
      scratchCard: Omit<StoredScratchCard, 'editKey'>;
      canEdit: boolean;
      canManageVisibility: boolean;
      isExpired: boolean;
    }> = [];

    for (const item of store.scratchCards || []) {
      const ownedByUser = Boolean(authedUserId && item.ownerId === authedUserId);
      const candidateTokens = tokensById.get(item.id) || [];
      const tokenMatch = candidateTokens.some((tok) =>
        scratchEditTokenMatches(item.editKey, tok)
      );
      if (!ownedByUser && !tokenMatch) continue;
      const isExpired = item.expiresAtMs !== null && now >= item.expiresAtMs;
      results.push({
        scratchCard: sanitizeScratchCardForResponse(item),
        canEdit: !isExpired && (ownedByUser || tokenMatch),
        canManageVisibility: !isExpired && ownedByUser,
        isExpired,
      });
    }

    results.sort(
      (a, b) =>
        (b.scratchCard.updatedAtMs || b.scratchCard.createdAtMs) -
        (a.scratchCard.updatedAtMs || a.scratchCard.createdAtMs)
    );
    res.setHeader('Cache-Control', 'no-store');
    res.json({ entries: results.slice(0, 50) });
  });

  app.post('/api/scratch', async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const revealMessage =
      typeof body['revealMessage'] === 'string' ? body['revealMessage'].trim().slice(0, 600) : '';
    if (!revealMessage) {
      res.status(400).json({ error: 'Please write a message to reveal under the scratch foil.' });
      return;
    }

    const coverPromptRaw =
      typeof body['coverPrompt'] === 'string' ? body['coverPrompt'].trim().slice(0, 90) : '';
    const coverPrompt = coverPromptRaw || 'Scratch to reveal';
    const headerBadgeRaw =
      typeof body['headerBadge'] === 'string' ? body['headerBadge'].trim().slice(0, 40) : '';
    const headerBadge = headerBadgeRaw || undefined;
    const redeemCode = normalizeScratchRedeemCode(body['redeemCode']);
    const attribution =
      typeof body['attribution'] === 'string' ? body['attribution'].trim().slice(0, 64) : '';
    const themeRaw = typeof body['theme'] === 'string' ? body['theme'] : 'midnight-dark';
    const theme: StoredCardTheme = VALID_THEMES.has(themeRaw as StoredCardTheme)
      ? (themeRaw as StoredCardTheme)
      : 'midnight-dark';
    const fontRaw = typeof body['font'] === 'string' ? body['font'] : 'sans';
    const font: StoredCardFont = VALID_FONTS.has(fontRaw as StoredCardFont)
      ? (fontRaw as StoredCardFont)
      : 'sans';
    const aspectRatio: StoredCardAspectRatio =
      body['aspectRatio'] === '4:5' || body['aspectRatio'] === '16:9' || body['aspectRatio'] === '9:16'
        ? body['aspectRatio']
        : '1:1';
    const foilStyle = normalizeScratchFoilStyle(body['foilStyle']);
    const logoVariant: StoredLogoVariant =
      body['logoVariant'] === 'stack' ||
      body['logoVariant'] === 'fold' ||
      body['logoVariant'] === 'seal'
        ? body['logoVariant']
        : 'fan';
    const layout =
      body['layout'] && typeof body['layout'] === 'object'
        ? normalizeLayout(body['layout'] as Partial<StoredCardLayout>)
        : undefined;
    const requestedVisibility =
      body['visibility'] === 'private' ||
      body['visibility'] === 'close_friends' ||
      body['visibility'] === 'early_access'
        ? body['visibility']
        : 'public';

    const idempotencyKey =
      typeof body['idempotencyKey'] === 'string' && body['idempotencyKey'].trim()
        ? body['idempotencyKey'].trim().slice(0, 128)
        : undefined;

    let verifiedTokenPayload: TokenPayload | null = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      verifiedTokenPayload = verifyToken(authHeader.slice(7).trim());
    }

    if (!verifiedTokenPayload && requestedVisibility !== 'public') {
      res.status(401).json({ error: 'Sign in to create a private or Close Friends scratch card.' });
      return;
    }

    const now = Date.now();
    const guestHoursRaw =
      typeof body['guestHours'] === 'number' && Number.isFinite(body['guestHours'])
        ? Math.min(24, Math.max(1, Math.round(body['guestHours'])))
        : 24;

    if (!verifiedTokenPayload) {
      if (redeemCode) {
        res.status(403).json({
          error: 'Only administrators can attach redeem codes to scratch cards.',
        });
        return;
      }
      const editKey = crypto.randomBytes(16).toString('hex');
      const scratchCard: StoredScratchCard = {
        id: `scr_${crypto.randomBytes(6).toString('hex')}`,
        ownerId: undefined,
        ownerUsername: undefined,
        isGuest: true,
        visibility: requestedVisibility,
        editKey,
        coverPrompt,
        headerBadge,
        ...normalizeScratchOptions(body),
        foilStyle,
        logoVariant,
        revealMessage,
        attribution,
        theme,
        font,
        aspectRatio,
        layout,
        scratchedCount: 0,
        createdAtMs: now,
        updatedAtMs: now,
        expiresAtMs: now + guestHoursRaw * 60 * 60 * 1000,
      };
      await withStoreLock((store) => {
        if (!Array.isArray(store.scratchCards)) store.scratchCards = [];
        store.scratchCards.unshift(scratchCard);
      });
      res.status(201).json({
        scratchCard: sanitizeScratchCardForResponse(scratchCard),
        editToken: editKey,
      });
      return;
    }

    const authedUid = verifiedTokenPayload.uid;
    const outcome = await withStoreLock((store) => {
      let resolvedUser = store.users.find((u) => u.id === authedUid);
      if (!resolvedUser && verifiedTokenPayload?.un) {
        resolvedUser = hydrateUserFromToken(verifiedTokenPayload);
        store.users.push(resolvedUser);
      }
      if (!resolvedUser) {
        return { errorStatus: 401, error: 'Account not found.' } as const;
      }
      ensureUserCreditsInitialized(store, resolvedUser, now);
      if (redeemCode && !isOwnerAccount(resolvedUser)) {
        return {
          errorStatus: 403,
          error: 'Only administrators can attach redeem codes to scratch cards.',
        } as const;
      }
      if (!Array.isArray(store.scratchCards)) store.scratchCards = [];

      if (idempotencyKey) {
        const existingTxn = store.creditLedger.find(
          (t) =>
            t.userId === resolvedUser!.id &&
            t.type === 'card_create' &&
            t.idempotencyKey === idempotencyKey &&
            t.status === 'completed'
        );
        if (existingTxn) {
          const existingScratch = store.scratchCards.find(
            (s) => s.id === existingTxn.referenceId
          );
          if (existingScratch) {
            return {
              scratchCard: existingScratch,
              creditSummary: getUserCreditSummary(store, resolvedUser.id, now),
              deduplicated: true,
            } as const;
          }
        }
      }

      const cfg = normalizePlatformConfig(store.platformConfig);
      const effectivePlan = getEffectiveUserPlan(
        resolvedUser,
        now,
        cfg.globalProTrialExpiresAtMs
      );
      if (
        !isPaidPlan(effectivePlan) &&
        cardUsesProFeatures({ theme, font, layout })
      ) {
        return {
          errorStatus: 403,
          error:
            'Premium themes, fonts, and Pro layout alignment options require a Pro or Business workspace.',
        } as const;
      }

      const personalCardCount = store.cards.filter(
        (c) => c.ownerId === resolvedUser!.id && !c.teamId
      ).length;
      const personalScratchCount = store.scratchCards.filter(
        (s) => !s.isGuest && s.ownerId === resolvedUser!.id
      ).length;
      const storageLimit = getPlanStorageLimit(effectivePlan, cfg);
      if (personalCardCount + personalScratchCount >= storageLimit) {
        const planLabel =
          effectivePlan === 'business'
            ? 'Business'
            : effectivePlan === 'pro'
              ? 'Pro'
              : 'Free';
        return {
          errorStatus: 403,
          error: isPaidPlan(effectivePlan)
            ? `You have reached the ${storageLimit}-card ${planLabel} storage limit.`
            : `Free supports up to ${storageLimit} saved cards. Remove an older card or upgrade to Pro/Business to store more.`,
        } as const;
      }

      const scratchId = `scr_${crypto.randomBytes(6).toString('hex')}`;
      const charge = chargeUserCredits(store, {
        userId: resolvedUser.id,
        amount: cfg.cardCreateCost,
        type: 'card_create',
        description: 'Created new scratch card',
        referenceId: scratchId,
        idempotencyKey,
        now,
        metadata: { scratchCardId: scratchId },
      });
      if (!charge.ok) {
        return { errorStatus: charge.status, error: charge.error } as const;
      }

      const retention = computeInitialCardRetention(store, resolvedUser, now);
      const scratchCard: StoredScratchCard = {
        id: scratchId,
        ownerId: resolvedUser.id,
        ownerUsername: resolvedUser.username,
        isGuest: false,
        visibility: requestedVisibility,
        coverPrompt,
        headerBadge,
        ...normalizeScratchOptions(body),
        foilStyle,
        logoVariant,
        revealMessage,
        redeemCode,
        attribution,
        theme,
        font,
        aspectRatio,
        layout,
        scratchedCount: 0,
        createdAtMs: now,
        updatedAtMs: now,
        expiresAtMs: retention.expiresAtMs,
        retentionDays: retention.retentionDays,
        proTrialExpiresAtMs: getEffectiveProTrialExpiresAtMs(
          resolvedUser,
          now,
          cfg.globalProTrialExpiresAtMs
        ),
      };
      store.scratchCards.unshift(scratchCard);
      return {
        scratchCard,
        creditSummary: getUserCreditSummary(store, resolvedUser.id, now),
        deduplicated: false,
      } as const;
    });

    if ('error' in outcome) {
      res.status(outcome.errorStatus ?? 400).json({ error: outcome.error });
      return;
    }

    res.status(outcome.deduplicated ? 200 : 201).json({
      scratchCard: sanitizeScratchCardForResponse(outcome.scratchCard),
      creditSummary: outcome.creditSummary,
      deduplicated: outcome.deduplicated,
    });
  });

  app.post(
    '/api/scratch/:id/renew',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const userId = req.authUser.id;
      const scratchCardId = String(req.params['id'] || '').replace(/[^a-zA-Z0-9_-]/g, '');
      const body = (req.body || {}) as Record<string, unknown>;
      const idempotencyKey =
        typeof body['idempotencyKey'] === 'string' && body['idempotencyKey'].trim()
          ? body['idempotencyKey'].trim().slice(0, 128)
          : undefined;

      const outcome = await withStoreLock((store) =>
        renewScratchCardRetention(store, {
          userId,
          scratchCardId,
          idempotencyKey,
        })
      );
      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json({
        scratchCard: sanitizeScratchCardForResponse(outcome.scratchCard),
        transaction: outcome.transaction,
        creditSummary: outcome.creditSummary,
        deduplicated: outcome.deduplicated,
      });
    }
  );

  app.get('/api/scratch/:id', async (req: Request, res: Response) => {
    const id = String(req.params['id'] || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const authorization = req.headers.authorization;
    const token = authorization?.startsWith('Bearer ') ? verifyToken(authorization.slice(7).trim()) : null;
    const userId = token?.uid;
    const store = await readStoreAsync();
    const item = (store.scratchCards || []).find((entry) => entry.id === id);
    if (!item || !canViewScratchCard(store, item, userId)) {
      res.status(404).json({ error: 'Scratch card not found or access denied.' });
      return;
    }
    const now = Date.now();
    if (item.expiresAtMs !== null && now >= item.expiresAtMs) {
      res.status(410).json({
        error: item.isGuest
          ? 'This temporary scratch card has expired after its guest window.'
          : 'This scratch card has expired.',
        expired: true,
        isGuest: item.isGuest,
        expiresAtMs: item.expiresAtMs,
      });
      return;
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ scratchCard: sanitizeScratchCardForResponse(item, store) });
  });

  app.patch(
    '/api/scratch/:id/visibility',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const id = String(req.params['id'] || '').replace(/[^a-zA-Z0-9_-]/g, '');
      const body = (req.body || {}) as Record<string, unknown>;
      const visibility = body['visibility'];
      if (
        visibility !== 'public' &&
        visibility !== 'private' &&
        visibility !== 'close_friends' &&
        visibility !== 'early_access'
      ) {
        res.status(400).json({ error: 'Choose a valid card visibility.' });
        return;
      }
      const outcome = await withStoreLock((store) => {
        const card = (store.scratchCards || []).find((entry) => entry.id === id);
        if (!card || card.ownerId !== req.authUser?.id) return { status: 404 as const };
        if (card.expiresAtMs !== null && Date.now() >= card.expiresAtMs) {
          return { status: 410 as const };
        }
        card.visibility = visibility;
        card.updatedAtMs = Date.now();
        return { status: 200 as const, scratchCard: sanitizeScratchCardForResponse(card) };
      });
      if (outcome.status === 404) {
        res.status(404).json({ error: 'Scratch card not found.' });
        return;
      }
      if (outcome.status === 410) {
        res.status(410).json({ error: 'This scratch card has expired.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store');
      res.json({ scratchCard: outcome.scratchCard });
    }
  );

  app.put('/api/scratch/:id', async (req: Request, res: Response) => {
    const id = String(req.params['id'] || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const body = (req.body || {}) as Record<string, unknown>;
    const requestedVisibility = body['visibility'];
    if (
      requestedVisibility !== undefined &&
      requestedVisibility !== 'public' &&
      requestedVisibility !== 'private' &&
      requestedVisibility !== 'close_friends' &&
      requestedVisibility !== 'early_access'
    ) {
      res.status(400).json({ error: 'Choose a valid card visibility.' });
      return;
    }
    const revealMessage =
      typeof body['revealMessage'] === 'string' ? body['revealMessage'].trim().slice(0, 600) : '';
    if (!revealMessage) {
      res.status(400).json({ error: 'Please write the message you want revealed under the scratch foil.' });
      return;
    }

    let authedUserId: string | undefined;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const payload = verifyToken(authHeader.slice(7).trim());
      if (payload) authedUserId = payload.uid;
    }
    const editTokenHeader =
      typeof req.headers['x-scratch-edit-token'] === 'string'
        ? req.headers['x-scratch-edit-token']
        : body['editToken'];

    const coverPromptRaw =
      typeof body['coverPrompt'] === 'string' ? body['coverPrompt'].trim().slice(0, 90) : '';
    const coverPrompt = coverPromptRaw || 'Scratch to reveal';
    const headerBadgeRaw =
      typeof body['headerBadge'] === 'string' ? body['headerBadge'].trim().slice(0, 40) : '';
    const headerBadge = headerBadgeRaw || undefined;
    const hasRedeemCodeField = Object.prototype.hasOwnProperty.call(body, 'redeemCode');
    const redeemCode = normalizeScratchRedeemCode(body['redeemCode']);
    const attribution =
      typeof body['attribution'] === 'string' ? body['attribution'].trim().slice(0, 64) : '';
    const themeRaw = typeof body['theme'] === 'string' ? body['theme'] : 'midnight-dark';
    const theme: StoredCardTheme = VALID_THEMES.has(themeRaw as StoredCardTheme)
      ? (themeRaw as StoredCardTheme)
      : 'midnight-dark';
    const fontRaw = typeof body['font'] === 'string' ? body['font'] : 'sans';
    const font: StoredCardFont = VALID_FONTS.has(fontRaw as StoredCardFont)
      ? (fontRaw as StoredCardFont)
      : 'sans';
    const aspectRatio: StoredCardAspectRatio =
      body['aspectRatio'] === '4:5' || body['aspectRatio'] === '16:9' || body['aspectRatio'] === '9:16'
        ? body['aspectRatio']
        : '1:1';
    const foilStyle = normalizeScratchFoilStyle(body['foilStyle']);
    const logoVariant: StoredLogoVariant =
      body['logoVariant'] === 'stack' ||
      body['logoVariant'] === 'fold' ||
      body['logoVariant'] === 'seal'
        ? body['logoVariant']
        : 'fan';
    const layout =
      body['layout'] && typeof body['layout'] === 'object'
        ? normalizeLayout(body['layout'] as Partial<StoredCardLayout>)
        : undefined;

    const now = Date.now();
    const outcome = await withStoreLock((store) => {
      const idx = (store.scratchCards || []).findIndex((entry) => entry.id === id);
      if (idx === -1) return { status: 404 as const };
      const existing = store.scratchCards![idx];
      if (existing.expiresAtMs !== null && now >= existing.expiresAtMs) {
        return { status: 410 as const };
      }
      const isOwner = Boolean(authedUserId && existing.ownerId === authedUserId);
      const hasEditToken = scratchEditTokenMatches(existing.editKey, editTokenHeader);
      if (!isOwner && !hasEditToken) {
        return { status: 403 as const };
      }
      if (requestedVisibility !== undefined && !isOwner) {
        return { status: 403 as const };
      }
      const actingUser = authedUserId
        ? store.users.find((u) => u.id === authedUserId)
        : undefined;
      const canManageRedeemCode = isOwnerAccount(actingUser);
      if (
        hasRedeemCodeField &&
        !canManageRedeemCode &&
        (redeemCode || undefined) !== existing.redeemCode
      ) {
        return {
          status: 403 as const,
          error: 'Only administrators can manage redeem codes on scratch cards.',
        };
      }

      const updated: StoredScratchCard = {
        ...existing,
        visibility:
          requestedVisibility === undefined
            ? existing.visibility
            : (requestedVisibility as StoredCard['visibility']),
        coverPrompt,
        headerBadge,
        ...normalizeScratchOptions(body),
        foilStyle,
        logoVariant,
        revealMessage,
        redeemCode: canManageRedeemCode && hasRedeemCodeField ? redeemCode : existing.redeemCode,
        attribution,
        theme,
        font,
        aspectRatio,
        layout: layout ?? existing.layout,
        updatedAtMs: now,
      };
      store.scratchCards![idx] = updated;
      return { status: 200 as const, scratchCard: sanitizeScratchCardForResponse(updated) };
    });

    if (outcome.status === 404) {
      res.status(404).json({ error: 'Scratch card not found.' });
      return;
    }
    if (outcome.status === 410) {
      res.status(410).json({ error: 'This scratch card has expired and can no longer be edited.', expired: true });
      return;
    }
    if (outcome.status === 403) {
      res.status(403).json({
        error:
          ('error' in outcome && outcome.error) ||
          'You do not have permission to edit this scratch card.',
      });
      return;
    }
    res.json({ scratchCard: outcome.scratchCard });
  });

  app.delete('/api/scratch/:id', async (req: Request, res: Response) => {
    const id = String(req.params['id'] || '').replace(/[^a-zA-Z0-9_-]/g, '');
    let authedUserId: string | undefined;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const payload = verifyToken(authHeader.slice(7).trim());
      if (payload) authedUserId = payload.uid;
    }
    const editTokenHeader =
      typeof req.headers['x-scratch-edit-token'] === 'string'
        ? req.headers['x-scratch-edit-token']
        : undefined;

    const outcome = await withStoreLock((store) => {
      const list = store.scratchCards || [];
      const idx = list.findIndex((entry) => entry.id === id);
      if (idx === -1) return { status: 404 as const };
      const existing = list[idx];
      const isOwner = Boolean(authedUserId && existing.ownerId === authedUserId);
      const hasEditToken = scratchEditTokenMatches(existing.editKey, editTokenHeader);
      if (!isOwner && !hasEditToken) {
        return { status: 403 as const };
      }
      list.splice(idx, 1);
      return { status: 200 as const };
    });

    if (outcome.status === 404) {
      res.status(404).json({ error: 'Scratch card not found.' });
      return;
    }
    if (outcome.status === 403) {
      res.status(403).json({ error: 'You do not have permission to delete this scratch card.' });
      return;
    }
    res.json({ deleted: true });
  });

  app.post('/api/scratch/:id/reveal', async (req: Request, res: Response) => {
    const id = String(req.params['id'] || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const authorization = req.headers.authorization;
    const token = authorization?.startsWith('Bearer ') ? verifyToken(authorization.slice(7).trim()) : null;
    const userId = token?.uid;
    const now = Date.now();
    const outcome = await withStoreLock((store) => {
      const item = (store.scratchCards || []).find((entry) => entry.id === id);
      if (!item || !canViewScratchCard(store, item, userId)) return { status: 404 as const };
      if (item.expiresAtMs !== null && now >= item.expiresAtMs) {
        return { status: 410 as const, expired: true };
      }
      item.scratchedCount = (item.scratchedCount || 0) + 1;
      return { status: 200 as const, scratchedCount: item.scratchedCount };
    });
    if (outcome.status === 404) {
      res.status(404).json({ error: 'Scratch card not found.' });
      return;
    }
    if (outcome.status === 410) {
      res.status(410).json({ error: 'This scratch card has expired.', expired: true });
      return;
    }
    res.json({ scratchedCount: outcome.scratchedCount });
  });

  // --- Paystack Billing Readiness, Verification & Webhook Routes ---
  app.get('/api/billing/status', async (_req: Request, res: Response) => {
    const store = await readStoreAsync();
    const cfg = normalizePlatformConfig(store.platformConfig);
    const secretConfigured = Boolean((process.env['PAYSTACK_SECRET_KEY'] || '').trim());
    const proPlanConfigured = Boolean((process.env['PAYSTACK_PRO_PLAN_CODE'] || '').trim());
    const businessPlanConfigured = Boolean(
      (process.env['PAYSTACK_BUSINESS_PLAN_CODE'] || '').trim()
    );
    const publicKey = (process.env['PAYSTACK_PUBLIC_KEY'] || '').trim();
    res.json({
      provider: secretConfigured ? 'paystack' : 'unconfigured',
      paystackConfigured: secretConfigured,
      checkoutReady: secretConfigured,
      proPlanConfigured,
      businessPlanConfigured,
      publicKey: secretConfigured && publicKey ? publicKey : undefined,
      seatAddon: {
        baseSeats: Math.max(2, cfg.businessTeamMemberLimit || BUSINESS_TEAM_MEMBER_LIMIT),
        priceNgn: cfg.businessExtraSeatPriceNgn ?? BUSINESS_EXTRA_SEAT_PRICE_NGN,
        priceUsd: cfg.businessExtraSeatPriceUsd ?? BUSINESS_EXTRA_SEAT_PRICE_USD,
      },
      plans: {
        free: {
          priceNgn: 0,
          priceUsd: 0,
          currency: 'NGN',
          storageLimit: cfg.starterSavedCardLimit || STARTER_SAVED_CARD_LIMIT,
        },
        pro: {
          priceNgn: PRO_MONTHLY_PRICE_NGN,
          priceUsd: PRO_MONTHLY_PRICE_USD,
          currency: 'NGN',
          storageLimit: cfg.proStorageLimit || 500,
        },
        business: {
          priceNgn: BUSINESS_MONTHLY_PRICE_NGN,
          priceUsd: BUSINESS_MONTHLY_PRICE_USD,
          currency: 'NGN',
          storageLimit: cfg.businessStorageLimit || BUSINESS_SAVED_CARD_LIMIT,
        },
      },
    });
  });

  app.post(
    '/api/billing/paystack/initialize',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const secretKey = (process.env['PAYSTACK_SECRET_KEY'] || '').trim();
      if (!secretKey) {
        res.status(503).json({
          error:
            'Paystack billing is not configured on this server yet. Add PAYSTACK_SECRET_KEY in environment secrets to enable checkout.',
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const purchaseType = body['purchaseType'] === 'team_seats' ? 'team_seats' : 'plan';

      if (purchaseType === 'team_seats') {
        const teamId = typeof body['teamId'] === 'string' ? body['teamId'].trim() : '';
        const seatCount = Number(body['seatCount']);
        if (!teamId || !Number.isInteger(seatCount) || seatCount < 1 || seatCount > 100) {
          res.status(400).json({ error: 'Select a team and between 1 and 100 additional seats.' });
          return;
        }
        const store = await readStoreAsync();
        const cfg = normalizePlatformConfig(store.platformConfig);
        const now = Date.now();
        const actor = store.users.find((u) => u.id === req.authUser!.id) || req.authUser;
        const team = store.teams.find((t) => t.id === teamId);
        if (!team) {
          res.status(404).json({ error: 'Team not found.' });
          return;
        }
        if (!canActAsTeamOwner(actor, team)) {
          res.status(403).json({ error: 'Only team owners can purchase additional team seats.' });
          return;
        }
        const teamOwner = store.users.find((u) => u.id === team.ownerId);
        if (isOfficialTeamAccount(team, teamOwner)) {
          res.status(400).json({
            error: 'Official team seat capacity is managed directly in the Admin Console.',
          });
          return;
        }
        const effectivePlan = getEffectiveUserPlan(
          teamOwner || actor,
          now,
          cfg.globalProTrialExpiresAtMs,
          cfg.globalBusinessTrialExpiresAtMs
        );
        if (effectivePlan !== 'business') {
          res.status(403).json({
            error: 'Upgrade to the Business plan before purchasing additional team seats.',
          });
          return;
        }

        const unitPriceNgn = cfg.businessExtraSeatPriceNgn ?? BUSINESS_EXTRA_SEAT_PRICE_NGN;
        const totalNgn = Math.round(unitPriceNgn * seatCount);
        const amountSubunits = Math.round(totalNgn * 100);
        const reference = `ltc_seats_${team.id}_${seatCount}_${req.authUser.id}_${crypto.randomBytes(5).toString('hex')}`;
        const callbackUrl = getRedirectUri('/teams?billing=seats-verify', req);
        const payload: Record<string, unknown> = {
          email: actor.email || `${actor.username}@users.logtocard.app`,
          amount: amountSubunits,
          currency: 'NGN',
          reference,
          callback_url: callbackUrl,
          metadata: {
            app: 'logtocard',
            purchaseType: 'team_seats',
            userId: req.authUser.id,
            username: req.authUser.username,
            teamId: team.id,
            seatCount,
            expectedAmountSubunits: amountSubunits,
          },
        };

        try {
          const paystackResp = await fetch('https://api.paystack.co/transaction/initialize', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${secretKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(10000),
          });
          const parsed = (await paystackResp.json()) as {
            status?: boolean;
            message?: string;
            data?: { authorization_url?: string; access_code?: string; reference?: string };
          };
          if (!paystackResp.ok || !parsed.status || !parsed.data?.authorization_url) {
            res.status(502).json({
              error: parsed.message || 'Paystack seat checkout initialization failed.',
            });
            return;
          }
          res.json({
            authorizationUrl: parsed.data.authorization_url,
            accessCode: parsed.data.access_code,
            reference: parsed.data.reference || reference,
            callbackUrl,
            seatCount,
            totalNgn,
          });
          return;
        } catch (err) {
          console.error('Paystack seat initialize error:', err);
          res.status(502).json({ error: 'Unable to reach Paystack checkout right now.' });
          return;
        }
      }

      const targetPlan = body['plan'];
      if (targetPlan !== 'pro' && targetPlan !== 'business') {
        res.status(400).json({ error: 'Select a valid paid plan: pro or business.' });
        return;
      }

      const storeSnap = await readStoreAsync();
      const cfg = normalizePlatformConfig(storeSnap.platformConfig);
      const baseSeats = Math.max(2, cfg.businessTeamMemberLimit || BUSINESS_TEAM_MEMBER_LIMIT);
      const unitSeatPriceNgn = cfg.businessExtraSeatPriceNgn ?? BUSINESS_EXTRA_SEAT_PRICE_NGN;

      let totalSeats = baseSeats;
      let extraSeats = 0;
      if (targetPlan === 'business' && body['totalSeats'] !== undefined) {
        const parsedSeats = Number(body['totalSeats']);
        if (!Number.isInteger(parsedSeats) || parsedSeats < baseSeats || parsedSeats > 100) {
          res.status(400).json({
            error: `Select between ${baseSeats} and 100 total seats for the Business plan.`,
          });
          return;
        }
        totalSeats = parsedSeats;
        extraSeats = Math.max(0, totalSeats - baseSeats);
      }

      const totalNgn =
        targetPlan === 'business'
          ? Math.round(BUSINESS_MONTHLY_PRICE_NGN + extraSeats * unitSeatPriceNgn)
          : PRO_MONTHLY_PRICE_NGN;
      const planCode =
        targetPlan === 'business'
          ? (process.env['PAYSTACK_BUSINESS_PLAN_CODE'] || '').trim()
          : (process.env['PAYSTACK_PRO_PLAN_CODE'] || '').trim();
      const amountSubunits = Math.round(totalNgn * 100);

      const reference = `ltc_${targetPlan}_${req.authUser.id}_${crypto.randomBytes(6).toString('hex')}`;
      const callbackUrl = getRedirectUri('/account?billing=verify', req);
      const payload: Record<string, unknown> = {
        email: req.authUser.email || `${req.authUser.username}@users.logtocard.app`,
        amount: amountSubunits,
        currency: 'NGN',
        reference,
        callback_url: callbackUrl,
        metadata: {
          app: 'logtocard',
          purchaseType: 'plan',
          userId: req.authUser.id,
          username: req.authUser.username,
          targetPlan,
          ...(targetPlan === 'business'
            ? {
                totalSeats,
                extraSeats,
                expectedAmountSubunits: amountSubunits,
              }
            : {}),
        },
      };
      // Only attach recurring Paystack plan code when charging the exact base tier price.
      if (planCode && !(targetPlan === 'business' && extraSeats > 0)) {
        payload['plan'] = planCode;
      }

      try {
        const paystackResp = await fetch('https://api.paystack.co/transaction/initialize', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${secretKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(10000),
        });
        const parsed = (await paystackResp.json()) as {
          status?: boolean;
          message?: string;
          data?: { authorization_url?: string; access_code?: string; reference?: string };
        };
        if (!paystackResp.ok || !parsed.status || !parsed.data?.authorization_url) {
          res.status(502).json({
            error: parsed.message || 'Paystack checkout initialization failed.',
          });
          return;
        }
        res.json({
          authorizationUrl: parsed.data.authorization_url,
          accessCode: parsed.data.access_code,
          reference: parsed.data.reference || reference,
          callbackUrl,
          ...(targetPlan === 'business' ? { totalSeats, extraSeats, totalNgn } : {}),
        });
      } catch (err) {
        console.error('Paystack initialize error:', err);
        res.status(502).json({ error: 'Unable to reach Paystack checkout right now.' });
      }
    }
  );

  app.post(
    '/api/billing/paystack/verify',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const secretKey = (process.env['PAYSTACK_SECRET_KEY'] || '').trim();
      if (!secretKey) {
        res.status(503).json({
          error:
            'Paystack billing is not configured on this server yet. Add PAYSTACK_SECRET_KEY in environment secrets.',
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const rawRef = typeof body['reference'] === 'string' ? body['reference'].trim() : '';
      if (!/^[a-zA-Z0-9._-]{4,128}$/.test(rawRef)) {
        res.status(400).json({ error: 'Invalid Paystack transaction reference.' });
        return;
      }

      try {
        const paystackResp = await fetch(
          `https://api.paystack.co/transaction/verify/${encodeURIComponent(rawRef)}`,
          {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${secretKey}`,
            },
            signal: AbortSignal.timeout(10000),
          }
        );
        const parsed = (await paystackResp.json()) as {
          status?: boolean;
          message?: string;
          data?: {
            status?: string;
            reference?: string;
            amount?: number;
            customer?: { email?: string; customer_code?: string };
            plan?: { plan_code?: string } | string | null;
            plan_object?: { plan_code?: string };
            metadata?: {
              app?: string;
              purchaseType?: string;
              userId?: string;
              targetPlan?: string;
              teamId?: string;
              seatCount?: number;
              extraSeats?: number;
              totalSeats?: number;
              creditAmount?: number;
            };
          };
        };
        const tx = parsed.data;
        if (!paystackResp.ok || !parsed.status || !tx || tx.status !== 'success') {
          res.status(400).json({
            error: parsed.message || 'Paystack transaction has not been completed yet.',
          });
          return;
        }
        if (typeof tx.amount === 'number' && tx.amount <= 0) {
          res.status(400).json({ error: 'Invalid Paystack transaction amount.' });
          return;
        }

        const verifiedRef = (tx.reference || rawRef).trim();
        const metaUserId = tx.metadata?.userId?.trim();
        const txCustomerEmail = tx.customer?.email?.trim().toLowerCase();
        const authEmail = req.authUser.email.trim().toLowerCase();

        if (metaUserId && metaUserId !== req.authUser.id) {
          res.status(403).json({
            error: 'This payment reference belongs to a different account.',
          });
          return;
        }
        if (!metaUserId && (!txCustomerEmail || !authEmail || txCustomerEmail !== authEmail)) {
          res.status(403).json({
            error: 'Payment reference email does not match your signed-in account.',
          });
          return;
        }

        const isSeatPurchase =
          tx.metadata?.purchaseType === 'team_seats' || verifiedRef.startsWith('ltc_seats_');
        let resolvedSeatTeamId = typeof tx.metadata?.teamId === 'string' ? tx.metadata.teamId.trim() : '';
        let resolvedSeatCount = Number(tx.metadata?.seatCount);
        if (isSeatPurchase && (!resolvedSeatTeamId || !Number.isInteger(resolvedSeatCount))) {
          const match = /^ltc_seats_(team_[a-f0-9]+)_(\d+)_/i.exec(verifiedRef);
          if (match) {
            if (!resolvedSeatTeamId) resolvedSeatTeamId = match[1];
            if (!Number.isInteger(resolvedSeatCount)) resolvedSeatCount = Number(match[2]);
          }
        }

        if (isSeatPurchase) {
          if (
            !resolvedSeatTeamId ||
            !Number.isInteger(resolvedSeatCount) ||
            resolvedSeatCount < 1 ||
            resolvedSeatCount > 100
          ) {
            res.status(400).json({
              error: 'Could not determine team seat count or target team from this transaction.',
            });
            return;
          }

          const outcome = await withStoreLock((store) => {
            const user = store.users.find((u) => u.id === req.authUser!.id);
            if (!user) return { errorStatus: 404, error: 'Account not found.' } as const;
            const team = store.teams.find((t) => t.id === resolvedSeatTeamId);
            if (!team) return { errorStatus: 404, error: 'Target team not found.' } as const;
            if (!canActAsTeamOwner(user, team)) {
              return { errorStatus: 403, error: 'Only the team owner can claim purchased seats.' } as const;
            }
            const cfg = normalizePlatformConfig(store.platformConfig);
            const expectedMinSubunits =
              Math.round((cfg.businessExtraSeatPriceNgn ?? BUSINESS_EXTRA_SEAT_PRICE_NGN) * 100) *
              resolvedSeatCount;
            if (typeof tx.amount === 'number' && tx.amount < expectedMinSubunits) {
              return {
                errorStatus: 400,
                error: 'Paid amount does not cover the requested number of team seats.',
              } as const;
            }

            if (!Array.isArray(store.processedBillingEvents)) {
              store.processedBillingEvents = [];
            }
            const verifyKey = `verify:${verifiedRef}`;
            const webhookKey = `charge.success:${verifiedRef}`;
            const alreadyProcessed =
              store.processedBillingEvents.includes(verifyKey) ||
              store.processedBillingEvents.includes(webhookKey);

            const now = Date.now();
            if (tx.customer?.customer_code) {
              user.paystackCustomerCode = tx.customer.customer_code;
            }

            if (!alreadyProcessed) {
              team.extraSeats = (team.extraSeats || 0) + resolvedSeatCount;
              createNotification(store, {
                userId: user.id,
                type: 'team_updated',
                title: `Added +${resolvedSeatCount} team seat${resolvedSeatCount === 1 ? '' : 's'}`,
                message: `${team.name} now supports ${resolveTeamSeatPolicy(store, team, now).memberLimit} total seats.`,
                referenceId: team.id,
                now,
              });
              store.processedBillingEvents.unshift(verifyKey, webhookKey);
              if (store.processedBillingEvents.length > 5000) {
                store.processedBillingEvents.length = 5000;
              }
            }

            const policy = resolveTeamSeatPolicy(store, team, now);
            return {
              alreadyProcessed,
              teamId: team.id,
              newSeatLimit: policy.memberLimit,
              plan: user.plan,
              summary: getUserCreditSummary(store, user.id, now),
            } as const;
          });

          if ('error' in outcome) {
            res.status(outcome.errorStatus ?? 400).json({ error: outcome.error });
            return;
          }

          res.json({
            verified: true,
            reference: verifiedRef,
            alreadyProcessed: outcome.alreadyProcessed,
            purchaseType: 'team_seats',
            teamId: outcome.teamId,
            addedSeats: resolvedSeatCount,
            newSeatLimit: outcome.newSeatLimit,
            plan: outcome.plan,
            summary: outcome.summary,
          });
          return;
        }

        const proPlanCode = (process.env['PAYSTACK_PRO_PLAN_CODE'] || '').trim();
        const businessPlanCode = (process.env['PAYSTACK_BUSINESS_PLAN_CODE'] || '').trim();
        const rawPlanCode =
          typeof tx.plan === 'string'
            ? tx.plan.trim()
            : (tx.plan?.plan_code || tx.plan_object?.plan_code || '').trim();
        const metaTarget = tx.metadata?.targetPlan;

        let resolvedTargetPlan: WorkspacePlanTier | null = null;
        if (metaTarget === 'business' || (businessPlanCode && rawPlanCode === businessPlanCode)) {
          resolvedTargetPlan = 'business';
        } else if (metaTarget === 'pro' || (proPlanCode && rawPlanCode === proPlanCode)) {
          resolvedTargetPlan = 'pro';
        } else if (verifiedRef.startsWith('ltc_business_')) {
          resolvedTargetPlan = 'business';
        } else if (verifiedRef.startsWith('ltc_pro_')) {
          resolvedTargetPlan = 'pro';
        }

        const rawCreditAmount =
          typeof tx.metadata?.creditAmount === 'number' &&
          Number.isInteger(tx.metadata.creditAmount) &&
          tx.metadata.creditAmount > 0
            ? tx.metadata.creditAmount
            : null;

        if (!resolvedTargetPlan && !rawCreditAmount) {
          res.status(400).json({
            error: 'Could not determine LogToCard plan or credit entitlement from this transaction.',
          });
          return;
        }

        const outcome = await withStoreLock((store) => {
          const user = store.users.find((u) => u.id === req.authUser!.id);
          if (!user) return null;

          if (!Array.isArray(store.processedBillingEvents)) {
            store.processedBillingEvents = [];
          }
          const verifyKey = `verify:${verifiedRef}`;
          const webhookKey = `charge.success:${verifiedRef}`;
          const alreadyProcessed =
            store.processedBillingEvents.includes(verifyKey) ||
            store.processedBillingEvents.includes(webhookKey);

          const now = Date.now();
          if (tx.customer?.customer_code) {
            user.paystackCustomerCode = tx.customer.customer_code;
          }

          if (!alreadyProcessed) {
            if (resolvedTargetPlan) {
              const cfg = normalizePlatformConfig(store.platformConfig);
              const bundledExtraSeats =
                resolvedTargetPlan === 'business' &&
                Number.isInteger(Number(tx.metadata?.extraSeats)) &&
                Number(tx.metadata?.extraSeats) > 0
                  ? Math.min(95, Number(tx.metadata?.extraSeats))
                  : 0;
              if (bundledExtraSeats > 0) {
                const unitPriceNgn = cfg.businessExtraSeatPriceNgn ?? BUSINESS_EXTRA_SEAT_PRICE_NGN;
                const expectedMinSubunits = Math.round(
                  (BUSINESS_MONTHLY_PRICE_NGN + bundledExtraSeats * unitPriceNgn) * 100
                );
                if (typeof tx.amount === 'number' && tx.amount < expectedMinSubunits) {
                  return { errorStatus: 400, error: 'Paid amount does not cover the selected Business seat count.' } as const;
                }
              }
              applyUserPlanChange(store, user, resolvedTargetPlan, now);
              if (bundledExtraSeats > 0) {
                const existingOwnedTeam = store.teams.find(
                  (t) => t.ownerId === user.id && !isOfficialTeamAccount(t, user)
                );
                if (existingOwnedTeam) {
                  existingOwnedTeam.extraSeats = (existingOwnedTeam.extraSeats || 0) + bundledExtraSeats;
                  createNotification(store, {
                    userId: user.id,
                    type: 'team_updated',
                    title: `Added +${bundledExtraSeats} Business seat${bundledExtraSeats === 1 ? '' : 's'}`,
                    message: `${existingOwnedTeam.name} now supports ${resolveTeamSeatPolicy(store, existingOwnedTeam, now).memberLimit} total seats.`,
                    referenceId: existingOwnedTeam.id,
                    now,
                  });
                } else {
                  user.prepaidBusinessExtraSeats =
                    (user.prepaidBusinessExtraSeats || 0) + bundledExtraSeats;
                  createNotification(store, {
                    userId: user.id,
                    type: 'team_updated',
                    title: `${bundledExtraSeats} extra seat${bundledExtraSeats === 1 ? '' : 's'} ready`,
                    message: 'Your extra Business seats will attach automatically when you create your team.',
                    referenceId: user.id,
                    now,
                  });
                }
              }
            } else if (rawCreditAmount) {
              grantPurchasedCredits(store, {
                userId: user.id,
                amount: rawCreditAmount,
                referenceId: verifiedRef,
                description: `Paystack credit bundle (+${rawCreditAmount} credits)`,
                idempotencyKey: `paystack_credit:${verifiedRef}`,
                now,
              });
            }

            store.processedBillingEvents.unshift(verifyKey, webhookKey);
            if (store.processedBillingEvents.length > 5000) {
              store.processedBillingEvents.length = 5000;
            }
          }

          return {
            alreadyProcessed,
            plan: user.plan,
            summary: getUserCreditSummary(store, user.id, now),
          };
        });

        if (!outcome) {
          res.status(404).json({ error: 'Account not found.' });
          return;
        }
        if ('error' in outcome) {
          res.status(outcome.errorStatus ?? 400).json({ error: outcome.error });
          return;
        }

        res.json({
          verified: true,
          reference: verifiedRef,
          alreadyProcessed: outcome.alreadyProcessed,
          purchaseType: 'plan',
          plan: outcome.plan,
          summary: outcome.summary,
        });
      } catch (err) {
        console.error('Paystack verify error:', err);
        res.status(502).json({ error: 'Unable to verify Paystack payment right now.' });
      }
    }
  );

  app.post('/api/billing/paystack/webhook', async (req: Request, res: Response) => {
    const secretKey = (process.env['PAYSTACK_SECRET_KEY'] || '').trim();
    if (!secretKey) {
      res.status(503).json({ error: 'Paystack webhook secret is not configured.' });
      return;
    }

    const sigHeader = req.headers['x-paystack-signature'];
    const providedSig = typeof sigHeader === 'string' ? sigHeader.trim().toLowerCase() : '';
    const rawBuf =
      (req as Request & { rawBody?: Buffer }).rawBody ||
      Buffer.from(JSON.stringify(req.body || {}), 'utf8');
    const expectedSig = crypto
      .createHmac('sha512', secretKey)
      .update(rawBuf)
      .digest('hex')
      .toLowerCase();

    const sigA = Buffer.from(providedSig, 'utf8');
    const sigB = Buffer.from(expectedSig, 'utf8');
    if (!providedSig || sigA.length !== sigB.length || !crypto.timingSafeEqual(sigA, sigB)) {
      res.status(401).json({ error: 'Invalid Paystack webhook signature.' });
      return;
    }

    const payload = (req.body || {}) as {
      event?: string;
      data?: {
        id?: string | number;
        reference?: string;
        amount?: number;
        subscription_code?: string;
        customer?: { email?: string; customer_code?: string };
        plan?: { plan_code?: string };
        metadata?: {
          purchaseType?: string;
          userId?: string;
          targetPlan?: string;
          teamId?: string;
          seatCount?: number;
          extraSeats?: number;
          creditAmount?: number;
        };
      };
    };

    const eventName = typeof payload.event === 'string' ? payload.event : '';
    const eventData = payload.data || {};
    const eventKey = `${eventName}:${String(
      eventData.reference || eventData.subscription_code || eventData.id || ''
    )}`;

    await withStoreLock((store) => {
      if (!Array.isArray(store.processedBillingEvents)) {
        store.processedBillingEvents = [];
      }
      if (eventKey && !eventKey.endsWith(':') && store.processedBillingEvents.includes(eventKey)) {
        return;
      }

      const metaUserId = eventData.metadata?.userId;
      const customerEmail = eventData.customer?.email?.trim().toLowerCase();
      const user =
        (metaUserId ? store.users.find((u) => u.id === metaUserId) : undefined) ||
        (customerEmail
          ? store.users.find((u) => u.email.trim().toLowerCase() === customerEmail)
          : undefined);

      if (!user) {
        return;
      }

      if (eventData.customer?.customer_code) {
        user.paystackCustomerCode = eventData.customer.customer_code;
      }
      if (eventData.subscription_code) {
        user.paystackSubscriptionCode = eventData.subscription_code;
      }

      const proPlanCode = (process.env['PAYSTACK_PRO_PLAN_CODE'] || '').trim();
      const businessPlanCode = (process.env['PAYSTACK_BUSINESS_PLAN_CODE'] || '').trim();
      const incomingPlanCode = (eventData.plan?.plan_code || '').trim();
      const metaTarget = eventData.metadata?.targetPlan;

      let resolvedTargetPlan: WorkspacePlanTier | null = null;
      if (metaTarget === 'business' || (businessPlanCode && incomingPlanCode === businessPlanCode)) {
        resolvedTargetPlan = 'business';
      } else if (metaTarget === 'pro' || (proPlanCode && incomingPlanCode === proPlanCode)) {
        resolvedTargetPlan = 'pro';
      }

      const now = Date.now();
      const seatCount = Number(eventData.metadata?.seatCount);
      const seatTeamId =
        typeof eventData.metadata?.teamId === 'string' ? eventData.metadata.teamId.trim() : '';
      if (
        eventName === 'charge.success' &&
        eventData.metadata?.purchaseType === 'team_seats' &&
        seatTeamId &&
        Number.isInteger(seatCount) &&
        seatCount >= 1 &&
        seatCount <= 100
      ) {
        const team = store.teams.find((t) => t.id === seatTeamId);
        const cfg = normalizePlatformConfig(store.platformConfig);
        const expectedMinSubunits =
          Math.round((cfg.businessExtraSeatPriceNgn ?? BUSINESS_EXTRA_SEAT_PRICE_NGN) * 100) *
          seatCount;
        const paidEnough =
          typeof eventData.amount !== 'number' || eventData.amount >= expectedMinSubunits;
        if (team && canActAsTeamOwner(user, team) && paidEnough) {
          team.extraSeats = (team.extraSeats || 0) + seatCount;
          createNotification(store, {
            userId: user.id,
            type: 'team_updated',
            title: `Added +${seatCount} team seat${seatCount === 1 ? '' : 's'}`,
            message: `${team.name} now supports ${resolveTeamSeatPolicy(store, team, now).memberLimit} total seats.`,
            referenceId: team.id,
            now,
          });
        }
      } else if (
        (eventName === 'charge.success' || eventName === 'subscription.create') &&
        resolvedTargetPlan
      ) {
        const cfg = normalizePlatformConfig(store.platformConfig);
        const bundledExtraSeats =
          resolvedTargetPlan === 'business' &&
          Number.isInteger(Number(eventData.metadata?.extraSeats)) &&
          Number(eventData.metadata?.extraSeats) > 0
            ? Math.min(95, Number(eventData.metadata?.extraSeats))
            : 0;
        const unitPriceNgn = cfg.businessExtraSeatPriceNgn ?? BUSINESS_EXTRA_SEAT_PRICE_NGN;
        const expectedMinSubunits = Math.round(
          (BUSINESS_MONTHLY_PRICE_NGN + bundledExtraSeats * unitPriceNgn) * 100
        );
        const paidEnough =
          bundledExtraSeats === 0 ||
          typeof eventData.amount !== 'number' ||
          eventData.amount >= expectedMinSubunits;
        applyUserPlanChange(store, user, resolvedTargetPlan, now);
        if (bundledExtraSeats > 0 && paidEnough) {
          const existingOwnedTeam = store.teams.find(
            (t) => t.ownerId === user.id && !isOfficialTeamAccount(t, user)
          );
          if (existingOwnedTeam) {
            existingOwnedTeam.extraSeats = (existingOwnedTeam.extraSeats || 0) + bundledExtraSeats;
          } else {
            user.prepaidBusinessExtraSeats =
              (user.prepaidBusinessExtraSeats || 0) + bundledExtraSeats;
          }
        }
      } else if (
        eventName === 'charge.success' &&
        typeof eventData.metadata?.creditAmount === 'number' &&
        Number.isInteger(eventData.metadata.creditAmount) &&
        eventData.metadata.creditAmount > 0
      ) {
        grantPurchasedCredits(store, {
          userId: user.id,
          amount: eventData.metadata.creditAmount,
          referenceId: eventData.reference || `paystack_${now}`,
          description: `Paystack credit bundle (+${eventData.metadata.creditAmount} credits)`,
          idempotencyKey: eventData.reference
            ? `paystack_credit:${eventData.reference}`
            : undefined,
          now,
        });
      } else if (
        eventName === 'subscription.disable' ||
        eventName === 'subscription.not_renew'
      ) {
        applyUserPlanChange(store, user, 'starter', now);
      }

      if (eventKey && !eventKey.endsWith(':')) {
        store.processedBillingEvents.unshift(eventKey);
        if (store.processedBillingEvents.length > 5000) {
          store.processedBillingEvents = store.processedBillingEvents.slice(0, 5000);
        }
      }
    });

    res.json({ received: true });
  });

  registerRenderApiRoutes(app, {
    withStoreLock,
    readStore,
    requireAuth: (req, res, next) =>
      void requireAuth(req as AuthedRequest, res, next),
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(
    (err: unknown, req: Request, res: Response, _next: NextFunction) => {
      console.error('Unhandled API error:', err);
      if (res.headersSent) {
        res.end();
        return;
      }
      const errObj = err as { type?: string; status?: number; statusCode?: number; message?: string };
      const status =
        errObj?.type === 'entity.too.large'
          ? 413
          : errObj?.type === 'entity.parse.failed'
            ? 400
            : typeof errObj?.status === 'number' && errObj.status >= 400
              ? errObj.status
              : typeof errObj?.statusCode === 'number' && errObj.statusCode >= 400
                ? errObj.statusCode
                : 500;
      const message =
        errObj?.type === 'entity.too.large'
          ? 'Request payload is too large.'
          : errObj?.type === 'entity.parse.failed'
            ? 'Invalid JSON request body.'
            : err instanceof Error && err.message
              ? err.message
              : 'Internal server error.';
      if (req.path.startsWith('/api') || req.headers.accept?.includes('application/json')) {
        res.status(status).json({ error: message });
        return;
      }
      res.status(status).type('text/plain').send(message);
    }
  );

  return app;
}
