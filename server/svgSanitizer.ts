const MAX_SVG_BYTES = 512 * 1024;
const MIN_SVG_BYTES = 16;

const DISALLOWED_XML_DIRECTIVES = /<!(?:DOCTYPE|ENTITY|ELEMENT|ATTLIST|NOTATION)\b/i;

const DANGEROUS_TAG_PAIR_PATTERNS = [
  /<script\b[\s\S]*?<\/script>/gi,
  /<foreignObject\b[\s\S]*?<\/foreignObject>/gi,
  /<iframe\b[\s\S]*?<\/iframe>/gi,
  /<object\b[\s\S]*?<\/object>/gi,
  /<embed\b[\s\S]*?<\/embed>/gi,
  /<applet\b[\s\S]*?<\/applet>/gi,
  /<frame\b[\s\S]*?<\/frame>/gi,
  /<frameset\b[\s\S]*?<\/frameset>/gi,
  /<audio\b[\s\S]*?<\/audio>/gi,
  /<video\b[\s\S]*?<\/video>/gi,
  /<handler\b[\s\S]*?<\/handler>/gi,
  /<listener\b[\s\S]*?<\/listener>/gi,
];

const DANGEROUS_SELF_CLOSING_PATTERN =
  /<(?:script|foreignObject|iframe|object|embed|applet|frame|frameset|meta|link|base|audio|video|handler|listener)\b[^>]*\/?>/gi;

const EVENT_HANDLER_ATTR_PATTERN =
  /\s+on[a-z0-9_-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;

const UNSAFE_URI_ATTR_PATTERN =
  /\s+(?:xlink:)?(?:href|src|action|formaction|data|poster)\s*=\s*(?:"\s*(?!#)[^"]*"|'\s*(?!#)[^']*')/gi;

const UNSAFE_CSS_URL_PATTERN = /url\(\s*(?:"\s*(?!#)[^"]*"|'\s*(?!#)[^']*'|[^)#\s][^)]*)\)/gi;
const DANGEROUS_CSS_DIRECTIVE_PATTERN = /@(?:import|namespace)[^;]*;|expression\s*\([^)]*\)|behavior\s*:[^;"]*;?/gi;
const JAVASCRIPT_SCHEME_PATTERN = /(?:javascript|vbscript|data\s*:\s*text\/html|data\s*:\s*application)\s*:/gi;

export type SanitizeSvgResult =
  | { ok: true; svg: string; buffer: Buffer }
  | { ok: false; error: string };

export function sanitizeSvgPayload(rawDataUrlOrXml: string): SanitizeSvgResult {
  const trimmed = rawDataUrlOrXml.trim();
  if (!trimmed) {
    return { ok: false, error: 'Missing SVG payload.' };
  }

  let rawBuffer: Buffer;
  const base64Match = /^data:image\/svg\+xml(?:;[a-z0-9_=+-]+)*;base64,([A-Za-z0-9+/=\s]+)$/i.exec(
    trimmed
  );
  const utf8Match = /^data:image\/svg\+xml(?:;charset=utf-8)?,(.*)$/i.exec(trimmed);

  if (base64Match) {
    rawBuffer = Buffer.from(base64Match[1].replace(/\s+/g, ''), 'base64');
  } else if (utf8Match) {
    try {
      rawBuffer = Buffer.from(decodeURIComponent(utf8Match[1]), 'utf8');
    } catch {
      return { ok: false, error: 'Invalid UTF-8 SVG encoding.' };
    }
  } else if (trimmed.startsWith('<')) {
    rawBuffer = Buffer.from(trimmed, 'utf8');
  } else {
    return { ok: false, error: 'Unsupported SVG data format.' };
  }

  if (rawBuffer.length < MIN_SVG_BYTES || rawBuffer.length > MAX_SVG_BYTES) {
    return {
      ok: false,
      error: 'SVG file must be between 16 bytes and 512 KB.',
    };
  }

  let text = rawBuffer.toString('utf8').replace(/^\uFEFF/, '');
  if (DISALLOWED_XML_DIRECTIVES.test(text)) {
    return {
      ok: false,
      error: 'SVG contains disallowed XML DOCTYPE or ENTITY declarations.',
    };
  }

  // Strip XML prolog & comments before finding root <svg>
  text = text.replace(/<\?xml[\s\S]*?\?>/gi, '').replace(/<!--[\s\S]*?-->/g, '').trim();

  const startIdx = text.search(/<svg\b/i);
  const endIdx = text.toLowerCase().lastIndexOf('</svg>');
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return {
      ok: false,
      error: 'Invalid SVG document: missing <svg> root element.',
    };
  }

  let clean = text.slice(startIdx, endIdx + '</svg>'.length);

  for (const pattern of DANGEROUS_TAG_PAIR_PATTERNS) {
    clean = clean.replace(pattern, '');
  }
  clean = clean.replace(DANGEROUS_SELF_CLOSING_PATTERN, '');

  // Strip inline event handlers, external href/src attributes, and unsafe <style> directives
  clean = clean.replace(EVENT_HANDLER_ATTR_PATTERN, '');
  clean = clean.replace(UNSAFE_URI_ATTR_PATTERN, '');
  clean = clean.replace(JAVASCRIPT_SCHEME_PATTERN, '');
  clean = clean.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (_match, cssBody: string) => {
    const safeCss = cssBody
      .replace(DANGEROUS_CSS_DIRECTIVE_PATTERN, '')
      .replace(UNSAFE_CSS_URL_PATTERN, 'none')
      .replace(JAVASCRIPT_SCHEME_PATTERN, '');
    return `<style>${safeCss}</style>`;
  });
  clean = clean.replace(/\s+style\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (_m, d: string, s: string) => {
    const styleVal = (d ?? s ?? '')
      .replace(DANGEROUS_CSS_DIRECTIVE_PATTERN, '')
      .replace(UNSAFE_CSS_URL_PATTERN, 'none')
      .replace(JAVASCRIPT_SCHEME_PATTERN, '');
    return ` style="${styleVal.replace(/"/g, "'")}"`;
  });

  // Ensure standard SVG XML namespace on root tag
  clean = clean.replace(/<svg\b([^>]*)>/i, (_m, attrs: string) => {
    if (/\bxmlns\s*=/i.test(attrs)) {
      return `<svg${attrs}>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg"${attrs}>`;
  });

  if (!/^<svg\b/i.test(clean) || !clean.toLowerCase().endsWith('</svg>')) {
    return { ok: false, error: 'Sanitized SVG structure is invalid.' };
  }

  const outBuffer = Buffer.from(clean, 'utf8');
  if (outBuffer.length < MIN_SVG_BYTES || outBuffer.length > MAX_SVG_BYTES) {
    return { ok: false, error: 'Sanitized SVG size is out of bounds.' };
  }

  return { ok: true, svg: clean, buffer: outBuffer };
}
