import dns from 'node:dns/promises';
import net from 'node:net';

export interface ExtractedLinkMeta {
  url: string;
  title: string;
  excerpt: string;
  siteName: string;
}

const MAX_RESPONSE_BYTES = 512 * 1024;
const FETCH_TIMEOUT_MS = 5500;
const MAX_REDIRECTS = 2;

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 192 && b === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === '::1' || normalized === '::') return true;
  if (normalized.startsWith('fe80:') || normalized.startsWith('fc') || normalized.startsWith('fd')) {
    return true;
  }
  if (normalized.startsWith('::ffff:')) {
    const mapped = normalized.slice(7);
    if (net.isIPv4(mapped)) {
      return isPrivateOrReservedIpv4(mapped);
    }
  }
  return false;
}

export function isPublicIpAddress(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) return !isPrivateOrReservedIpv4(ip);
  if (family === 6) return !isPrivateOrReservedIpv6(ip);
  return false;
}

async function validatePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Please enter a valid http:// or https:// URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// links are supported.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Local or private network links cannot be imported.');
  }

  if (net.isIP(hostname)) {
    if (!isPublicIpAddress(hostname)) {
      throw new Error('Private IP addresses cannot be imported.');
    }
    return parsed;
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new Error('Could not resolve that domain. Check the URL and try again.');
  }

  if (!records.length || records.some((r) => !isPublicIpAddress(r.address))) {
    throw new Error('That domain resolves to a non-public address and cannot be imported.');
  }

  return parsed;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : ' ';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : ' ';
    });
}

function cleanText(raw: string, maxLen: number): string {
  const withoutTags = raw.replace(/<[^>]*>/g, ' ');
  return decodeHtmlEntities(withoutTags).replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function extractMetaContent(html: string, keys: string[]): string {
  const keySet = new Set(keys.map((k) => k.toLowerCase()));
  const metaTagRe = /<meta\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = metaTagRe.exec(html)) !== null) {
    const tag = match[0];
    const attrRe = /([a-zA-Z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
    let property = '';
    let name = '';
    let content = '';
    let attr: RegExpExecArray | null;
    while ((attr = attrRe.exec(tag)) !== null) {
      const attrName = attr[1].toLowerCase();
      const attrVal = attr[2] ?? attr[3] ?? attr[4] ?? '';
      if (attrName === 'property') property = attrVal.toLowerCase();
      else if (attrName === 'name') name = attrVal.toLowerCase();
      else if (attrName === 'content') content = attrVal;
    }
    if ((keySet.has(property) || keySet.has(name)) && content.trim()) {
      return content.trim();
    }
  }
  return '';
}

function extractHtmlMeta(html: string, finalUrl: URL): ExtractedLinkMeta {
  // Only scan head/first portion to avoid unnecessary regex work
  const slice = html.slice(0, 120_000);
  const ogTitle = extractMetaContent(slice, ['og:title', 'twitter:title']);
  const titleTagMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(slice);
  const rawTitle = ogTitle || (titleTagMatch ? titleTagMatch[1] : '');

  const ogDesc = extractMetaContent(slice, [
    'og:description',
    'twitter:description',
    'description',
  ]);

  let excerpt = cleanText(ogDesc, 420);
  if (!excerpt) {
    // Fallback to the first substantive paragraph
    const pMatch = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
    let pm: RegExpExecArray | null;
    while ((pm = pMatch.exec(slice)) !== null) {
      const candidate = cleanText(pm[1], 420);
      if (candidate.length >= 45) {
        excerpt = candidate;
        break;
      }
    }
  }

  const rawSiteName = extractMetaContent(slice, ['og:site_name', 'application-name']);
  const fallbackHost = finalUrl.hostname.replace(/^www\./i, '');

  const title = cleanText(rawTitle, 180) || fallbackHost;
  const siteName = cleanText(rawSiteName, 48) || fallbackHost;

  return {
    url: finalUrl.toString(),
    title,
    excerpt,
    siteName,
  };
}

async function readBodyCapped(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        const remaining = maxBytes - total;
        const slice = value.byteLength > remaining ? value.slice(0, remaining) : value;
        chunks.push(slice);
        total += slice.byteLength;
      }
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // Ignore cancel errors
    }
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

export async function extractLinkMetadata(rawUrl: string): Promise<ExtractedLinkMeta> {
  let currentUrl = await validatePublicUrl(rawUrl);

  for (let attempt = 0; attempt <= MAX_REDIRECTS; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
          'User-Agent': 'LogToCardLinkImporter/1.0',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location || attempt === MAX_REDIRECTS) {
          throw new Error('Too many redirects while fetching that link.');
        }
        const nextUrl = new URL(location, currentUrl).toString();
        currentUrl = await validatePublicUrl(nextUrl);
        continue;
      }

      if (!response.ok) {
        throw new Error(`Could not fetch that page (HTTP ${response.status}).`);
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (
        contentType &&
        !contentType.includes('text/html') &&
        !contentType.includes('application/xhtml+xml')
      ) {
        throw new Error('That link does not point to a web article or HTML page.');
      }

      const html = await readBodyCapped(response, MAX_RESPONSE_BYTES);
      return extractHtmlMeta(html, currentUrl);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('Timed out while reading that link. Please try another URL.');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Could not read metadata from that link.');
}
