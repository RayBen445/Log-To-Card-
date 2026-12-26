export type CardThemeId =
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

export type CardCollectionId = 'core' | 'festive' | 'premium';

export type CardFontId =
  | 'sans'
  | 'serif'
  | 'mono'
  | 'book'
  | 'condensed'
  | 'fraunces'
  | 'cormorant'
  | 'bricolage'
  | 'ibm-mono';

export type CardAspectRatio = '1:1' | '16:9' | '4:5' | '9:16' | 'custom';

export type CardVisibility = 'private' | 'public' | 'close_friends' | 'early_access';

export type CardMode = 'quote' | 'greeting' | 'announcement' | 'qotd';

export interface CardModeMeta {
  headline?: string;
  authorHandle?: string;
  authorAvatarUrl?: string;
  occasion?: string;
  recipient?: string;
  sender?: string;
  badge?: string;
  ctaText?: string;
  ctaUrl?: string;
}

export function sanitizeSafeImageUrl(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed.slice(0, 400);
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 400);
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function sanitizeSafeCardHref(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed.slice(0, 300);
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 300);
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export interface CardCustomDimensions {
  width: number;
  height: number;
}

export interface CardMediaConfig {
  backgroundImageUrl?: string;
  logoImageUrl?: string;
  overlayOpacity?: number;
  imageLayers?: CardImageLayer[];
}

export type CardImageFit = 'cover' | 'contain' | 'fill';

export interface CardImageLayer {
  id: string;
  name: string;
  imageUrl: string;
  assetKey: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fit: CardImageFit;
  rotation: number;
  opacity: number;
  effects: {
    blur: number;
    brightness: number;
    contrast: number;
    saturation: number;
    grayscale: number;
    overlayColor?: string;
    overlayOpacity: number;
  };
}

export type CardTextAlign = 'left' | 'center' | 'right';
export type CardVerticalAlign = 'top' | 'center' | 'bottom';
export type CardPaddingScale = 'compact' | 'balanced' | 'airy';
export type CardAccentStyle = 'bar' | 'quotes' | 'frame' | 'none';
export type CardPatternOverlay = 'auto' | 'snow' | 'sparkles' | 'grid' | 'none';

export interface CardLayoutConfig {
  textAlign: CardTextAlign;
  headlineAlign?: CardTextAlign;
  bodyAlign?: CardTextAlign;
  showHeadlineDivider?: boolean;
  verticalAlign: CardVerticalAlign;
  paddingScale: CardPaddingScale;
  fontScale: number;
  accentStyle: CardAccentStyle;
  backdropStrength: number;
  patternOverlay: CardPatternOverlay;
}

export interface CardTextLayer {
  id: string;
  name: string;
  text: string;
  font: CardFontId;
  customFontFamily?: string;
  fontSize: number;
  color: string;
  gradient?: {
    type?: 'linear' | 'radial';
    from: string;
    to: string;
    angle: number;
    opacity?: number;
    stops?: Array<{ color: string; position: number }>;
  };
  textStyles?: CardTextRangeStyle[];
  fontWeight?: number;
  x: number;
  y: number;
  rotation: number;
  opacity: number;
  align: CardTextAlign;
  bold: boolean;
  italic: boolean;
  letterSpacing: number;
  lineHeight: number;
  shadow?: {
    color: string;
    blur: number;
    offsetX: number;
    offsetY: number;
  };
  outline?: {
    color: string;
    width: number;
  };
  visible: boolean;
  locked: boolean;
}

export type CardShapeType =
  | 'circle'
  | 'rectangle'
  | 'rounded-rectangle'
  | 'line'
  | 'star'
  | 'heart'
  | 'sparkle'
  | 'triangle';

export interface CardShapeElement {
  id: string;
  name: string;
  type: CardShapeType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  fillColor: string;
  opacity: number;
  borderColor: string;
  borderWidth: number;
  borderStyle: 'solid' | 'dashed';
  visible: boolean;
  locked: boolean;
}

export interface CardTextRangeStyle {
  start: number;
  end: number;
  color?: string;
  opacity?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  highlightColor?: string;
}

export type CardTextRangeStylePatch = Omit<CardTextRangeStyle, 'start' | 'end'>;

export interface CardTextRun {
  text: string;
  style?: CardTextRangeStylePatch;
}

function isCardHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
}

function compressTextRangeStyles(
  styles: Array<CardTextRangeStylePatch | undefined>
): CardTextRangeStyle[] {
  const result: CardTextRangeStyle[] = [];
  for (let index = 0; index < styles.length; index += 1) {
    const style = styles[index];
    if (!style || !Object.keys(style).length) continue;
    const previous = result[result.length - 1];
    const { color, bold, italic, underline, highlightColor } = style;
    if (
      previous &&
      previous.end === index &&
      previous.color === color &&
      previous.opacity === style.opacity &&
      previous.bold === bold &&
      previous.italic === italic &&
      previous.underline === underline &&
      previous.highlightColor === highlightColor
    ) {
      previous.end = index + 1;
    } else {
      const normalizedStyle: CardTextRangeStylePatch = {};
      if (color !== undefined) normalizedStyle.color = color;
      if (style.opacity !== undefined) normalizedStyle.opacity = style.opacity;
      if (bold !== undefined) normalizedStyle.bold = bold;
      if (italic !== undefined) normalizedStyle.italic = italic;
      if (underline !== undefined) normalizedStyle.underline = underline;
      if (highlightColor !== undefined) normalizedStyle.highlightColor = highlightColor;
      result.push({
        start: index,
        end: index + 1,
        ...normalizedStyle,
      });
    }
  }
  return result;
}

export function normalizeCardTextRangeStyles(
  raw: unknown,
  textLength: number
): CardTextRangeStyle[] {
  if (!Array.isArray(raw) || textLength < 1) return [];
  const characters: Array<CardTextRangeStylePatch | undefined> = Array(textLength);
  for (const item of raw.slice(0, 200)) {
    if (!item || typeof item !== 'object') continue;
    const value = item as Record<string, unknown>;
    if (
      typeof value['start'] !== 'number' ||
      typeof value['end'] !== 'number' ||
      !Number.isFinite(value['start']) ||
      !Number.isFinite(value['end'])
    ) {
      continue;
    }
    const start = Math.max(0, Math.floor(value['start']));
    const end = Math.min(textLength, Math.floor(value['end']));
    if (end <= start) continue;
    const style: CardTextRangeStylePatch = {};
    if (isCardHexColor(value['color'])) style.color = value['color'];
    if (typeof value['opacity'] === 'number' && Number.isFinite(value['opacity'])) {
      style.opacity = Math.min(1, Math.max(0, value['opacity']));
    }
    if (value['bold'] === true || value['bold'] === false) style.bold = value['bold'];
    if (value['italic'] === true || value['italic'] === false) style.italic = value['italic'];
    if (value['underline'] === true || value['underline'] === false) {
      style.underline = value['underline'];
    }
    if (isCardHexColor(value['highlightColor'])) {
      style.highlightColor = value['highlightColor'];
    }
    if (!Object.keys(style).length) continue;
    for (let index = start; index < end; index += 1) {
      characters[index] = { ...characters[index], ...style };
    }
  }
  return compressTextRangeStyles(characters);
}

export function applyCardTextRangeStyle(
  raw: unknown,
  textLength: number,
  start: number,
  end: number,
  patch: CardTextRangeStylePatch
): CardTextRangeStyle[] {
  const styles = normalizeCardTextRangeStyles(raw, textLength);
  const characters: Array<CardTextRangeStylePatch | undefined> = Array(textLength);
  for (const style of styles) {
    for (let index = style.start; index < style.end; index += 1) {
      characters[index] = {
        color: style.color,
        opacity: style.opacity,
        bold: style.bold,
        italic: style.italic,
        underline: style.underline,
        highlightColor: style.highlightColor,
      };
    }
  }
  const safeStart = Math.max(0, Math.min(textLength, Math.floor(start)));
  const safeEnd = Math.max(safeStart, Math.min(textLength, Math.floor(end)));
  for (let index = safeStart; index < safeEnd; index += 1) {
    const next = { ...characters[index] };
    for (const key of Object.keys(patch) as Array<keyof CardTextRangeStylePatch>) {
      const value = patch[key];
      if (value === undefined) delete next[key];
      else Object.assign(next, { [key]: value });
    }
    characters[index] = next;
  }
  return compressTextRangeStyles(characters);
}

export function remapCardTextRangeStyles(
  raw: unknown,
  oldText: string,
  newText: string
): CardTextRangeStyle[] {
  const previous = normalizeCardTextRangeStyles(raw, oldText.length);
  if (!previous.length || !newText.length) return [];
  const previousCharacters: Array<CardTextRangeStylePatch | undefined> = Array(oldText.length);
  for (const style of previous) {
    for (let index = style.start; index < style.end; index += 1) {
      previousCharacters[index] = {
        color: style.color,
        opacity: style.opacity,
        bold: style.bold,
        italic: style.italic,
        underline: style.underline,
        highlightColor: style.highlightColor,
      };
    }
  }
  let prefix = 0;
  while (
    prefix < oldText.length &&
    prefix < newText.length &&
    oldText[prefix] === newText[prefix]
  ) {
    prefix += 1;
  }
  let suffix = 0;
  while (
    suffix < oldText.length - prefix &&
    suffix < newText.length - prefix &&
    oldText[oldText.length - suffix - 1] === newText[newText.length - suffix - 1]
  ) {
    suffix += 1;
  }
  const oldSuffixStart = oldText.length - suffix;
  const newSuffixStart = newText.length - suffix;
  if (prefix === 0 && suffix === 0) return [];
  const fallbackIndex =
    oldSuffixStart > prefix ? prefix : Math.max(0, prefix - 1);
  const nextCharacters = Array.from({ length: newText.length }, (_, index) => {
    const oldIndex =
      index < prefix
        ? index
        : index >= newSuffixStart
          ? oldSuffixStart + index - newSuffixStart
          : fallbackIndex;
    const style = previousCharacters[oldIndex];
    return style ? { ...style } : undefined;
  });
  return compressTextRangeStyles(nextCharacters);
}

export function getCardTextRuns(
  text: string,
  raw: unknown
): CardTextRun[] {
  if (!text) return [];
  const styles = normalizeCardTextRangeStyles(raw, text.length);
  const runs: CardTextRun[] = [];
  let cursor = 0;
  for (const style of styles) {
    if (style.start > cursor) {
      runs.push({ text: text.slice(cursor, style.start) });
    }
    const { start, end, ...runStyle } = style;
    runs.push({ text: text.slice(start, end), style: runStyle });
    cursor = end;
  }
  if (cursor < text.length) runs.push({ text: text.slice(cursor) });
  return runs;
}

export function normalizeCardTextLayers(raw: unknown): CardTextLayer[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 20).flatMap((item, index) => {
    if (!item || typeof item !== 'object') return [];
    const value = item as Record<string, unknown>;
    const text = typeof value['text'] === 'string' ? value['text'].slice(0, 1000) : '';
    if (!text) return [];
    const color = typeof value['color'] === 'string' && /^#[\da-f]{6}$/i.test(value['color'])
      ? value['color']
      : '#FFFFFF';
    const font = CARD_FONTS.some((item) => item.id === value['font'])
      ? (value['font'] as CardFontId)
      : 'sans';
    const align =
      value['align'] === 'left' || value['align'] === 'right' ? value['align'] : 'center';
    const gradientValue =
      value['gradient'] && typeof value['gradient'] === 'object'
        ? (value['gradient'] as Record<string, unknown>)
        : undefined;
    const gradientFrom =
      typeof gradientValue?.['from'] === 'string' && /^#[\da-f]{6}$/i.test(gradientValue['from'])
        ? gradientValue['from']
        : undefined;
    const gradientTo =
      typeof gradientValue?.['to'] === 'string' && /^#[\da-f]{6}$/i.test(gradientValue['to'])
        ? gradientValue['to']
        : undefined;
    const gradientStops = Array.isArray(gradientValue?.['stops'])
      ? gradientValue['stops'].slice(0, 8).flatMap((stop) => {
          if (!stop || typeof stop !== 'object') return [];
          const value = stop as Record<string, unknown>;
          if (!isCardHexColor(value['color']) || typeof value['position'] !== 'number') {
            return [];
          }
          return [{
            color: value['color'],
            position: Math.min(100, Math.max(0, value['position'])),
          }];
        })
      : undefined;
    const shadowValue =
      value['shadow'] && typeof value['shadow'] === 'object'
        ? (value['shadow'] as Record<string, unknown>)
        : undefined;
    const shadowColor =
      typeof shadowValue?.['color'] === 'string' && /^#[\da-f]{6}$/i.test(shadowValue['color'])
        ? shadowValue['color']
        : undefined;
    const outlineValue =
      value['outline'] && typeof value['outline'] === 'object'
        ? (value['outline'] as Record<string, unknown>)
        : undefined;
    const outlineColor =
      typeof outlineValue?.['color'] === 'string' && /^#[\da-f]{6}$/i.test(outlineValue['color'])
        ? outlineValue['color']
        : undefined;
    const number = (input: unknown, fallback: number, min: number, max: number) =>
      typeof input === 'number' && Number.isFinite(input)
        ? Math.min(max, Math.max(min, input))
        : fallback;
    const id =
      typeof value['id'] === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(value['id'])
        ? value['id']
        : `text-layer-${index + 1}`;

    return [{
      id,
      name: typeof value['name'] === 'string' ? value['name'].trim().slice(0, 48) || `Text ${index + 1}` : `Text ${index + 1}`,
      text,
      font,
      customFontFamily:
        typeof value['customFontFamily'] === 'string'
          ? value['customFontFamily'].trim().slice(0, 80)
          : undefined,
      fontSize: number(value['fontSize'], 5, 1, 24),
      fontWeight:
        typeof value['fontWeight'] === 'number'
          ? number(value['fontWeight'], 400, 100, 900)
          : undefined,
      color,
      gradient:
        gradientFrom && gradientTo
          ? {
              type: gradientValue?.['type'] === 'radial' ? 'radial' : 'linear',
              from: gradientFrom,
              to: gradientTo,
              angle: number(gradientValue?.['angle'], 0, 0, 360),
              opacity: number(gradientValue?.['opacity'], 1, 0, 1),
              stops:
                gradientStops && gradientStops.length >= 2
                  ? gradientStops.sort((a, b) => a.position - b.position)
                  : undefined,
            }
          : undefined,
      textStyles: normalizeCardTextRangeStyles(value['textStyles'], text.length),
      x: number(value['x'], 50, 0, 100),
      y: number(value['y'], 50, 0, 100),
      rotation: number(value['rotation'], 0, -180, 180),
      opacity: number(value['opacity'], 1, 0, 1),
      align,
      bold: value['bold'] === true,
      italic: value['italic'] === true,
      letterSpacing: number(value['letterSpacing'], 0, -4, 20),
      lineHeight: number(value['lineHeight'], 1.2, 0.8, 2.5),
      shadow:
        shadowColor
          ? {
              color: shadowColor,
              blur: number(shadowValue?.['blur'], 0, 0, 40),
              offsetX: number(shadowValue?.['offsetX'], 0, -40, 40),
              offsetY: number(shadowValue?.['offsetY'], 0, -40, 40),
            }
          : undefined,
      outline:
        outlineColor
          ? { color: outlineColor, width: number(outlineValue?.['width'], 0, 0, 8) }
          : undefined,
      visible: value['visible'] !== false,
      locked: value['locked'] === true,
    }];
  });
}

export function normalizeCardShapes(raw: unknown): CardShapeElement[] {
  if (!Array.isArray(raw)) return [];
  const validTypes: CardShapeType[] = [
    'circle',
    'rectangle',
    'rounded-rectangle',
    'line',
    'star',
    'heart',
    'sparkle',
    'triangle',
  ];
  const number = (input: unknown, fallback: number, min: number, max: number) =>
    typeof input === 'number' && Number.isFinite(input)
      ? Math.min(max, Math.max(min, input))
      : fallback;
  const color = (input: unknown, fallback: string) =>
    typeof input === 'string' && /^#[\da-f]{6}$/i.test(input) ? input : fallback;
  return raw.slice(0, 30).flatMap((item, index) => {
    if (!item || typeof item !== 'object') return [];
    const value = item as Record<string, unknown>;
    const type = validTypes.includes(value['type'] as CardShapeType)
      ? (value['type'] as CardShapeType)
      : 'rectangle';
    const id =
      typeof value['id'] === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(value['id'])
        ? value['id']
        : `shape-${index + 1}`;
    return [{
      id,
      name:
        typeof value['name'] === 'string'
          ? value['name'].trim().slice(0, 48) || `Shape ${index + 1}`
          : `Shape ${index + 1}`,
      type,
      x: number(value['x'], 50, 0, 100),
      y: number(value['y'], 50, 0, 100),
      width: number(value['width'], type === 'line' ? 28 : 20, 1, 100),
      height: number(value['height'], type === 'line' ? 0.6 : 20, 0.6, 100),
      rotation: number(value['rotation'], 0, -180, 180),
      fillColor: color(value['fillColor'], '#60A5FA'),
      opacity: number(value['opacity'], 1, 0, 1),
      borderColor: color(value['borderColor'], '#FFFFFF'),
      borderWidth: number(value['borderWidth'], 0, 0, 20),
      borderStyle: value['borderStyle'] === 'dashed' ? 'dashed' : 'solid',
      visible: value['visible'] !== false,
      locked: value['locked'] === true,
    }];
  });
}

export const DEFAULT_CARD_LAYOUT: CardLayoutConfig = {
  textAlign: 'left',
  verticalAlign: 'center',
  paddingScale: 'balanced',
  fontScale: 1,
  accentStyle: 'bar',
  backdropStrength: 50,
  patternOverlay: 'auto',
};

export interface BrandKitConfig {
  brandName: string;
  watermarkText: string;
  accentColor: string;
  defaultTheme: CardThemeId;
  defaultFont: CardFontId;
  logoUrl?: string;
}

export interface BrandKitPreset {
  id: string;
  name: string;
  kit: BrandKitConfig;
  createdAtMs: number;
}

export const DEFAULT_BRAND_KIT: BrandKitConfig = {
  brandName: '',
  watermarkText: '',
  accentColor: '#D4AF37',
  defaultTheme: 'midnight-dark',
  defaultFont: 'sans',
  logoUrl: '',
};

export interface CardThemeConfig {
  id: CardThemeId;
  name: string;
  shortName: string;
  collection: CardCollectionId;
  isPro?: boolean;
  description: string;
  swatchClass: string;
  previewBgClass: string;
  previewBorderClass: string;
  quoteTextClass: string;
  metaTextClass: string;
  dividerClass: string;
  accentBarColor: string;
  isLight: boolean;
}

export type CardBadgePreference = 'official' | 'verified' | 'pro' | 'none';

export interface CardOwnerBadge {
  username?: string;
  isVerified?: boolean;
  isPro?: boolean;
  isOfficial?: boolean;
  officialBadge?: 'gold' | 'silver';
  /** Owner's chosen seal; 'none' hides the seal. Unset = automatic. */
  preferredBadge?: CardBadgePreference;
}

/** Creator credit renders as a plain name, so drop any @ users type in attribution fields. */
export function stripAttributionAt(value: string): string {
  return value.replace(/@/g, '').replace(/[ \t]{2,}/g, ' ').trim();
}

export interface CardState {
  quote: string;
  author: string;
  theme: CardThemeId;
  font: CardFontId;
  customFontFamily?: string;
  aspectRatio: CardAspectRatio;
  customDimensions?: CardCustomDimensions;
  mode?: CardMode;
  modeMeta?: CardModeMeta;
  imageMedia?: CardMediaConfig;
  showWatermark: boolean;
  customWatermark?: string;
  /** Owner seal metadata supplied for rendered cards; never part of saved card content. */
  ownerUsername?: string;
  ownerIsVerified?: boolean;
  ownerIsPro?: boolean;
  ownerIsOfficial?: boolean;
  ownerOfficialBadge?: 'gold' | 'silver';
  ownerPreferredBadge?: CardBadgePreference;
  textLayers?: CardTextLayer[];
  shapes?: CardShapeElement[];
  visibility?: CardVisibility;
  layout?: Partial<CardLayoutConfig>;
  folderId?: string;
  teamId?: string;
  remixedFrom?: string;
}

export function normalizeCardImageLayers(raw: unknown): CardImageLayer[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 12).flatMap((item, index) => {
    if (!item || typeof item !== 'object') return [];
    const value = item as Record<string, unknown>;
    const effectsRaw =
      value['effects'] && typeof value['effects'] === 'object'
        ? (value['effects'] as Record<string, unknown>)
        : {};
    const num = (key: string, fallback: number, min: number, max: number) => {
      const current = value[key];
      return typeof current === 'number' && Number.isFinite(current)
        ? Math.min(max, Math.max(min, current))
        : fallback;
    };
    const effectNum = (key: string, fallback: number, min: number, max: number) => {
      const current = effectsRaw[key];
      return typeof current === 'number' && Number.isFinite(current)
        ? Math.min(max, Math.max(min, current))
        : fallback;
    };
    const imageUrl = typeof value['imageUrl'] === 'string' ? value['imageUrl'].slice(0, 512) : '';
    const assetKey = typeof value['assetKey'] === 'string' ? value['assetKey'].slice(0, 240) : '';
    if (!imageUrl || !assetKey) return [];
    const overlayColor =
      typeof effectsRaw['overlayColor'] === 'string' &&
      /^#[\da-f]{6}$/i.test(effectsRaw['overlayColor'])
        ? effectsRaw['overlayColor']
        : undefined;
    return [{
      id: typeof value['id'] === 'string' ? value['id'].slice(0, 64) : `image-${index}`,
      name: typeof value['name'] === 'string' ? value['name'].trim().slice(0, 48) : `Image ${index + 1}`,
      imageUrl,
      assetKey,
      x: num('x', 50, 0, 100),
      y: num('y', 50, 0, 100),
      width: num('width', 30, 1, 200),
      height: num('height', 30, 1, 200),
      fit: value['fit'] === 'contain' || value['fit'] === 'fill' ? value['fit'] : 'cover',
      rotation: num('rotation', 0, -360, 360),
      opacity: num('opacity', 1, 0, 1),
      effects: {
        blur: effectNum('blur', 0, 0, 24),
        brightness: effectNum('brightness', 100, 0, 200),
        contrast: effectNum('contrast', 100, 0, 200),
        saturation: effectNum('saturation', 100, 0, 200),
        grayscale: effectNum('grayscale', 0, 0, 100),
        overlayColor,
        overlayOpacity: effectNum('overlayOpacity', 0, 0, 1),
      },
    }];
  });
}

export interface CardVersionSnapshot {
  versionId: string;
  savedAtMs: number;
  quote: string;
  author: string;
  theme: CardThemeId;
  font: CardFontId;
  customFontFamily?: string;
  aspectRatio: CardAspectRatio;
  customDimensions?: CardCustomDimensions;
  mode?: CardMode;
  modeMeta?: CardModeMeta;
  imageMedia?: CardMediaConfig;
  layout?: Partial<CardLayoutConfig>;
  textLayers?: CardTextLayer[];
  shapes?: CardShapeElement[];
}

export interface FolderRecord {
  id: string;
  ownerId: string;
  teamId?: string;
  name: string;
  createdAtMs: number;
}

export type TeamMemberRole = 'owner' | 'editor' | 'viewer';

export interface TeamMember {
  userId: string;
  username: string;
  fullName: string;
  role: TeamMemberRole;
}

export interface TeamJoinRequest {
  id: string;
  userId: string;
  username: string;
  fullName: string;
  profilePhotoUrl?: string;
  message?: string;
  status: 'pending' | 'approved' | 'declined';
  createdAtMs: number;
  decidedAtMs?: number;
}

export type OfficialTeamFunction =
  | 'platform'
  | 'changelogs'
  | 'background_designer'
  | 'brand';

export interface CreatorAffiliation {
  teamId: string;
  teamName: string;
  teamSlug: string;
  badgeVariant: 'official' | 'officialSilver' | 'business';
  officialFunction?: OfficialTeamFunction;
  avatarUrl?: string;
}

export interface TeamWorkspace {
  id: string;
  name: string;
  slug?: string;
  bio?: string;
  avatarUrl?: string;
  coverPhotoUrl?: string;
  coverPhotoPosition?: 'top' | 'center' | 'bottom';
  socialLinks?: {
    website?: string;
    x?: string;
    linkedin?: string;
  };
  isPublic?: boolean;
  showMembersPublicly?: boolean;
  allowJoinRequests?: boolean;
  pendingJoinRequestsCount?: number;
  isOfficial?: boolean;
  officialBadge?: 'gold' | 'silver';
  officialFunction?: OfficialTeamFunction;
  ownedByLogtocard?: boolean;
  ownerUsername?: string;
  canManage?: boolean;
  isVerified?: boolean;
  verifiedAtMs?: number;
  verifiedSinceLabel?: string;
  foundedLabel?: string;
  ownerPlan?: 'free' | 'pro' | 'business';
  baseMemberLimit?: number;
  extraSeats?: number;
  officialSeatLimit?: number;
  memberLimit?: number;
  canExpandSeats?: boolean;
  extraSeatPriceNgn?: number;
  extraSeatPriceUsd?: number;
  cardCount?: number;
  folderCount?: number;
  publicCardCount?: number;
  ownerId: string;
  members: TeamMember[];
  brandKit: BrandKitConfig;
  brandKitPresets?: BrandKitPreset[];
  createdAtMs: number;
}

export interface BackgroundLibraryItem {
  id: string;
  title: string;
  altText: string;
  category: string;
  imageUrl: string;
  published: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface CommunityTemplate {
  id: string;
  authorId: string;
  authorUsername: string;
  name: string;
  category: string;
  description: string;
  cardState: {
    quote: string;
    author: string;
    theme: CardThemeId;
    font: CardFontId;
    aspectRatio: CardAspectRatio;
    customDimensions?: CardCustomDimensions;
    mode?: CardMode;
    modeMeta?: CardModeMeta;
    imageMedia?: CardMediaConfig;
    layout?: Partial<CardLayoutConfig>;
    textLayers?: CardTextLayer[];
    shapes?: CardShapeElement[];
  };
  installCount: number;
  createdAtMs: number;
}

export type FeedbackCategory = 'Feature' | 'Theme' | 'Improvement' | 'Bug';
export type FeedbackStatus = 'open' | 'planned' | 'shipped';

export interface FeedbackComment {
  id: string;
  authorId: string;
  authorUsername: string;
  text: string;
  createdAtMs: number;
}

export interface FeedbackItem {
  id: string;
  authorId: string;
  authorUsername: string;
  title: string;
  category: FeedbackCategory;
  description: string;
  status: FeedbackStatus;
  votes: string[];
  comments: FeedbackComment[];
  createdAtMs: number;
}

export interface OwnerMessage {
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

export function getCardPixelDimensions(
  aspectRatio: CardAspectRatio,
  custom?: CardCustomDimensions
): { width: number; height: number } {
  if (aspectRatio === '16:9') return { width: 1600, height: 900 };
  if (aspectRatio === '4:5') return { width: 1200, height: 1500 };
  if (aspectRatio === '9:16') return { width: 1080, height: 1920 };
  if (aspectRatio === 'custom' && custom) {
    const w = Math.min(2400, Math.max(600, Math.round(Number(custom.width) || 1200)));
    const h = Math.min(2400, Math.max(600, Math.round(Number(custom.height) || 1200)));
    return { width: w, height: h };
  }
  return { width: 1200, height: 1200 };
}

export type CardExportResolutionPreset = 'standard' | '4k';

export const CARD_4K_LONG_EDGE_PX = 3840;
export const CARD_MAX_CANVAS_SIDE_PX = 8192;
export const CARD_MAX_CANVAS_AREA_PX = 40_000_000;

export function getCardExportDimensions(
  aspectRatio: CardAspectRatio,
  custom?: CardCustomDimensions,
  options?: {
    scale?: 1 | 2 | 3 | 4;
    resolutionPreset?: CardExportResolutionPreset;
  }
): {
  baseWidth: number;
  baseHeight: number;
  width: number;
  height: number;
  scaleFactor: number;
  is4k: boolean;
} {
  const base = getCardPixelDimensions(aspectRatio, custom);
  if (options?.resolutionPreset === '4k') {
    const longEdge = Math.max(base.width, base.height);
    let scaleFactor = CARD_4K_LONG_EDGE_PX / longEdge;
    const width = Math.round(base.width * scaleFactor);
    const height = Math.round(base.height * scaleFactor);
    const area = width * height;
    if (width > CARD_MAX_CANVAS_SIDE_PX || height > CARD_MAX_CANVAS_SIDE_PX) {
      scaleFactor *= CARD_MAX_CANVAS_SIDE_PX / Math.max(width, height);
    } else if (area > CARD_MAX_CANVAS_AREA_PX) {
      scaleFactor *= Math.sqrt(CARD_MAX_CANVAS_AREA_PX / area);
    }
    return {
      baseWidth: base.width,
      baseHeight: base.height,
      width: Math.max(320, Math.round(base.width * scaleFactor)),
      height: Math.max(320, Math.round(base.height * scaleFactor)),
      scaleFactor,
      is4k: true,
    };
  }
  const scale =
    options?.scale === 4 ? 4 : options?.scale === 3 ? 3 : options?.scale === 2 ? 2 : 1;
  return {
    baseWidth: base.width,
    baseHeight: base.height,
    width: base.width * scale,
    height: base.height * scale,
    scaleFactor: scale,
    is4k: false,
  };
}

export function resolveCardLayout(layout?: Partial<CardLayoutConfig>): CardLayoutConfig {
  return {
    textAlign:
      layout?.textAlign === 'center' || layout?.textAlign === 'right'
        ? layout.textAlign
        : 'left',
    ...(layout?.headlineAlign === 'left' ||
    layout?.headlineAlign === 'center' ||
    layout?.headlineAlign === 'right'
      ? { headlineAlign: layout.headlineAlign }
      : {}),
    ...(layout?.bodyAlign === 'left' ||
    layout?.bodyAlign === 'center' ||
    layout?.bodyAlign === 'right'
      ? { bodyAlign: layout.bodyAlign }
      : {}),
    ...(layout?.showHeadlineDivider === true ? { showHeadlineDivider: true } : {}),
    verticalAlign:
      layout?.verticalAlign === 'top' || layout?.verticalAlign === 'bottom'
        ? layout.verticalAlign
        : 'center',
    paddingScale:
      layout?.paddingScale === 'compact' || layout?.paddingScale === 'airy'
        ? layout.paddingScale
        : 'balanced',
    fontScale:
      typeof layout?.fontScale === 'number' && Number.isFinite(layout.fontScale)
        ? Math.min(1.25, Math.max(0.85, layout.fontScale))
        : 1,
    accentStyle:
      layout?.accentStyle === 'quotes' ||
      layout?.accentStyle === 'frame' ||
      layout?.accentStyle === 'none'
        ? layout.accentStyle
        : 'bar',
    backdropStrength:
      typeof layout?.backdropStrength === 'number' &&
      Number.isFinite(layout.backdropStrength)
        ? Math.min(100, Math.max(0, layout.backdropStrength))
        : 50,
    patternOverlay:
      layout?.patternOverlay === 'snow' ||
      layout?.patternOverlay === 'sparkles' ||
      layout?.patternOverlay === 'grid' ||
      layout?.patternOverlay === 'none'
        ? layout.patternOverlay
        : 'auto',
  };
}

export interface DailyQuoteEntry {
  quote: string;
  author: string;
  theme: CardThemeId;
  font: CardFontId;
}

export const QUOTE_OF_THE_DAY_POOL: DailyQuoteEntry[] = [
  {
    quote: 'Small daily ships compound into products nobody thought a tiny team could build.',
    author: 'Daily Dispatch · LogToCard',
    theme: 'midnight-dark',
    font: 'sans',
  },
  {
    quote: 'Clarity is what remains when every unnecessary word and pixel has been edited out.',
    author: 'Craft Note · Kontyra',
    theme: 'warm-paper',
    font: 'serif',
  },
  {
    quote: 'Build the tool you wish existed five years ago, then polish every edge until it disappears.',
    author: 'Founder Memo',
    theme: 'ocean-dusk',
    font: 'book',
  },
  {
    quote: 'Write for the builder reading your changelog six months from today.',
    author: 'Engineering Log',
    theme: 'blueprint',
    font: 'mono',
  },
  {
    quote: 'Gratitude turns what we finished this season into momentum for what comes next.',
    author: 'Seasonal Reflection',
    theme: 'festive-pine',
    font: 'serif',
  },
  {
    quote: 'Momentum is quiet: one shipped commit, one shared note, one honest improvement at a time.',
    author: 'Builder Habits',
    theme: 'bold-monochrome',
    font: 'condensed',
  },
  {
    quote: 'Good software respects attention. Great software gives time back.',
    author: 'Studio Principle',
    theme: 'glass-gradient',
    font: 'sans',
  },
  {
    quote: 'Celebrate milestones aloud—every finished sprint deserves a frame worth keeping.',
    author: 'Year-End Notes',
    theme: 'festive-champagne',
    font: 'book',
  },
  {
    quote: 'Constraints sharpen style. Give a raw thought a disciplined frame and it becomes memorable.',
    author: 'Visual Notes',
    theme: 'rose-clay',
    font: 'serif',
  },
  {
    quote: 'Keep the core generous, the craft unmistakable, and the workflow effortless.',
    author: 'Product Ethos',
    theme: 'festive-snowfall',
    font: 'mono',
  },
];

export function getQuoteOfTheDay(offset = 0): DailyQuoteEntry {
  const now = new Date();
  const daySeed =
    now.getUTCFullYear() * 372 + (now.getUTCMonth() + 1) * 31 + now.getUTCDate() + offset;
  const idx = Math.abs(daySeed) % QUOTE_OF_THE_DAY_POOL.length;
  return QUOTE_OF_THE_DAY_POOL[idx];
}

export const CARD_THEMES: Record<CardThemeId, CardThemeConfig> = {
  'midnight-dark': {
    id: 'midnight-dark',
    name: 'Midnight Dark',
    shortName: 'Midnight',
    collection: 'core',
    description: 'Deep obsidian surface with crisp white typography and subtle hairline framing.',
    swatchClass: 'bg-[#09090B] ring-1 ring-zinc-400/50',
    previewBgClass: 'bg-[#09090B]',
    previewBorderClass: 'border-[#27272A]',
    quoteTextClass: 'text-[#FAFAFA]',
    metaTextClass: 'text-zinc-400',
    dividerClass: 'border-white/12',
    accentBarColor: '#FAFAFA',
    isLight: false,
  },
  'warm-paper': {
    id: 'warm-paper',
    name: 'Warm Editorial Paper',
    shortName: 'Paper',
    collection: 'core',
    description: 'Tactile archival stock with deep charcoal ink for essays and book highlights.',
    swatchClass: 'bg-[#F5F1E8] ring-1 ring-black/20',
    previewBgClass: 'bg-[#F5F1E8]',
    previewBorderClass: 'border-[#DDD4C2]',
    quoteTextClass: 'text-[#181613]',
    metaTextClass: 'text-[#6A6358]',
    dividerClass: 'border-[#181613]/15',
    accentBarColor: '#3F3A34',
    isLight: true,
  },
  'glass-gradient': {
    id: 'glass-gradient',
    name: 'Sleek Glass Gradient',
    shortName: 'Glass',
    collection: 'core',
    description: 'Layered monochrome graphite wash with frosted specular glass framing.',
    swatchClass: 'bg-gradient-to-br from-[#3F3F46] via-[#18181B] to-[#09090B] ring-1 ring-white/30',
    previewBgClass: 'bg-gradient-to-br from-[#27272A] via-[#121215] to-[#09090B]',
    previewBorderClass: 'border-white/20',
    quoteTextClass: 'text-white',
    metaTextClass: 'text-zinc-300',
    dividerClass: 'border-white/15',
    accentBarColor: '#E4E4E7',
    isLight: false,
  },
  'bold-monochrome': {
    id: 'bold-monochrome',
    name: 'Bold Monochrome',
    shortName: 'Mono',
    collection: 'core',
    description: 'Stark high-contrast Swiss print layout built for sharp technical statements.',
    swatchClass: 'bg-white ring-1 ring-zinc-900/40',
    previewBgClass: 'bg-white',
    previewBorderClass: 'border-zinc-950',
    quoteTextClass: 'text-zinc-950',
    metaTextClass: 'text-zinc-600',
    dividerClass: 'border-zinc-950/20',
    accentBarColor: '#09090B',
    isLight: true,
  },
  'ocean-dusk': {
    id: 'ocean-dusk',
    name: 'Ocean Dusk',
    shortName: 'Ocean',
    collection: 'core',
    description: 'Deep teal and blue gradient with a cool, cinematic contrast.',
    swatchClass: 'bg-gradient-to-br from-[#164E63] to-[#082F49] ring-1 ring-cyan-200/30',
    previewBgClass: 'bg-gradient-to-br from-[#164E63] via-[#0F3B4B] to-[#082F49]',
    previewBorderClass: 'border-cyan-100/25',
    quoteTextClass: 'text-white',
    metaTextClass: 'text-cyan-100/75',
    dividerClass: 'border-cyan-100/20',
    accentBarColor: '#67E8F9',
    isLight: false,
  },
  'citrus-pop': {
    id: 'citrus-pop',
    name: 'Citrus Pop',
    shortName: 'Citrus',
    collection: 'core',
    description: 'A bright sunlit yellow-green wash with crisp ink contrast.',
    swatchClass: 'bg-gradient-to-br from-[#FDE68A] to-[#A3C76A] ring-1 ring-lime-900/20',
    previewBgClass: 'bg-gradient-to-br from-[#FDE68A] via-[#E8D987] to-[#A3C76A]',
    previewBorderClass: 'border-lime-950/20',
    quoteTextClass: 'text-[#1E2712]',
    metaTextClass: 'text-[#465337]',
    dividerClass: 'border-[#26351C]/20',
    accentBarColor: '#506B2A',
    isLight: true,
  },
  blueprint: {
    id: 'blueprint',
    name: 'Blue Print',
    shortName: 'Blueprint',
    collection: 'core',
    description: 'Technical midnight blue with bright drafting-line accents.',
    swatchClass: 'bg-[#183B68] ring-1 ring-sky-200/35',
    previewBgClass: 'bg-[#183B68]',
    previewBorderClass: 'border-sky-100/30',
    quoteTextClass: 'text-white',
    metaTextClass: 'text-sky-100/75',
    dividerClass: 'border-sky-100/25',
    accentBarColor: '#7DD3FC',
    isLight: false,
  },
  'rose-clay': {
    id: 'rose-clay',
    name: 'Rose Clay',
    shortName: 'Rose',
    collection: 'core',
    description: 'Soft clay and blush gradient for warm editorial notes.',
    swatchClass: 'bg-gradient-to-br from-[#F6D8CE] to-[#D99A89] ring-1 ring-rose-950/20',
    previewBgClass: 'bg-gradient-to-br from-[#F6D8CE] via-[#EAC2B0] to-[#D99A89]',
    previewBorderClass: 'border-rose-950/20',
    quoteTextClass: 'text-[#34201E]',
    metaTextClass: 'text-[#65443D]',
    dividerClass: 'border-[#51332D]/20',
    accentBarColor: '#8D5145',
    isLight: true,
  },
  'festive-snowfall': {
    id: 'festive-snowfall',
    name: 'Snowfall Midnight',
    shortName: 'Snowfall',
    collection: 'festive',
    description: 'Winter night indigo with subtle snowfall flecks and crisp silver starlight.',
    swatchClass: 'bg-gradient-to-br from-[#1E293B] via-[#0F172A] to-[#020617] ring-1 ring-sky-200/40',
    previewBgClass: 'bg-gradient-to-br from-[#1E293B] via-[#0F172A] to-[#020617]',
    previewBorderClass: 'border-sky-200/25',
    quoteTextClass: 'text-[#F8FAFC]',
    metaTextClass: 'text-sky-200/80',
    dividerClass: 'border-sky-200/20',
    accentBarColor: '#BAE6FD',
    isLight: false,
  },
  'festive-pine': {
    id: 'festive-pine',
    name: 'Winter Pine & Brass',
    shortName: 'Pine',
    collection: 'festive',
    description: 'Deep evergreen forest surface accented with warm holiday brass framing.',
    swatchClass: 'bg-gradient-to-br from-[#143326] via-[#0D231A] to-[#07140F] ring-1 ring-amber-300/40',
    previewBgClass: 'bg-gradient-to-br from-[#143326] via-[#0D231A] to-[#07140F]',
    previewBorderClass: 'border-amber-200/25',
    quoteTextClass: 'text-[#FAF6EE]',
    metaTextClass: 'text-amber-100/75',
    dividerClass: 'border-amber-200/20',
    accentBarColor: '#E5C17B',
    isLight: false,
  },
  'festive-crimson': {
    id: 'festive-crimson',
    name: 'Crimson Velvet',
    shortName: 'Velvet',
    collection: 'festive',
    description: 'Rich spiced berry and garnet velvet backdrop with warm ivory typography.',
    swatchClass: 'bg-gradient-to-br from-[#6B1829] via-[#480F1B] to-[#26070D] ring-1 ring-rose-200/35',
    previewBgClass: 'bg-gradient-to-br from-[#6B1829] via-[#480F1B] to-[#26070D]',
    previewBorderClass: 'border-amber-100/25',
    quoteTextClass: 'text-[#FFF8F2]',
    metaTextClass: 'text-rose-100/75',
    dividerClass: 'border-amber-100/20',
    accentBarColor: '#F3D5A5',
    isLight: false,
  },
  'festive-champagne': {
    id: 'festive-champagne',
    name: 'Frosted Champagne',
    shortName: 'Champagne',
    collection: 'festive',
    description: 'Warm winter ivory and champagne gold dust for year-end reflections.',
    swatchClass: 'bg-gradient-to-br from-[#FFFDF7] via-[#F7EDD9] to-[#E6D1AE] ring-1 ring-amber-900/20',
    previewBgClass: 'bg-gradient-to-br from-[#FFFDF7] via-[#F7EDD9] to-[#E6D1AE]',
    previewBorderClass: 'border-[#C9A86A]/45',
    quoteTextClass: 'text-[#2B2113]',
    metaTextClass: 'text-[#6E5636]',
    dividerClass: 'border-[#8C6D3F]/20',
    accentBarColor: '#9E7432',
    isLight: true,
  },
  'pro-obsidian-brass': {
    id: 'pro-obsidian-brass',
    name: 'Obsidian Brass',
    shortName: 'Brass',
    collection: 'premium',
    isPro: true,
    description: 'Signature executive dark carbon surface with brushed metallic gold accents.',
    swatchClass: 'bg-gradient-to-br from-[#1C1917] via-[#0C0A09] to-[#000000] ring-1 ring-amber-400/50',
    previewBgClass: 'bg-gradient-to-br from-[#1C1917] via-[#0C0A09] to-[#000000]',
    previewBorderClass: 'border-amber-400/30',
    quoteTextClass: 'text-[#FAF5EA]',
    metaTextClass: 'text-amber-200/75',
    dividerClass: 'border-amber-300/20',
    accentBarColor: '#D4AF37',
    isLight: false,
  },
  'pro-nordic-frost': {
    id: 'pro-nordic-frost',
    name: 'Nordic Frost',
    shortName: 'Nordic',
    collection: 'premium',
    isPro: true,
    description: 'Glacial architectural mist with razor-sharp slate ink and crisp framing.',
    swatchClass: 'bg-gradient-to-br from-[#F8FAFC] via-[#E2E8F0] to-[#CBD5E1] ring-1 ring-slate-900/20',
    previewBgClass: 'bg-gradient-to-br from-[#F8FAFC] via-[#E2E8F0] to-[#CBD5E1]',
    previewBorderClass: 'border-slate-900/20',
    quoteTextClass: 'text-[#0F172A]',
    metaTextClass: 'text-[#475569]',
    dividerClass: 'border-slate-900/15',
    accentBarColor: '#0F172A',
    isLight: true,
  },
  'pro-emerald-atelier': {
    id: 'pro-emerald-atelier',
    name: 'Emerald Atelier',
    shortName: 'Atelier',
    collection: 'premium',
    isPro: true,
    description: 'Studio malachite stone depth crafted for essays, design notes, and launches.',
    swatchClass: 'bg-gradient-to-br from-[#064E3B] via-[#022C22] to-[#011812] ring-1 ring-emerald-300/40',
    previewBgClass: 'bg-gradient-to-br from-[#064E3B] via-[#022C22] to-[#011812]',
    previewBorderClass: 'border-emerald-200/25',
    quoteTextClass: 'text-[#ECFDF5]',
    metaTextClass: 'text-emerald-200/75',
    dividerClass: 'border-emerald-200/20',
    accentBarColor: '#6EE7B7',
    isLight: false,
  },
  'pro-copper-slate': {
    id: 'pro-copper-slate',
    name: 'Copper Slate',
    shortName: 'Copper',
    collection: 'premium',
    isPro: true,
    description: 'Dark volcanic slate lit with warm copper highlight bars and deep contrast.',
    swatchClass: 'bg-gradient-to-br from-[#27272A] via-[#18181B] to-[#09090B] ring-1 ring-orange-300/45',
    previewBgClass: 'bg-gradient-to-br from-[#27272A] via-[#1C1615] to-[#09090B]',
    previewBorderClass: 'border-orange-300/25',
    quoteTextClass: 'text-[#FFF7ED]',
    metaTextClass: 'text-orange-200/75',
    dividerClass: 'border-orange-200/20',
    accentBarColor: '#FB923C',
    isLight: false,
  },
};

export const CARD_THEME_LIST: CardThemeConfig[] = [
  CARD_THEMES['midnight-dark'],
  CARD_THEMES['warm-paper'],
  CARD_THEMES['glass-gradient'],
  CARD_THEMES['bold-monochrome'],
  CARD_THEMES['ocean-dusk'],
  CARD_THEMES['citrus-pop'],
  CARD_THEMES.blueprint,
  CARD_THEMES['rose-clay'],
  CARD_THEMES['festive-snowfall'],
  CARD_THEMES['festive-pine'],
  CARD_THEMES['festive-crimson'],
  CARD_THEMES['festive-champagne'],
  CARD_THEMES['pro-obsidian-brass'],
  CARD_THEMES['pro-nordic-frost'],
  CARD_THEMES['pro-emerald-atelier'],
  CARD_THEMES['pro-copper-slate'],
];

export interface CardFontConfig {
  id: CardFontId;
  label: string;
  cssFamily: string;
  isPro?: boolean;
}

export const CARD_FONTS: CardFontConfig[] = [
  { id: 'sans', label: 'Geometric', cssFamily: '"Plus Jakarta Sans", sans-serif' },
  { id: 'serif', label: 'Editorial', cssFamily: '"Playfair Display", Georgia, serif' },
  { id: 'mono', label: 'Monospace', cssFamily: '"JetBrains Mono", monospace' },
  { id: 'book', label: 'Book Serif', cssFamily: 'Georgia, "Times New Roman", serif' },
  { id: 'condensed', label: 'Condensed', cssFamily: '"Barlow Condensed", "Arial Narrow", Arial, sans-serif' },
  { id: 'fraunces', label: 'Fraunces', cssFamily: '"Fraunces", Georgia, serif', isPro: true },
  { id: 'cormorant', label: 'Cormorant', cssFamily: '"Cormorant Garamond", Georgia, serif', isPro: true },
  { id: 'bricolage', label: 'Bricolage', cssFamily: '"Bricolage Grotesque", sans-serif', isPro: true },
  { id: 'ibm-mono', label: 'IBM Tech', cssFamily: '"IBM Plex Mono", monospace', isPro: true },
];

export interface CardTemplate {
  id: string;
  name: string;
  category: string;
  isPro?: boolean;
  quote: string;
  author: string;
  theme: CardThemeId;
  font: CardFontId;
  aspectRatio: CardAspectRatio;
  mode?: CardMode;
  modeMeta?: CardModeMeta;
  imageMedia?: CardMediaConfig;
  textLayers?: CardTextLayer[];
  shapes?: CardShapeElement[];
  layout: Partial<CardLayoutConfig>;
}

export const CARD_TEMPLATES: CardTemplate[] = [
  {
    id: 'daily-milestone',
    name: 'Daily Milestone',
    category: 'Core',
    quote: 'Running a milestone beats jogging a few steps.',
    author: '@alexrivera',
    theme: 'midnight-dark',
    font: 'sans',
    aspectRatio: '1:1',
    layout: { textAlign: 'left', verticalAlign: 'center', paddingScale: 'balanced', accentStyle: 'bar', patternOverlay: 'auto' },
  },
  {
    id: 'launch-changelog',
    name: 'Launch / Changelog',
    category: 'Product',
    quote: 'Whose changelog are we missing? Ship your product updates where builders actually look.',
    author: 'Rinas',
    theme: 'midnight-dark',
    font: 'bricolage',
    aspectRatio: '16:9',
    mode: 'announcement',
    modeMeta: {
      headline: 'ChangelogHunt Soft Launch 🚀',
      authorHandle: 'onerinas',
      badge: 'LAUNCH',
      ctaText: 'Explore release →',
    },
    layout: {
      textAlign: 'left',
      headlineAlign: 'left',
      bodyAlign: 'left',
      showHeadlineDivider: true,
      verticalAlign: 'center',
      paddingScale: 'balanced',
      accentStyle: 'bar',
      backdropStrength: 55,
      patternOverlay: 'none',
    },
  },
  {
    id: 'holiday-toast',
    name: 'Festive Season Note',
    category: 'Festive',
    quote: 'Wishing builders, friends, and readers a calm, joyful end to the year and bright momentum ahead.',
    author: 'Warm Season Greetings · December 2026',
    theme: 'festive-pine',
    font: 'serif',
    aspectRatio: '1:1',
    mode: 'greeting',
    modeMeta: { occasion: 'Season Greetings', recipient: 'Builders & Friends', sender: 'With gratitude' },
    layout: { textAlign: 'center', verticalAlign: 'center', paddingScale: 'balanced', accentStyle: 'bar', patternOverlay: 'snow' },
  },
  {
    id: 'winter-changelog',
    name: 'Year-End Release',
    category: 'Festive',
    quote: 'Q4 wrapped: 14 shipped releases, zero downtime nights, and grateful users around the world.',
    author: 'changelog/kontyra',
    theme: 'festive-snowfall',
    font: 'mono',
    aspectRatio: '16:9',
    mode: 'announcement',
    modeMeta: { badge: 'Release 2026', ctaText: 'Read full notes →', ctaUrl: '/changelog' },
    layout: { textAlign: 'left', verticalAlign: 'center', paddingScale: 'balanced', accentStyle: 'bar', patternOverlay: 'snow' },
  },
  {
    id: 'champagne-reflection',
    name: 'Champagne Quote',
    category: 'Festive',
    quote: 'Gratitude turns what we built this season into fuel for what comes next.',
    author: 'Year-End Reflections',
    theme: 'festive-champagne',
    font: 'book',
    aspectRatio: '1:1',
    layout: { textAlign: 'center', verticalAlign: 'center', paddingScale: 'balanced', accentStyle: 'bar', patternOverlay: 'sparkles' },
  },
  {
    id: 'christmas-eve-note',
    name: 'Christmas Eve',
    category: 'Festive',
    quote: 'Warm light, quiet gratitude, and heartfelt Christmas Eve wishes from all of us at Kontyra.',
    author: 'Kontyra · Dec 24',
    theme: 'festive-crimson',
    font: 'fraunces',
    aspectRatio: '1:1',
    mode: 'greeting',
    modeMeta: { occasion: 'Christmas Eve', recipient: 'Friends & Family', sender: 'Kontyra' },
    layout: { textAlign: 'center', verticalAlign: 'center', paddingScale: 'balanced', accentStyle: 'frame', patternOverlay: 'sparkles', backdropStrength: 70 },
  },
  {
    id: 'christmas-day-gift',
    name: 'Merry Christmas',
    category: 'Festive',
    quote: 'May your Christmas be filled with peace, laughter, and moments worth keeping forever.',
    author: 'Kontyra · Dec 25',
    theme: 'festive-pine',
    font: 'cormorant',
    aspectRatio: '1:1',
    mode: 'greeting',
    modeMeta: { occasion: 'Merry Christmas', recipient: 'Everyone You Love', sender: 'With joy · Kontyra' },
    layout: { textAlign: 'center', verticalAlign: 'center', paddingScale: 'balanced', accentStyle: 'frame', patternOverlay: 'snow', backdropStrength: 65 },
  },
  {
    id: 'new-years-eve-toast',
    name: "New Year's Eve",
    category: 'Festive',
    quote: 'Before midnight strikes: thank you for every milestone we shared in 2026. Raise a glass to 2027.',
    author: "Kontyra · New Year's Eve",
    theme: 'festive-champagne',
    font: 'fraunces',
    aspectRatio: '1:1',
    mode: 'announcement',
    modeMeta: { badge: "NEW YEAR'S EVE · DEC 31", ctaText: 'Cheers to 2027 →', ctaUrl: '/scratch' },
    layout: { textAlign: 'center', verticalAlign: 'center', paddingScale: 'balanced', accentStyle: 'frame', patternOverlay: 'sparkles', backdropStrength: 75 },
  },
  {
    id: 'happy-new-year-2027',
    name: 'Happy New Year 2027',
    category: 'Festive',
    quote: 'Happy New Year 2027! Here is to bold ideas, steady progress, and creating what matters with Kontyra.',
    author: 'Kontyra · Jan 1, 2027',
    theme: 'festive-snowfall',
    font: 'bricolage',
    aspectRatio: '1:1',
    mode: 'announcement',
    modeMeta: { badge: 'HAPPY NEW YEAR 2027', ctaText: 'Start Fresh →', ctaUrl: '/studio' },
    layout: { textAlign: 'center', verticalAlign: 'center', paddingScale: 'balanced', accentStyle: 'bar', patternOverlay: 'snow', backdropStrength: 60 },
  },
  {
    id: 'pro-manifesto',
    name: 'Founder Manifesto',
    category: 'Premium',
    isPro: true,
    quote: 'Build the tool you wish existed five years ago, then polish every edge until it disappears.',
    author: 'Founder Memo',
    theme: 'pro-obsidian-brass',
    font: 'fraunces',
    aspectRatio: '1:1',
    layout: { textAlign: 'center', verticalAlign: 'center', paddingScale: 'airy', fontScale: 1.08, accentStyle: 'quotes', backdropStrength: 65, patternOverlay: 'sparkles' },
  },
  {
    id: 'pro-executive-launch',
    name: 'Executive Launch',
    category: 'Premium',
    isPro: true,
    quote: 'Introducing our winter studio release: sharper precision, effortless exports, built for teams shipping weekly.',
    author: 'Product Announcement · 2026',
    theme: 'pro-nordic-frost',
    font: 'bricolage',
    aspectRatio: '16:9',
    mode: 'announcement',
    modeMeta: { badge: 'v2.7 Launch', ctaText: 'Explore Studio', ctaUrl: '/studio' },
    layout: { textAlign: 'left', verticalAlign: 'center', paddingScale: 'airy', fontScale: 1.05, accentStyle: 'frame', backdropStrength: 55, patternOverlay: 'none' },
  },
  {
    id: 'pro-editorial-pullquote',
    name: 'Editorial Pull Quote',
    category: 'Premium',
    isPro: true,
    quote: 'Great design feels inevitable only after a hundred quiet subtractions.',
    author: 'Studio Monograph · Issue 12',
    theme: 'pro-emerald-atelier',
    font: 'cormorant',
    aspectRatio: '4:5',
    layout: { textAlign: 'center', verticalAlign: 'center', paddingScale: 'airy', fontScale: 1.15, accentStyle: 'quotes', backdropStrength: 60, patternOverlay: 'sparkles' },
  },
  {
    id: 'pro-metric-dispatch',
    name: 'Metric Dispatch',
    category: 'Premium',
    isPro: true,
    quote: '99.98% uptime across 4.2M rendered PNG exports — zero server queues, pure client precision.',
    author: 'engineering/metrics',
    theme: 'pro-copper-slate',
    font: 'ibm-mono',
    aspectRatio: '16:9',
    layout: { textAlign: 'left', verticalAlign: 'bottom', paddingScale: 'compact', fontScale: 0.96, accentStyle: 'frame', backdropStrength: 50, patternOverlay: 'grid' },
  },
];
