import { Resvg } from '@resvg/resvg-js';
import {
  CARD_FONTS,
  CARD_THEME_LIST,
  CARD_THEMES,
  getCardPixelDimensions,
  resolveCardLayout,
  stripAttributionAt,
  type CardAspectRatio,
  type CardCustomDimensions,
  type CardFontId,
  type CardLayoutConfig,
  type CardMode,
  type CardModeMeta,
  type CardThemeId,
} from '../src/types/card.ts';

export interface RenderSpec {
  quote: string;
  headline: string;
  author: string;
  theme: CardThemeId;
  font: CardFontId;
  aspectRatio: CardAspectRatio;
  customDimensions?: CardCustomDimensions;
  scale: 1 | 2;
  mode: CardMode;
  modeMeta: CardModeMeta;
  layout: CardLayoutConfig;
  showWatermark: boolean;
  watermarkText: string;
  brandName: string;
  brandAccentColor?: string;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeHexColor(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : undefined;
}

interface ThemeSvgPalette {
  bgStart: string;
  bgEnd: string;
  border: string;
  primaryText: string;
  secondaryText: string;
  divider: string;
  accent: string;
  isLight: boolean;
  isGlass?: boolean;
  isBoldMono?: boolean;
  pattern: 'none' | 'snow' | 'sparkles' | 'grid';
}

const THEME_PALETTES: Record<CardThemeId, ThemeSvgPalette> = {
  'midnight-dark': {
    bgStart: '#18181B',
    bgEnd: '#09090B',
    border: '#27272A',
    primaryText: '#FAFAFA',
    secondaryText: '#A1A1AA',
    divider: 'rgba(255,255,255,0.16)',
    accent: '#FAFAFA',
    isLight: false,
    pattern: 'none',
  },
  'warm-paper': {
    bgStart: '#FAF7F0',
    bgEnd: '#F2ECE0',
    border: '#DDD5C4',
    primaryText: '#181613',
    secondaryText: '#57534E',
    divider: 'rgba(24,22,19,0.16)',
    accent: '#3F3A34',
    isLight: true,
    pattern: 'none',
  },
  'glass-gradient': {
    bgStart: '#1E293B',
    bgEnd: '#0F172A',
    border: 'rgba(255,255,255,0.22)',
    primaryText: '#FAFAFA',
    secondaryText: '#CBD5E1',
    divider: 'rgba(255,255,255,0.18)',
    accent: '#E2E8F0',
    isLight: false,
    isGlass: true,
    pattern: 'none',
  },
  'bold-monochrome': {
    bgStart: '#FFFFFF',
    bgEnd: '#FFFFFF',
    border: '#09090B',
    primaryText: '#09090B',
    secondaryText: '#52525B',
    divider: '#09090B',
    accent: '#09090B',
    isLight: true,
    isBoldMono: true,
    pattern: 'none',
  },
  'ocean-dusk': {
    bgStart: '#0C4A6E',
    bgEnd: '#090D16',
    border: 'rgba(125,211,252,0.28)',
    primaryText: '#F0F9FF',
    secondaryText: '#BAE6FD',
    divider: 'rgba(186,230,253,0.22)',
    accent: '#7DD3FC',
    isLight: false,
    pattern: 'none',
  },
  'citrus-pop': {
    bgStart: '#FEF08A',
    bgEnd: '#D9F99D',
    border: '#A3E635',
    primaryText: '#1E2712',
    secondaryText: '#3F6212',
    divider: 'rgba(30,39,18,0.18)',
    accent: '#365314',
    isLight: true,
    pattern: 'none',
  },
  blueprint: {
    bgStart: '#1E3A8A',
    bgEnd: '#172554',
    border: 'rgba(147,197,253,0.35)',
    primaryText: '#EFF6FF',
    secondaryText: '#BFDBFE',
    divider: 'rgba(191,219,254,0.25)',
    accent: '#93C5FD',
    isLight: false,
    pattern: 'grid',
  },
  'rose-clay': {
    bgStart: '#FDE8E8',
    bgEnd: '#F8D4CF',
    border: '#E5B4AC',
    primaryText: '#34201E',
    secondaryText: '#7C4F4A',
    divider: 'rgba(52,32,30,0.16)',
    accent: '#9F4A42',
    isLight: true,
    pattern: 'none',
  },
  'festive-snowfall': {
    bgStart: '#E2E8F0',
    bgEnd: '#F8FAFC',
    border: '#CBD5E1',
    primaryText: '#0F172A',
    secondaryText: '#475569',
    divider: 'rgba(15,23,42,0.15)',
    accent: '#1E3A8A',
    isLight: true,
    pattern: 'snow',
  },
  'festive-pine': {
    bgStart: '#143326',
    bgEnd: '#0B1D16',
    border: 'rgba(229,193,123,0.3)',
    primaryText: '#F8F5EE',
    secondaryText: '#CBD5CE',
    divider: 'rgba(229,193,123,0.25)',
    accent: '#E5C17B',
    isLight: false,
    pattern: 'sparkles',
  },
  'festive-crimson': {
    bgStart: '#4C1119',
    bgEnd: '#26080D',
    border: 'rgba(243,213,165,0.3)',
    primaryText: '#FDF8F4',
    secondaryText: '#E2C9C5',
    divider: 'rgba(243,213,165,0.24)',
    accent: '#F3D5A5',
    isLight: false,
    pattern: 'sparkles',
  },
  'festive-champagne': {
    bgStart: '#FBF6EC',
    bgEnd: '#EFE3CC',
    border: '#D7C39A',
    primaryText: '#2B2113',
    secondaryText: '#6B583D',
    divider: 'rgba(43,33,19,0.16)',
    accent: '#9E7432',
    isLight: true,
    pattern: 'sparkles',
  },
  'pro-obsidian-brass': {
    bgStart: '#151412',
    bgEnd: '#080807',
    border: 'rgba(212,175,55,0.38)',
    primaryText: '#FAF6EB',
    secondaryText: '#C5B89A',
    divider: 'rgba(212,175,55,0.28)',
    accent: '#D4AF37',
    isLight: false,
    pattern: 'sparkles',
  },
  'pro-nordic-frost': {
    bgStart: '#F1F5F9',
    bgEnd: '#E2E8F0',
    border: '#CBD5E1',
    primaryText: '#0F172A',
    secondaryText: '#475569',
    divider: 'rgba(15,23,42,0.14)',
    accent: '#0F172A',
    isLight: true,
    pattern: 'none',
  },
  'pro-emerald-atelier': {
    bgStart: '#0D2F27',
    bgEnd: '#051411',
    border: 'rgba(110,231,183,0.32)',
    primaryText: '#ECFDF5',
    secondaryText: '#A7F3D0',
    divider: 'rgba(110,231,183,0.22)',
    accent: '#6EE7B7',
    isLight: false,
    pattern: 'sparkles',
  },
  'pro-copper-slate': {
    bgStart: '#1F242D',
    bgEnd: '#0F1218',
    border: 'rgba(251,146,60,0.35)',
    primaryText: '#F8FAFC',
    secondaryText: '#CBD5E1',
    divider: 'rgba(251,146,60,0.25)',
    accent: '#FB923C',
    isLight: false,
    pattern: 'grid',
  },
};

function resolveSvgFontFamily(font: CardFontId): string {
  switch (font) {
    case 'mono':
    case 'ibm-mono':
      return 'JetBrains Mono, DejaVu Sans Mono, monospace';
    case 'serif':
    case 'book':
    case 'fraunces':
    case 'cormorant':
      return 'DejaVu Serif, Georgia, serif';
    default:
      return 'DejaVu Sans, Arial, sans-serif';
  }
}

function wrapLinesApprox(text: string, maxCharsPerLine: number, maxLines = 12): string[] {
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      if (out.length > 0 && out.length < maxLines) out.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (candidate.length <= maxCharsPerLine) {
        current = candidate;
      } else {
        if (current) out.push(current);
        if (word.length > maxCharsPerLine) {
          let rest = word;
          while (rest.length > maxCharsPerLine && out.length < maxLines) {
            out.push(rest.slice(0, maxCharsPerLine));
            rest = rest.slice(maxCharsPerLine);
          }
          current = rest;
        } else {
          current = word;
        }
      }
      if (out.length >= maxLines) break;
    }
    if (current && out.length < maxLines) out.push(current);
    if (out.length >= maxLines) break;
  }
  return out.length > 0 ? out : [''];
}

function buildPatternMarkup(
  pattern: 'none' | 'snow' | 'sparkles' | 'grid',
  width: number,
  height: number,
  isLight: boolean
): string {
  if (pattern === 'grid') {
    const stroke = isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.08)';
    return `
      <defs>
        <pattern id="ltc-grid" width="48" height="48" patternUnits="userSpaceOnUse">
          <path d="M 48 0 L 0 0 0 48" fill="none" stroke="${stroke}" stroke-width="1"/>
        </pattern>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#ltc-grid)" />
    `;
  }
  if (pattern === 'snow' || pattern === 'sparkles') {
    const dotColor =
      pattern === 'snow'
        ? isLight
          ? 'rgba(15,23,42,0.12)'
          : 'rgba(224,242,254,0.22)'
        : isLight
          ? 'rgba(158,116,50,0.22)'
          : 'rgba(243,213,165,0.22)';
    const dots: string[] = [];
    for (let i = 0; i < 24; i += 1) {
      const px = Math.round(((i * 97 + 31) % 100) * (width / 100));
      const py = Math.round(((i * 61 + 19) % 100) * (height / 100));
      const r = pattern === 'snow' ? 2 + (i % 4) : 1.5 + (i % 3);
      dots.push(`<circle cx="${px}" cy="${py}" r="${r}" fill="${dotColor}" />`);
    }
    return dots.join('');
  }
  return '';
}

function toTextAnchor(align: 'left' | 'center' | 'right'): 'start' | 'middle' | 'end' {
  return align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start';
}

export function renderCardToSvg(spec: RenderSpec): {
  svg: string;
  width: number;
  height: number;
} {
  const baseDims = getCardPixelDimensions(spec.aspectRatio, spec.customDimensions);
  const width = baseDims.width;
  const height = baseDims.height;
  const palette = THEME_PALETTES[spec.theme] || THEME_PALETTES['midnight-dark'];
  const accent = sanitizeHexColor(spec.brandAccentColor) || palette.accent;
  const layout = resolveCardLayout(spec.layout);

  const minSide = Math.min(width, height);
  const padBonus =
    layout.paddingScale === 'airy' ? 32 : layout.paddingScale === 'compact' ? -24 : 0;
  const basePad = palette.isGlass ? Math.round(minSide * 0.115) : Math.round(minSide * 0.095);
  const outerPad = Math.max(layout.accentStyle === 'frame' ? 92 : 68, basePad + padBonus);
  const contentWidth = width - outerPad * 2;
  const scaleTo1200 = Math.min(1.2, Math.max(0.7, minSide / 1200));

  const isMono = spec.font === 'mono' || spec.font === 'ibm-mono';
  const fontFamily = resolveSvgFontFamily(spec.font);
  const monoFont = 'JetBrains Mono, DejaVu Sans Mono, monospace';

  const modeTopKicker =
    spec.mode === 'greeting'
      ? [
          spec.modeMeta.occasion?.trim() || 'Season Greetings',
          spec.modeMeta.recipient?.trim() ? `To: ${spec.modeMeta.recipient.trim()}` : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : spec.mode === 'announcement'
        ? spec.modeMeta.badge?.trim() || 'Announcement'
        : spec.mode === 'qotd'
          ? `Quote of the Day · ${new Date().toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
            })}`
          : '';

  const headline = (spec.headline || spec.modeMeta.headline || '').trim().slice(0, 90);
  const quote = (spec.quote || '').trim().slice(0, 260) || 'Turn every note into a frame worth sharing.';

  const charFactor = isMono ? 0.62 : 0.56;
  let headlineFontSize = 0;
  let headlineLineHeight = 0;
  let headlineLines: string[] = [];
  if (headline) {
    const hLen = headline.length;
    const baseHeadline =
      hLen <= 34
        ? Math.round((isMono ? 46 : 56) * scaleTo1200)
        : hLen <= 60
          ? Math.round((isMono ? 38 : 46) * scaleTo1200)
          : Math.round((isMono ? 32 : 38) * scaleTo1200);
    headlineFontSize = Math.round(baseHeadline * layout.fontScale);
    headlineLineHeight = Math.round(headlineFontSize * 1.2);
    const maxCharsH = Math.max(12, Math.floor(contentWidth / (headlineFontSize * charFactor)));
    headlineLines = wrapLinesApprox(headline, maxCharsH, 4);
  }

  let baseBodySize: number;
  if (headline) {
    baseBodySize =
      quote.length <= 90
        ? Math.round((isMono ? 30 : 34) * scaleTo1200)
        : quote.length <= 170
          ? Math.round((isMono ? 26 : 30) * scaleTo1200)
          : Math.round((isMono ? 23 : 27) * scaleTo1200);
  } else if (quote.length <= 60) {
    baseBodySize = Math.round((isMono ? 50 : 60) * scaleTo1200);
  } else if (quote.length <= 120) {
    baseBodySize = Math.round((isMono ? 40 : 48) * scaleTo1200);
  } else if (quote.length <= 200) {
    baseBodySize = Math.round((isMono ? 33 : 39) * scaleTo1200);
  } else {
    baseBodySize = Math.round((isMono ? 27 : 33) * scaleTo1200);
  }

  const bodyFontSize = Math.round(baseBodySize * layout.fontScale);
  const bodyLineHeight = Math.round(bodyFontSize * (headline ? 1.4 : 1.3));
  const maxCharsBody = Math.max(16, Math.floor(contentWidth / (bodyFontSize * charFactor)));
  const bodyLines = wrapLinesApprox(quote, maxCharsBody, 10);
  const showHeadlineDivider = Boolean(headlineLines.length > 0 && layout.showHeadlineDivider);
  const gap =
    headlineLines.length > 0
      ? Math.round(Math.max(showHeadlineDivider ? 36 : 18, bodyFontSize * (showHeadlineDivider ? 1.15 : 0.7)))
      : 0;

  const topSpace = outerPad + 68;
  const bottomSpace = height - outerPad - 86;
  const totalHeight =
    headlineLines.length * headlineLineHeight + gap + bodyLines.length * bodyLineHeight;
  const leadFont = headlineLines.length > 0 ? headlineFontSize : bodyFontSize;

  let startY: number;
  if (layout.verticalAlign === 'top') {
    startY = topSpace + leadFont;
  } else if (layout.verticalAlign === 'bottom') {
    startY = Math.max(topSpace + leadFont, bottomSpace - totalHeight + leadFont * 0.72);
  } else {
    startY = Math.max(
      topSpace + leadFont,
      topSpace + (bottomSpace - topSpace - totalHeight) / 2 + leadFont * 0.82
    );
  }

  const headlineAlign = layout.headlineAlign || layout.textAlign;
  const bodyAlign = layout.bodyAlign || layout.textAlign;
  const alignX = (align: 'left' | 'center' | 'right') =>
    align === 'center' ? width / 2 : align === 'right' ? width - outerPad : outerPad;

  const headerCenterY = outerPad + 16;
  const accentMarkup =
    layout.accentStyle === 'bar'
      ? `<rect x="${outerPad}" y="${headerCenterY - 3}" width="44" height="5" rx="${palette.isBoldMono ? 0 : 2.5}" fill="${escapeXml(accent)}" />`
      : layout.accentStyle === 'quotes'
        ? `<text x="${outerPad}" y="${headerCenterY + 18}" font-family="DejaVu Serif, Georgia, serif" font-size="60" font-weight="700" fill="${escapeXml(accent)}">&#8220;</text>`
        : '';

  const kickerOffsetX =
    layout.accentStyle === 'bar' ? outerPad + 60 : layout.accentStyle === 'quotes' ? outerPad + 42 : outerPad;
  const kickerMarkup = modeTopKicker
    ? `<text x="${kickerOffsetX}" y="${headerCenterY + 7}" font-family="${monoFont}" font-size="20" font-weight="600" letter-spacing="1.8" fill="${escapeXml(accent)}">${escapeXml(modeTopKicker.toUpperCase())}</text>`
    : '';

  const brandTopLabel = stripAttributionAt(spec.watermarkText || spec.brandName || '').slice(0, 40);
  const brandTopMarkup = brandTopLabel
    ? `<text x="${width - outerPad}" y="${headerCenterY + 7}" text-anchor="end" font-family="${monoFont}" font-size="19" font-weight="500" letter-spacing="1.6" fill="${palette.secondaryText}" opacity="0.8">${escapeXml(brandTopLabel.toUpperCase())}</text>`
    : '';

  const frameMarkup =
    layout.accentStyle === 'frame'
      ? `<rect x="44" y="44" width="${width - 88}" height="${height - 88}" rx="16" fill="none" stroke="${palette.divider}" stroke-width="1.5" />`
      : '';

  const headlineTspans = headlineLines
    .map(
      (line, idx) =>
        `<text x="${alignX(headlineAlign)}" y="${startY + idx * headlineLineHeight}" text-anchor="${toTextAnchor(headlineAlign)}" font-family="${fontFamily}" font-size="${headlineFontSize}" font-weight="700" fill="${palette.primaryText}">${escapeXml(line)}</text>`
    )
    .join('\n');

  const headlineDividerMarkup = showHeadlineDivider
    ? (() => {
        const ruleW = 54;
        const ruleH = 4;
        const ruleY = startY + (headlineLines.length - 1) * headlineLineHeight + Math.round(gap * 0.45);
        const ruleX =
          headlineAlign === 'center'
            ? Math.round(width / 2 - ruleW / 2)
            : headlineAlign === 'right'
              ? width - outerPad - ruleW
              : outerPad;
        return `<rect x="${ruleX}" y="${ruleY}" width="${ruleW}" height="${ruleH}" rx="${palette.isBoldMono ? 0 : 2}" fill="${escapeXml(accent)}" />`;
      })()
    : '';

  const bodyStartY =
    headlineLines.length > 0
      ? startY + (headlineLines.length - 1) * headlineLineHeight + gap + bodyFontSize
      : startY;

  const bodyTspans = bodyLines
    .map(
      (line, idx) =>
        `<text x="${alignX(bodyAlign)}" y="${bodyStartY + idx * bodyLineHeight}" text-anchor="${toTextAnchor(bodyAlign)}" font-family="${fontFamily}" font-size="${bodyFontSize}" font-weight="${headlineLines.length > 0 ? 400 : 600}" fill="${palette.primaryText}"${headlineLines.length > 0 ? ' opacity="0.88"' : ''}>${escapeXml(line)}</text>`
    )
    .join('\n');

  const ctaMarkup =
    spec.mode === 'announcement' && spec.modeMeta.ctaText?.trim()
      ? `<text x="${alignX(bodyAlign)}" y="${bodyStartY + bodyLines.length * bodyLineHeight + 20}" text-anchor="${toTextAnchor(bodyAlign)}" font-family="${monoFont}" font-size="22" font-weight="500" fill="${escapeXml(accent)}">${escapeXml(spec.modeMeta.ctaText.trim().slice(0, 60))}</text>`
      : '';

  const dividerY = height - outerPad - 64;
  const footerTextY = height - outerPad - 18;
  const footerAuthor =
    spec.mode === 'greeting' && spec.modeMeta.sender?.trim()
      ? `From ${stripAttributionAt(spec.modeMeta.sender)}`
      : stripAttributionAt(spec.author) || 'Captured note';
  const footerWatermark = spec.showWatermark
    ? stripAttributionAt(spec.watermarkText || '') || 'LogToCard · Kontyra'
    : stripAttributionAt(spec.watermarkText || '');

  const effectivePattern =
    layout.patternOverlay !== 'auto' ? layout.patternOverlay : palette.pattern;
  const patternMarkup = buildPatternMarkup(effectivePattern, width, height, palette.isLight);

  const glassOverlay = palette.isGlass
    ? `<rect x="${Math.round(outerPad * 0.55)}" y="${Math.round(outerPad * 0.55)}" width="${width - Math.round(outerPad * 1.1)}" height="${height - Math.round(outerPad * 1.1)}" rx="24" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.18)" stroke-width="1.5" />`
    : '';

  const borderRadius = palette.isBoldMono ? 0 : 28;
  const borderWidth = palette.isBoldMono ? 4 : 2;

  const authorHandle = (spec.modeMeta.authorHandle || '')
    .trim()
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .slice(0, 32);
  const footerAuthorMarkup = authorHandle
    ? `<text x="${outerPad}" y="${footerTextY}" font-family="${fontFamily}" font-size="25" font-weight="600" fill="${palette.primaryText}">${escapeXml(footerAuthor.slice(0, 48))}<tspan dx="10" font-family="${monoFont}" font-size="20" font-weight="400" fill="${palette.secondaryText}" opacity="0.82">@${escapeXml(authorHandle)}</tspan></text>`
    : `<text x="${outerPad}" y="${footerTextY}" font-family="${fontFamily}" font-size="25" font-weight="600" fill="${palette.primaryText}">${escapeXml(footerAuthor.slice(0, 48))}</text>`;

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(headline || quote.slice(0, 100))}">
  <defs>
    <linearGradient id="ltc-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${palette.bgStart}" />
      <stop offset="100%" stop-color="${palette.bgEnd}" />
    </linearGradient>
    <clipPath id="ltc-clip">
      <rect width="${width}" height="${height}" rx="${borderRadius}" />
    </clipPath>
  </defs>
  <g clip-path="url(#ltc-clip)">
    <rect width="${width}" height="${height}" fill="url(#ltc-bg)" />
    ${patternMarkup}
    ${glassOverlay}
    ${frameMarkup}
    ${accentMarkup}
    ${kickerMarkup}
    ${brandTopMarkup}
    ${headlineTspans}
    ${headlineDividerMarkup}
    ${bodyTspans}
    ${ctaMarkup}
    <line x1="${outerPad}" y1="${dividerY}" x2="${width - outerPad}" y2="${dividerY}" stroke="${palette.divider}" stroke-width="1.5" />
    ${footerAuthorMarkup}
    ${footerWatermark ? `<text x="${width - outerPad}" y="${footerTextY}" text-anchor="end" font-family="${monoFont}" font-size="20" font-weight="500" fill="${palette.secondaryText}" opacity="0.82">${escapeXml(footerWatermark)}</text>` : ''}
  </g>
  <rect x="${borderWidth / 2}" y="${borderWidth / 2}" width="${width - borderWidth}" height="${height - borderWidth}" rx="${Math.max(0, borderRadius - borderWidth / 2)}" fill="none" stroke="${palette.border}" stroke-width="${borderWidth}" />
</svg>`;

  return { svg, width, height };
}

export function rasterizeSvgToPng(svg: string, targetWidth: number): Buffer {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: targetWidth },
    font: { loadSystemFonts: true },
  });
  const rendered = resvg.render();
  return Buffer.from(rendered.asPng());
}

export function getPublicRenderCatalog() {
  return {
    themes: CARD_THEME_LIST.map((theme) => ({
      id: theme.id,
      name: theme.name,
      shortName: theme.shortName,
      collection: theme.collection,
      isLight: theme.isLight,
      proOnly: Boolean(CARD_THEMES[theme.id]?.isPro),
    })),
    fonts: CARD_FONTS.map((f) => ({
      id: f.id,
      label: f.label,
      proOnly: Boolean(f.isPro),
    })),
    aspectRatios: ['1:1', '16:9', '4:5', '9:16', 'custom'],
    customDimensionBounds: { min: 600, max: 2400 },
    modes: ['quote', 'greeting', 'announcement', 'qotd'],
    alignments: ['left', 'center', 'right'],
    formats: ['png', 'svg', 'url'],
    scales: [1, 2],
  };
}
