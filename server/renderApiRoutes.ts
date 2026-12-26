import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import {
  CARD_FONTS,
  CARD_THEMES,
  resolveCardLayout,
  stripAttributionAt,
  type CardAspectRatio,
  type CardCustomDimensions,
  type CardFontId,
  type CardMode,
  type CardModeMeta,
  type CardTextAlign,
  type CardThemeId,
} from '../src/types/card.ts';
import { roundCreditAmount } from '../src/types/credits.ts';
import {
  chargeUserCredits,
  getEffectiveUserPlan,
  getUserCreditSummary,
  isPaidPlan,
  isPrimaryOwnerUser,
  normalizePlatformConfig,
} from './creditsService.ts';
import {
  getPublicRenderCatalog,
  rasterizeSvgToPng,
  renderCardToSvg,
  type RenderSpec,
} from './renderSvgCard.ts';
import type { StoreData, StoredApiKey, StoredUser } from './storeTypes.ts';

export interface RenderApiDeps {
  withStoreLock: <T>(fn: (store: StoreData) => T | Promise<T>) => Promise<T>;
  readStore: () => StoreData;
  requireAuth: (req: Request & { authUser?: StoredUser }, res: Response, next: NextFunction) => unknown;
}

const VALID_THEME_IDS = new Set<string>(Object.keys(CARD_THEMES));
const VALID_FONT_IDS = new Set<string>(CARD_FONTS.map((f) => f.id));
const VALID_RATIOS = new Set<string>(['1:1', '16:9', '4:5', '9:16', 'custom']);
const VALID_MODES = new Set<string>(['quote', 'greeting', 'announcement', 'qotd']);
const VALID_ALIGNS = new Set<string>(['left', 'center', 'right']);
const VALID_FORMATS = new Set<string>(['png', 'svg', 'url']);
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 200;
const MAX_KEYS_PER_USER = 10;

interface CachedRender {
  cacheKey: string;
  mimeType: 'image/png' | 'image/svg+xml';
  buffer: Buffer;
  width: number;
  height: number;
  createdAtMs: number;
  expiresAtMs: number;
}

const renderCache = new Map<string, CachedRender>();
const keyRateBuckets = new Map<string, number[]>();

function hashApiKey(secret: string): string {
  return crypto.createHash('sha256').update(secret, 'utf8').digest('hex');
}

function constantTimeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

function extractApiKeyFromRequest(req: Request): string | null {
  const xKey = req.headers['x-api-key'];
  if (typeof xKey === 'string' && xKey.trim().startsWith('ltc_live_')) {
    return xKey.trim();
  }
  const auth = req.headers.authorization;
  if (typeof auth === 'string') {
    const match = auth.match(/^Bearer\s+(ltc_live_\S+)$/i);
    if (match?.[1]) return match[1].trim();
  }
  return null;
}

function normalizeDomainList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw.slice(0, 20)) {
    if (typeof item !== 'string') continue;
    const cleaned = item
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
      .replace(/:\d+$/, '');
    if (cleaned && /^[a-z0-9.-]{1,120}$/.test(cleaned) && !out.includes(cleaned)) {
      out.push(cleaned);
    }
  }
  return out;
}

function isOriginAllowed(req: Request, allowedDomains: string[]): boolean {
  if (allowedDomains.length === 0) return true;
  const originHeader =
    typeof req.headers.origin === 'string'
      ? req.headers.origin
      : typeof req.headers.referer === 'string'
        ? req.headers.referer
        : '';
  // Allow server-to-server callers without browser Origin/Referer headers
  if (!originHeader) return true;
  try {
    const host = new URL(originHeader).hostname.toLowerCase();
    return allowedDomains.some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

function checkRateLimit(
  keyId: string,
  hourlyLimit: number,
  dailyLimit: number,
  now: number
): { allowed: true } | { allowed: false; retryAfterSec: number; message: string } {
  const dayAgo = now - 24 * 60 * 60 * 1000;
  const hourAgo = now - 60 * 60 * 1000;
  const existing = (keyRateBuckets.get(keyId) || []).filter((ts) => ts > dayAgo);
  const lastHour = existing.filter((ts) => ts > hourAgo);
  if (lastHour.length >= hourlyLimit) {
    const oldest = lastHour[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + 60 * 60 * 1000 - now) / 1000));
    return {
      allowed: false,
      retryAfterSec,
      message: `Hourly API rate limit (${hourlyLimit}/hr) reached. Retry in ${retryAfterSec}s.`,
    };
  }
  if (existing.length >= dailyLimit) {
    const oldest = existing[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + 24 * 60 * 60 * 1000 - now) / 1000));
    return {
      allowed: false,
      retryAfterSec,
      message: `Daily API rate limit (${dailyLimit}/day) reached.`,
    };
  }
  existing.push(now);
  keyRateBuckets.set(keyId, existing);
  return { allowed: true };
}

function storeInRenderCache(entry: CachedRender) {
  if (renderCache.has(entry.cacheKey)) {
    renderCache.delete(entry.cacheKey);
  }
  renderCache.set(entry.cacheKey, entry);
  while (renderCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = renderCache.keys().next().value;
    if (!oldestKey) break;
    renderCache.delete(oldestKey);
  }
}

function getFromRenderCache(cacheKey: string, now = Date.now()): CachedRender | null {
  const hit = renderCache.get(cacheKey);
  if (!hit) return null;
  if (hit.expiresAtMs <= now) {
    renderCache.delete(cacheKey);
    return null;
  }
  // Refresh recency
  renderCache.delete(cacheKey);
  renderCache.set(cacheKey, hit);
  return hit;
}

function sanitizePublicApiKey(key: StoredApiKey) {
  return {
    id: key.id,
    label: key.label,
    prefix: key.prefix,
    teamId: key.teamId || null,
    allowedDomains: key.allowedDomains || [],
    status: key.status,
    renderCount: key.renderCount || 0,
    cacheHitCount: key.cacheHitCount || 0,
    creditsSpent: roundCreditAmount(key.creditsSpent || 0),
    createdAtMs: key.createdAtMs,
    lastUsedAtMs: key.lastUsedAtMs,
    revokedAtMs: key.revokedAtMs || null,
  };
}

function parseRenderInput(
  body: Record<string, unknown>,
  defaults: {
    theme: CardThemeId;
    font: CardFontId;
    watermarkText: string;
    brandName: string;
    brandAccentColor?: string;
    isPaid: boolean;
  }
): { ok: true; spec: RenderSpec; format: 'png' | 'svg' | 'url' } | { ok: false; error: string } {
  const rawQuote = typeof body['quote'] === 'string' ? body['quote'].trim() : '';
  if (!rawQuote) {
    return { ok: false, error: 'A non-empty "quote" string is required.' };
  }
  if (rawQuote.length > 260) {
    return { ok: false, error: '"quote" must be 260 characters or fewer.' };
  }

  const rawModeMeta =
    body['modeMeta'] && typeof body['modeMeta'] === 'object'
      ? (body['modeMeta'] as Record<string, unknown>)
      : {};

  const headline = (
    typeof body['headline'] === 'string'
      ? body['headline']
      : typeof rawModeMeta['headline'] === 'string'
        ? rawModeMeta['headline']
        : ''
  )
    .trim()
    .slice(0, 90);

  const author =
    typeof body['author'] === 'string' ? stripAttributionAt(body['author']).slice(0, 48) : '';

  const requestedTheme =
    typeof body['theme'] === 'string' && body['theme'].trim()
      ? body['theme'].trim()
      : defaults.theme;
  if (!VALID_THEME_IDS.has(requestedTheme)) {
    return { ok: false, error: `Unknown theme "${requestedTheme}". Call GET /api/v1/themes.` };
  }
  const theme = requestedTheme as CardThemeId;

  const requestedFont =
    typeof body['font'] === 'string' && body['font'].trim()
      ? body['font'].trim()
      : defaults.font;
  if (!VALID_FONT_IDS.has(requestedFont)) {
    return { ok: false, error: `Unknown font "${requestedFont}". Call GET /api/v1/themes.` };
  }
  const font = requestedFont as CardFontId;

  const requestedRatio =
    typeof body['aspectRatio'] === 'string' && body['aspectRatio'].trim()
      ? body['aspectRatio'].trim()
      : '1:1';
  if (!VALID_RATIOS.has(requestedRatio)) {
    return { ok: false, error: 'aspectRatio must be one of 1:1, 16:9, 4:5, 9:16, or custom.' };
  }
  const aspectRatio = requestedRatio as CardAspectRatio;

  let customDimensions: CardCustomDimensions | undefined;
  if (aspectRatio === 'custom') {
    const w = Number(body['width']);
    const h = Number(body['height']);
    if (
      !Number.isFinite(w) ||
      !Number.isFinite(h) ||
      w < 600 ||
      w > 2400 ||
      h < 600 ||
      h > 2400
    ) {
      return { ok: false, error: 'Custom width and height must be between 600 and 2400 pixels.' };
    }
    customDimensions = { width: Math.round(w), height: Math.round(h) };
  }

  const requestedMode =
    typeof body['mode'] === 'string' && VALID_MODES.has(body['mode'].trim())
      ? (body['mode'].trim() as CardMode)
      : 'quote';

  const rawHandle =
    typeof body['authorHandle'] === 'string'
      ? body['authorHandle']
      : typeof rawModeMeta['authorHandle'] === 'string'
        ? rawModeMeta['authorHandle']
        : '';
  const authorHandle = rawHandle
    .trim()
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .slice(0, 32);

  const modeMeta: CardModeMeta = {
    ...(headline ? { headline } : {}),
    ...(authorHandle ? { authorHandle } : {}),
    occasion:
      typeof rawModeMeta['occasion'] === 'string'
        ? rawModeMeta['occasion'].trim().slice(0, 48)
        : undefined,
    recipient:
      typeof rawModeMeta['recipient'] === 'string'
        ? rawModeMeta['recipient'].trim().slice(0, 48)
        : undefined,
    sender:
      typeof rawModeMeta['sender'] === 'string'
        ? rawModeMeta['sender'].trim().slice(0, 48)
        : undefined,
    badge:
      typeof rawModeMeta['badge'] === 'string'
        ? rawModeMeta['badge'].trim().slice(0, 40)
        : undefined,
    ctaText:
      typeof rawModeMeta['ctaText'] === 'string'
        ? rawModeMeta['ctaText'].trim().slice(0, 60)
        : undefined,
  };

  const rawLayout =
    body['layout'] && typeof body['layout'] === 'object'
      ? (body['layout'] as Record<string, unknown>)
      : {};
  const layout = resolveCardLayout({
    textAlign: VALID_ALIGNS.has(String(rawLayout['textAlign']))
      ? (rawLayout['textAlign'] as CardTextAlign)
      : undefined,
    headlineAlign: VALID_ALIGNS.has(String(rawLayout['headlineAlign']))
      ? (rawLayout['headlineAlign'] as CardTextAlign)
      : undefined,
    bodyAlign: VALID_ALIGNS.has(String(rawLayout['bodyAlign']))
      ? (rawLayout['bodyAlign'] as CardTextAlign)
      : undefined,
    showHeadlineDivider: rawLayout['showHeadlineDivider'] === true ? true : undefined,
    verticalAlign:
      rawLayout['verticalAlign'] === 'top' || rawLayout['verticalAlign'] === 'bottom'
        ? rawLayout['verticalAlign']
        : undefined,
    paddingScale:
      rawLayout['paddingScale'] === 'compact' || rawLayout['paddingScale'] === 'airy'
        ? rawLayout['paddingScale']
        : undefined,
    fontScale:
      typeof rawLayout['fontScale'] === 'number' ? rawLayout['fontScale'] : undefined,
    accentStyle:
      rawLayout['accentStyle'] === 'quotes' ||
      rawLayout['accentStyle'] === 'frame' ||
      rawLayout['accentStyle'] === 'none'
        ? rawLayout['accentStyle']
        : undefined,
    patternOverlay:
      rawLayout['patternOverlay'] === 'snow' ||
      rawLayout['patternOverlay'] === 'sparkles' ||
      rawLayout['patternOverlay'] === 'grid' ||
      rawLayout['patternOverlay'] === 'none'
        ? rawLayout['patternOverlay']
        : undefined,
  });

  const requestedFormat =
    typeof body['format'] === 'string' ? body['format'].trim().toLowerCase() : 'png';
  if (!VALID_FORMATS.has(requestedFormat)) {
    return { ok: false, error: 'format must be one of "png", "svg", or "url".' };
  }
  const format = requestedFormat as 'png' | 'svg' | 'url';

  const scale: 1 | 2 = body['scale'] === 2 && defaults.isPaid ? 2 : 1;
  const showWatermark = defaults.isPaid
    ? body['watermark'] !== false
    : true;

  return {
    ok: true,
    format,
    spec: {
      quote: rawQuote,
      headline,
      author,
      theme,
      font,
      aspectRatio,
      customDimensions,
      scale,
      mode: requestedMode,
      modeMeta,
      layout,
      showWatermark,
      watermarkText: defaults.isPaid ? defaults.watermarkText : '',
      brandName: defaults.isPaid ? defaults.brandName : '',
      brandAccentColor: defaults.isPaid ? defaults.brandAccentColor : undefined,
    },
  };
}

function resolveRenderDefaults(store: StoreData, user: StoredUser, teamId?: string) {
  const now = Date.now();
  const cfg = normalizePlatformConfig(store.platformConfig);
  const plan = getEffectiveUserPlan(
    user,
    now,
    cfg.globalProTrialExpiresAtMs,
    cfg.globalBusinessTrialExpiresAtMs
  );
  const isPaid = isPaidPlan(plan);
  const boundTeam = teamId
    ? store.teams.find(
        (t) =>
          t.id === teamId &&
          (t.ownerId === user.id || t.members.some((m) => m.userId === user.id))
      )
    : undefined;
  const kit = boundTeam?.brandKit || user.brandKit;
  return {
    plan,
    isPaid,
    theme: (kit?.defaultTheme && VALID_THEME_IDS.has(kit.defaultTheme)
      ? kit.defaultTheme
      : 'midnight-dark') as CardThemeId,
    font: (kit?.defaultFont && VALID_FONT_IDS.has(kit.defaultFont)
      ? kit.defaultFont
      : 'sans') as CardFontId,
    watermarkText: stripAttributionAt(kit?.watermarkText || user.customWatermark || ''),
    brandName: stripAttributionAt(kit?.brandName || boundTeam?.name || ''),
    brandAccentColor: kit?.accentColor,
  };
}

function computeCacheKey(spec: RenderSpec, format: 'png' | 'svg' | 'url'): string {
  const effectiveMime = format === 'svg' ? 'svg' : 'png';
  return crypto
    .createHash('sha256')
    .update(JSON.stringify({ spec, mime: effectiveMime }), 'utf8')
    .digest('hex')
    .slice(0, 32);
}

function buildAbsoluteBaseUrl(req: Request): string {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto =
    typeof forwardedProto === 'string' && forwardedProto.trim()
      ? forwardedProto.split(',')[0].trim()
      : req.protocol || 'https';
  const host =
    (typeof req.headers['x-forwarded-host'] === 'string' &&
      req.headers['x-forwarded-host'].split(',')[0].trim()) ||
    req.get('host') ||
    '';
  return host ? `${proto}://${host}` : '';
}

export function registerRenderApiRoutes(app: Express, deps: RenderApiDeps) {
  // Public discovery endpoint for themes, fonts, ratios, and bounds
  app.get('/api/v1/themes', (_req: Request, res: Response) => {
    res.json(getPublicRenderCatalog());
  });

  // Safe cached image serving endpoint for format: "url"
  app.get('/api/v1/renders/:cacheKey', (req: Request, res: Response) => {
    const cacheKey = String(req.params['cacheKey'] || '').replace(/\.(png|svg)$/i, '');
    if (!/^[a-f0-9]{16,64}$/.test(cacheKey)) {
      res.status(404).json({ error: 'Rendered asset not found.' });
      return;
    }
    const cached = getFromRenderCache(cacheKey);
    if (!cached) {
      res.status(404).json({ error: 'Rendered asset expired or not found.' });
      return;
    }
    res.setHeader('Content-Type', cached.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
    if (cached.mimeType === 'image/svg+xml') {
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    }
    res.send(cached.buffer);
  });

  // Main Headless Render Endpoint (API Key authenticated)
  app.post('/api/v1/render', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const rawSecret = extractApiKeyFromRequest(req);
    if (!rawSecret) {
      res.status(401).json({
        error: 'Missing API key. Pass Authorization: Bearer ltc_live_... or x-api-key header.',
      });
      return;
    }
    const secretHash = hashApiKey(rawSecret);

    const storeSnapshot = deps.readStore();
    const cfg = normalizePlatformConfig(storeSnapshot.platformConfig);
    if (cfg.apiRenderEnabled === false) {
      res.status(503).json({ error: 'Headless Render API is temporarily disabled.' });
      return;
    }

    const keys = storeSnapshot.apiKeys || [];
    const matchedKey = keys.find(
      (k) => k.status === 'active' && constantTimeHexEqual(k.secretHash, secretHash)
    );
    if (!matchedKey) {
      res.status(401).json({ error: 'Invalid or revoked API key.' });
      return;
    }

    if (!isOriginAllowed(req, matchedKey.allowedDomains || [])) {
      res.status(403).json({ error: 'Request origin is not in this API key allowlist.' });
      return;
    }

    const ownerUser = storeSnapshot.users.find((u) => u.id === matchedKey.userId);
    if (!ownerUser || ownerUser.accountStatus === 'suspended' || ownerUser.accountStatus === 'banned') {
      res.status(403).json({ error: 'API key owner account is not active.' });
      return;
    }

    const hourlyLimit = cfg.apiRateLimitHourly ?? 120;
    const dailyLimit = cfg.apiRateLimitDaily ?? 1000;
    const rate = checkRateLimit(matchedKey.id, hourlyLimit, dailyLimit, Date.now());
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({ error: rate.message });
      return;
    }

    const defaults = resolveRenderDefaults(storeSnapshot, ownerUser, matchedKey.teamId);
    const parsed = parseRenderInput((req.body || {}) as Record<string, unknown>, defaults);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const { spec, format } = parsed;
    const themeMeta = CARD_THEMES[spec.theme];
    const fontMeta = CARD_FONTS.find((f) => f.id === spec.font);
    if (!defaults.isPaid && (themeMeta?.isPro || fontMeta?.isPro)) {
      res.status(403).json({
        error: 'Pro themes and fonts require an active Pro or Business workspace.',
      });
      return;
    }

    const cacheKey = computeCacheKey(spec, format);
    const cachedHit = getFromRenderCache(cacheKey);
    const renderCost = roundCreditAmount(cfg.apiRenderCost ?? 0.25);
    const idempotencyHeader =
      typeof req.headers['idempotency-key'] === 'string'
        ? req.headers['idempotency-key'].trim().slice(0, 128)
        : '';

    if (cachedHit) {
      const remainingBalance = await deps.withStoreLock((store) => {
        const keyRec = (store.apiKeys || []).find((k) => k.id === matchedKey.id);
        if (keyRec) {
          keyRec.renderCount = (keyRec.renderCount || 0) + 1;
          keyRec.cacheHitCount = (keyRec.cacheHitCount || 0) + 1;
          keyRec.lastUsedAtMs = Date.now();
        }
        return getUserCreditSummary(store, ownerUser.id).balance;
      });

      res.setHeader('X-LogToCard-Cache', 'HIT');
      res.setHeader('X-LogToCard-Credits-Charged', '0');
      res.setHeader('X-LogToCard-Render-Ms', String(Date.now() - startedAt));
      if (format === 'url') {
        const ext = cachedHit.mimeType === 'image/svg+xml' ? 'svg' : 'png';
        const base = buildAbsoluteBaseUrl(req);
        res.json({
          url: `${base}/api/v1/renders/${cacheKey}.${ext}`,
          path: `/api/v1/renders/${cacheKey}.${ext}`,
          format: ext,
          width: cachedHit.width,
          height: cachedHit.height,
          cacheHit: true,
          creditsCharged: 0,
          remainingBalance,
          renderMs: Date.now() - startedAt,
        });
        return;
      }
      res.setHeader('Content-Type', cachedHit.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (cachedHit.mimeType === 'image/svg+xml') {
        res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
      }
      res.send(cachedHit.buffer);
      return;
    }

    // Preflight balance check before spending CPU on rasterization
    if (renderCost > 0) {
      const preflightBalance = getUserCreditSummary(storeSnapshot, ownerUser.id).balance;
      const hasUnlimited =
        isPrimaryOwnerUser(ownerUser) && ownerUser.ownerUnlimitedCreditsEnabled === true;
      if (!hasUnlimited && preflightBalance < renderCost) {
        res.status(402).json({
          error: 'Insufficient credits for API render. Top up credits in your Account.',
        });
        return;
      }
    }

    let rendered: {
      buffer: Buffer;
      mimeType: 'image/png' | 'image/svg+xml';
      isSvg: boolean;
      outputWidth: number;
      outputHeight: number;
    };
    try {
      const { svg, width, height } = renderCardToSvg(spec);
      const outputWidth = width * spec.scale;
      const outputHeight = height * spec.scale;
      const isSvg = format === 'svg';
      const buffer = isSvg ? Buffer.from(svg, 'utf8') : rasterizeSvgToPng(svg, outputWidth);
      rendered = {
        buffer,
        mimeType: isSvg ? 'image/svg+xml' : 'image/png',
        isSvg,
        outputWidth: isSvg ? width : outputWidth,
        outputHeight: isSvg ? height : outputHeight,
      };
    } catch (err) {
      console.error('Headless render error:', err);
      res.status(500).json({ error: 'Could not render card image. Please try again.' });
      return;
    }

    // Charge credits atomically only after render succeeds
    const chargeResult = await deps.withStoreLock((store) => {
      const liveKey = (store.apiKeys || []).find(
        (k) => k.id === matchedKey.id && k.status === 'active'
      );
      if (!liveKey) {
        return { ok: false as const, status: 401, error: 'API key was revoked.' };
      }
      const liveCost = roundCreditAmount(
        normalizePlatformConfig(store.platformConfig).apiRenderCost ?? 0.25
      );
      if (liveCost > 0) {
        const mutation = chargeUserCredits(store, {
          userId: ownerUser.id,
          amount: liveCost,
          type: 'api_render',
          description: `Headless API render (${spec.theme}, ${spec.aspectRatio}, ${format})`,
          referenceId: cacheKey,
          idempotencyKey: idempotencyHeader ? `api_${matchedKey.id}_${idempotencyHeader}` : undefined,
          metadata: {
            apiKeyId: liveKey.id,
            theme: spec.theme,
            format,
            aspectRatio: spec.aspectRatio,
          },
        });
        if (!mutation.ok) {
          return {
            ok: false as const,
            status: mutation.status === 400 ? 402 : mutation.status,
            error:
              mutation.status === 400
                ? 'Insufficient credits for API render. Top up credits in your Account.'
                : mutation.error,
          };
        }
        liveKey.creditsSpent = roundCreditAmount((liveKey.creditsSpent || 0) + liveCost);
      }
      liveKey.renderCount = (liveKey.renderCount || 0) + 1;
      liveKey.lastUsedAtMs = Date.now();
      return {
        ok: true as const,
        creditsCharged: liveCost,
        remainingBalance: getUserCreditSummary(store, ownerUser.id).balance,
      };
    });

    if (!chargeResult.ok) {
      res.status(chargeResult.status).json({ error: chargeResult.error });
      return;
    }

    const now = Date.now();
    storeInRenderCache({
      cacheKey,
      mimeType: rendered.mimeType,
      buffer: rendered.buffer,
      width: rendered.outputWidth,
      height: rendered.outputHeight,
      createdAtMs: now,
      expiresAtMs: now + CACHE_TTL_MS,
    });

    const renderMs = Date.now() - startedAt;
    res.setHeader('X-LogToCard-Cache', 'MISS');
    res.setHeader('X-LogToCard-Credits-Charged', String(chargeResult.creditsCharged));
    res.setHeader('X-LogToCard-Render-Ms', String(renderMs));

    if (format === 'url') {
      const ext = rendered.isSvg ? 'svg' : 'png';
      const base = buildAbsoluteBaseUrl(req);
      res.json({
        url: `${base}/api/v1/renders/${cacheKey}.${ext}`,
        path: `/api/v1/renders/${cacheKey}.${ext}`,
        format: ext,
        width: rendered.outputWidth,
        height: rendered.outputHeight,
        cacheHit: false,
        creditsCharged: chargeResult.creditsCharged,
        remainingBalance: chargeResult.remainingBalance,
        renderMs,
      });
      return;
    }

    res.setHeader('Content-Type', rendered.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (rendered.isSvg) {
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    }
    res.send(rendered.buffer);
  });

  // Live sandbox preview for signed-in users (session auth, no API key secret needed)
  app.post(
    '/api/developers/preview-render',
    (req, res, next) =>
      void deps.requireAuth(req as Request & { authUser?: StoredUser }, res, next),
    (req: Request & { authUser?: StoredUser }, res: Response) => {
      const user = req.authUser;
      if (!user) {
        res.status(401).json({ error: 'Sign in to run a preview render.' });
        return;
      }
      const startedAt = Date.now();
      const store = deps.readStore();
      const body = (req.body || {}) as Record<string, unknown>;
      const teamId = typeof body['teamId'] === 'string' ? body['teamId'].trim() : undefined;
      const defaults = resolveRenderDefaults(store, user, teamId);
      const parsed = parseRenderInput(body, defaults);
      if (!parsed.ok) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      const { spec, format } = parsed;
      const themeMeta = CARD_THEMES[spec.theme];
      const fontMeta = CARD_FONTS.find((f) => f.id === spec.font);
      if (!defaults.isPaid && (themeMeta?.isPro || fontMeta?.isPro)) {
        res.status(403).json({
          error: 'Pro themes and fonts require an active Pro or Business workspace.',
        });
        return;
      }
      try {
        const { svg, width, height } = renderCardToSvg(spec);
        const isSvg = format === 'svg';
        const outputWidth = isSvg ? width : Math.min(1200, width * spec.scale);
        const buffer = isSvg ? Buffer.from(svg, 'utf8') : rasterizeSvgToPng(svg, outputWidth);
        const mimeType = isSvg ? 'image/svg+xml' : 'image/png';
        res.setHeader('Content-Type', mimeType);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-LogToCard-Render-Ms', String(Date.now() - startedAt));
        res.setHeader('X-LogToCard-Width', String(outputWidth));
        res.setHeader('X-LogToCard-Height', String(Math.round((height / width) * outputWidth)));
        if (isSvg) {
          res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
        }
        res.send(buffer);
      } catch (err) {
        console.error('Developer preview render error:', err);
        res.status(500).json({ error: 'Could not render preview.' });
      }
    }
  );

  // List user API keys
  app.get(
    '/api/developers/keys',
    (req, res, next) =>
      void deps.requireAuth(req as Request & { authUser?: StoredUser }, res, next),
    (req: Request & { authUser?: StoredUser }, res: Response) => {
      const user = req.authUser!;
      const store = deps.readStore();
      const cfg = normalizePlatformConfig(store.platformConfig);
      const keys = (store.apiKeys || [])
        .filter((k) => k.userId === user.id)
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .map(sanitizePublicApiKey);
      const teams = store.teams
        .filter((t) => t.ownerId === user.id || t.members.some((m) => m.userId === user.id))
        .map((t) => ({ id: t.id, name: t.name }));
      res.json({
        keys,
        teams,
        balance: getUserCreditSummary(store, user.id).balance,
        apiConfig: {
          enabled: cfg.apiRenderEnabled !== false,
          costPerRender: cfg.apiRenderCost ?? 0.25,
          rateLimitHourly: cfg.apiRateLimitHourly ?? 120,
          rateLimitDaily: cfg.apiRateLimitDaily ?? 1000,
        },
      });
    }
  );

  // Create API key (secret returned ONLY once)
  app.post(
    '/api/developers/keys',
    (req, res, next) =>
      void deps.requireAuth(req as Request & { authUser?: StoredUser }, res, next),
    async (req: Request & { authUser?: StoredUser }, res: Response) => {
      const user = req.authUser!;
      const body = (req.body || {}) as Record<string, unknown>;
      const label = typeof body['label'] === 'string' ? body['label'].trim().slice(0, 60) : '';
      if (label.length < 2) {
        res.status(400).json({ error: 'Enter a descriptive key label (2+ characters).' });
        return;
      }
      const allowedDomains = normalizeDomainList(body['allowedDomains']);
      const requestedTeamId =
        typeof body['teamId'] === 'string' && body['teamId'].trim()
          ? body['teamId'].trim()
          : undefined;

      const result = await deps.withStoreLock((store) => {
        store.apiKeys = store.apiKeys || [];
        const activeCount = store.apiKeys.filter(
          (k) => k.userId === user.id && k.status === 'active'
        ).length;
        if (activeCount >= MAX_KEYS_PER_USER) {
          return {
            ok: false as const,
            status: 400,
            error: `You can have up to ${MAX_KEYS_PER_USER} active API keys at a time.`,
          };
        }
        let validTeamId: string | undefined;
        if (requestedTeamId) {
          const team = store.teams.find(
            (t) =>
              t.id === requestedTeamId &&
              (t.ownerId === user.id || t.members.some((m) => m.userId === user.id))
          );
          if (!team) {
            return { ok: false as const, status: 403, error: 'Invalid team workspace selected.' };
          }
          validTeamId = team.id;
        }

        const rawSecret = `ltc_live_${crypto.randomBytes(24).toString('base64url')}`;
        const secretHash = hashApiKey(rawSecret);
        const record: StoredApiKey = {
          id: `ak_${crypto.randomBytes(8).toString('hex')}`,
          userId: user.id,
          teamId: validTeamId,
          label,
          prefix: `${rawSecret.slice(0, 14)}••••`,
          secretHash,
          allowedDomains,
          status: 'active',
          renderCount: 0,
          cacheHitCount: 0,
          creditsSpent: 0,
          createdAtMs: Date.now(),
          lastUsedAtMs: null,
        };
        store.apiKeys.unshift(record);
        return { ok: true as const, key: sanitizePublicApiKey(record), secret: rawSecret };
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(201).json({ key: result.key, secret: result.secret });
    }
  );

  // Update API key metadata
  app.patch(
    '/api/developers/keys/:id',
    (req, res, next) =>
      void deps.requireAuth(req as Request & { authUser?: StoredUser }, res, next),
    async (req: Request & { authUser?: StoredUser }, res: Response) => {
      const user = req.authUser!;
      const keyId = String(req.params['id'] || '');
      const body = (req.body || {}) as Record<string, unknown>;
      const result = await deps.withStoreLock((store) => {
        const keyRec = (store.apiKeys || []).find(
          (k) => k.id === keyId && k.userId === user.id
        );
        if (!keyRec) return { ok: false as const, status: 404, error: 'API key not found.' };
        if (typeof body['label'] === 'string' && body['label'].trim().length >= 2) {
          keyRec.label = body['label'].trim().slice(0, 60);
        }
        if (Array.isArray(body['allowedDomains'])) {
          keyRec.allowedDomains = normalizeDomainList(body['allowedDomains']);
        }
        if (body['teamId'] === null || body['teamId'] === '') {
          keyRec.teamId = undefined;
        } else if (typeof body['teamId'] === 'string') {
          const team = store.teams.find(
            (t) =>
              t.id === body['teamId'] &&
              (t.ownerId === user.id || t.members.some((m) => m.userId === user.id))
          );
          if (!team) return { ok: false as const, status: 403, error: 'Invalid team selected.' };
          keyRec.teamId = team.id;
        }
        return { ok: true as const, key: sanitizePublicApiKey(keyRec) };
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ key: result.key });
    }
  );

  // Revoke API key
  app.post(
    '/api/developers/keys/:id/revoke',
    (req, res, next) =>
      void deps.requireAuth(req as Request & { authUser?: StoredUser }, res, next),
    async (req: Request & { authUser?: StoredUser }, res: Response) => {
      const user = req.authUser!;
      const keyId = String(req.params['id'] || '');
      const result = await deps.withStoreLock((store) => {
        const keyRec = (store.apiKeys || []).find(
          (k) => k.id === keyId && k.userId === user.id
        );
        if (!keyRec) return { ok: false as const, status: 404, error: 'API key not found.' };
        keyRec.status = 'revoked';
        keyRec.revokedAtMs = Date.now();
        keyRateBuckets.delete(keyRec.id);
        return { ok: true as const, key: sanitizePublicApiKey(keyRec) };
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ key: result.key });
    }
  );
}
