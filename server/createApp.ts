import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { Express, NextFunction, Request, Response } from 'express';
import {
  consumeOAuthState,
  createOAuthSessionCookie,
  createOAuthState,
  getRedirectUri,
  isAllowedRequestOrigin,
  readOAuthSessionCookie,
  renderOAuthCallbackHtml,
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
} from './oauthHelpers.ts';
import {
  deleteCardPng,
  deleteCardAssetObject,
  ensureStorageFolderInitialized,
  getR2PublicMeta,
  isOwnedImageKey,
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
import { CHANGELOG_RELEASES, ChangelogRelease } from '../src/data/changelogs.ts';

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
  const resp = await fetch(GOOGLE_CERTS_URL);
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

export interface StoredBrandKit {
  brandName: string;
  watermarkText: string;
  accentColor: string;
  defaultTheme: StoredCardTheme;
  defaultFont: StoredCardFont;
  logoUrl?: string;
}

export interface StoredUser {
  id: string;
  username: string;
  fullName: string;
  email: string;
  bio?: string;
  provider: 'local' | 'kontyra' | 'google';
  kontyraSub?: string;
  plan: 'starter' | 'pro';
  customWatermark: string;
  brandKit?: StoredBrandKit;
  salt: string;
  passwordHash: string;
  createdAt: number;
}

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

export interface StoredCardModeMeta {
  occasion?: string;
  recipient?: string;
  sender?: string;
  badge?: string;
  ctaText?: string;
}

export interface StoredCardMedia {
  backgroundImageUrl?: string;
  logoImageUrl?: string;
  overlayOpacity?: number;
}

export interface StoredCardLayout {
  textAlign: 'left' | 'center' | 'right';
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
  visibility: 'private' | 'public';
  imageKey: string;
  imageUrl: string;
  layout?: StoredCardLayout;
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

export interface StoredTeam {
  id: string;
  name: string;
  ownerId: string;
  members: StoredTeamMember[];
  brandKit: StoredBrandKit;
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

interface StoredLibraryBackground {
  id: string;
  title: string;
  altText: string;
  assetUrl: string;
  assetKey: string;
  published: boolean;
  createdAt: number;
  updatedAt: number;
}

interface StoreData {
  users: StoredUser[];
  cards: StoredCard[];
  folders: StoredFolder[];
  teams: StoredTeam[];
  templates: StoredMarketplaceTemplate[];
  feedback: StoredFeedback[];
  ownerMessages: StoredOwnerMessage[];
  customChangelogs: StoredChangelogRelease[];
}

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
  return {
    textAlign:
      src['textAlign'] === 'center' || src['textAlign'] === 'right'
        ? src['textAlign']
        : 'left',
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
      ? src['watermarkText'].trim().slice(0, 48)
      : fallbackWatermark.trim().slice(0, 48);
  const logoRaw = typeof src['logoUrl'] === 'string' ? src['logoUrl'].trim().slice(0, 512) : '';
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
  const occasion = typeof src['occasion'] === 'string' ? src['occasion'].trim().slice(0, 48) : '';
  const recipient = typeof src['recipient'] === 'string' ? src['recipient'].trim().slice(0, 48) : '';
  const sender = typeof src['sender'] === 'string' ? src['sender'].trim().slice(0, 48) : '';
  const badge = typeof src['badge'] === 'string' ? src['badge'].trim().slice(0, 40) : '';
  const ctaText = typeof src['ctaText'] === 'string' ? src['ctaText'].trim().slice(0, 60) : '';
  if (!occasion && !recipient && !sender && !badge && !ctaText) return undefined;
  return { occasion, recipient, sender, badge, ctaText };
}

function normalizeImageMedia(raw: unknown): StoredCardMedia | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const src = raw as Record<string, unknown>;
  const bg =
    typeof src['backgroundImageUrl'] === 'string'
      ? src['backgroundImageUrl'].trim().slice(0, 512)
      : '';
  const logo =
    typeof src['logoImageUrl'] === 'string'
      ? src['logoImageUrl'].trim().slice(0, 512)
      : '';
  const safeBg = bg && isSafeImageUrl(bg) ? bg : '';
  const safeLogo = logo && isSafeImageUrl(logo) ? logo : '';
  const overlayOpacity =
    typeof src['overlayOpacity'] === 'number' && Number.isFinite(src['overlayOpacity'])
      ? Math.min(90, Math.max(0, Math.round(src['overlayOpacity'])))
      : 55;
  if (!safeBg && !safeLogo) return undefined;
  return {
    backgroundImageUrl: safeBg || undefined,
    logoImageUrl: safeLogo || undefined,
    overlayOpacity,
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
          imageMedia: normalizeImageMedia(v.imageMedia),
          layout: normalizeLayout(v.layout),
        }))
    : [];

  return {
    id: String(raw.id || ''),
    ownerId: String(raw.ownerId || ''),
    ownerUsername: typeof raw.ownerUsername === 'string' ? raw.ownerUsername : undefined,
    teamId: typeof raw.teamId === 'string' && raw.teamId ? raw.teamId.slice(0, 64) : undefined,
    folderId:
      typeof raw.folderId === 'string' && raw.folderId ? raw.folderId.slice(0, 64) : undefined,
    quote: String(raw.quote || ''),
    author: String(raw.author || ''),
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
    imageMedia: normalizeImageMedia(raw.imageMedia),
    showWatermark: true,
    archived: Boolean(raw.archived),
    visibility: raw.visibility === 'public' ? 'public' : 'private',
    imageKey: typeof raw.imageKey === 'string' ? raw.imageKey : '',
    imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : '',
    layout: normalizeLayout(raw.layout),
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
  };
}

function normalizeStore(parsed: Partial<StoreData> | null | undefined): StoreData {
  return {
    users: Array.isArray(parsed?.users) ? parsed.users : [],
    cards: Array.isArray(parsed?.cards) ? parsed.cards.map(normalizeCard) : [],
    folders: Array.isArray(parsed?.folders) ? parsed.folders : [],
    teams: Array.isArray(parsed?.teams) ? parsed.teams : [],
    templates: Array.isArray(parsed?.templates) ? parsed.templates : [],
    feedback: Array.isArray(parsed?.feedback) ? parsed.feedback : [],
    ownerMessages: Array.isArray(parsed?.ownerMessages) ? parsed.ownerMessages : [],
    customChangelogs: Array.isArray(parsed?.customChangelogs) ? parsed.customChangelogs : [],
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

function syncChangelogCardsIntoStore(store: StoreData): boolean {
  let dirty = false;

  if (!store.users.some((u) => u.id === OFFICIAL_CHANGELOG_USER_ID)) {
    store.users.push({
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
    });
    dirty = true;
  }

  const existingIds = new Set(store.cards.map((c) => c.id));
  const releases = getAllMergedChangelogs(store);

  for (const rel of releases) {
    const cardId = buildChangelogCardId(rel.version);
    if (existingIds.has(cardId)) continue;

    const newCard = normalizeCard({
      id: cardId,
      ownerId: OFFICIAL_CHANGELOG_USER_ID,
      ownerUsername: OFFICIAL_CHANGELOG_USERNAME,
      quote: rel.cardQuote.slice(0, 260),
      author: 'Kontyra Engineering',
      theme: VALID_THEMES.has(rel.cardTheme) ? rel.cardTheme : 'pro-obsidian-brass',
      font: VALID_FONTS.has(rel.cardFont) ? rel.cardFont : 'fraunces',
      aspectRatio: '1:1',
      mode: 'announcement',
      modeMeta: {
        badge: rel.cardBadge.slice(0, 40),
        ctaText: 'Read Changelog',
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
    });
    store.cards.push(newCard);
    existingIds.add(cardId);
    dirty = true;
  }

  return dirty;
}

function readStore(): StoreData {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      return normalizeStore(null);
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return normalizeStore(parsed);
  } catch {
    return normalizeStore(null);
  }
}

function writeStore(data: StoreData): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.warn('Could not write local store:', err);
  }
}

const R2_STORE_KEY = 'store/users-store.json';

async function readStoreAsync(): Promise<StoreData> {
  if (isR2Configured()) {
    const remote = await readR2Json<Partial<StoreData>>(R2_STORE_KEY);
    if (remote && Array.isArray(remote.users) && Array.isArray(remote.cards)) {
      const normalized = normalizeStore(remote);
      writeStore(normalized);
      return normalized;
    }
  }
  return readStore();
}

async function writeStoreAsync(data: StoreData): Promise<void> {
  writeStore(data);
  if (isR2Configured()) {
    await writeR2Json(R2_STORE_KEY, data);
  }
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
  pl?: 'starter' | 'pro';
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
    plan: payload.pl === 'pro' ? 'pro' : 'starter',
    customWatermark: payload.cw || '',
    salt: '',
    passwordHash: '',
    createdAt: Date.now(),
  };
}

function isOwnerAccount(user?: StoredUser | null): boolean {
  return Boolean(
    user?.email && user.email.trim().toLowerCase() === OWNER_FEEDBACK_EMAIL
  );
}

function toPublicUser(user: StoredUser) {
  const plan = user.plan === 'pro' ? 'pro' : 'starter';
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    email: user.email,
    bio: user.bio || '',
    provider: user.provider,
    hasPassword: Boolean(user.passwordHash),
    plan,
    customWatermark: user.customWatermark,
    brandKit: normalizeBrandKit(user.brandKit, user.customWatermark),
    storageLimit: plan === 'pro' ? 500 : 25,
    isOwner: isOwnerAccount(user),
    createdAt: user.createdAt,
  };
}

interface AuthedRequest extends Request {
  authUser?: StoredUser;
  authIdentity?: { uid: string; kind: 'server' | 'firebase' };
}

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

    const store = await readStoreAsync();
    let user = store.users.find((u) => u.id === payload.uid);
    if (!user && payload.un) {
      user = hydrateUserFromToken(payload);
      store.users.push(user);
      await writeStoreAsync(store);
    }
    if (!user) {
      res.status(401).json({ error: 'Account not found.' });
      return;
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
      const store = await readStoreAsync();
      const user =
        store.users.find((u) => u.id === serverPayload.uid) ||
        (serverPayload.un ? hydrateUserFromToken(serverPayload) : undefined);
      if (user) {
        req.authUser = user;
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
      const store = await readStoreAsync();
      const user = store.users.find((candidate) => candidate.id === serverPayload.uid) ||
        (serverPayload.un ? hydrateUserFromToken(serverPayload) : undefined);
      if (user?.email?.trim().toLowerCase() === BACKGROUND_LIBRARY_ADMIN_EMAIL) {
        req.authUser = user;
        req.authIdentity = { uid: user.id, kind: 'server' };
        next();
        return;
      }
      res.status(403).json({ error: `Background Library access is restricted to ${BACKGROUND_LIBRARY_ADMIN_EMAIL}.` });
      return;
    }
    const verified = await verifyFirebaseIdToken(token);
    if (!verified) {
      res.status(401).json({ error: 'Invalid or expired authentication token.' });
      return;
    }
    if (!verified.emailVerified || verified.email.trim().toLowerCase() !== BACKGROUND_LIBRARY_ADMIN_EMAIL) {
      res.status(403).json({ error: `Background Library access is restricted to ${BACKGROUND_LIBRARY_ADMIN_EMAIL}.` });
      return;
    }
    req.authIdentity = { uid: verified.uid, kind: 'firebase' };
    next();
  } catch (err) {
    console.error('Background Library authorization failed:', err);
    res.status(500).json({ error: 'Could not verify Background Library access.' });
  }
}

async function requireOwnerAuth(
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
      const store = await readStoreAsync();
      const user =
        store.users.find((u) => u.id === serverPayload.uid) ||
        (serverPayload.un ? hydrateUserFromToken(serverPayload) : undefined);
      if (user) {
        if (!isOwnerAccount(user)) {
          res.status(403).json({
            error: `Owner inbox access is restricted to ${OWNER_FEEDBACK_EMAIL}.`,
          });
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
      if (!verified.emailVerified || verified.email !== OWNER_FEEDBACK_EMAIL) {
        res.status(403).json({
          error: `Owner inbox access is restricted to ${OWNER_FEEDBACK_EMAIL}.`,
        });
        return;
      }
      const store = await readStoreAsync();
      let ownerUser = store.users.find((u) => u.email === OWNER_FEEDBACK_EMAIL);
      if (!ownerUser) {
        ownerUser = {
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
      }
      req.authUser = ownerUser;
      req.authIdentity = { uid: verified.uid, kind: 'firebase' };
      next();
      return;
    }

    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  } catch (err) {
    console.error('OwnerAuth middleware error:', err);
    res.status(500).json({ error: 'Authentication check failed.' });
  }
}

async function requireBackgroundLibraryAdmin(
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
      const store = await readStoreAsync();
      const user =
        store.users.find((candidate) => candidate.id === serverPayload.uid) ||
        (serverPayload.un ? hydrateUserFromToken(serverPayload) : undefined);
      if (!user) {
        res.status(401).json({ error: 'Account not found.' });
        return;
      }
      if (user.email.trim().toLowerCase() !== BACKGROUND_LIBRARY_ADMIN_EMAIL) {
        res.status(403).json({ error: 'Background Library administration is restricted.' });
        return;
      }
      req.authUser = user;
      req.authIdentity = { uid: user.id, kind: 'server' };
      next();
      return;
    }

    const verified = await verifyFirebaseIdToken(token);
    if (!verified) {
      res.status(401).json({ error: 'Invalid or expired authentication token.' });
      return;
    }
    if (
      !verified.emailVerified ||
      verified.email.trim().toLowerCase() !== BACKGROUND_LIBRARY_ADMIN_EMAIL
    ) {
      res.status(403).json({ error: 'Background Library administration is restricted.' });
      return;
    }

    const store = await readStoreAsync();
    req.authUser = store.users.find(
      (candidate) => candidate.email.trim().toLowerCase() === BACKGROUND_LIBRARY_ADMIN_EMAIL
    );
    req.authIdentity = { uid: verified.uid, kind: 'firebase' };
    next();
  } catch (err) {
    console.error('Background Library admin auth error:', err);
    res.status(500).json({ error: 'Authentication check failed.' });
  }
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

function userCanEditCard(store: StoreData, card: StoredCard, userId: string): boolean {
  if (card.ownerId === userId) return true;
  if (!card.teamId) return false;
  const team = store.teams.find((t) => t.id === card.teamId);
  if (!team) return false;
  return team.members.some(
    (m) => m.userId === userId && (m.role === 'owner' || m.role === 'editor')
  );
}

export function createApiApp(): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(cookieParser());

  // Large JSON limit ONLY for R2 image uploads; strict 64kb everywhere else
  app.use('/api/media/upload', express.json({ limit: '5mb' }));
  app.use('/api/media/upload-asset', express.json({ limit: '5mb' }));
  app.use('/api/backgrounds/admin', express.json({ limit: '5mb' }));
  app.use(express.json({ limit: '64kb' }));

  // --- Kontyra Identity Callback & Auth ---
  app.get('/api/auth/kontyra/url', (req: Request, res: Response) => {
    const clientId = process.env['KONTYRA_CLIENT_ID'] || 'logtocard';
    const { state, cookieValue, codeChallenge } = createOAuthState(SESSION_SECRET);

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

      const store = await readStoreAsync();
      let user = store.users.find(
        (u) => u.kontyraSub === sub || (email && u.email === email)
      );

      if (!user) {
        let uniqueUsername = baseUsername;
        let suffix = 1;
        while (store.users.some((u) => u.username === uniqueUsername)) {
          uniqueUsername = `${baseUsername.slice(0, 18)}_${suffix++}`;
        }
        user = {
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
        };
        store.users.push(user);
      } else {
        user.kontyraSub = sub;
        user.provider = 'kontyra';
        if (fullName) user.fullName = fullName;
        if (email && !user.email) user.email = email;
      }

      await writeStoreAsync(store);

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

    const store = await readStoreAsync();
    let user = store.users.find((u) => u.id === session.userId);
    if (!user) {
      user = {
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
      store.users.push(user);
      await writeStoreAsync(store);
    }

    const token = signToken(user);
    res.json({
      connected: true,
      token,
      user: toPublicUser(user),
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
    const body = req.body as Record<string, unknown>;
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

    const store = await readStoreAsync();
    if (store.users.some((u) => u.username === rawUsername)) {
      res.status(409).json({ error: 'That username is already taken.' });
      return;
    }
    if (store.users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const { salt, hash } = hashPassword(password);
    const newUser: StoredUser = {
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
    };

    store.users.push(newUser);
    await writeStoreAsync(store);

    const token = signToken(newUser);
    res.status(201).json({ token, user: toPublicUser(newUser) });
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

    const store = await readStoreAsync();
    const cleanUsername = rawIdentifier.replace(/^@/, '');
    const user =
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

      const token = signToken(user);
      res.json({ token, user: toPublicUser(user) });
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

      const store = await readStoreAsync();
      const existing = store.users.find((u) => u.email === email);

      if (existing) {
        const token = signToken(existing);
        res.json({ needsUsername: false, token, user: toPublicUser(existing) });
        return;
      }

      let resolvedUsername = '';
      if (rawUsername) {
        const check = validateUsername(rawUsername);
        if (!check.valid) {
          res.status(400).json({ error: check.error });
          return;
        }
        if (store.users.some((u) => u.username === check.normalized)) {
          res.status(409).json({ error: 'That username is already taken.' });
          return;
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
      };
      store.users.push(newUser);
      await writeStoreAsync(store);

      const token = signToken(newUser);
      res.json({ needsUsername: false, token, user: toPublicUser(newUser) });
    } catch (err) {
      console.error('OAuth profile sync error:', err);
      res.status(500).json({ error: 'Unable to sync profile.' });
    }
  });

  app.get(
    '/api/auth/me',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      res.json({ user: toPublicUser(req.authUser) });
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
      const body = req.body as Record<string, unknown>;
      const plan = body['plan'] === 'pro' ? 'pro' : 'starter';
      const customWatermark =
        typeof body['customWatermark'] === 'string'
          ? body['customWatermark'].trim().slice(0, 48)
          : req.authUser.customWatermark;
      const brandKit = normalizeBrandKit(body['brandKit'] || req.authUser.brandKit, customWatermark);

      const store = await readStoreAsync();
      const idx = store.users.findIndex((u) => u.id === req.authUser?.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }

      store.users[idx] = {
        ...store.users[idx],
        plan,
        customWatermark: brandKit.watermarkText || customWatermark,
        brandKit,
      };
      await writeStoreAsync(store);
      res.json({ user: toPublicUser(store.users[idx]) });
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
      const body = req.body as Record<string, unknown>;
      const store = await readStoreAsync();
      const idx = store.users.findIndex((u) => u.id === req.authUser?.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }

      const current = store.users[idx];
      let nextUsername = current.username;
      if (typeof body['username'] === 'string') {
        const check = validateUsername(body['username']);
        if (!check.valid) {
          res.status(400).json({ error: check.error });
          return;
        }
        if (
          check.normalized !== current.username &&
          store.users.some((u) => u.username === check.normalized && u.id !== current.id)
        ) {
          res.status(409).json({ error: 'That username is already taken.' });
          return;
        }
        nextUsername = check.normalized;
      }

      let nextFullName = current.fullName;
      if (typeof body['fullName'] === 'string') {
        const trimmed = body['fullName'].trim();
        if (trimmed.length < 2 || trimmed.length > 100) {
          res.status(400).json({ error: 'Full name must be 2–100 characters.' });
          return;
        }
        nextFullName = trimmed;
      }

      const nextPlan =
        body['plan'] === 'pro' || body['plan'] === 'starter'
          ? body['plan']
          : current.plan;
      const nextBio =
        typeof body['bio'] === 'string'
          ? body['bio'].trim().slice(0, 160)
          : current.bio || '';
      const nextWatermark =
        typeof body['customWatermark'] === 'string'
          ? body['customWatermark'].trim().slice(0, 48)
          : current.customWatermark;
      const nextBrandKit = body['brandKit']
        ? normalizeBrandKit(body['brandKit'], nextWatermark)
        : normalizeBrandKit(current.brandKit, nextWatermark);

      store.users[idx] = {
        ...current,
        username: nextUsername,
        fullName: nextFullName,
        bio: nextBio,
        plan: nextPlan,
        customWatermark: nextBrandKit.watermarkText || nextWatermark,
        brandKit: nextBrandKit,
      };
      await writeStoreAsync(store);
      res.json({ user: toPublicUser(store.users[idx]) });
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
      const body = req.body as Record<string, unknown>;
      const currentPassword =
        typeof body['currentPassword'] === 'string' ? body['currentPassword'] : '';
      const newPassword =
        typeof body['newPassword'] === 'string' ? body['newPassword'] : '';
      const confirmPassword =
        typeof body['confirmPassword'] === 'string' ? body['confirmPassword'] : '';

      const store = await readStoreAsync();
      const idx = store.users.findIndex((u) => u.id === req.authUser?.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }

      const current = store.users[idx];
      if (current.passwordHash) {
        if (
          !currentPassword ||
          !verifyPassword(currentPassword, current.salt, current.passwordHash)
        ) {
          res.status(401).json({ error: 'Current password is incorrect.' });
          return;
        }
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

      const { salt, hash } = hashPassword(newPassword);
      store.users[idx] = {
        ...current,
        salt,
        passwordHash: hash,
      };
      await writeStoreAsync(store);
      res.json({ ok: true, user: toPublicUser(store.users[idx]) });
    }
  );

  // --- Cloudflare R2 / Media Endpoints ---
  app.get('/api/storage/status', (_req: Request, res: Response) => {
    res.json(getR2PublicMeta());
  });

  const readBackgroundCatalog = async (): Promise<StoredLibraryBackground[]> => {
    const catalog = await readR2JsonStrict<StoredLibraryBackground[]>(BACKGROUND_LIBRARY_KEY);
    return Array.isArray(catalog) ? catalog : [];
  };
  const presentBackground = (item: StoredLibraryBackground) => ({
    id: item.id,
    title: item.title,
    altText: item.altText,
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
      const raw = typeof body['imageBase64'] === 'string' ? body['imageBase64'].trim() : '';
      const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(raw);
      if (title.length < 2 || !altText || !match) {
        res.status(400).json({ error: 'Provide a title, descriptive alt text, and a PNG, JPEG, or WebP image.' });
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
    '/api/media/upload',
    (req, res, next) => void requireAnyAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authIdentity) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const body = req.body as Record<string, unknown>;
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
        res.status(500).json({ error: 'Could not upload card PNG.' });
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
      const body = req.body as Record<string, unknown>;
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
      const body = req.body as Record<string, unknown>;
      const rawDataUrl =
        typeof body['imageBase64'] === 'string' ? body['imageBase64'].trim() : '';
      if (!rawDataUrl) {
        res.status(400).json({ error: 'Missing image payload.' });
        return;
      }

      const cleanBase64 = rawDataUrl.replace(/^data:image\/[a-zA-Z+]+;base64,/i, '');
      try {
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
          res.status(400).json({ error: 'Only PNG, JPEG, or WebP images are supported.' });
          return;
        }

        const ext: 'png' | 'jpg' | 'webp' = isPng ? 'png' : isJpg ? 'jpg' : 'webp';
        const result = await uploadCardAsset(req.authIdentity.uid, buffer, ext);
        res.status(201).json(result);
      } catch (err) {
        console.error('Asset upload failed:', err);
        res.status(500).json({ error: 'Could not upload card image asset.' });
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
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(found.buffer);
  });

  // --- Changelogs API (Auto-synced to public Explore cards) ---
  app.get('/api/changelogs', async (_req: Request, res: Response) => {
    const store = await readStoreAsync();
    if (syncChangelogCardsIntoStore(store)) {
      await writeStoreAsync(store);
    }
    res.json({ changelogs: getAllMergedChangelogs(store) });
  });

  // --- Cards API ---
  app.get('/api/explore', async (req: Request, res: Response) => {
    const store = await readStoreAsync();
    if (syncChangelogCardsIntoStore(store)) {
      await writeStoreAsync(store);
    }
    const userById = new Map(store.users.map((u) => [u.id, u]));
    const cards = store.cards
      .filter((c) => c.visibility === 'public' && !c.archived)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .slice(0, 100)
      .map((c) => {
        const owner = userById.get(c.ownerId);
        return {
          ...c,
          ownerUsername: c.ownerUsername || owner?.username || undefined,
        };
      });

    void req;
    res.json({ cards });
  });

  app.get('/api/public-cards/:id', async (req: Request, res: Response) => {
    const id = String(req.params['id'] || '');
    const store = await readStoreAsync();
    const card = store.cards.find((item) => item.id === id && item.visibility === 'public' && !item.archived);
    if (!card) {
      res.status(404).json({ error: 'This card is private, archived, or unavailable.' });
      return;
    }
    const owner = store.users.find((user) => user.id === card.ownerId);
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.json({ card: {
      id: card.id,
      ownerUsername: card.ownerUsername || owner?.username || '',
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
      showWatermark: true,
      visibility: 'public',
    } });
  });

  app.get(
    '/api/cards',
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
          (t) =>
            t.id === teamId &&
            t.members.some((m) => m.userId === req.authUser?.id)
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
      const body = req.body as Record<string, unknown>;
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
      const imageMedia = normalizeImageMedia(body['imageMedia']);
      const archived = Boolean(body['archived']);
      const visibility = body['visibility'] === 'public' ? 'public' : 'private';
      const layout = normalizeLayout(body['layout']);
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

      const userPlan = req.authUser.plan === 'pro' ? 'pro' : 'starter';
      if (
        userPlan !== 'pro' &&
        (PRO_THEMES.has(theme) || PRO_FONTS.has(font) || Boolean(customFontFamily))
      ) {
        res.status(403).json({
          error: 'Premium themes, fonts, and custom font uploads require a Pro workspace.',
        });
        return;
      }

      const store = await readStoreAsync();

      if (teamId) {
        const team = store.teams.find((t) => t.id === teamId);
        const member = team?.members.find((m) => m.userId === req.authUser?.id);
        if (!team || !member || member.role === 'viewer') {
          res.status(403).json({ error: 'You cannot add cards to this team workspace.' });
          return;
        }
      }

      const userCardCount = store.cards.filter((c) => c.ownerId === req.authUser?.id).length;
      const limit = userPlan === 'pro' ? 500 : 25;
      if (!teamId && userCardCount >= limit) {
        res.status(403).json({
          error:
            userPlan === 'pro'
              ? 'You have reached the 500-card Pro storage limit.'
              : 'Free Starter includes up to 25 saved cards. Upgrade to Pro for 500 saved cards or remove an older card.',
        });
        return;
      }

      if (remixedFrom) {
        const srcIdx = store.cards.findIndex(
          (c) => c.id === remixedFrom && c.visibility === 'public'
        );
        if (srcIdx !== -1) {
          store.cards[srcIdx] = {
            ...store.cards[srcIdx],
            remixCount: (store.cards[srcIdx].remixCount || 0) + 1,
          };
        }
      }

      const now = Date.now();
      const newCard: StoredCard = {
        id: `crd_${crypto.randomBytes(10).toString('hex')}`,
        ownerId: req.authUser.id,
        ownerUsername: req.authUser.username,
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
      };

      store.cards.unshift(newCard);
      await writeStoreAsync(store);
      res.status(201).json({ card: newCard });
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
      const cardId = String(req.params['id'] || '');
      const store = await readStoreAsync();
      const idx = store.cards.findIndex((c) => c.id === cardId);
      if (idx === -1 || !userCanEditCard(store, store.cards[idx], req.authUser.id)) {
        res.status(404).json({ error: 'Card not found or access denied.' });
        return;
      }

      const current = store.cards[idx];
      const body = req.body as Record<string, unknown>;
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
      const imageMedia =
        body['imageMedia'] !== undefined
          ? normalizeImageMedia(body['imageMedia'])
          : current.imageMedia;
      const layout =
        body['layout'] !== undefined ? normalizeLayout(body['layout']) : current.layout;
      const visibility =
        body['visibility'] === 'public' || body['visibility'] === 'private'
          ? body['visibility']
          : current.visibility;
      const nextImageKey =
        typeof body['imageKey'] === 'string' &&
        (body['imageKey'] === '' || isOwnedImageKey(body['imageKey'], req.authUser.id))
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
        visibility,
        imageKey: nextImageKey,
        imageUrl: nextImageUrl,
        versions: nextVersions,
        updatedAtMs: Date.now(),
      };
      await writeStoreAsync(store);
      res.json({ card: store.cards[idx] });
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
      const cardId = String(req.params['id'] || '');
      const body = req.body as Record<string, unknown>;
      const store = await readStoreAsync();
      const idx = store.cards.findIndex((c) => c.id === cardId);
      if (idx === -1 || !userCanEditCard(store, store.cards[idx], req.authUser.id)) {
        res.status(404).json({ error: 'Card not found.' });
        return;
      }

      const current = store.cards[idx];
      const nextArchived =
        typeof body['archived'] === 'boolean' ? body['archived'] : current.archived;
      const nextVisibility =
        body['visibility'] === 'public' || body['visibility'] === 'private'
          ? body['visibility']
          : current.visibility;
      const nextFolderId =
        body['folderId'] === null || body['folderId'] === ''
          ? undefined
          : typeof body['folderId'] === 'string'
            ? body['folderId'].trim().slice(0, 64)
            : current.folderId;
      const nextImageKey =
        typeof body['imageKey'] === 'string' &&
        (body['imageKey'] === '' ||
          isOwnedImageKey(body['imageKey'], req.authUser.id))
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
      await writeStoreAsync(store);
      res.json({ card: store.cards[idx] });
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
      const cardId = String(req.params['id'] || '');
      const store = await readStoreAsync();
      const source = store.cards.find((c) => c.id === cardId);
      if (!source || !userCanEditCard(store, source, req.authUser.id)) {
        res.status(404).json({ error: 'Card not found.' });
        return;
      }

      const userPlan = req.authUser.plan === 'pro' ? 'pro' : 'starter';
      const limit = userPlan === 'pro' ? 500 : 25;
      const userCardCount = store.cards.filter((c) => c.ownerId === req.authUser?.id).length;
      if (!source.teamId && userCardCount >= limit) {
        res.status(403).json({
          error: 'Storage limit reached. Remove an older card or upgrade to Pro.',
        });
        return;
      }

      const now = Date.now();
      const clone: StoredCard = {
        ...source,
        id: `crd_${crypto.randomBytes(10).toString('hex')}`,
        ownerId: req.authUser.id,
        ownerUsername: req.authUser.username,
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
      };
      store.cards.unshift(clone);
      await writeStoreAsync(store);
      res.status(201).json({ card: clone });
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
      const cardId = String(req.params['id'] || '');
      const body = (req.body || {}) as Record<string, unknown>;
      const versionId = typeof body['versionId'] === 'string' ? body['versionId'] : '';
      const store = await readStoreAsync();
      const idx = store.cards.findIndex((c) => c.id === cardId);
      if (idx === -1 || !userCanEditCard(store, store.cards[idx], req.authUser.id)) {
        res.status(404).json({ error: 'Card not found.' });
        return;
      }

      const current = store.cards[idx];
      const targetVersion = (current.versions || []).find((v) => v.versionId === versionId);
      if (!targetVersion) {
        res.status(404).json({ error: 'Version snapshot not found.' });
        return;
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
        versions: [prevSnapshot, ...remaining].slice(0, 15),
        updatedAtMs: Date.now(),
      };
      await writeStoreAsync(store);
      res.json({ card: store.cards[idx] });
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
      const cardId = String(req.params['id'] || '');
      const store = await readStoreAsync();
      const target = store.cards.find((c) => c.id === cardId);
      if (!target || !userCanEditCard(store, target, req.authUser.id)) {
        res.status(404).json({ error: 'Card not found.' });
        return;
      }

      store.cards = store.cards.filter((c) => c.id !== cardId);
      await writeStoreAsync(store);

      if (target.imageKey) {
        try {
          await deleteCardPng(target.imageKey);
        } catch {
          console.warn('Card media cleanup failed after card deletion.');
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

    const store = await readStoreAsync();
    const idx = store.cards.findIndex((c) => c.id === cardId);
    if (idx === -1) {
      res.status(404).json({ error: 'Card not found.' });
      return;
    }

    const target = store.cards[idx];
    if (target.visibility !== 'public') {
      const header = req.headers.authorization;
      const token = header && header.startsWith('Bearer ') ? header.slice(7).trim() : '';
      const payload = token ? verifyToken(token) : null;
      if (!payload || !userCanEditCard(store, target, payload.uid)) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
    }

    const now = Date.now();
    store.cards[idx] = {
      ...target,
      exportCount: eventType === 'export' ? (target.exportCount || 0) + 1 : target.exportCount || 0,
      viewCount: eventType === 'view' ? (target.viewCount || 0) + 1 : target.viewCount || 0,
      lastExportedAtMs: eventType === 'export' ? now : target.lastExportedAtMs || 0,
    };
    await writeStoreAsync(store);
    res.json({
      ok: true,
      exportCount: store.cards[idx].exportCount,
      viewCount: store.cards[idx].viewCount,
      lastExportedAtMs: store.cards[idx].lastExportedAtMs,
    });
  });

  app.post(
    '/api/cards/:id/like',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const cardId = String(req.params['id'] || '');
      const store = await readStoreAsync();
      const idx = store.cards.findIndex(
        (c) => c.id === cardId && c.visibility === 'public' && !c.archived
      );
      if (idx === -1) {
        res.status(404).json({ error: 'Public card not found.' });
        return;
      }
      const likes = new Set(store.cards[idx].likedBy || []);
      if (likes.has(req.authUser.id)) {
        likes.delete(req.authUser.id);
      } else {
        likes.add(req.authUser.id);
      }
      store.cards[idx] = {
        ...store.cards[idx],
        likedBy: Array.from(likes),
      };
      await writeStoreAsync(store);
      res.json({ likedBy: store.cards[idx].likedBy });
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
      const cardId = String(req.params['id'] || '');
      const store = await readStoreAsync();
      const idx = store.cards.findIndex(
        (c) => c.id === cardId && c.visibility === 'public' && !c.archived
      );
      if (idx === -1) {
        res.status(404).json({ error: 'Public card not found.' });
        return;
      }
      const bookmarks = new Set(store.cards[idx].bookmarkedBy || []);
      if (bookmarks.has(req.authUser.id)) {
        bookmarks.delete(req.authUser.id);
      } else {
        bookmarks.add(req.authUser.id);
      }
      store.cards[idx] = {
        ...store.cards[idx],
        bookmarkedBy: Array.from(bookmarks),
      };
      await writeStoreAsync(store);
      res.json({ bookmarkedBy: store.cards[idx].bookmarkedBy });
    }
  );

  app.post('/api/cards/:id/remix', async (req: Request, res: Response) => {
    const cardId = String(req.params['id'] || '');
    const store = await readStoreAsync();
    const idx = store.cards.findIndex(
      (c) => c.id === cardId && c.visibility === 'public' && !c.archived
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Public card not found.' });
      return;
    }
    store.cards[idx] = {
      ...store.cards[idx],
      remixCount: (store.cards[idx].remixCount || 0) + 1,
    };
    await writeStoreAsync(store);
    res.json({ remixCount: store.cards[idx].remixCount });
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
      const folders = teamId
        ? store.folders.filter((f) => f.teamId === teamId)
        : store.folders.filter((f) => f.ownerId === req.authUser?.id && !f.teamId);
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

      const store = await readStoreAsync();
      if (teamId) {
        const team = store.teams.find((t) => t.id === teamId);
        const member = team?.members.find((m) => m.userId === req.authUser?.id);
        if (!team || !member || member.role === 'viewer') {
          res.status(403).json({ error: 'Forbidden' });
          return;
        }
      }

      const folder: StoredFolder = {
        id: `fld_${crypto.randomBytes(8).toString('hex')}`,
        ownerId: req.authUser.id,
        teamId,
        name,
        createdAtMs: Date.now(),
      };
      store.folders.push(folder);
      await writeStoreAsync(store);
      res.status(201).json({ folder });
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
      const folderId = String(req.params['id'] || '');
      const store = await readStoreAsync();
      const target = store.folders.find((f) => f.id === folderId);
      if (!target) {
        res.status(404).json({ error: 'Folder not found.' });
        return;
      }
      const canDelete =
        target.ownerId === req.authUser.id ||
        Boolean(
          target.teamId &&
            store.teams
              .find((t) => t.id === target.teamId)
              ?.members.some(
                (m) => m.userId === req.authUser?.id && (m.role === 'owner' || m.role === 'editor')
              )
        );
      if (!canDelete) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      store.folders = store.folders.filter((f) => f.id !== folderId);
      store.cards = store.cards.map((c) =>
        c.folderId === folderId ? { ...c, folderId: undefined } : c
      );
      await writeStoreAsync(store);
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
      const teams = store.teams.filter((t) =>
        t.members.some((m) => m.userId === req.authUser?.id)
      );
      res.json({ teams });
    }
  );

  app.post(
    '/api/teams',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const name = typeof body['name'] === 'string' ? body['name'].trim().slice(0, 60) : '';
      if (name.length < 2) {
        res.status(400).json({ error: 'Team name must be at least 2 characters.' });
        return;
      }

      const store = await readStoreAsync();
      const team: StoredTeam = {
        id: `team_${crypto.randomBytes(8).toString('hex')}`,
        name,
        ownerId: req.authUser.id,
        members: [
          {
            userId: req.authUser.id,
            username: req.authUser.username,
            fullName: req.authUser.fullName,
            role: 'owner',
          },
        ],
        brandKit: normalizeBrandKit({ brandName: name }, ''),
        createdAtMs: Date.now(),
      };
      store.teams.push(team);
      await writeStoreAsync(store);
      res.status(201).json({ team });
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

      const store = await readStoreAsync();
      const idx = store.teams.findIndex((t) => t.id === teamId);
      if (idx === -1) {
        res.status(404).json({ error: 'Team not found.' });
        return;
      }
      const team = store.teams[idx];
      const caller = team.members.find((m) => m.userId === req.authUser?.id);
      if (!caller || caller.role !== 'owner') {
        res.status(403).json({ error: 'Only team owners can invite members.' });
        return;
      }

      const invited = store.users.find(
        (u) => u.username === identifier || u.email === identifier
      );
      if (!invited) {
        res.status(404).json({ error: `No account found for "${identifier}".` });
        return;
      }
      if (team.members.some((m) => m.userId === invited.id)) {
        res.status(409).json({ error: `@${invited.username} is already on this team.` });
        return;
      }

      team.members.push({
        userId: invited.id,
        username: invited.username,
        fullName: invited.fullName,
        role,
      });
      await writeStoreAsync(store);
      res.json({ team });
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
      const teamId = String(req.params['id'] || '');
      const memberId = String(req.params['memberId'] || '');
      const store = await readStoreAsync();
      const idx = store.teams.findIndex((t) => t.id === teamId);
      if (idx === -1) {
        res.status(404).json({ error: 'Team not found.' });
        return;
      }
      const team = store.teams[idx];
      if (team.ownerId !== req.authUser.id && memberId !== req.authUser.id) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      if (memberId === team.ownerId) {
        res.status(400).json({ error: 'The workspace owner cannot be removed.' });
        return;
      }
      team.members = team.members.filter((m) => m.userId !== memberId);
      await writeStoreAsync(store);
      res.json({ team });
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
      const teamId = String(req.params['id'] || '');
      const store = await readStoreAsync();
      const idx = store.teams.findIndex((t) => t.id === teamId);
      if (idx === -1) {
        res.status(404).json({ error: 'Team not found.' });
        return;
      }
      const team = store.teams[idx];
      const caller = team.members.find((m) => m.userId === req.authUser?.id);
      if (!caller || caller.role === 'viewer') {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      team.brandKit = normalizeBrandKit(body['brandKit'] || body, '');
      await writeStoreAsync(store);
      res.json({ team });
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

    const store = await readStoreAsync();
    if (clean === OFFICIAL_CHANGELOG_USERNAME && syncChangelogCardsIntoStore(store)) {
      await writeStoreAsync(store);
    }
    const user = store.users.find((u) => u.username === clean);
    if (!user) {
      res.status(404).json({ error: 'Creator not found.' });
      return;
    }

    const publicCards = store.cards
      .filter((c) => c.ownerId === user.id && c.visibility === 'public' && !c.archived)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .map((c) => ({ ...c, ownerUsername: user.username }));

    const totalLikes = publicCards.reduce((acc, c) => acc + (c.likedBy?.length || 0), 0);
    const totalViews = publicCards.reduce((acc, c) => acc + (c.viewCount || 0), 0);
    const totalRemixes = publicCards.reduce((acc, c) => acc + (c.remixCount || 0), 0);

    res.json({
      creator: {
        username: user.username,
        fullName: user.fullName,
        bio: user.bio || '',
        joinedAt: user.createdAt,
        publicCount: publicCards.length,
        totalLikes,
        totalViews,
        totalRemixes,
      },
      cards: publicCards,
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

      const store = await readStoreAsync();
      const tpl: StoredMarketplaceTemplate = {
        id: `tpl_${crypto.randomBytes(8).toString('hex')}`,
        authorId: req.authUser.id,
        authorUsername: req.authUser.username,
        name,
        category: category || 'Community',
        description,
        cardState: {
          quote,
          author:
            typeof rawCard['author'] === 'string'
              ? rawCard['author'].trim().slice(0, 48)
              : `@${req.authUser.username}`,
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
        },
        installCount: 0,
        createdAtMs: Date.now(),
      };
      store.templates.unshift(tpl);
      await writeStoreAsync(store);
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
      const id = String(req.params['id'] || '');
      const store = await readStoreAsync();
      const index = store.templates.findIndex((template) => template.id === id);
      if (index === -1) {
        res.status(404).json({ error: 'Template not found.' });
        return;
      }
      if (store.templates[index].authorId !== req.authUser.id) {
        res.status(403).json({ error: 'Only the template author can delete it.' });
        return;
      }
      store.templates.splice(index, 1);
      await writeStoreAsync(store);
      res.json({ deleted: true });
    }
  );

  app.post('/api/templates/:id/install', async (req: Request, res: Response) => {
    const id = String(req.params['id'] || '');
    const store = await readStoreAsync();
    const idx = store.templates.findIndex((t) => t.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }
    store.templates[idx] = {
      ...store.templates[idx],
      installCount: (store.templates[idx].installCount || 0) + 1,
    };
    await writeStoreAsync(store);
    res.json({ template: store.templates[idx] });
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

      const store = await readStoreAsync();
      const item: StoredFeedback = {
        id: `fb_${crypto.randomBytes(8).toString('hex')}`,
        authorId: req.authUser.id,
        authorUsername: req.authUser.username,
        title,
        category,
        description,
        status: 'open',
        votes: [req.authUser.id],
        comments: [],
        createdAtMs: Date.now(),
      };
      store.feedback.unshift(item);

      const ownerMessage: StoredOwnerMessage = {
        id: `msg_${crypto.randomBytes(8).toString('hex')}`,
        recipientEmail: OWNER_FEEDBACK_EMAIL,
        feedbackId: item.id,
        source: 'feedback',
        category,
        title,
        body: description,
        senderUserId: req.authUser.id,
        senderUsername: req.authUser.username,
        senderEmail: req.authUser.email || undefined,
        status: 'unread',
        createdAtMs: item.createdAtMs,
      };
      store.ownerMessages.unshift(ownerMessage);
      await writeStoreAsync(store);

      res.status(201).json({ item, deliveredTo: OWNER_FEEDBACK_EMAIL });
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

      const store = await readStoreAsync();
      const ownerMessage: StoredOwnerMessage = {
        id: `msg_${crypto.randomBytes(8).toString('hex')}`,
        recipientEmail: OWNER_FEEDBACK_EMAIL,
        source: 'direct',
        category,
        title,
        body: messageBody,
        senderUserId: req.authUser.id,
        senderUsername: req.authUser.username,
        senderEmail: req.authUser.email || undefined,
        status: 'unread',
        createdAtMs: Date.now(),
      };
      store.ownerMessages.unshift(ownerMessage);
      await writeStoreAsync(store);
      res.status(201).json({ ok: true, id: ownerMessage.id, deliveredTo: OWNER_FEEDBACK_EMAIL });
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

    const store = await readStoreAsync();
    const ownerMessage: StoredOwnerMessage = {
      id: `msg_${crypto.randomBytes(8).toString('hex')}`,
      recipientEmail: OWNER_FEEDBACK_EMAIL,
      source: 'support',
      category: 'Support',
      title: `Support inquiry from ${email}`,
      body: message,
      senderUsername: email.split('@')[0] || 'guest',
      senderEmail: email,
      status: 'unread',
      createdAtMs: Date.now(),
    };
    store.ownerMessages.unshift(ownerMessage);
    await writeStoreAsync(store);
    res.status(201).json({ ok: true, id: ownerMessage.id, deliveredTo: OWNER_FEEDBACK_EMAIL });
  });

  app.post(
    '/api/feedback/:id/vote',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const id = String(req.params['id'] || '');
      const store = await readStoreAsync();
      const idx = store.feedback.findIndex((f) => f.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Feedback item not found.' });
        return;
      }
      const votes = new Set(store.feedback[idx].votes || []);
      if (votes.has(req.authUser.id)) {
        votes.delete(req.authUser.id);
      } else {
        votes.add(req.authUser.id);
      }
      store.feedback[idx] = {
        ...store.feedback[idx],
        votes: Array.from(votes),
      };
      await writeStoreAsync(store);
      res.json({ item: store.feedback[idx] });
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
      const id = String(req.params['id'] || '');
      const body = (req.body || {}) as Record<string, unknown>;
      const text = typeof body['text'] === 'string' ? body['text'].trim().slice(0, 280) : '';
      if (!text) {
        res.status(400).json({ error: 'Comment text cannot be empty.' });
        return;
      }
      const store = await readStoreAsync();
      const idx = store.feedback.findIndex((f) => f.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Feedback item not found.' });
        return;
      }
      store.feedback[idx].comments.push({
        id: `fbc_${crypto.randomBytes(6).toString('hex')}`,
        authorId: req.authUser.id,
        authorUsername: req.authUser.username,
        text,
        createdAtMs: Date.now(),
      });
      await writeStoreAsync(store);
      res.status(201).json({ item: store.feedback[idx] });
    }
  );

  // --- Owner Inbox Endpoints (Strictly restricted to oladoyeheritage445@gmail.com) ---
  app.get(
    '/api/owner/messages',
    (req, res, next) => void requireOwnerAuth(req as AuthedRequest, res, next),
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
    (req, res, next) => void requireOwnerAuth(req as AuthedRequest, res, next),
    async (_req: AuthedRequest, res: Response) => {
      const store = await readStoreAsync();
      let changed = false;
      store.ownerMessages = store.ownerMessages.map((m) => {
        if (m.status === 'unread') {
          changed = true;
          return { ...m, status: 'read' as const };
        }
        return m;
      });
      if (changed) {
        await writeStoreAsync(store);
      }
      const messages = [...store.ownerMessages].sort(
        (a, b) => b.createdAtMs - a.createdAtMs
      );
      res.json({ messages });
    }
  );

  app.patch(
    '/api/owner/messages/:id',
    (req, res, next) => void requireOwnerAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      const id = String(req.params['id'] || '');
      const body = (req.body || {}) as Record<string, unknown>;
      const store = await readStoreAsync();
      const idx = store.ownerMessages.findIndex((m) => m.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Message not found.' });
        return;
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

      await writeStoreAsync(store);
      res.json({ message: store.ownerMessages[idx] });
    }
  );

  app.post(
    '/api/owner/messages/:id/reply',
    (req, res, next) => void requireOwnerAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const id = String(req.params['id'] || '');
      const body = (req.body || {}) as Record<string, unknown>;
      const reply =
        typeof body['reply'] === 'string' ? body['reply'].trim().slice(0, 500) : '';
      if (!reply) {
        res.status(400).json({ error: 'Reply text cannot be empty.' });
        return;
      }

      const store = await readStoreAsync();
      const idx = store.ownerMessages.findIndex((m) => m.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Message not found.' });
        return;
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
            authorId: req.authUser.id,
            authorUsername: req.authUser.username,
            text: reply,
            createdAtMs: Date.now(),
          });
          updatedFeedback = store.feedback[fbIdx];
        }
      }

      await writeStoreAsync(store);
      res.json({ message: store.ownerMessages[idx], feedbackItem: updatedFeedback });
    }
  );

  app.delete(
    '/api/owner/messages/:id',
    (req, res, next) => void requireOwnerAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      const id = String(req.params['id'] || '');
      const store = await readStoreAsync();
      const exists = store.ownerMessages.some((m) => m.id === id);
      if (!exists) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }
      store.ownerMessages = store.ownerMessages.filter((m) => m.id !== id);
      await writeStoreAsync(store);
      res.json({ deleted: true });
    }
  );

  // Publish a new Changelog release + automatically generate its public Explore Announcement Card
  app.post(
    '/api/owner/changelogs',
    (req, res, next) => void requireOwnerAuth(req as AuthedRequest, res, next),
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

      const store = await readStoreAsync();
      store.customChangelogs = [
        release,
        ...(store.customChangelogs || []).filter(
          (c) => c.version.toLowerCase() !== version.toLowerCase()
        ),
      ];
      // Replace card with updated content if republishing same version
      const cardId = buildChangelogCardId(version);
      store.cards = store.cards.filter((c) => c.id !== cardId);
      syncChangelogCardsIntoStore(store);
      await writeStoreAsync(store);

      const publishedCard = store.cards.find((c) => c.id === cardId);
      res.status(201).json({ release, card: publishedCard });
    }
  );

  return app;
}
