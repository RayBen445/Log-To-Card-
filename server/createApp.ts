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
  ensureStorageFolderInitialized,
  getR2PublicMeta,
  isOwnedImageKey,
  readCardPng,
  sanitizeSegment,
  uploadCardPng,
  isR2Configured,
  readR2Json,
  writeR2Json,
} from './r2Storage.ts';

const DATA_DIR = process.env['VERCEL']
  ? path.resolve(os.tmpdir(), 'logtocard-data')
  : path.resolve(process.cwd(), '.data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid data store path');
}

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

export interface StoredUser {
  id: string;
  username: string;
  fullName: string;
  email: string;
  provider: 'local' | 'kontyra' | 'google';
  kontyraSub?: string;
  plan: 'starter' | 'pro';
  customWatermark: string;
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
  | 'rose-clay';

export type StoredCardFont = 'sans' | 'serif' | 'mono' | 'book' | 'condensed';

export interface StoredCard {
  id: string;
  ownerId: string;
  quote: string;
  author: string;
  theme: StoredCardTheme;
  font: StoredCardFont;
  aspectRatio: '1:1' | '16:9';
  showWatermark: boolean;
  archived: boolean;
  visibility: 'private' | 'public';
  imageKey: string;
  imageUrl: string;
  createdAtMs: number;
  updatedAtMs: number;
}

interface StoreData {
  users: StoredUser[];
  cards: StoredCard[];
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
      ? (raw.aspectRatio as '1:1' | '16:9')
      : '1:1';
  return {
    id: String(raw.id || ''),
    ownerId: String(raw.ownerId || ''),
    quote: String(raw.quote || ''),
    author: String(raw.author || ''),
    theme,
    font,
    aspectRatio,
    showWatermark: Boolean(raw.showWatermark),
    archived: Boolean(raw.archived),
    visibility: raw.visibility === 'public' ? 'public' : 'private',
    imageKey: typeof raw.imageKey === 'string' ? raw.imageKey : '',
    imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : '',
    createdAtMs: typeof raw.createdAtMs === 'number' ? raw.createdAtMs : Date.now(),
    updatedAtMs: typeof raw.updatedAtMs === 'number' ? raw.updatedAtMs : Date.now(),
  };
}

function readStore(): StoreData {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      return { users: [], cards: [] };
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      cards: Array.isArray(parsed.cards) ? parsed.cards.map(normalizeCard) : [],
    };
  } catch {
    return { users: [], cards: [] };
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
      const normalized: StoreData = {
        users: remote.users,
        cards: remote.cards.map(normalizeCard),
      };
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

function toPublicUser(user: StoredUser) {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    email: user.email,
    provider: user.provider,
    hasPassword: Boolean(user.passwordHash),
    plan: user.plan,
    customWatermark: user.customWatermark,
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
]);
const VALID_FONTS = new Set(['sans', 'serif', 'mono', 'book', 'condensed']);
const VALID_RATIOS = new Set(['1:1', '16:9']);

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
  return url.startsWith('/api/media/') || url.startsWith('https://');
}

export function createApiApp(): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(cookieParser());

  // Large JSON limit ONLY for R2 image uploads; strict 64kb everywhere else
  app.use('/api/media/upload', express.json({ limit: '5mb' }));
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

      const store = await readStoreAsync();
      const idx = store.users.findIndex((u) => u.id === req.authUser?.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }

      store.users[idx] = {
        ...store.users[idx],
        plan,
        customWatermark,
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
      const nextWatermark =
        typeof body['customWatermark'] === 'string'
          ? body['customWatermark'].trim().slice(0, 48)
          : current.customWatermark;

      store.users[idx] = {
        ...current,
        username: nextUsername,
        fullName: nextFullName,
        plan: nextPlan,
        customWatermark: nextWatermark,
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

  // --- Cards API ---
  app.get('/api/explore', async (_req: Request, res: Response) => {
    const store = await readStoreAsync();
    const cards = store.cards
      .filter((c) => c.visibility === 'public' && !c.archived)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .slice(0, 100);
    res.json({ cards });
  });

  app.get(
    '/api/cards',
    (req, res, next) => void requireAuth(req as AuthedRequest, res, next),
    async (req: AuthedRequest, res: Response) => {
      if (!req.authUser) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const store = await readStoreAsync();
      const cards = store.cards
        .filter((c) => c.ownerId === req.authUser?.id)
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
        .slice(0, 100);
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
        typeof body['quote'] === 'string' ? body['quote'].trim().slice(0, 260) : '';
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
      const aspectRatio =
        typeof body['aspectRatio'] === 'string' && VALID_RATIOS.has(body['aspectRatio'])
          ? (body['aspectRatio'] as StoredCard['aspectRatio'])
          : '1:1';
      const showWatermark = Boolean(body['showWatermark']);
      const archived = Boolean(body['archived']);
      const visibility = body['visibility'] === 'public' ? 'public' : 'private';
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

      const now = Date.now();
      const newCard: StoredCard = {
        id: `crd_${crypto.randomBytes(10).toString('hex')}`,
        ownerId: req.authUser.id,
        quote,
        author,
        theme,
        font,
        aspectRatio,
        showWatermark,
        archived,
        visibility,
        imageKey,
        imageUrl,
        createdAtMs: now,
        updatedAtMs: now,
      };

      const store = await readStoreAsync();
      store.cards.unshift(newCard);
      await writeStoreAsync(store);
      res.status(201).json({ card: newCard });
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
      const idx = store.cards.findIndex(
        (c) => c.id === cardId && c.ownerId === req.authUser?.id
      );
      if (idx === -1) {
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
        imageKey: nextImageKey,
        imageUrl: nextImageUrl,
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
      const target = store.cards.find(
        (c) => c.id === cardId && c.ownerId === req.authUser?.id
      );
      if (!target) {
        res.status(404).json({ error: 'Card not found.' });
        return;
      }

      store.cards = store.cards.filter(
        (c) => !(c.id === cardId && c.ownerId === req.authUser?.id)
      );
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

  return app;
}
