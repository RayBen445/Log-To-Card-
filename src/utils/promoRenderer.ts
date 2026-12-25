import QRCode from 'qrcode';
import { PromoSoundId, schedulePromoAudio } from './promoAudio';
import { buildZipBlob, dataUrlToUint8Array } from './zipExport';

export type PromoFormatId = '1:1' | '4:5' | '9:16' | '16:9';
export type PromoSceneId =
  | 'showcase'
  | 'type-to-card'
  | 'theme-sweep'
  | 'scratch-reveal'
  | 'card-stack'
  | 'storyboard'
  | 'feature-trio'
  | 'split-compare';
export type PromoPaletteId =
  | 'midnight'
  | 'warm-paper'
  | 'obsidian-brass'
  | 'pine-brass'
  | 'nordic-frost'
  | 'emerald-atelier'
  | 'ocean-dusk'
  | 'crimson-velvet'
  | 'bold-mono'
  | 'copper-slate';
export type PromoFontId = 'sans' | 'serif' | 'fraunces' | 'condensed' | 'mono';
export type PromoMarkId = 'unified' | 'fan' | 'stack' | 'fold' | 'seal';

export type PromoDurationSec = 4 | 6 | 8 | 10 | 15 | 20 | 30;

export const PROMO_DURATIONS: PromoDurationSec[] = [4, 6, 8, 10, 15, 20, 30];

export interface PromoConfig {
  scene: PromoSceneId;
  format: PromoFormatId;
  palette: PromoPaletteId;
  font: PromoFontId;
  mark: PromoMarkId;
  durationSec: PromoDurationSec;
  sound: PromoSoundId;
  volume: number;
  kicker: string;
  headline: string;
  subheadline: string;
  cardQuote: string;
  cardAuthor: string;
  revealLabel: string;
  revealCode: string;
  ctaText: string;
  ctaUrl: string;
  showQr: boolean;
  showParticles: boolean;
}

export interface PromoFormatSpec {
  id: PromoFormatId;
  label: string;
  useCase: string;
  width: number;
  height: number;
}

export const PROMO_FORMATS: PromoFormatSpec[] = [
  { id: '1:1', label: '1:1 Square', useCase: 'Instagram & LinkedIn', width: 1080, height: 1080 },
  { id: '4:5', label: '4:5 Feed', useCase: 'Instagram & Threads', width: 1080, height: 1350 },
  { id: '9:16', label: '9:16 Vertical', useCase: 'Reels, TikTok & Stories', width: 1080, height: 1920 },
  { id: '16:9', label: '16:9 Banner', useCase: 'X, YouTube & Web', width: 1280, height: 720 },
];

export interface PromoPalette {
  id: PromoPaletteId;
  name: string;
  bgStart: string;
  bgMid: string;
  bgEnd: string;
  glowA: string;
  glowB: string;
  ink: string;
  muted: string;
  accent: string;
  cardBgStart: string;
  cardBgEnd: string;
  cardBorder: string;
  cardInk: string;
  cardMuted: string;
  ctaBg: string;
  ctaInk: string;
  isLight: boolean;
}

export const PROMO_PALETTES: PromoPalette[] = [
  {
    id: 'midnight',
    name: 'Midnight',
    bgStart: '#070709',
    bgMid: '#0D0D11',
    bgEnd: '#040405',
    glowA: 'rgba(255,255,255,0.09)',
    glowB: 'rgba(161,161,170,0.08)',
    ink: '#FAFAFA',
    muted: '#A1A1AA',
    accent: '#FAFAFA',
    cardBgStart: '#1A1A1F',
    cardBgEnd: '#0B0B0E',
    cardBorder: 'rgba(255,255,255,0.18)',
    cardInk: '#FAFAFA',
    cardMuted: '#A1A1AA',
    ctaBg: '#FAFAFA',
    ctaInk: '#09090B',
    isLight: false,
  },
  {
    id: 'warm-paper',
    name: 'Warm Paper',
    bgStart: '#F6F2E9',
    bgMid: '#EFE8DA',
    bgEnd: '#E8DFCE',
    glowA: 'rgba(255,255,255,0.75)',
    glowB: 'rgba(180,158,122,0.16)',
    ink: '#181613',
    muted: '#655D51',
    accent: '#27231E',
    cardBgStart: '#FFFDF8',
    cardBgEnd: '#F2EBDD',
    cardBorder: 'rgba(24,22,19,0.16)',
    cardInk: '#181613',
    cardMuted: '#6A6256',
    ctaBg: '#181613',
    ctaInk: '#FAF8F3',
    isLight: true,
  },
  {
    id: 'obsidian-brass',
    name: 'Obsidian Brass',
    bgStart: '#12100E',
    bgMid: '#0A0908',
    bgEnd: '#030302',
    glowA: 'rgba(212,175,55,0.20)',
    glowB: 'rgba(245,213,130,0.09)',
    ink: '#FAF5EA',
    muted: '#C8B894',
    accent: '#D4AF37',
    cardBgStart: '#1F1B16',
    cardBgEnd: '#0D0B09',
    cardBorder: 'rgba(212,175,55,0.38)',
    cardInk: '#FAF5EA',
    cardMuted: '#C8B894',
    ctaBg: '#D4AF37',
    ctaInk: '#110E08',
    isLight: false,
  },
  {
    id: 'pine-brass',
    name: 'Winter Pine',
    bgStart: '#122C21',
    bgMid: '#0B1E16',
    bgEnd: '#050F0B',
    glowA: 'rgba(229,193,123,0.18)',
    glowB: 'rgba(52,211,153,0.10)',
    ink: '#FAF6EE',
    muted: '#B8C4B9',
    accent: '#E5C17B',
    cardBgStart: '#1B3E2F',
    cardBgEnd: '#0B1E16',
    cardBorder: 'rgba(229,193,123,0.36)',
    cardInk: '#FAF6EE',
    cardMuted: '#C9D5CA',
    ctaBg: '#E5C17B',
    ctaInk: '#0D1F17',
    isLight: false,
  },
  {
    id: 'nordic-frost',
    name: 'Nordic Frost',
    bgStart: '#F8FAFC',
    bgMid: '#E9EEF4',
    bgEnd: '#DCE4EE',
    glowA: 'rgba(255,255,255,0.9)',
    glowB: 'rgba(148,163,184,0.22)',
    ink: '#0F172A',
    muted: '#475569',
    accent: '#0F172A',
    cardBgStart: '#FFFFFF',
    cardBgEnd: '#EFF4F9',
    cardBorder: 'rgba(15,23,42,0.14)',
    cardInk: '#0F172A',
    cardMuted: '#475569',
    ctaBg: '#0F172A',
    ctaInk: '#F8FAFC',
    isLight: true,
  },
  {
    id: 'emerald-atelier',
    name: 'Emerald Atelier',
    bgStart: '#064E3B',
    bgMid: '#033025',
    bgEnd: '#011711',
    glowA: 'rgba(110,231,183,0.18)',
    glowB: 'rgba(16,185,129,0.12)',
    ink: '#ECFDF5',
    muted: '#A7F3D0',
    accent: '#6EE7B7',
    cardBgStart: '#0A5E47',
    cardBgEnd: '#02261C',
    cardBorder: 'rgba(110,231,183,0.34)',
    cardInk: '#ECFDF5',
    cardMuted: '#A7F3D0',
    ctaBg: '#6EE7B7',
    ctaInk: '#022C22',
    isLight: false,
  },
  {
    id: 'ocean-dusk',
    name: 'Ocean Dusk',
    bgStart: '#0C3547',
    bgMid: '#072233',
    bgEnd: '#03111B',
    glowA: 'rgba(103,232,249,0.18)',
    glowB: 'rgba(56,189,248,0.12)',
    ink: '#F0F9FF',
    muted: '#BAE6FD',
    accent: '#67E8F9',
    cardBgStart: '#134A61',
    cardBgEnd: '#072638',
    cardBorder: 'rgba(103,232,249,0.34)',
    cardInk: '#F0F9FF',
    cardMuted: '#BAE6FD',
    ctaBg: '#67E8F9',
    ctaInk: '#062230',
    isLight: false,
  },
  {
    id: 'crimson-velvet',
    name: 'Crimson Velvet',
    bgStart: '#561321',
    bgMid: '#370B14',
    bgEnd: '#1A0409',
    glowA: 'rgba(243,213,165,0.20)',
    glowB: 'rgba(244,114,182,0.10)',
    ink: '#FFF7F0',
    muted: '#EBC8BE',
    accent: '#F3D5A5',
    cardBgStart: '#6B1829',
    cardBgEnd: '#2F0810',
    cardBorder: 'rgba(243,213,165,0.36)',
    cardInk: '#FFF7F0',
    cardMuted: '#EBC8BE',
    ctaBg: '#F3D5A5',
    ctaInk: '#26070D',
    isLight: false,
  },
  {
    id: 'bold-mono',
    name: 'Swiss Mono',
    bgStart: '#FFFFFF',
    bgMid: '#F4F4F5',
    bgEnd: '#E4E4E7',
    glowA: 'rgba(255,255,255,0.9)',
    glowB: 'rgba(24,24,27,0.06)',
    ink: '#09090B',
    muted: '#52525B',
    accent: '#09090B',
    cardBgStart: '#FFFFFF',
    cardBgEnd: '#F4F4F5',
    cardBorder: 'rgba(9,9,11,0.85)',
    cardInk: '#09090B',
    cardMuted: '#52525B',
    ctaBg: '#09090B',
    ctaInk: '#FFFFFF',
    isLight: true,
  },
  {
    id: 'copper-slate',
    name: 'Copper Slate',
    bgStart: '#231D1A',
    bgMid: '#161311',
    bgEnd: '#09090B',
    glowA: 'rgba(251,146,60,0.20)',
    glowB: 'rgba(244,162,97,0.10)',
    ink: '#FFF7ED',
    muted: '#DEC0A8',
    accent: '#FB923C',
    cardBgStart: '#2C231E',
    cardBgEnd: '#141110',
    cardBorder: 'rgba(251,146,60,0.36)',
    cardInk: '#FFF7ED',
    cardMuted: '#DEC0A8',
    ctaBg: '#FB923C',
    ctaInk: '#170E08',
    isLight: false,
  },
];

export const PROMO_FONTS: { id: PromoFontId; label: string; family: string; weight: number }[] = [
  { id: 'sans', label: 'Geometric', family: '"Plus Jakarta Sans", system-ui, sans-serif', weight: 800 },
  { id: 'serif', label: 'Editorial', family: '"Playfair Display", Georgia, serif', weight: 700 },
  { id: 'fraunces', label: 'Fraunces', family: '"Fraunces", Georgia, serif', weight: 700 },
  { id: 'condensed', label: 'Condensed', family: '"Barlow Condensed", Arial, sans-serif', weight: 700 },
  { id: 'mono', label: 'Monospace', family: '"JetBrains Mono", monospace', weight: 700 },
];

export const PROMO_SCENES: { id: PromoSceneId; label: string; description: string }[] = [
  {
    id: 'showcase',
    label: 'Showcase Hero',
    description: 'Kinetic headline with a tilted editorial card frame and specular sweep.',
  },
  {
    id: 'type-to-card',
    label: 'Type to Card',
    description: 'Watch a raw note type itself out and snap into a share-ready card.',
  },
  {
    id: 'theme-sweep',
    label: 'Theme Sweep',
    description: 'Cycles a featured card through signature themes while locking the CTA.',
  },
  {
    id: 'scratch-reveal',
    label: 'Scratch Reveal',
    description: 'Metallic foil peels back smoothly to uncover a launch note or promo code.',
  },
  {
    id: 'card-stack',
    label: 'Card Cascade',
    description: 'Three layered cards fan in with staggered parallax depth.',
  },
  {
    id: 'storyboard',
    label: 'Story Reel',
    description: 'Multi-beat commercial reel built for 15s–30s social videos.',
  },
  {
    id: 'feature-trio',
    label: 'Feature Trio',
    description: 'Clean Swiss 3-column grid highlighting Write, Frame, and Export.',
  },
  {
    id: 'split-compare',
    label: 'Before / After',
    description: 'Animated wipe transforming raw text into a polished card.',
  },
];

export const PROMO_MARKS: { id: PromoMarkId; label: string }[] = [
  { id: 'unified', label: 'Unified' },
  { id: 'fan', label: 'Fan' },
  { id: 'stack', label: 'Deck' },
  { id: 'fold', label: 'Monolith' },
  { id: 'seal', label: 'Frame' },
];

export interface PromoCampaignPreset {
  id: string;
  label: string;
  patch: Partial<PromoConfig>;
}

export const PROMO_CAMPAIGN_PRESETS: PromoCampaignPreset[] = [
  {
    id: 'launch',
    label: 'Product Launch',
    patch: {
      scene: 'showcase',
      palette: 'midnight',
      font: 'sans',
      kicker: 'LogToCard · Studio',
      headline: 'Turn every note into a frame worth sharing.',
      subheadline: 'Log it. Ship it. Card it. Export crisp 4K visuals in seconds.',
      cardQuote: 'Small daily ships compound into products nobody thought a tiny team could build.',
      cardAuthor: 'Daily Dispatch · LogToCard',
      ctaText: 'Start creating free',
      ctaUrl: 'logtocard.com',
    },
  },
  {
    id: 'type-demo',
    label: 'Workflow Demo',
    patch: {
      scene: 'type-to-card',
      palette: 'warm-paper',
      font: 'fraunces',
      kicker: 'Raw Log to Card',
      headline: 'Write once. Publish everywhere.',
      subheadline: '16 curated themes, custom typography, and instant PNG exports.',
      cardQuote: 'Clarity is what remains when every unnecessary word and pixel has been edited out.',
      cardAuthor: 'Craft Note · Kontyra',
      ctaText: 'Try the Studio',
      ctaUrl: 'logtocard.com/studio',
    },
  },
  {
    id: 'theme-parade',
    label: 'Theme Collection',
    patch: {
      scene: 'theme-sweep',
      palette: 'obsidian-brass',
      font: 'serif',
      kicker: '16 Curated Themes',
      headline: 'One message. Every mood.',
      subheadline: 'Switch seamlessly between archival paper, obsidian brass, and frosted glass.',
      cardQuote: 'Good software respects attention. Great software gives time back.',
      cardAuthor: 'Studio Principle',
      ctaText: 'Explore themes',
      ctaUrl: 'logtocard.com/explore',
    },
  },
  {
    id: 'scratch-drop',
    label: 'Scratch Code Drop',
    patch: {
      scene: 'scratch-reveal',
      palette: 'pine-brass',
      font: 'fraunces',
      kicker: 'Interactive Scratch Cards',
      headline: 'Hide a reward behind brushed foil.',
      subheadline: 'Share redeemable credit codes and launch surprises people actually open.',
      revealLabel: 'Launch bonus unlocked',
      revealCode: 'LOGTOCARD-PRO',
      ctaText: 'Claim yours',
      ctaUrl: 'logtocard.com/scratch',
    },
  },
  {
    id: 'pro-upgrade',
    label: 'Pro & Teams',
    patch: {
      scene: 'showcase',
      palette: 'emerald-atelier',
      font: 'sans',
      kicker: 'LogToCard Pro & Business',
      headline: 'Built for teams that ship loudly.',
      subheadline: '4K exports, zero watermarks, shared Brand Kits, and permanent card archives.',
      cardQuote: 'Celebrate milestones aloud — every finished sprint deserves a frame worth keeping.',
      cardAuthor: 'Engineering Log',
      ctaText: 'View plans',
      ctaUrl: 'logtocard.com/pricing',
    },
  },
  {
    id: 'story-reel-30',
    label: '30s Story Reel',
    patch: {
      scene: 'storyboard',
      palette: 'ocean-dusk',
      font: 'sans',
      durationSec: 30,
      sound: 'ambient-pulse',
      kicker: 'LogToCard · Full Story',
      headline: 'Every idea deserves a frame that stops the scroll.',
      subheadline: 'Write your log, pick an editorial theme, and export crisp 4K cards in seconds.',
      cardQuote: 'Ship quietly, share beautifully, and let the work speak for itself.',
      cardAuthor: 'Daily Dispatch · LogToCard',
      ctaText: 'Try LogToCard free',
      ctaUrl: 'logtocard.com',
    },
  },
  {
    id: 'before-after',
    label: 'Before & After',
    patch: {
      scene: 'split-compare',
      palette: 'bold-mono',
      font: 'condensed',
      durationSec: 10,
      sound: 'kinetic-whoosh',
      kicker: 'Plain Note → Studio Frame',
      headline: 'Stop posting raw screenshots.',
      subheadline: 'Give changelogs, quotes, and launches sharp Swiss typography.',
      cardQuote: 'Build the tool you wish existed five years ago, then polish every edge.',
      cardAuthor: 'Founder Memo',
      ctaText: 'Upgrade your posts',
      ctaUrl: 'logtocard.com',
    },
  },
  {
    id: 'feature-grid',
    label: 'Feature Trio',
    patch: {
      scene: 'feature-trio',
      palette: 'crimson-velvet',
      font: 'serif',
      durationSec: 15,
      sound: 'lofi-editorial',
      kicker: 'Built for Creators',
      headline: 'Three steps. Zero design headache.',
      subheadline: 'From messy thought to 4K social post in under ten seconds.',
      cardQuote: 'Constraints sharpen style. Give a raw thought a disciplined frame.',
      cardAuthor: 'Visual Notes',
      ctaText: 'Open Studio',
      ctaUrl: 'logtocard.com/studio',
    },
  },
  {
    id: 'card-cascade',
    label: 'Deck Cascade',
    patch: {
      scene: 'card-stack',
      palette: 'copper-slate',
      font: 'fraunces',
      durationSec: 15,
      sound: 'reveal-chime',
      kicker: 'Cards & Scratch Drops',
      headline: 'One studio. Endless formats.',
      subheadline: 'Announcements, quotes, interactive scratch cards, and team kits.',
      cardQuote: 'Momentum is quiet: one shipped commit, one shared note at a time.',
      cardAuthor: 'Builder Habits',
      ctaText: 'Start building',
      ctaUrl: 'logtocard.com',
    },
  },
];

export const DEFAULT_PROMO_CONFIG: PromoConfig = {
  scene: 'showcase',
  format: '1:1',
  palette: 'midnight',
  font: 'sans',
  mark: 'unified',
  durationSec: 6,
  sound: 'kinetic-whoosh',
  volume: 0.7,
  kicker: 'LogToCard · Studio',
  headline: 'Turn every note into a frame worth sharing.',
  subheadline: 'Log it. Ship it. Card it. Export crisp 4K visuals in seconds.',
  cardQuote: 'Small daily ships compound into products nobody thought a tiny team could build.',
  cardAuthor: 'Daily Dispatch · LogToCard',
  revealLabel: 'Launch bonus unlocked',
  revealCode: 'LOGTOCARD-PRO',
  ctaText: 'Start creating free',
  ctaUrl: 'logtocard.com',
  showQr: false,
  showParticles: true,
};

export function getPromoFormatSpec(format: PromoFormatId): PromoFormatSpec {
  return PROMO_FORMATS.find((f) => f.id === format) || PROMO_FORMATS[0];
}

export function getPromoPalette(paletteId: PromoPaletteId): PromoPalette {
  return PROMO_PALETTES.find((p) => p.id === paletteId) || PROMO_PALETTES[0];
}

function getFontConfig(fontId: PromoFontId) {
  return PROMO_FONTS.find((f) => f.id === fontId) || PROMO_FONTS[0];
}

// Smooth easing helpers
function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function seg(t: number, start: number, end: number): number {
  if (end <= start) return t >= end ? 1 : 0;
  return clamp01((t - start) / (end - start));
}

function easeOutCubic(x: number): number {
  const t = clamp01(x);
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(x: number): number {
  const t = clamp01(x);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutQuint(x: number): number {
  const t = clamp01(x);
  return 1 - Math.pow(1 - t, 5);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        // Append remaining words truncated gracefully if overflow
        let rest = [current, ...words.slice(i + 1)].join(' ');
        while (ctx.measureText(rest).width > maxWidth && rest.length > 4) {
          rest = `${rest.slice(0, -2).trim()}…`;
        }
        lines.push(rest);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines;
}

function drawBrandMark(
  ctx: CanvasRenderingContext2D,
  mark: PromoMarkId,
  x: number,
  y: number,
  size: number,
  color: string
) {
  const s = size / 28;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (mark === 'stack') {
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.8;
    drawRoundedRect(ctx, 7, 3.5, 17, 14, 3);
    ctx.stroke();

    ctx.globalAlpha = 1;
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, 4, 8.5, 17, 15, 3);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(8, 13.5);
    ctx.lineTo(16.5, 13.5);
    ctx.moveTo(8, 17.25);
    ctx.lineTo(13, 17.25);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(17.5, 17.25, 1.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (mark === 'fold') {
    drawRoundedRect(ctx, 3.5, 3.5, 21, 21, 5);
    ctx.fill();

    ctx.globalCompositeOperation = 'destination-out';
    // Fallback safe carve using inverse stroke? Avoid destination-out on colored bg:
    ctx.restore();
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    drawRoundedRect(ctx, 3.5, 3.5, 21, 21, 5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(9.5, 9);
    ctx.lineTo(9.5, 18.5);
    ctx.lineTo(18.5, 18.5);
    ctx.moveTo(13.5, 9.5);
    ctx.lineTo(18.5, 9.5);
    ctx.moveTo(13.5, 13.5);
    ctx.lineTo(17, 13.5);
    ctx.stroke();
  } else if (mark === 'seal') {
    ctx.lineWidth = 2.1;
    drawRoundedRect(ctx, 3.5, 4.5, 21, 19, 4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(8, 9.5);
    ctx.lineTo(13, 9.5);
    ctx.moveTo(8, 14);
    ctx.lineTo(20, 14);
    ctx.moveTo(8, 17.75);
    ctx.lineTo(15.5, 17.75);
    ctx.stroke();
  } else if (mark === 'fan') {
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1.8;
    ctx.translate(9.25, 13.75);
    ctx.rotate((-17 * Math.PI) / 180);
    drawRoundedRect(ctx, -4.75, -7.25, 9.5, 14.5, 2);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1.8;
    ctx.translate(18.75, 13.75);
    ctx.rotate((17 * Math.PI) / 180);
    drawRoundedRect(ctx, -4.75, -7.25, 9.5, 14.5, 2);
    ctx.stroke();
    ctx.restore();

    ctx.lineWidth = 1.6;
    drawRoundedRect(ctx, 8.75, 4.25, 10.5, 17.5, 2.25);
    ctx.fill();
    ctx.restore();
    return;
  } else {
    // Unified logo mark
    ctx.lineWidth = 2.1;
    drawRoundedRect(ctx, 3.25, 3.25, 21.5, 21.5, 5.25);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(12.8, 14.2);
    ctx.lineTo(7.7, 10.4);
    ctx.quadraticCurveTo(6.8, 9.3, 7.5, 8.0);
    ctx.lineTo(10.3, 5.5);
    ctx.quadraticCurveTo(11.6, 4.8, 12.8, 5.7);
    ctx.lineTo(14.1, 7.4);
    ctx.quadraticCurveTo(12.6, 10.5, 12.8, 14.2);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(13.3, 14.8);
    ctx.quadraticCurveTo(13.8, 9.4, 18.1, 5.7);
    ctx.quadraticCurveTo(19.4, 5.1, 20.6, 6.0);
    ctx.lineTo(22.0, 7.4);
    ctx.quadraticCurveTo(22.7, 8.6, 21.9, 9.8);
    ctx.quadraticCurveTo(18.0, 12.5, 13.3, 14.8);
    ctx.closePath();
    ctx.fill();

    drawRoundedRect(ctx, 7, 15.3, 14, 2.1, 1.05);
    ctx.fill();
    drawRoundedRect(ctx, 7, 18.3, 14, 2.1, 1.05);
    ctx.fill();
    drawRoundedRect(ctx, 7, 21.3, 14, 2.1, 1.05);
    ctx.fill();
  }

  ctx.restore();
}

function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  palette: PromoPalette,
  t: number,
  showParticles: boolean
) {
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, palette.bgStart);
  bg.addColorStop(0.55, palette.bgMid);
  bg.addColorStop(1, palette.bgEnd);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle drifting ambient radial washes
  const driftX = Math.sin(t * Math.PI * 2) * (w * 0.05);
  const driftY = Math.cos(t * Math.PI * 2) * (h * 0.04);

  const g1 = ctx.createRadialGradient(
    w * 0.2 + driftX,
    h * 0.16 + driftY,
    0,
    w * 0.2 + driftX,
    h * 0.16 + driftY,
    Math.max(w, h) * 0.62
  );
  g1.addColorStop(0, palette.glowA);
  g1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, w, h);

  const g2 = ctx.createRadialGradient(
    w * 0.84 - driftX,
    h * 0.82 - driftY,
    0,
    w * 0.84 - driftX,
    h * 0.82 - driftY,
    Math.max(w, h) * 0.56
  );
  g2.addColorStop(0, palette.glowB);
  g2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, w, h);

  // Subtle architectural grid lines
  ctx.save();
  ctx.strokeStyle = palette.isLight ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.035)';
  ctx.lineWidth = 1;
  const gridStep = Math.round(Math.min(w, h) / 10);
  for (let gx = gridStep; gx < w; gx += gridStep) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }
  for (let gy = gridStep; gy < h; gy += gridStep) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }
  ctx.restore();

  if (showParticles) {
    ctx.save();
    for (let i = 0; i < 18; i += 1) {
      const seed = (i * 137.5) % 100;
      const baseX = ((seed * 13.7) % 100) / 100;
      const baseY = ((seed * 29.3 + i * 17) % 100) / 100;
      const px = baseX * w + Math.sin(t * Math.PI * 2 + i) * 18;
      const py = ((baseY * h - t * 48 - i * 8) % h + h) % h;
      const r = 1.5 + (i % 3) * 1.1;
      const alpha = 0.08 + ((Math.sin(t * Math.PI * 2 + i * 1.9) + 1) / 2) * 0.16;
      ctx.fillStyle = palette.accent;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Outer editorial frame border
  const frameInset = Math.round(Math.min(w, h) * 0.032);
  ctx.save();
  ctx.strokeStyle = palette.isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, frameInset, frameInset, w - frameInset * 2, h - frameInset * 2, 24);
  ctx.stroke();
  ctx.restore();
}

function drawSpecimenCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  cardW: number,
  cardH: number,
  palette: PromoPalette,
  fontFamily: string,
  quote: string,
  author: string,
  opts: {
    rotationRad?: number;
    scale?: number;
    alpha?: number;
    sweepProgress?: number;
    showCursor?: boolean;
    label?: string;
    mark?: PromoMarkId;
  } = {}
) {
  const {
    rotationRad = 0,
    scale = 1,
    alpha = 1,
    sweepProgress = -1,
    showCursor = false,
    label,
    mark = 'unified',
  } = opts;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x + cardW / 2, y + cardH / 2);
  ctx.rotate(rotationRad);
  ctx.scale(scale, scale);

  // Drop shadow
  ctx.save();
  ctx.shadowColor = palette.isLight ? 'rgba(15,23,42,0.16)' : 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = Math.max(24, cardW * 0.08);
  ctx.shadowOffsetY = Math.max(14, cardW * 0.045);
  const bg = ctx.createLinearGradient(-cardW / 2, -cardH / 2, cardW / 2, cardH / 2);
  bg.addColorStop(0, palette.cardBgStart);
  bg.addColorStop(1, palette.cardBgEnd);
  ctx.fillStyle = bg;
  drawRoundedRect(ctx, -cardW / 2, -cardH / 2, cardW, cardH, Math.round(cardW * 0.055));
  ctx.fill();
  ctx.restore();

  // Hairline rim + clip for light sweep
  ctx.save();
  const radius = Math.round(cardW * 0.055);
  drawRoundedRect(ctx, -cardW / 2, -cardH / 2, cardW, cardH, radius);
  ctx.clip();

  if (sweepProgress >= 0 && sweepProgress <= 1) {
    const sx = -cardW * 0.8 + sweepProgress * cardW * 1.9;
    const sweep = ctx.createLinearGradient(sx - cardW * 0.25, -cardH / 2, sx + cardW * 0.25, cardH / 2);
    sweep.addColorStop(0, 'rgba(255,255,255,0)');
    sweep.addColorStop(0.5, palette.isLight ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.14)');
    sweep.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sweep;
    ctx.fillRect(-cardW / 2, -cardH / 2, cardW, cardH);
  }

  // Accent bar
  const pad = Math.round(cardW * 0.095);
  const barW = Math.round(cardW * 0.11);
  const barH = Math.max(4, Math.round(cardW * 0.008));
  ctx.fillStyle = palette.accent;
  drawRoundedRect(ctx, -cardW / 2 + pad, -cardH / 2 + pad, barW, barH, barH / 2);
  ctx.fill();

  if (label) {
    ctx.fillStyle = palette.cardMuted;
    ctx.font = `600 ${Math.max(13, Math.round(cardW * 0.028))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cardW / 2 - pad, -cardH / 2 + pad + barH / 2);
  }

  // Quote body
  const quoteFontSize = Math.max(20, Math.round(cardW * 0.056));
  ctx.font = `600 ${quoteFontSize}px ${fontFamily}`;
  ctx.fillStyle = palette.cardInk;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const lines = wrapTextLines(ctx, quote, cardW - pad * 2, 5);
  const lineH = quoteFontSize * 1.28;
  const blockH = lines.length * lineH;
  const startY = -blockH / 2 - cardH * 0.02;

  lines.forEach((line, idx) => {
    const isLast = idx === lines.length - 1;
    const displayLine = isLast && showCursor ? `${line}|` : line;
    ctx.fillText(displayLine, -cardW / 2 + pad, startY + idx * lineH);
  });

  // Footer rule & attribution
  const footerY = cardH / 2 - pad;
  ctx.strokeStyle = palette.isLight ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-cardW / 2 + pad, footerY - Math.round(cardW * 0.072));
  ctx.lineTo(cardW / 2 - pad, footerY - Math.round(cardW * 0.072));
  ctx.stroke();

  ctx.fillStyle = palette.cardMuted;
  ctx.font = `500 ${Math.max(14, Math.round(cardW * 0.032))}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(author || 'LogToCard', -cardW / 2 + pad, footerY - 2);

  const markSize = Math.max(18, Math.round(cardW * 0.052));
  drawBrandMark(ctx, mark, cardW / 2 - pad - markSize, footerY - markSize + 3, markSize, palette.cardMuted);

  ctx.restore();

  // Stroke rim on top
  ctx.strokeStyle = palette.cardBorder;
  ctx.lineWidth = 1.75;
  drawRoundedRect(ctx, -cardW / 2, -cardH / 2, cardW, cardH, radius);
  ctx.stroke();

  ctx.restore();
}

function drawCtaBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  palette: PromoPalette,
  ctaText: string,
  ctaUrl: string,
  unit: number,
  centered: boolean,
  alpha: number,
  qrImage?: HTMLImageElement | null
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const btnH = Math.round(unit * 68);
  const fontSize = Math.round(unit * 24);
  ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
  const textW = ctx.measureText(ctaText || 'Start creating free').width;
  const btnW = Math.round(textW + unit * 64);

  const urlFont = Math.round(unit * 20);
  ctx.font = `500 ${urlFont}px "JetBrains Mono", monospace`;
  const urlW = ctaUrl ? ctx.measureText(ctaUrl).width : 0;
  const gap = unit * 24;

  const qrSize = qrImage ? Math.round(unit * 72) : 0;
  const totalW = btnW + (ctaUrl ? gap + urlW : 0) + (qrImage ? gap + qrSize : 0);
  const startX = centered ? x - totalW / 2 : x;

  // Primary CTA button
  ctx.fillStyle = palette.ctaBg;
  drawRoundedRect(ctx, startX, y, btnW, btnH, Math.round(unit * 14));
  ctx.fill();

  ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = palette.ctaInk;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(ctaText || 'Start creating free', startX + btnW / 2, y + btnH / 2 + 1);

  if (ctaUrl) {
    ctx.font = `500 ${urlFont}px "JetBrains Mono", monospace`;
    ctx.fillStyle = palette.muted;
    ctx.textAlign = 'left';
    ctx.fillText(ctaUrl, startX + btnW + gap, y + btnH / 2 + 1);
  }

  if (qrImage) {
    const qx = startX + btnW + (ctaUrl ? gap + urlW : 0) + gap;
    const qy = y + (btnH - qrSize) / 2;
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRect(ctx, qx - 4, qy - 4, qrSize + 8, qrSize + 8, 8);
    ctx.fill();
    ctx.drawImage(qrImage, qx, qy, qrSize, qrSize);
  }

  ctx.restore();
}

export function renderPromoFrame(
  ctx: CanvasRenderingContext2D,
  config: PromoConfig,
  tInput: number,
  qrImage?: HTMLImageElement | null
) {
  const t = clamp01(tInput);
  const spec = getPromoFormatSpec(config.format);
  const w = spec.width;
  const h = spec.height;
  const basePalette = getPromoPalette(config.palette);
  const fontCfg = getFontConfig(config.font);
  const isLandscape = w > h;
  const isTall = h > w * 1.4;
  const unit = Math.min(w, h) / 1080;

  ctx.clearRect(0, 0, w, h);
  drawBackdrop(ctx, w, h, basePalette, t, config.showParticles);

  const padX = Math.round(w * (isLandscape ? 0.068 : 0.082));
  const padY = Math.round(h * (isLandscape ? 0.1 : isTall ? 0.075 : 0.078));

  // Shared entry choreography
  const brandIn = easeOutCubic(seg(t, 0.0, 0.16));
  const headIn = easeOutQuint(seg(t, 0.06, 0.28));
  const subIn = easeOutCubic(seg(t, 0.14, 0.34));
  const cardIn = easeOutQuint(seg(t, 0.12, 0.42));
  const ctaIn = easeOutCubic(seg(t, 0.28, 0.50));

  // Top brand header
  const markSize = Math.round(unit * 42);
  ctx.save();
  ctx.globalAlpha = brandIn;
  ctx.translate(0, (1 - brandIn) * -14 * unit);
  drawBrandMark(ctx, config.mark, padX, padY, markSize, basePalette.ink);
  ctx.fillStyle = basePalette.ink;
  ctx.font = `700 ${Math.round(unit * 29)}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('LogToCard', padX + markSize + Math.round(unit * 14), padY + markSize / 2 + 1);

  if (config.kicker.trim()) {
    ctx.fillStyle = basePalette.muted;
    ctx.font = `500 ${Math.round(unit * 19)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(config.kicker.trim(), w - padX, padY + markSize / 2 + 1);
  }
  ctx.restore();

  // Geometry split for Landscape vs Square/Portrait
  const headFontSize = Math.round(
    unit * (isLandscape ? 58 : isTall ? 68 : config.font === 'condensed' ? 76 : 62)
  );
  const subFontSize = Math.round(unit * (isLandscape ? 23 : isTall ? 28 : 25));

  const copyMaxW = isLandscape ? Math.round(w * 0.44) : w - padX * 2;
  const copyStartY = isLandscape ? Math.round(h * 0.25) : padY + Math.round(unit * (isTall ? 115 : 88));

  // Headline + subheadline
  ctx.save();
  ctx.globalAlpha = headIn;
  ctx.translate(0, (1 - headIn) * 28 * unit);
  ctx.font = `${fontCfg.weight} ${headFontSize}px ${fontCfg.family}`;
  ctx.fillStyle = basePalette.ink;
  ctx.textAlign = isLandscape ? 'left' : 'center';
  ctx.textBaseline = 'top';
  const headLines = wrapTextLines(ctx, config.headline, copyMaxW, 3);
  const headLineH = headFontSize * 1.09;
  const headX = isLandscape ? padX : w / 2;
  headLines.forEach((line, idx) => {
    ctx.fillText(line, headX, copyStartY + idx * headLineH);
  });
  ctx.restore();

  const subY = copyStartY + headLines.length * headLineH + Math.round(unit * 22);
  ctx.save();
  ctx.globalAlpha = subIn;
  ctx.translate(0, (1 - subIn) * 18 * unit);
  ctx.font = `400 ${subFontSize}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = basePalette.muted;
  ctx.textAlign = isLandscape ? 'left' : 'center';
  ctx.textBaseline = 'top';
  const subLines = wrapTextLines(ctx, config.subheadline, copyMaxW, 2);
  const subLineH = subFontSize * 1.38;
  subLines.forEach((line, idx) => {
    ctx.fillText(line, headX, subY + idx * subLineH);
  });
  ctx.restore();

  // Compute card showcase slot
  const cardW = isLandscape
    ? Math.round(w * 0.42)
    : Math.round(w * (isTall ? 0.8 : 0.72));
  const cardH = Math.round(cardW * (isTall ? 0.84 : isLandscape ? 0.78 : 0.63));
  const cardX = isLandscape ? Math.round(w - padX - cardW) : Math.round((w - cardW) / 2);
  const cardBaseY = isLandscape
    ? Math.round((h - cardH) / 2 + unit * 16)
    : Math.round(
        subY +
          subLines.length * subLineH +
          Math.round((h - (subY + subLines.length * subLineH) - padY - unit * 90 - cardH) / 2)
      );

  // Subtle floating breath motion after entrance
  const floatY = Math.sin(t * Math.PI * 2) * (unit * 10);

  if (config.scene === 'showcase') {
    const rot = (1 - cardIn) * -0.09 + Math.sin(t * Math.PI * 2) * 0.015 - 0.022;
    const sweep = seg(t, 0.35, 0.78);
    // Ghost back card for editorial deck depth
    ctx.save();
    ctx.globalAlpha = cardIn * 0.38;
    drawSpecimenCard(
      ctx,
      cardX - Math.round(unit * 18),
      cardBaseY + floatY + Math.round(unit * 14),
      cardW,
      cardH,
      basePalette,
      fontCfg.family,
      '',
      '',
      { rotationRad: rot + 0.055, scale: 0.94, alpha: 1, mark: config.mark }
    );
    ctx.restore();

    drawSpecimenCard(
      ctx,
      cardX,
      cardBaseY + (1 - cardIn) * 48 * unit + floatY,
      cardW,
      cardH,
      basePalette,
      fontCfg.family,
      config.cardQuote,
      config.cardAuthor,
      {
        rotationRad: rot,
        scale: 0.92 + cardIn * 0.08,
        alpha: cardIn,
        sweepProgress: sweep > 0 && sweep < 1 ? sweep : -1,
        mark: config.mark,
      }
    );
  } else if (config.scene === 'type-to-card') {
    const typingProgress = easeInOutCubic(seg(t, 0.14, 0.68));
    const totalChars = config.cardQuote.length;
    const visibleChars = Math.max(1, Math.round(totalChars * typingProgress));
    const typedText = config.cardQuote.slice(0, visibleChars);
    const snap = easeOutQuint(seg(t, 0.66, 0.84));
    const cursorOn = Math.floor(t * 14) % 2 === 0 && typingProgress < 1;

    drawSpecimenCard(
      ctx,
      cardX,
      cardBaseY + (1 - cardIn) * 32 * unit + floatY * 0.6,
      cardW,
      cardH,
      basePalette,
      fontCfg.family,
      typedText,
      snap > 0.2 ? config.cardAuthor : 'Typing draft…',
      {
        rotationRad: (1 - snap) * -0.012,
        scale: 0.95 + cardIn * 0.05 + Math.sin(snap * Math.PI) * 0.02,
        alpha: cardIn,
        showCursor: cursorOn,
        label: typingProgress < 1 ? 'DRAFT' : '4K READY',
        sweepProgress: snap > 0 && snap < 1 ? snap : -1,
        mark: config.mark,
      }
    );
  } else if (config.scene === 'theme-sweep') {
    const cyclePaletteIds: PromoPaletteId[] = [
      config.palette,
      ...PROMO_PALETTES.map((p) => p.id).filter((id) => id !== config.palette),
    ].slice(0, 4);
    const rawIdx = t * cyclePaletteIds.length;
    const activeIdx = Math.min(cyclePaletteIds.length - 1, Math.floor(rawIdx));
    const localProgress = rawIdx - Math.floor(rawIdx);
    const activePalette = getPromoPalette(cyclePaletteIds[activeIdx]);
    const popScale = 0.94 + cardIn * 0.06 + Math.sin(easeOutCubic(seg(localProgress, 0, 0.25)) * Math.PI) * 0.018;

    drawSpecimenCard(
      ctx,
      cardX,
      cardBaseY + (1 - cardIn) * 36 * unit + floatY * 0.65,
      cardW,
      cardH,
      activePalette,
      fontCfg.family,
      config.cardQuote,
      config.cardAuthor,
      {
        rotationRad: Math.sin(t * Math.PI * 2) * 0.016,
        scale: popScale,
        alpha: cardIn,
        label: activePalette.name.toUpperCase(),
        sweepProgress: seg(localProgress, 0.0, 0.45),
        mark: config.mark,
      }
    );
  } else if (config.scene === 'card-stack') {
    const stackPalettes = [
      getPromoPalette(config.palette),
      getPromoPalette(config.palette === 'warm-paper' ? 'midnight' : 'warm-paper'),
      getPromoPalette(config.palette === 'obsidian-brass' ? 'ocean-dusk' : 'obsidian-brass'),
    ];
    const items = [
      {
        quote: 'Write raw release notes or thoughts.',
        author: '01 · Capture',
        label: 'LOG',
        rot: -0.09,
        ox: -unit * (isLandscape ? 48 : 84),
        oy: unit * (isLandscape ? 28 : 26),
        start: 0.08,
      },
      {
        quote: 'Switch themes & fonts in one click.',
        author: '02 · Frame',
        label: 'STYLE',
        rot: 0.06,
        ox: unit * (isLandscape ? 46 : 78),
        oy: -unit * 12,
        start: 0.24,
      },
      {
        quote: config.cardQuote,
        author: config.cardAuthor,
        label: 'EXPORT 4K',
        rot: -0.012 + Math.sin(t * Math.PI * 2) * 0.01,
        ox: 0,
        oy: unit * 6,
        start: 0.42,
      },
    ];
    items.forEach((item, idx) => {
      const enter = easeOutQuint(seg(t, item.start, item.start + 0.26));
      if (enter <= 0.005) return;
      const scaleFactor = idx === 2 ? 0.94 : 0.8;
      drawSpecimenCard(
        ctx,
        cardX + item.ox,
        cardBaseY + item.oy + (1 - enter) * 65 * unit + floatY * (idx === 2 ? 0.7 : 0.35),
        cardW,
        cardH,
        stackPalettes[idx],
        fontCfg.family,
        item.quote,
        item.author,
        {
          rotationRad: item.rot * enter,
          scale: scaleFactor * (0.86 + enter * 0.14),
          alpha: idx === 2 ? enter : enter * 0.9,
          label: item.label,
          sweepProgress: idx === 2 ? seg(t, 0.62, 0.92) : -1,
          mark: config.mark,
        }
      );
    });
  } else if (config.scene === 'feature-trio') {
    const pillars = [
      { num: '01', title: 'Write', detail: 'Notes, changelogs, or quotes' },
      { num: '02', title: 'Frame', detail: '16 curated themes & fonts' },
      { num: '03', title: 'Export', detail: 'Crisp 4K PNG, SVG & PDF' },
    ];
    const gridW = isLandscape ? Math.round(w * 0.44) : w - padX * 2;
    const gridX = isLandscape ? Math.round(w - padX - gridW) : padX;
    const gridY = isLandscape
      ? Math.round(h * 0.22)
      : Math.round(subY + subLines.length * subLineH + unit * 44);
    const colGap = Math.round(unit * 18);
    const colW = isLandscape ? gridW : Math.round((gridW - colGap * 2) / 3);
    const colH = isLandscape
      ? Math.round((h * 0.56 - colGap * 2) / 3)
      : Math.round(Math.min(cardH * 0.88, unit * 340));

    pillars.forEach((p, idx) => {
      const enter = easeOutQuint(seg(t, 0.18 + idx * 0.14, 0.44 + idx * 0.14));
      const bx = isLandscape ? gridX : gridX + idx * (colW + colGap);
      const by = isLandscape ? gridY + idx * (colH + colGap) : gridY;
      ctx.save();
      ctx.globalAlpha = enter;
      ctx.translate(0, (1 - enter) * 28 * unit);

      const boxBg = ctx.createLinearGradient(bx, by, bx + colW, by + colH);
      boxBg.addColorStop(0, basePalette.cardBgStart);
      boxBg.addColorStop(1, basePalette.cardBgEnd);
      ctx.fillStyle = boxBg;
      drawRoundedRect(ctx, bx, by, colW, colH, Math.round(unit * 20));
      ctx.fill();
      ctx.strokeStyle = basePalette.cardBorder;
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, bx, by, colW, colH, Math.round(unit * 20));
      ctx.stroke();

      const innerPad = Math.round(unit * 26);
      ctx.fillStyle = basePalette.accent;
      ctx.font = `700 ${Math.round(unit * 20)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(p.num, bx + innerPad, by + innerPad);

      ctx.fillStyle = basePalette.cardInk;
      ctx.font = `700 ${Math.round(unit * (isLandscape ? 30 : 32))}px ${fontCfg.family}`;
      ctx.fillText(p.title, bx + innerPad, by + innerPad + Math.round(unit * (isLandscape ? 32 : 54)));

      ctx.fillStyle = basePalette.cardMuted;
      ctx.font = `400 ${Math.round(unit * (isLandscape ? 19 : 20))}px "Plus Jakarta Sans", sans-serif`;
      const descLines = wrapTextLines(ctx, p.detail, colW - innerPad * 2, 2);
      descLines.forEach((dl, dIdx) => {
        ctx.fillText(
          dl,
          bx + innerPad,
          by + innerPad + Math.round(unit * (isLandscape ? 72 : 102)) + dIdx * Math.round(unit * 26)
        );
      });
      ctx.restore();
    });
  } else if (config.scene === 'split-compare') {
    const wipe = easeInOutCubic(seg(t, 0.25, 0.72));
    const cx = cardX;
    const cy = cardBaseY + floatY * 0.4;
    const radius = Math.round(cardW * 0.055);

    ctx.save();
    ctx.globalAlpha = cardIn;

    // Shadow
    ctx.save();
    ctx.shadowColor = basePalette.isLight ? 'rgba(15,23,42,0.16)' : 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = Math.max(24, cardW * 0.08);
    ctx.shadowOffsetY = Math.max(14, cardW * 0.04);
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRect(ctx, cx, cy, cardW, cardH, radius);
    ctx.fill();
    ctx.restore();

    // Base "BEFORE": Raw plain text screenshot look
    ctx.save();
    drawRoundedRect(ctx, cx, cy, cardW, cardH, radius);
    ctx.clip();
    ctx.fillStyle = '#F4F4F5';
    ctx.fillRect(cx, cy, cardW, cardH);

    const bPad = Math.round(cardW * 0.09);
    ctx.fillStyle = '#71717A';
    ctx.font = `600 ${Math.round(cardW * 0.025)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('BEFORE · RAW NOTE', cx + bPad, cy + bPad);

    ctx.fillStyle = '#3F3F46';
    ctx.font = `400 ${Math.round(cardW * 0.041)}px monospace`;
    const beforeLines = wrapTextLines(ctx, config.cardQuote, cardW - bPad * 2, 5);
    beforeLines.forEach((bl, idx) => {
      ctx.fillText(bl, cx + bPad, cy + bPad + Math.round(cardW * 0.11) + idx * Math.round(cardW * 0.056));
    });

    // Clipped "AFTER": Polished LogToCard frame
    const cutX = cx + cardW * wipe;
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx, cy, cutX - cx, cardH);
    ctx.clip();
    drawSpecimenCard(
      ctx,
      cx,
      cy,
      cardW,
      cardH,
      basePalette,
      fontCfg.family,
      config.cardQuote,
      config.cardAuthor,
      { label: 'AFTER · LOGTOCARD', mark: config.mark }
    );
    ctx.restore();

    // Wipe divider line + handle
    if (wipe > 0.02 && wipe < 0.98) {
      ctx.strokeStyle = basePalette.accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cutX, cy);
      ctx.lineTo(cutX, cy + cardH);
      ctx.stroke();

      ctx.fillStyle = basePalette.accent;
      ctx.beginPath();
      ctx.arc(cutX, cy + cardH / 2, Math.round(unit * 14), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
    ctx.strokeStyle = basePalette.cardBorder;
    ctx.lineWidth = 1.75;
    drawRoundedRect(ctx, cx, cy, cardW, cardH, radius);
    ctx.stroke();
    ctx.restore();
  } else if (config.scene === 'storyboard') {
    // Multi-beat commercial reel designed specifically for 15s–30s playback
    const b1 = seg(t, 0.0, 0.25);
    const b2 = seg(t, 0.25, 0.55);
    const b3 = seg(t, 0.55, 0.80);
    const b4 = seg(t, 0.80, 1.0);

    // Subtle beat progress rail at bottom of card slot
    const railW = cardW * 0.52;
    const railX = (isLandscape ? cardX + (cardW - railW) / 2 : (w - railW) / 2);
    const railY = cardBaseY + cardH + Math.round(unit * 26);
    ctx.save();
    ctx.fillStyle = basePalette.isLight ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.14)';
    drawRoundedRect(ctx, railX, railY, railW, 4, 2);
    ctx.fill();
    ctx.fillStyle = basePalette.accent;
    drawRoundedRect(ctx, railX, railY, railW * t, 4, 2);
    ctx.fill();
    ctx.restore();

    if (t < 0.25) {
      // Beat 1: Raw quote typing in clean preview
      const typeP = easeInOutCubic(seg(b1, 0.1, 0.85));
      const shown = config.cardQuote.slice(0, Math.max(1, Math.round(config.cardQuote.length * typeP)));
      drawSpecimenCard(ctx, cardX, cardBaseY + floatY * 0.6, cardW, cardH, basePalette, fontCfg.family, shown, '01 · Start with raw words', {
        scale: 0.94 + easeOutCubic(seg(b1, 0, 0.3)) * 0.06,
        alpha: 1 - seg(b1, 0.84, 1.0),
        showCursor: Math.floor(t * 28) % 2 === 0,
        label: 'SCENE 1 / 4',
        mark: config.mark,
      });
    } else if (t < 0.55) {
      // Beat 2: Theme cycle showcase
      const cycleIds: PromoPaletteId[] = [config.palette, 'warm-paper', 'obsidian-brass', 'emerald-atelier'];
      const idx = Math.min(cycleIds.length - 1, Math.floor(b2 * cycleIds.length));
      const activeP = getPromoPalette(cycleIds[idx]);
      drawSpecimenCard(ctx, cardX, cardBaseY + floatY * 0.5, cardW, cardH, activeP, fontCfg.family, config.cardQuote, config.cardAuthor, {
        rotationRad: Math.sin(b2 * Math.PI * 2) * 0.02,
        scale: 0.96 + Math.sin(seg(b2, 0, 0.2) * Math.PI) * 0.03,
        alpha: easeOutCubic(seg(b2, 0, 0.12)) * (1 - seg(b2, 0.88, 1.0)),
        label: activeP.name.toUpperCase(),
        sweepProgress: (b2 * 3) % 1,
        mark: config.mark,
      });
    } else if (t < 0.80) {
      // Beat 3: Key capability highlights
      const fadeIn = easeOutCubic(seg(b3, 0, 0.18)) * (1 - seg(b3, 0.86, 1.0));
      const stats = [
        { k: '16 Themes', v: 'Editorial, glass & seasonal' },
        { k: '4K Export', v: 'PNG, SVG, PDF & ZIP packs' },
        { k: 'Scratch Cards', v: 'Interactive code reveals' },
      ];
      ctx.save();
      ctx.globalAlpha = fadeIn;
      const boxBg = ctx.createLinearGradient(cardX, cardBaseY, cardX + cardW, cardBaseY + cardH);
      boxBg.addColorStop(0, basePalette.cardBgStart);
      boxBg.addColorStop(1, basePalette.cardBgEnd);
      ctx.fillStyle = boxBg;
      drawRoundedRect(ctx, cardX, cardBaseY, cardW, cardH, Math.round(cardW * 0.055));
      ctx.fill();
      ctx.strokeStyle = basePalette.cardBorder;
      ctx.lineWidth = 1.75;
      drawRoundedRect(ctx, cardX, cardBaseY, cardW, cardH, Math.round(cardW * 0.055));
      ctx.stroke();

      const rowH = cardH / 3;
      const pad = Math.round(cardW * 0.09);
      stats.forEach((st, idx) => {
        const sIn = easeOutCubic(seg(b3, 0.08 + idx * 0.16, 0.34 + idx * 0.16));
        const ry = cardBaseY + idx * rowH + rowH / 2;
        ctx.save();
        ctx.globalAlpha = fadeIn * sIn;
        ctx.fillStyle = basePalette.cardInk;
        ctx.font = `700 ${Math.round(cardW * 0.052)}px ${fontCfg.family}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(st.k, cardX + pad, ry - Math.round(cardW * 0.015));

        ctx.fillStyle = basePalette.cardMuted;
        ctx.font = `400 ${Math.round(cardW * 0.03)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(st.v, cardX + pad, ry + Math.round(cardW * 0.036));
        ctx.restore();
      });
      ctx.restore();
    } else {
      // Beat 4: Bold Logo & CTA outro lock
      const oIn = easeOutQuint(seg(b4, 0, 0.35));
      drawSpecimenCard(
        ctx,
        cardX,
        cardBaseY + (1 - oIn) * 24 * unit,
        cardW,
        cardH,
        basePalette,
        fontCfg.family,
        config.ctaText || 'Start creating free',
        config.ctaUrl || 'logtocard.com',
        {
          scale: 0.94 + oIn * 0.06,
          alpha: oIn,
          label: 'READY TO SHIP',
          sweepProgress: seg(b4, 0.2, 0.8),
          mark: config.mark,
        }
      );
    }
  } else {
    // scratch-reveal
    const peel = easeInOutCubic(seg(t, 0.28, 0.78));
    ctx.save();
    ctx.globalAlpha = cardIn;
    const cx = cardX + cardW / 2;
    const cy = cardBaseY + (1 - cardIn) * 36 * unit + floatY * 0.5 + cardH / 2;
    ctx.translate(cx, cy);
    const rx = -cardW / 2;
    const ry = -cardH / 2;
    const radius = Math.round(cardW * 0.055);

    // Shadow
    ctx.save();
    ctx.shadowColor = basePalette.isLight ? 'rgba(15,23,42,0.16)' : 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = Math.max(24, cardW * 0.08);
    ctx.shadowOffsetY = Math.max(14, cardW * 0.045);
    ctx.fillStyle = basePalette.cardBgStart;
    drawRoundedRect(ctx, rx, ry, cardW, cardH, radius);
    ctx.fill();
    ctx.restore();

    // Base reveal layer
    ctx.save();
    drawRoundedRect(ctx, rx, ry, cardW, cardH, radius);
    ctx.clip();

    const baseBg = ctx.createLinearGradient(rx, ry, rx + cardW, ry + cardH);
    baseBg.addColorStop(0, basePalette.cardBgStart);
    baseBg.addColorStop(1, basePalette.cardBgEnd);
    ctx.fillStyle = baseBg;
    ctx.fillRect(rx, ry, cardW, cardH);

    // Revealed label & code
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = basePalette.cardMuted;
    ctx.font = `600 ${Math.round(cardW * 0.032)}px "JetBrains Mono", monospace`;
    ctx.fillText((config.revealLabel || 'UNLOCKED').toUpperCase(), 0, -cardH * 0.16);

    ctx.fillStyle = basePalette.accent;
    ctx.font = `800 ${Math.round(cardW * 0.082)}px "JetBrains Mono", monospace`;
    ctx.fillText(config.revealCode || 'LOGTOCARD', 0, cardH * 0.02);

    ctx.fillStyle = basePalette.cardMuted;
    ctx.font = `500 ${Math.round(cardW * 0.028)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText('Redeem at logtocard.com/credits', 0, cardH * 0.22);

    // Metallic foil overlay peeling diagonally
    const peelCut = rx + (cardW + cardH * 0.8) * peel;
    if (peel < 0.995) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(peelCut - cardH * 0.35, ry);
      ctx.lineTo(rx + cardW, ry);
      ctx.lineTo(rx + cardW, ry + cardH);
      ctx.lineTo(peelCut + cardH * 0.12, ry + cardH);
      ctx.closePath();
      ctx.clip();

      const foil = ctx.createLinearGradient(rx, ry, rx + cardW, ry + cardH);
      foil.addColorStop(0, '#E4E4E7');
      foil.addColorStop(0.28, '#A1A1AA');
      foil.addColorStop(0.54, '#F4F4F5');
      foil.addColorStop(0.78, '#71717A');
      foil.addColorStop(1, '#D4D4D8');
      ctx.fillStyle = foil;
      ctx.fillRect(rx, ry, cardW, cardH);

      // Subtle brushed diagonal lines
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 2;
      for (let lx = rx - cardH; lx < rx + cardW + cardH; lx += 16) {
        ctx.beginPath();
        ctx.moveTo(lx, ry);
        ctx.lineTo(lx + cardH * 0.4, ry + cardH);
        ctx.stroke();
      }

      ctx.fillStyle = '#18181B';
      ctx.font = `700 ${Math.round(cardW * 0.042)}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('Scratch to reveal', 0, 0);
      ctx.restore();
    }

    ctx.restore();

    // Outer hairline border
    ctx.strokeStyle = basePalette.cardBorder;
    ctx.lineWidth = 1.75;
    drawRoundedRect(ctx, rx, ry, cardW, cardH, radius);
    ctx.stroke();
    ctx.restore();
  }

  // CTA row
  const ctaY = isLandscape
    ? Math.round(h - padY - unit * 72)
    : Math.round(h - padY - unit * 76);
  drawCtaBar(
    ctx,
    isLandscape ? padX : w / 2,
    ctaY,
    basePalette,
    config.ctaText,
    config.ctaUrl,
    unit,
    !isLandscape,
    ctaIn,
    qrImage
  );
}

const qrCache = new Map<string, HTMLImageElement>();

export async function loadPromoQrImage(rawUrl: string): Promise<HTMLImageElement | null> {
  const clean = (rawUrl || '').trim();
  if (!clean) return null;
  const full = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
  const cached = qrCache.get(full);
  if (cached) return cached;
  try {
    const dataUrl = await QRCode.toDataURL(full, {
      margin: 1,
      width: 240,
      color: { dark: '#09090B', light: '#FFFFFF' },
    });
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('QR image decode failed'));
      el.src = dataUrl;
    });
    qrCache.set(full, img);
    return img;
  } catch {
    return null;
  }
}

async function waitForFonts() {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Continue with available fonts
    }
  }
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function buildSafeSlug(scene: string, suffix: string): string {
  return `logtocard-ad-${scene}-${suffix}`;
}

export async function exportPromoPng(config: PromoConfig, t = 0.88): Promise<void> {
  await waitForFonts();
  const spec = getPromoFormatSpec(config.format);
  const canvas = document.createElement('canvas');
  canvas.width = spec.width;
  canvas.height = spec.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  const qr = config.showQr ? await loadPromoQrImage(config.ctaUrl) : null;
  renderPromoFrame(ctx, config, t, qr);
  const dataUrl = canvas.toDataURL('image/png');
  const bytes = dataUrlToUint8Array(dataUrl);
  triggerDownload(
    new Blob([bytes.slice().buffer], { type: 'image/png' }),
    `${buildSafeSlug(config.scene, config.format.replace(':', 'x'))}.png`
  );
}

export async function exportPromoPackZip(config: PromoConfig, t = 0.88): Promise<void> {
  await waitForFonts();
  const qr = config.showQr ? await loadPromoQrImage(config.ctaUrl) : null;
  const entries = PROMO_FORMATS.map((fmt) => {
    const canvas = document.createElement('canvas');
    canvas.width = fmt.width;
    canvas.height = fmt.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    renderPromoFrame(ctx, { ...config, format: fmt.id }, t, qr);
    const dataUrl = canvas.toDataURL('image/png');
    return {
      filename: `${buildSafeSlug(config.scene, `${fmt.id.replace(':', 'x')}-${fmt.width}x${fmt.height}`)}.png`,
      data: dataUrlToUint8Array(dataUrl),
    };
  });
  const zipBlob = buildZipBlob(entries);
  triggerDownload(zipBlob, `logtocard-ad-pack-${config.scene}.zip`);
}

export function getSupportedVideoMimeType(): { mimeType: string; extension: string } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
  }
  return null;
}

export interface RecordPromoVideoResult {
  blob: Blob;
  url: string;
  extension: string;
  mimeType: string;
  filename: string;
}

export async function recordPromoVideo(
  config: PromoConfig,
  options: {
    fps?: number;
    onProgress?: (pct: number) => void;
    signal?: AbortSignal;
  } = {}
): Promise<RecordPromoVideoResult> {
  const supported = getSupportedVideoMimeType();
  if (!supported) {
    throw new Error('This browser does not support video recording via MediaRecorder.');
  }
  await waitForFonts();
  const fps = options.fps ?? 30;
  const spec = getPromoFormatSpec(config.format);
  const durationMs = config.durationSec * 1000;
  const qr = config.showQr ? await loadPromoQrImage(config.ctaUrl) : null;

  const canvas = document.createElement('canvas');
  canvas.width = spec.width;
  canvas.height = spec.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  if (typeof canvas.captureStream !== 'function') {
    throw new Error('This browser does not support canvas video streaming.');
  }

  renderPromoFrame(ctx, config, 0, qr);
  const videoStream = canvas.captureStream(fps);
  const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

  let audioCtx: AudioContext | null = null;
  let stopAudio: (() => void) | null = null;
  if (config.sound !== 'none' && config.volume > 0.001) {
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtor) {
        audioCtx = new AudioCtor();
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume();
        }
        const dest = audioCtx.createMediaStreamDestination();
        stopAudio = schedulePromoAudio(audioCtx, dest, {
          sound: config.sound,
          scene: config.scene,
          durationSec: config.durationSec,
          volume: config.volume,
        });
        tracks.push(...dest.stream.getAudioTracks());
      }
    } catch {
      // Fallback cleanly to silent video if audio capture is unavailable
    }
  }

  const stream = new MediaStream(tracks);
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(stream, {
    mimeType: supported.mimeType,
    videoBitsPerSecond: 8_000_000,
  });

  return new Promise<RecordPromoVideoResult>((resolve, reject) => {
    let rafId = 0;
    let settled = false;
    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      stopAudio?.();
      if (audioCtx) {
        void audioCtx.close().catch(() => undefined);
        audioCtx = null;
      }
      stream.getTracks().forEach((track) => track.stop());
    };

    const handleAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // Ignore stop errors on abort
      }
      reject(new Error('Video export canceled.'));
    };

    if (options.signal?.aborted) {
      handleAbort();
      return;
    }
    options.signal?.addEventListener('abort', handleAbort, { once: true });

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Failed to encode video frames.'));
    };
    recorder.onstop = () => {
      if (settled) return;
      settled = true;
      cleanup();
      options.signal?.removeEventListener('abort', handleAbort);
      const blob = new Blob(chunks, { type: supported.mimeType });
      const url = URL.createObjectURL(blob);
      const filename = `${buildSafeSlug(config.scene, `${config.format.replace(':', 'x')}-${config.durationSec}s`)}.${supported.extension}`;
      options.onProgress?.(100);
      resolve({
        blob,
        url,
        extension: supported.extension,
        mimeType: supported.mimeType,
        filename,
      });
    };

    recorder.start(100);
    const startTs = performance.now();

    const step = (now: number) => {
      if (settled) return;
      const elapsed = now - startTs;
      const t = Math.min(1, elapsed / durationMs);
      renderPromoFrame(ctx, config, t, qr);
      options.onProgress?.(Math.min(99, Math.round(t * 100)));
      if (elapsed >= durationMs) {
        // Brief hold on final frame so outro stays crisp
        renderPromoFrame(ctx, config, 1, qr);
        window.setTimeout(() => {
          if (!settled && recorder.state !== 'inactive') {
            recorder.stop();
          }
        }, 140);
        return;
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
  });
}

export function downloadRecordedVideo(result: RecordPromoVideoResult): void {
  triggerDownload(result.blob, result.filename);
}
