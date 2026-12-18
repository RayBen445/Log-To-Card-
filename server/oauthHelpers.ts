import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface OAuthSessionPayload {
  userId: string;
  username: string;
  fullName: string;
  email: string;
  plan: 'starter' | 'pro' | 'business';
  customWatermark: string;
  hasPassword: boolean;
  exp: number;
}

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export interface RequestLike {
  headers?: Record<string, string | string[] | undefined>;
}

function getHeaderString(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string
): string {
  if (!headers) return '';
  const val = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(val)) return val[0] || '';
  return typeof val === 'string' ? val : '';
}

export function getAppUrl(req?: RequestLike): string {
  const configured = (process.env['APP_URL'] || '').trim();
  if (configured && configured !== 'MY_APP_URL') {
    return configured.replace(/\/+$/, '');
  }

  const forwardedHost = getHeaderString(req?.headers, 'x-forwarded-host');
  const host = forwardedHost || getHeaderString(req?.headers, 'host');
  if (host) {
    const proto =
      getHeaderString(req?.headers, 'x-forwarded-proto') ||
      (host.startsWith('localhost') || host.startsWith('127.0.0.1')
        ? 'http'
        : 'https');
    return `${proto.split(',')[0].trim()}://${host.split(',')[0].trim()}`.replace(
      /\/+$/,
      ''
    );
  }

  const vercelProd = (process.env['VERCEL_PROJECT_PRODUCTION_URL'] || '').trim();
  if (vercelProd) {
    return `https://${vercelProd.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
  }

  const vercelUrl = (process.env['VERCEL_URL'] || '').trim();
  if (vercelUrl) {
    return `https://${vercelUrl.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
  }

  return 'http://localhost:3000';
}

export function getExpectedOrigin(req?: RequestLike): string {
  return new URL(getAppUrl(req)).origin;
}

export function isAllowedRequestOrigin(
  originHeader: string | undefined,
  req?: RequestLike
): boolean {
  if (!originHeader) return false;
  if (originHeader === getExpectedOrigin(req)) return true;
  const host =
    getHeaderString(req?.headers, 'x-forwarded-host') ||
    getHeaderString(req?.headers, 'host');
  if (host) {
    try {
      const originUrl = new URL(originHeader);
      if (originUrl.host === host.split(',')[0].trim()) return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function getRedirectUri(
  callbackPath = '/auth/callback',
  req?: RequestLike
): string {
  return `${getAppUrl(req)}${callbackPath}`;
}

export function createPkceChallenge(verifier: string): string {
  return crypto.createHash('sha256').update(verifier, 'utf8').digest('base64url');
}

function deriveAesKey(secret: string): Buffer {
  return crypto.createHash('sha256').update(secret, 'utf8').digest();
}

function sealJson(payload: unknown, secret: string): string {
  const key = deriveAesKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${encrypted.toString('base64url')}.${tag.toString('base64url')}`;
}

function unsealJson<T>(token: string, secret: string): T | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [ivB64, encB64, tagB64] = parts;
  if (!ivB64 || !encB64 || !tagB64) return null;

  try {
    const key = deriveAesKey(secret);
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivB64, 'base64url')
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(encB64, 'base64url')),
      decipher.final(),
    ]);
    return JSON.parse(decrypted.toString('utf8')) as T;
  } catch {
    return null;
  }
}

export function createOAuthState(secret: string, legalAccepted = false): {
  state: string;
  cookieValue: string;
  codeVerifier: string;
  codeChallenge: string;
} {
  const state = crypto.randomBytes(32).toString('hex');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = createPkceChallenge(codeVerifier);

  const cookieValue = sealJson(
    {
      state,
      codeVerifier,
      legalAccepted,
      exp: Date.now() + STATE_TTL_MS,
    },
    secret
  );

  return { state, cookieValue, codeVerifier, codeChallenge };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieValue: string | undefined,
  secret: string
): { valid: boolean; codeVerifier?: string; legalAccepted?: boolean } {
  if (!incomingState || !cookieValue) return { valid: false };
  const parsed = unsealJson<{
    state?: string;
    codeVerifier?: string;
    legalAccepted?: boolean;
    exp?: number;
  }>(
    cookieValue,
    secret
  );
  if (
    !parsed ||
    !parsed.state ||
    !parsed.codeVerifier ||
    typeof parsed.exp !== 'number' ||
    parsed.exp <= Date.now()
  ) {
    return { valid: false };
  }

  const a = Buffer.from(parsed.state, 'utf8');
  const b = Buffer.from(incomingState, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false };
  }

  return {
    valid: true,
    codeVerifier: parsed.codeVerifier,
    legalAccepted: parsed.legalAccepted === true,
  };
}

export function createOAuthSessionCookie(
  user: Omit<OAuthSessionPayload, 'exp'>,
  secret: string
): string {
  return sealJson(
    {
      ...user,
      exp: Date.now() + SESSION_TTL_MS,
    },
    secret
  );
}

export function readOAuthSessionCookie(
  cookieValue: string | undefined,
  secret: string
): OAuthSessionPayload | null {
  if (!cookieValue) return null;
  const parsed = unsealJson<OAuthSessionPayload>(cookieValue, secret);
  if (!parsed || !parsed.userId || typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) {
    return null;
  }
  return parsed;
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Authentication successful. This window will close automatically.'
    : 'Authentication failed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>Kontyra Sign In</title></head>
  <body style="font-family: system-ui, sans-serif; background: #09090B; color: #FAFAFA; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p style="font-size: 14px; color: #A1A1AA;">${statusText}</p>
  </body>
</html>`;
}
