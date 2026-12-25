import {
  CARD_THEMES,
  CardAspectRatio,
  CardLayoutConfig,
  CardThemeId,
  resolveCardLayout,
} from '../types/card';

// Approximate representative surface & ink hex pairs for every LogToCard theme
const THEME_COLORS: Record<CardThemeId, { bg: string; ink: string }> = {
  'midnight-dark': { bg: '#09090B', ink: '#FAFAFA' },
  'warm-paper': { bg: '#F5F1E8', ink: '#181613' },
  'glass-gradient': { bg: '#18181B', ink: '#FFFFFF' },
  'bold-monochrome': { bg: '#FFFFFF', ink: '#09090B' },
  'ocean-dusk': { bg: '#0F3B4B', ink: '#FFFFFF' },
  'citrus-pop': { bg: '#E8D987', ink: '#1E2712' },
  blueprint: { bg: '#183B68', ink: '#FFFFFF' },
  'rose-clay': { bg: '#EAC2B0', ink: '#34201E' },
  'festive-snowfall': { bg: '#0F172A', ink: '#F8FAFC' },
  'festive-pine': { bg: '#0D231A', ink: '#FAF6EE' },
  'festive-crimson': { bg: '#480F1B', ink: '#FFF8F2' },
  'festive-champagne': { bg: '#F7EDD9', ink: '#2B2113' },
  'pro-obsidian-brass': { bg: '#0C0A09', ink: '#FAF5EA' },
  'pro-nordic-frost': { bg: '#E2E8F0', ink: '#0F172A' },
  'pro-emerald-atelier': { bg: '#022C22', ink: '#ECFDF5' },
  'pro-copper-slate': { bg: '#1C1615', ink: '#FFF7ED' },
};

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const value = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(value, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function relativeLuminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((ch) => {
    const s = ch / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(bgHex: string, fgHex: string): number {
  const l1 = relativeLuminance(parseHexRgb(bgHex));
  const l2 = relativeLuminance(parseHexRgb(fgHex));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export type ReadabilityGrade = 'AAA' | 'AA' | 'Warning';

export interface ReadabilityReport {
  contrastRatio: number;
  grade: ReadabilityGrade;
  crowding: 'spacious' | 'balanced' | 'crowded';
  recommendedFontScale: number;
  charCount: number;
  wordCount: number;
  hint: string;
}

export function computeRecommendedFontScale(
  quoteLength: number,
  aspectRatio: CardAspectRatio
): number {
  const areaBoost =
    aspectRatio === '9:16' || aspectRatio === '4:5'
      ? 0.04
      : aspectRatio === '16:9'
        ? -0.02
        : 0;
  let base = 1.0;
  if (quoteLength <= 55) base = 1.2;
  else if (quoteLength <= 95) base = 1.1;
  else if (quoteLength <= 150) base = 1.0;
  else if (quoteLength <= 220) base = 0.92;
  else base = 0.85;
  return Math.round(Math.min(1.25, Math.max(0.85, base + areaBoost)) * 20) / 20;
}

export function analyzeCardReadability(params: {
  quote: string;
  theme: CardThemeId;
  aspectRatio: CardAspectRatio;
  layout?: Partial<CardLayoutConfig>;
  hasBackgroundImage?: boolean;
  overlayOpacity?: number;
}): ReadabilityReport {
  const { quote, theme, aspectRatio, hasBackgroundImage, overlayOpacity = 0.5 } = params;
  const resolvedLayout = resolveCardLayout(params.layout);
  const colors = THEME_COLORS[theme] || THEME_COLORS['midnight-dark'];
  const themeCfg = CARD_THEMES[theme] || CARD_THEMES['midnight-dark'];

  let contrastRatio = getContrastRatio(colors.bg, colors.ink);

  // If a photo backdrop is used on a light theme or weak overlay, penalize contrast estimate
  if (hasBackgroundImage) {
    const safeOverlay = Math.min(1, Math.max(0, overlayOpacity));
    if (safeOverlay < 0.38) {
      contrastRatio = Math.min(contrastRatio, themeCfg.isLight ? 3.2 : 3.6);
    } else if (safeOverlay < 0.55) {
      contrastRatio = Math.min(contrastRatio, 5.2);
    }
  }

  const grade: ReadabilityGrade =
    contrastRatio >= 7 ? 'AAA' : contrastRatio >= 4.5 ? 'AA' : 'Warning';

  const trimmed = quote.trim();
  const charCount = trimmed.length;
  const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;
  const recommendedFontScale = computeRecommendedFontScale(charCount, aspectRatio);

  const crowdedThreshold =
    aspectRatio === '16:9' ? 190 : aspectRatio === '1:1' ? 230 : 280;
  const spaciousThreshold = 75;

  const crowding: ReadabilityReport['crowding'] =
    charCount > crowdedThreshold || (charCount > 155 && resolvedLayout.fontScale > 1.05)
      ? 'crowded'
      : charCount <= spaciousThreshold
        ? 'spacious'
        : 'balanced';

  let hint = 'Balanced hierarchy and clear readability.';
  if (grade === 'Warning' && hasBackgroundImage) {
    hint = 'Raise backdrop overlay opacity so text stays sharp over your photo.';
  } else if (grade === 'Warning') {
    hint = 'Contrast looks soft — try Auto-Fit or switch to a higher-contrast theme.';
  } else if (crowding === 'crowded') {
    hint = `Long quote (${charCount} chars) — click Auto-Fit to scale down cleanly.`;
  } else if (crowding === 'spacious' && resolvedLayout.fontScale < 1.05) {
    hint = 'Short statement — Auto-Fit can boost scale for stronger presence.';
  }

  return {
    contrastRatio: Math.round(contrastRatio * 10) / 10,
    grade,
    crowding,
    recommendedFontScale,
    charCount,
    wordCount,
    hint,
  };
}

export interface RebalancePreset {
  id: 'auto-fit' | 'editorial' | 'centered' | 'statement';
  label: string;
  apply: (ctx: {
    quote: string;
    aspectRatio: CardAspectRatio;
    isPro: boolean;
  }) => Partial<CardLayoutConfig>;
}

export const REBALANCE_PRESETS: RebalancePreset[] = [
  {
    id: 'auto-fit',
    label: 'Auto-Fit',
    apply: ({ quote, aspectRatio, isPro }) => ({
      fontScale: isPro ? computeRecommendedFontScale(quote.trim().length, aspectRatio) : 1,
      paddingScale: isPro ? (quote.trim().length > 200 ? 'compact' : 'balanced') : 'balanced',
    }),
  },
  {
    id: 'editorial',
    label: 'Editorial',
    apply: ({ quote, isPro }) => ({
      textAlign: 'left',
      verticalAlign: 'center',
      accentStyle: 'bar',
      paddingScale: isPro ? (quote.trim().length > 180 ? 'compact' : 'airy') : 'balanced',
      fontScale: isPro ? 0.95 : 1,
    }),
  },
  {
    id: 'centered',
    label: 'Centered',
    apply: ({ quote, aspectRatio, isPro }) => ({
      textAlign: 'center',
      verticalAlign: 'center',
      accentStyle: isPro ? 'quotes' : 'none',
      paddingScale: isPro ? 'airy' : 'balanced',
      fontScale: isPro ? computeRecommendedFontScale(quote.trim().length, aspectRatio) : 1,
    }),
  },
  {
    id: 'statement',
    label: 'Statement',
    apply: ({ isPro }) => ({
      textAlign: 'left',
      verticalAlign: isPro ? 'bottom' : 'center',
      accentStyle: 'bar',
      paddingScale: 'balanced',
      fontScale: isPro ? 1.15 : 1,
    }),
  },
];
