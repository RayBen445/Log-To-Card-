import {
  deriveScanSafeQrPalette,
  generateBrandedQrDataUrl,
} from './brandedQrCode';
import {
  CARD_THEMES,
  CardExportResolutionPreset,
  CardFontId,
  CardLayoutConfig,
  CardOwnerBadge,
  CardTextRangeStylePatch,
  CardState,
  CardShapeElement,
  CardThemeId,
  getCardExportDimensions,
  getCardTextRuns,
  resolveCardLayout,
  sanitizeSafeCardHref,
  sanitizeSafeImageUrl,
  stripAttributionAt,
} from '../types/card';
import {
  BADGE_SEAL_PATH,
  BADGE_SEAL_VIEWBOX,
  BADGE_TICK_PATH,
  BADGE_TICK_STROKE_WIDTH,
  badgeSealFill,
  badgeSealGradient,
  badgeSealStroke,
  type BadgeSealVariant,
} from '../components/VerifiedBadge';
import { resolveCardOwnerSeal } from './cardOwnerSeal';
import { registerAllStoredCustomFonts } from './customFonts';

function getCanvasFontFamily(font: CardFontId, customFontFamily?: string): string {
  if (customFontFamily && customFontFamily.trim()) {
    return `"${customFontFamily.replace(/"/g, '')}", "Plus Jakarta Sans", sans-serif`;
  }
  switch (font) {
    case 'serif':
      return '"Playfair Display", Georgia, serif';
    case 'mono':
      return '"JetBrains Mono", monospace';
    case 'book':
      return 'Georgia, "Times New Roman", serif';
    case 'condensed':
      return '"Barlow Condensed", "Arial Narrow", Arial, sans-serif';
    case 'fraunces':
      return '"Fraunces", Georgia, serif';
    case 'cormorant':
      return '"Cormorant Garamond", Georgia, serif';
    case 'bricolage':
      return '"Bricolage Grotesque", sans-serif';
    case 'ibm-mono':
      return '"IBM Plex Mono", monospace';
    case 'sans':
    default:
      return '"Plus Jakarta Sans", system-ui, sans-serif';
  }
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const trimmed = paragraph.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }

    const words = trimmed.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      const metrics = ctx.measureText(testLine);

      if (metrics.width > maxWidth && currentLine) {
        lines.push(currentLine);
        currentLine = word;
      } else {
        currentLine = testLine;
      }
    }

    if (currentLine) {
      lines.push(currentLine);
    }
  }

  return lines.length > 0 ? lines : [''];
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function resolveEffectivePattern(
  theme: CardThemeId,
  layout: CardLayoutConfig
): 'snow' | 'sparkles' | 'grid' | 'none' {
  if (layout.patternOverlay !== 'auto') {
    return layout.patternOverlay;
  }
  if (theme === 'festive-snowfall') return 'snow';
  if (theme === 'festive-champagne' || theme === 'festive-pine' || theme === 'festive-crimson') {
    return 'sparkles';
  }
  if (theme === 'blueprint') return 'grid';
  return 'none';
}

export async function drawCardImageLayers(
  ctx: CanvasRenderingContext2D,
  card: CardState,
  width: number,
  height: number
): Promise<void> {
  for (const layer of card.imageMedia?.imageLayers || []) {
    const image = await loadImageForCanvas(layer.imageUrl);
    if (!image || image.naturalWidth <= 0 || image.naturalHeight <= 0) continue;
    const boxWidth = (width * layer.width) / 100;
    const boxHeight = (height * layer.height) / 100;
    ctx.save();
    ctx.translate((width * layer.x) / 100, (height * layer.y) / 100);
    ctx.rotate((layer.rotation * Math.PI) / 180);
    ctx.globalAlpha *= layer.opacity;
    ctx.beginPath();
    ctx.rect(-boxWidth / 2, -boxHeight / 2, boxWidth, boxHeight);
    ctx.clip();
    ctx.filter = [
      `blur(${layer.effects.blur}px)`,
      `brightness(${layer.effects.brightness}%)`,
      `contrast(${layer.effects.contrast}%)`,
      `saturate(${layer.effects.saturation}%)`,
      `grayscale(${layer.effects.grayscale}%)`,
    ].join(' ');
    if (layer.fit === 'fill') {
      ctx.drawImage(image, -boxWidth / 2, -boxHeight / 2, boxWidth, boxHeight);
    } else {
      const scale = layer.fit === 'cover'
        ? Math.max(boxWidth / image.naturalWidth, boxHeight / image.naturalHeight)
        : Math.min(boxWidth / image.naturalWidth, boxHeight / image.naturalHeight);
      const drawWidth = image.naturalWidth * scale;
      const drawHeight = image.naturalHeight * scale;
      ctx.drawImage(image, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
    }
    ctx.filter = 'none';
    if (layer.effects.overlayColor && layer.effects.overlayOpacity > 0) {
      ctx.globalAlpha = layer.opacity * layer.effects.overlayOpacity;
      ctx.fillStyle = layer.effects.overlayColor;
      ctx.fillRect(-boxWidth / 2, -boxHeight / 2, boxWidth, boxHeight);
    }
    ctx.restore();
  }
}

function seededPoint(index: number, seedOffset: number): number {
  const x = Math.sin(index * 127.1 + seedOffset * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function drawSeasonalOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  pattern: 'snow' | 'sparkles' | 'grid' | 'none',
  isLight: boolean
) {
  if (pattern === 'none') return;

  if (pattern === 'grid') {
    ctx.save();
    ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(125, 211, 252, 0.12)';
    ctx.lineWidth = 1;
    for (let x = 48; x < width; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 48; y < height; y += 48) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (pattern === 'snow') {
    ctx.save();
    for (let i = 0; i < 48; i++) {
      const px = seededPoint(i, 1) * width;
      const py = seededPoint(i, 2) * height;
      const r = 1.5 + seededPoint(i, 3) * 4;
      const alpha = 0.14 + seededPoint(i, 4) * 0.34;
      ctx.fillStyle = isLight
        ? `rgba(15, 23, 42, ${alpha * 0.45})`
        : `rgba(224, 242, 254, ${alpha})`;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let j = 0; j < 7; j++) {
      const sx = 90 + seededPoint(j, 7) * (width - 180);
      const sy = 80 + seededPoint(j, 8) * (height - 160);
      const arm = 7 + seededPoint(j, 9) * 7;
      ctx.strokeStyle = isLight ? 'rgba(15,23,42,0.22)' : 'rgba(255,255,255,0.42)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sx - arm, sy);
      ctx.lineTo(sx + arm, sy);
      ctx.moveTo(sx, sy - arm);
      ctx.lineTo(sx, sy + arm);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (pattern === 'sparkles') {
    ctx.save();
    for (let i = 0; i < 36; i++) {
      const px = seededPoint(i, 11) * width;
      const py = seededPoint(i, 12) * height;
      const r = 1.4 + seededPoint(i, 13) * 2.8;
      const alpha = 0.16 + seededPoint(i, 14) * 0.32;
      ctx.fillStyle = isLight
        ? `rgba(158, 116, 50, ${alpha})`
        : `rgba(243, 213, 165, ${alpha})`;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

async function loadImageForCanvas(src: string): Promise<HTMLImageElement | null> {
  if (!src) return null;
  return new Promise((resolve) => {
    let settled = false;
    const img = new Image();
    const timer =
      typeof window !== 'undefined'
        ? window.setTimeout(() => {
            if (settled) return;
            settled = true;
            img.onload = null;
            img.onerror = null;
            resolve(null);
          }, 8000)
        : null;
    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      if (timer !== null && typeof window !== 'undefined') {
        window.clearTimeout(timer);
      }
      resolve(result);
    };
    img.crossOrigin = 'anonymous';
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = src;
  });
}

export type CardExportFormat = 'png' | 'jpg' | 'webp' | 'pdf' | 'svg';

export interface RenderCardOptions {
  customWatermark?: string;
  brandName?: string;
  brandAccentColor?: string;
  brandLogoUrl?: string;
  ownerBadge?: CardOwnerBadge;
  scale?: 1 | 2 | 3 | 4;
  resolutionPreset?: CardExportResolutionPreset;
  dimensionMultiplier?: number;
  format?: 'png' | 'jpg' | 'webp';
  quality?: number;
  includeQr?: boolean;
  qrUrl?: string;
  qrLabel?: string;
  attributionUrl?: string;
}

interface ExportLinkRegion {
  x: number;
  y: number;
  w: number;
  h: number;
  url: string;
}

export function resolveCardQrUrl(raw?: string | null): string | null {
  const safe = sanitizeSafeCardHref(raw);
  if (!safe) return null;
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://logtocard.kontyra.name.ng';
  return safe.startsWith('/') ? `${origin}${safe}` : safe;
}

function resolveAbsoluteActionUrl(raw?: string | null, fallbackPath = '/'): string {
  const safe = sanitizeSafeCardHref(raw);
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://logtocard.kontyra.name.ng';
  if (!safe) {
    return `${origin}${fallbackPath.startsWith('/') ? fallbackPath : `/${fallbackPath}`}`;
  }
  if (safe.startsWith('/')) {
    return `${origin}${safe}`;
  }
  return safe;
}

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function drawCardShapes(
  ctx: CanvasRenderingContext2D,
  shapes: CardShapeElement[],
  width: number,
  height: number
): void {
  for (const shape of shapes) {
    if (!shape.visible) continue;
    const shapeWidth = (width * shape.width) / 100;
    const shapeHeight = (height * shape.height) / 100;
    const strokeWidth = (width * shape.borderWidth) / 1000;
    ctx.save();
    ctx.translate((width * shape.x) / 100, (height * shape.y) / 100);
    ctx.rotate((shape.rotation * Math.PI) / 180);
    ctx.globalAlpha *= shape.opacity;
    ctx.fillStyle = shape.fillColor;
    ctx.strokeStyle = shape.borderColor;
    ctx.lineWidth = strokeWidth;
    ctx.setLineDash(shape.borderStyle === 'dashed' ? [strokeWidth * 4 || 8, strokeWidth * 2 || 5] : []);
    const left = -shapeWidth / 2;
    const top = -shapeHeight / 2;

    if (shape.type === 'line') {
      ctx.beginPath();
      ctx.moveTo(left, 0);
      ctx.lineTo(-left, 0);
      ctx.lineWidth = Math.max(strokeWidth, shapeHeight);
      ctx.strokeStyle = shape.borderWidth ? shape.borderColor : shape.fillColor;
      ctx.stroke();
    } else if (shape.type === 'circle') {
      ctx.beginPath();
      ctx.ellipse(0, 0, shapeWidth / 2, shapeHeight / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      if (strokeWidth) ctx.stroke();
    } else if (shape.type === 'rectangle' || shape.type === 'rounded-rectangle') {
      const radius = shape.type === 'rounded-rectangle' ? Math.min(shapeWidth, shapeHeight) * 0.18 : 0;
      ctx.beginPath();
      ctx.roundRect(left, top, shapeWidth, shapeHeight, radius);
      ctx.fill();
      if (strokeWidth) ctx.stroke();
    } else if (shape.type === 'heart') {
      ctx.beginPath();
      ctx.moveTo(0, shapeHeight * 0.42);
      ctx.bezierCurveTo(-shapeWidth * 0.12, shapeHeight * 0.24, -shapeWidth * 0.55, -shapeHeight * 0.06, -shapeWidth * 0.42, -shapeHeight * 0.3);
      ctx.bezierCurveTo(-shapeWidth * 0.28, -shapeHeight * 0.56, -shapeWidth * 0.04, -shapeHeight * 0.46, 0, -shapeHeight * 0.28);
      ctx.bezierCurveTo(shapeWidth * 0.04, -shapeHeight * 0.46, shapeWidth * 0.28, -shapeHeight * 0.56, shapeWidth * 0.42, -shapeHeight * 0.3);
      ctx.bezierCurveTo(shapeWidth * 0.55, -shapeHeight * 0.06, shapeWidth * 0.12, shapeHeight * 0.24, 0, shapeHeight * 0.42);
      ctx.closePath();
      ctx.fill();
      if (strokeWidth) ctx.stroke();
    } else {
      const points = shape.type === 'triangle'
        ? [[0, -shapeHeight / 2], [shapeWidth / 2, shapeHeight / 2], [-shapeWidth / 2, shapeHeight / 2]]
        : shape.type === 'sparkle'
          ? [[0, -shapeHeight / 2], [shapeWidth * 0.12, -shapeHeight * 0.12], [shapeWidth / 2, 0], [shapeWidth * 0.12, shapeHeight * 0.12], [0, shapeHeight / 2], [-shapeWidth * 0.12, shapeHeight * 0.12], [-shapeWidth / 2, 0], [-shapeWidth * 0.12, -shapeHeight * 0.12]]
          : Array.from({ length: 10 }, (_, index) => {
              const radius = index % 2 === 0 ? 0.5 : 0.22;
              const angle = -Math.PI / 2 + (index * Math.PI) / 5;
              return [Math.cos(angle) * shapeWidth * radius, Math.sin(angle) * shapeHeight * radius];
            });
      ctx.beginPath();
      points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath();
      ctx.fill();
      if (strokeWidth) ctx.stroke();
    }
    ctx.restore();
  }
}

async function renderCardWithRegions(
  card: CardState,
  customWatermarkOrOptions?: string | RenderCardOptions
): Promise<{
  dataUrl: string;
  width: number;
  height: number;
  ctaRegion?: ExportLinkRegion;
  attributionRegion: ExportLinkRegion;
  qrRegion?: ExportLinkRegion;
}> {
  const opts: RenderCardOptions =
    typeof customWatermarkOrOptions === 'string'
      ? { customWatermark: customWatermarkOrOptions }
      : customWatermarkOrOptions || {};

  await registerAllStoredCustomFonts();
  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }

  const exportDims = getCardExportDimensions(card.aspectRatio, card.customDimensions, {
    scale: opts.scale,
    resolutionPreset: opts.resolutionPreset,
  });
  const effectiveScale = exportDims.scaleFactor;
  const dimensionMultiplier =
    typeof opts.dimensionMultiplier === 'number' &&
    Number.isFinite(opts.dimensionMultiplier) &&
    opts.dimensionMultiplier > 0 &&
    opts.dimensionMultiplier <= 1
      ? opts.dimensionMultiplier
      : 1;
  const width = exportDims.baseWidth;
  const height = exportDims.baseHeight;
  const isWide = width > height * 1.15;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(320, Math.round(width * effectiveScale * dimensionMultiplier));
  canvas.height = Math.max(320, Math.round(height * effectiveScale * dimensionMultiplier));

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }
  ctx.scale(effectiveScale * dimensionMultiplier, effectiveScale * dimensionMultiplier);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const layout = resolveCardLayout(card.layout);
  const glowFactor = layout.backdropStrength / 50;
  const themeMeta = CARD_THEMES[card.theme] || CARD_THEMES['midnight-dark'];
  const isLight = themeMeta.isLight;

  if (card.theme === 'midnight-dark') {
    ctx.fillStyle = '#09090B';
    ctx.fillRect(0, 0, width, height);
    if (glowFactor > 0) {
      const glow = ctx.createRadialGradient(
        width * 0.18,
        height * 0.15,
        20,
        width * 0.18,
        height * 0.15,
        width * 0.72
      );
      glow.addColorStop(0, `rgba(255, 255, 255, ${0.08 * glowFactor})`);
      glow.addColorStop(0.55, `rgba(255, 255, 255, ${0.02 * glowFactor})`);
      glow.addColorStop(1, 'rgba(9, 9, 11, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, 28, 28, width - 56, height - 56, 28);
    ctx.stroke();
  } else if (card.theme === 'warm-paper') {
    ctx.fillStyle = '#F5F1E8';
    ctx.fillRect(0, 0, width, height);
    const vignette = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      width * 0.15,
      width * 0.5,
      height * 0.5,
      width * 0.78
    );
    vignette.addColorStop(0, 'rgba(255, 255, 255, 0.35)');
    vignette.addColorStop(1, 'rgba(218, 208, 190, 0.25)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(24, 22, 19, 0.12)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, 32, 32, width - 64, height - 64, 20);
    ctx.stroke();
  } else if (card.theme === 'glass-gradient') {
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, '#27272A');
    bgGrad.addColorStop(0.5, '#121215');
    bgGrad.addColorStop(1, '#09090B');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    const panelPad = isWide ? 64 : 72;
    ctx.save();
    roundRectPath(
      ctx,
      panelPad,
      panelPad,
      width - panelPad * 2,
      height - panelPad * 2,
      32
    );
    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  } else if (card.theme === 'ocean-dusk') {
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, '#164E63');
    gradient.addColorStop(0.52, '#0F3B4B');
    gradient.addColorStop(1, '#082F49');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(207, 250, 254, 0.24)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, 30, 30, width - 60, height - 60, 24);
    ctx.stroke();
  } else if (card.theme === 'citrus-pop') {
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, '#FDE68A');
    gradient.addColorStop(0.55, '#E8D987');
    gradient.addColorStop(1, '#A3C76A');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(38, 53, 28, 0.2)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, 30, 30, width - 60, height - 60, 24);
    ctx.stroke();
  } else if (card.theme === 'blueprint') {
    ctx.fillStyle = '#183B68';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.28)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, 30, 30, width - 60, height - 60, 24);
    ctx.stroke();
  } else if (card.theme === 'rose-clay') {
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, '#F6D8CE');
    gradient.addColorStop(0.55, '#EAC2B0');
    gradient.addColorStop(1, '#D99A89');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(81, 51, 45, 0.2)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, 30, 30, width - 60, height - 60, 24);
    ctx.stroke();
  } else if (card.theme === 'festive-snowfall') {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#1E293B');
    grad.addColorStop(0.5, '#0F172A');
    grad.addColorStop(1, '#020617');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.28)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, 30, 30, width - 60, height - 60, 24);
    ctx.stroke();
  } else if (card.theme === 'festive-pine') {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#143326');
    grad.addColorStop(0.55, '#0D231A');
    grad.addColorStop(1, '#07140F');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(229, 193, 123, 0.32)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, 30, 30, width - 60, height - 60, 24);
    ctx.stroke();
  } else if (card.theme === 'festive-crimson') {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#6B1829');
    grad.addColorStop(0.55, '#480F1B');
    grad.addColorStop(1, '#26070D');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(243, 213, 165, 0.28)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, 30, 30, width - 60, height - 60, 24);
    ctx.stroke();
  } else if (card.theme === 'festive-champagne') {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#FFFDF7');
    grad.addColorStop(0.55, '#F7EDD9');
    grad.addColorStop(1, '#E6D1AE');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(158, 116, 50, 0.35)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, 30, 30, width - 60, height - 60, 24);
    ctx.stroke();
  } else if (card.theme === 'pro-obsidian-brass') {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#1C1917');
    grad.addColorStop(0.55, '#0C0A09');
    grad.addColorStop(1, '#000000');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.34)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, 30, 30, width - 60, height - 60, 24);
    ctx.stroke();
  } else if (card.theme === 'pro-nordic-frost') {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#F8FAFC');
    grad.addColorStop(0.55, '#E2E8F0');
    grad.addColorStop(1, '#CBD5E1');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.18)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, 30, 30, width - 60, height - 60, 22);
    ctx.stroke();
  } else if (card.theme === 'pro-emerald-atelier') {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#064E3B');
    grad.addColorStop(0.55, '#022C22');
    grad.addColorStop(1, '#011812');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(110, 231, 183, 0.28)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, 30, 30, width - 60, height - 60, 24);
    ctx.stroke();
  } else if (card.theme === 'pro-copper-slate') {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#27272A');
    grad.addColorStop(0.55, '#1C1615');
    grad.addColorStop(1, '#09090B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(251, 146, 60, 0.28)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, 30, 30, width - 60, height - 60, 24);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#09090B';
    ctx.lineWidth = 4;
    ctx.strokeRect(36, 36, width - 72, height - 72);
  }

  // Optional Uploaded Background Image + Scrim
  if (card.imageMedia?.backgroundImageUrl) {
    const bgImg = await loadImageForCanvas(card.imageMedia.backgroundImageUrl);
    if (bgImg && bgImg.naturalWidth > 0 && bgImg.naturalHeight > 0) {
      const imgRatio = bgImg.naturalWidth / bgImg.naturalHeight;
      const canvasRatio = width / height;
      let drawW = width;
      let drawH = height;
      let drawX = 0;
      let drawY = 0;
      if (imgRatio > canvasRatio) {
        drawH = height;
        drawW = height * imgRatio;
        drawX = (width - drawW) / 2;
      } else {
        drawW = width;
        drawH = width / imgRatio;
        drawY = (height - drawH) / 2;
      }
      ctx.drawImage(bgImg, drawX, drawY, drawW, drawH);

      const scrimAlpha =
        typeof card.imageMedia.overlayOpacity === 'number'
          ? Math.min(0.9, Math.max(0, card.imageMedia.overlayOpacity / 100))
          : 0.55;
      ctx.fillStyle = isLight
        ? `rgba(245, 241, 232, ${scrimAlpha})`
        : `rgba(9, 9, 11, ${scrimAlpha})`;
      ctx.fillRect(0, 0, width, height);
    }
  }

  const effectivePattern = resolveEffectivePattern(card.theme, layout);
  drawSeasonalOverlay(ctx, width, height, effectivePattern, isLight);

  if (layout.accentStyle === 'frame') {
    ctx.save();
    ctx.strokeStyle = isLight ? 'rgba(24, 22, 19, 0.22)' : 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, 56, 56, width - 112, height - 112, 16);
    ctx.stroke();
    ctx.restore();
  }

  const primaryText = isLight
    ? card.theme === 'warm-paper'
      ? '#181613'
      : card.theme === 'citrus-pop'
        ? '#1E2712'
        : card.theme === 'rose-clay'
          ? '#34201E'
          : card.theme === 'festive-champagne'
            ? '#2B2113'
            : '#09090B'
    : '#FAFAFA';

  const secondaryText = isLight ? '#52525B' : '#A1A1AA';
  const dividerColor = isLight ? 'rgba(24, 22, 19, 0.16)' : 'rgba(255, 255, 255, 0.16)';
  const accentColor =
    opts.brandAccentColor && /^#[0-9A-Fa-f]{6}$/.test(opts.brandAccentColor)
      ? opts.brandAccentColor
      : themeMeta.accentBarColor;

  const padBonus =
    layout.paddingScale === 'airy' ? 32 : layout.paddingScale === 'compact' ? -24 : 0;
  const minSide = Math.min(width, height);
  const basePad =
    card.theme === 'glass-gradient'
      ? Math.round(minSide * 0.115)
      : Math.round(minSide * 0.095);
  const minSafePad = layout.accentStyle === 'frame' ? 92 : 68;
  const outerPad = Math.max(minSafePad, basePad + padBonus);
  const contentWidth = width - outerPad * 2;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, outerPad + 52, width, Math.max(120, height - (outerPad + 52) - (outerPad + 88)));
  ctx.clip();
  ctx.font = `600 26px "JetBrains Mono", monospace`;
  ctx.fillStyle = isLight ? 'rgba(24, 22, 19, 0.036)' : 'rgba(255, 255, 255, 0.038)';
  ctx.translate(width / 2, height / 2);
  ctx.rotate(-Math.PI / 12);
  for (let y = -height; y <= height; y += 220) {
    for (let x = -width; x <= width; x += 420) {
      ctx.fillText('KONTYRA · LOG IT SHIP IT', x, y);
    }
  }
  ctx.restore();
  const fontFamily = getCanvasFontFamily(card.font, card.customFontFamily);
  const headlineText = (card.modeMeta?.headline || '').trim();
  const rawQuote = card.quote.trim() || 'Running a milestone beats jogging a few steps';

  const charCount = rawQuote.length;
  const isMono = card.font === 'mono' || card.font === 'ibm-mono';
  const scaleTo1200 = Math.min(1.2, Math.max(0.7, minSide / 1200));

  let headlineFontSize = 0;
  let headlineLineHeight = 0;
  let headlineLines: string[] = [];
  if (headlineText) {
    const hLen = headlineText.length;
    const baseHeadlineSize =
      hLen <= 34
        ? Math.round((isMono ? 48 : 58) * scaleTo1200)
        : hLen <= 60
          ? Math.round((isMono ? 40 : 48) * scaleTo1200)
          : Math.round((isMono ? 34 : 40) * scaleTo1200);
    headlineFontSize = Math.round(baseHeadlineSize * layout.fontScale);
    ctx.font = `700 ${headlineFontSize}px ${fontFamily}`;
    headlineLines = wrapText(ctx, headlineText, contentWidth);
    headlineLineHeight = Math.round(headlineFontSize * 1.18);
  }

  let baseFontSize: number;
  if (headlineText) {
    if (charCount <= 90) baseFontSize = Math.round((isMono ? 32 : 36) * scaleTo1200);
    else if (charCount <= 170) baseFontSize = Math.round((isMono ? 28 : 32) * scaleTo1200);
    else baseFontSize = Math.round((isMono ? 24 : 28) * scaleTo1200);
  } else if (charCount <= 60) {
    baseFontSize = Math.round((isMono ? 52 : 62) * scaleTo1200);
  } else if (charCount <= 120) {
    baseFontSize = Math.round((isMono ? 42 : 50) * scaleTo1200);
  } else if (charCount <= 200) {
    baseFontSize = Math.round((isMono ? 34 : 40) * scaleTo1200);
  } else {
    baseFontSize = Math.round((isMono ? 28 : 34) * scaleTo1200);
  }

  const fontSize = Math.round(baseFontSize * layout.fontScale);
  const fontWeight = headlineText ? '500' : isMono ? '500' : '600';
  ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
  const lines = wrapText(ctx, rawQuote, contentWidth);
  const lineHeight = Math.round(fontSize * (headlineText ? 1.38 : 1.28));
  const showHeadlineDivider = Boolean(headlineLines.length > 0 && layout.showHeadlineDivider);
  const headlineBodyGap =
    headlineLines.length > 0
      ? Math.round(Math.max(showHeadlineDivider ? 36 : 18, fontSize * (showHeadlineDivider ? 1.15 : 0.65)))
      : 0;

  const headlineAlign = layout.headlineAlign || layout.textAlign;
  const bodyAlign = layout.bodyAlign || layout.textAlign;
  const resolveAlignX = (align: 'left' | 'center' | 'right') =>
    align === 'center' ? width / 2 : align === 'right' ? width - outerPad : outerPad;
  const headlineTextX = resolveAlignX(headlineAlign);
  const bodyTextX = resolveAlignX(bodyAlign);

  // Header Logo, Accent & Mode Kicker — aligned on one shared vertical center line
  const logoSize = 48;
  const headerCenterY = outerPad + 16;
  let headerCursorX = outerPad;
  let hasHeaderLogo = false;
  const activeLogoUrl = card.imageMedia?.logoImageUrl || opts.brandLogoUrl || '';
  if (activeLogoUrl) {
    const logoImg = await loadImageForCanvas(activeLogoUrl);
    if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
      hasHeaderLogo = true;
      const logoX = headerCursorX;
      const logoY = Math.round(headerCenterY - logoSize / 2);
      ctx.save();
      roundRectPath(ctx, logoX, logoY, logoSize, logoSize, 12);
      ctx.fillStyle = isLight ? 'rgba(24, 22, 19, 0.06)' : 'rgba(9, 9, 11, 0.82)';
      ctx.fill();
      ctx.clip();

      const innerPad = 5;
      const boxW = logoSize - innerPad * 2;
      const boxH = logoSize - innerPad * 2;
      const scale = Math.min(boxW / logoImg.naturalWidth, boxH / logoImg.naturalHeight);
      const drawW = logoImg.naturalWidth * scale;
      const drawH = logoImg.naturalHeight * scale;
      const drawX = logoX + (logoSize - drawW) / 2;
      const drawY = logoY + (logoSize - drawH) / 2;
      ctx.drawImage(logoImg, drawX, drawY, drawW, drawH);
      ctx.restore();

      ctx.save();
      roundRectPath(ctx, logoX, logoY, logoSize, logoSize, 12);
      ctx.strokeStyle = isLight ? 'rgba(24, 22, 19, 0.16)' : 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();

      headerCursorX += logoSize + 18;
    }
  }

  const mode = card.mode || 'quote';
  const modeMeta = card.modeMeta || {};
  const modeTopKicker =
    mode === 'greeting'
      ? [
          modeMeta.occasion?.trim() || 'Season Greetings',
          modeMeta.recipient?.trim() ? `To: ${modeMeta.recipient.trim()}` : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : mode === 'announcement'
        ? modeMeta.badge?.trim() || 'Announcement'
        : mode === 'qotd'
          ? `Quote of the Day · ${new Date().toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
            })}`
          : '';

  if (layout.accentStyle === 'bar') {
    if (hasHeaderLogo) {
      if (modeTopKicker) {
        ctx.save();
        ctx.fillStyle = isLight ? 'rgba(24, 22, 19, 0.22)' : 'rgba(255, 255, 255, 0.24)';
        ctx.fillRect(headerCursorX - 2, headerCenterY - 10, 2, 20);
        ctx.restore();
        headerCursorX += 14;
      }
    } else {
      ctx.save();
      ctx.fillStyle = accentColor;
      if (card.theme === 'bold-monochrome') {
        ctx.fillRect(headerCursorX, headerCenterY - 2.5, 44, 5);
      } else {
        roundRectPath(ctx, headerCursorX, headerCenterY - 2.5, 44, 5, 2.5);
        ctx.fill();
      }
      ctx.restore();
      headerCursorX += 60;
    }
  } else if (layout.accentStyle === 'quotes') {
    ctx.save();
    ctx.font = `700 64px "Playfair Display", Georgia, serif`;
    ctx.fillStyle = accentColor;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('“', headerCursorX, headerCenterY + 12);
    ctx.restore();
    headerCursorX += 42;
  }

  const customBrandLabel = (opts.customWatermark || opts.brandName || '').trim().slice(0, 48);
  let brandLabelWidth = 0;
  if (customBrandLabel) {
    ctx.save();
    ctx.font = `500 20px "JetBrains Mono", monospace`;
    ctx.fillStyle = isLight ? 'rgba(24, 22, 19, 0.58)' : 'rgba(255, 255, 255, 0.6)';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    const maxBrandW = Math.max(180, Math.round(contentWidth * 0.45));
    const upperBrand = customBrandLabel.toUpperCase();
    brandLabelWidth = Math.min(maxBrandW, ctx.measureText(upperBrand).width) + 20;
    ctx.fillText(upperBrand, width - outerPad, headerCenterY, maxBrandW);
    ctx.restore();
  }

  if (modeTopKicker) {
    ctx.save();
    ctx.font = `600 20px "JetBrains Mono", monospace`;
    ctx.fillStyle = accentColor;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const maxKickerW = Math.max(120, width - outerPad - brandLabelWidth - headerCursorX);
    ctx.fillText(modeTopKicker.toUpperCase(), headerCursorX, headerCenterY, maxKickerW);
    ctx.restore();
  }

  const footerHeight = 84;
  const topSpace = outerPad + 68;
  const bottomSpace = height - outerPad - footerHeight;
  const headlineBlockHeight = headlineLines.length * headlineLineHeight;
  const bodyBlockHeight = lines.length * lineHeight;
  const totalTextHeight = headlineBlockHeight + headlineBodyGap + bodyBlockHeight;
  const leadFontSize = headlineLines.length > 0 ? headlineFontSize : fontSize;

  let startY: number;
  if (layout.verticalAlign === 'top') {
    startY = topSpace + leadFontSize;
  } else if (layout.verticalAlign === 'bottom') {
    startY = Math.max(
      topSpace + leadFontSize,
      bottomSpace - totalTextHeight + leadFontSize * 0.72
    );
  } else {
    startY = Math.max(
      topSpace + leadFontSize,
      topSpace + (bottomSpace - topSpace - totalTextHeight) / 2 + leadFontSize * 0.85
    );
  }

  ctx.textBaseline = 'alphabetic';

  let bodyStartY = startY;
  if (headlineLines.length > 0) {
    ctx.textAlign = headlineAlign;
    ctx.font = `700 ${headlineFontSize}px ${fontFamily}`;
    ctx.fillStyle = primaryText;
    headlineLines.forEach((line, index) => {
      ctx.fillText(line, headlineTextX, startY + index * headlineLineHeight);
    });
    if (showHeadlineDivider) {
      const ruleW = 54;
      const ruleH = 4;
      const ruleY = startY + (headlineLines.length - 1) * headlineLineHeight + Math.round(headlineBodyGap * 0.45);
      const ruleX =
        headlineAlign === 'center'
          ? width / 2 - ruleW / 2
          : headlineAlign === 'right'
            ? width - outerPad - ruleW
            : outerPad;
      ctx.save();
      ctx.fillStyle = accentColor;
      if (card.theme === 'bold-monochrome') {
        ctx.fillRect(ruleX, ruleY, ruleW, ruleH);
      } else {
        roundRectPath(ctx, ruleX, ruleY, ruleW, ruleH, 2);
        ctx.fill();
      }
      ctx.restore();
    }
    bodyStartY = startY + (headlineLines.length - 1) * headlineLineHeight + headlineBodyGap + fontSize;
  }

  ctx.textAlign = bodyAlign;
  ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
  ctx.save();
  ctx.fillStyle = primaryText;
  if (headlineLines.length > 0) {
    ctx.globalAlpha = 0.86;
  }
  lines.forEach((line, index) => {
    ctx.fillText(line, bodyTextX, bodyStartY + index * lineHeight);
  });
  ctx.restore();

  let ctaRegion: ExportLinkRegion | undefined;
  if (mode === 'announcement' && modeMeta.ctaText?.trim()) {
    const ctaString = modeMeta.ctaText.trim();
    ctx.save();
    ctx.font = `500 22px "JetBrains Mono", monospace`;
    ctx.fillStyle = accentColor;
    ctx.textAlign = bodyAlign;
    const ctaY = bodyStartY + lines.length * lineHeight + 18;
    ctx.fillText(ctaString, bodyTextX, ctaY);
    const ctaW = Math.max(80, ctx.measureText(ctaString).width + 12);
    const ctaH = 30;
    const ctaX =
      bodyAlign === 'center'
        ? bodyTextX - ctaW / 2
        : bodyAlign === 'right'
          ? bodyTextX - ctaW
          : bodyTextX;
    ctaRegion = {
      x: Math.max(0, ctaX - 4),
      y: Math.max(0, ctaY - 22),
      w: ctaW + 8,
      h: ctaH,
      url: resolveAbsoluteActionUrl(modeMeta.ctaUrl, '/studio'),
    };
    ctx.restore();
  }

  ctx.textAlign = 'left';
  const dividerY = height - outerPad - 64;
  ctx.strokeStyle = dividerColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(outerPad, dividerY);
  ctx.lineTo(width - outerPad, dividerY);
  ctx.stroke();

  const footerTextY = height - outerPad - 18;
  const footerAuthor =
    mode === 'greeting' && modeMeta.sender?.trim()
      ? `From ${stripAttributionAt(modeMeta.sender)}`
      : stripAttributionAt(card.author);
  const ownerBadgeInfo: CardOwnerBadge = {
    username: opts.ownerBadge?.username ?? card.ownerUsername,
    isVerified: opts.ownerBadge?.isVerified ?? card.ownerIsVerified,
    isPro: opts.ownerBadge?.isPro ?? card.ownerIsPro,
    isOfficial: opts.ownerBadge?.isOfficial ?? card.ownerIsOfficial,
    officialBadge: opts.ownerBadge?.officialBadge ?? card.ownerOfficialBadge,
    preferredBadge: opts.ownerBadge?.preferredBadge ?? card.ownerPreferredBadge,
  };
  const footerSealVariant = resolveCardOwnerSeal(ownerBadgeInfo);

  const authorHandle = (modeMeta.authorHandle || '')
    .trim()
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .slice(0, 32);
  const authorAvatarUrl = sanitizeSafeImageUrl(modeMeta.authorAvatarUrl) || '';
  let footerCursorX = outerPad;
  if (authorAvatarUrl) {
    const avatarImg = await loadImageForCanvas(authorAvatarUrl);
    if (avatarImg && avatarImg.naturalWidth > 0 && avatarImg.naturalHeight > 0) {
      const avatarSize = 36;
      const avatarY = footerTextY - 26;
      ctx.save();
      ctx.beginPath();
      ctx.arc(footerCursorX + avatarSize / 2, avatarY + avatarSize / 2, avatarSize / 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      const scale = Math.max(avatarSize / avatarImg.naturalWidth, avatarSize / avatarImg.naturalHeight);
      const drawW = avatarImg.naturalWidth * scale;
      const drawH = avatarImg.naturalHeight * scale;
      ctx.drawImage(
        avatarImg,
        footerCursorX + (avatarSize - drawW) / 2,
        avatarY + (avatarSize - drawH) / 2,
        drawW,
        drawH
      );
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.arc(footerCursorX + avatarSize / 2, avatarY + avatarSize / 2, avatarSize / 2, 0, Math.PI * 2);
      ctx.strokeStyle = isLight ? 'rgba(24, 22, 19, 0.16)' : 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
      footerCursorX += avatarSize + 12;
    }
  }

  if (footerAuthor) {
    ctx.font = `500 26px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillStyle = primaryText;
    ctx.fillText(footerAuthor, footerCursorX, footerTextY);
    footerCursorX += ctx.measureText(footerAuthor).width;
    if (authorHandle) {
      ctx.font = `400 21px "JetBrains Mono", monospace`;
      ctx.fillStyle = secondaryText;
      const handleStr = ` @${authorHandle}`;
      ctx.fillText(handleStr, footerCursorX + 4, footerTextY);
      footerCursorX += ctx.measureText(handleStr).width + 4;
    }
    if (footerSealVariant) {
      const sealSize = 26;
      const sealX = footerCursorX + 10;
      drawSealMark(ctx, sealX, footerTextY - 23, sealSize, footerSealVariant);
    }
  } else {
    ctx.font = `500 24px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillStyle = secondaryText;
    ctx.fillText('Captured note', footerCursorX, footerTextY);
  }

  const permanentAttribution =
    stripAttributionAt(opts.customWatermark || card.customWatermark || '') ||
    'LogToCard · Kontyra';
  ctx.font = `500 21px "JetBrains Mono", monospace`;
  ctx.fillStyle = isLight ? 'rgba(24, 22, 19, 0.58)' : 'rgba(255, 255, 255, 0.58)';
  const wmWidth = ctx.measureText(permanentAttribution).width;
  const wmX = width - outerPad - wmWidth;
  ctx.fillText(permanentAttribution, wmX, footerTextY);
  const attributionRegion: ExportLinkRegion = {
    x: Math.max(0, wmX - 8),
    y: Math.max(0, footerTextY - 24),
    w: wmWidth + 16,
    h: 32,
    url: resolveAbsoluteActionUrl(opts.attributionUrl, '/'),
  };

  drawCardShapes(ctx, card.shapes || [], width, height);
  await drawCardImageLayers(ctx, card, width, height);

  let qrRegion: ExportLinkRegion | undefined;
  if (opts.includeQr) {
    const absoluteQrUrl = resolveCardQrUrl(opts.qrUrl);
    if (!absoluteQrUrl) {
      throw new Error('Save this card first so the QR code links directly to this card.');
    }
    const qrPalette = deriveScanSafeQrPalette(accentColor, '#FFFFFF');
    const qrCodeSize = Math.max(
      116,
      Math.round(Math.min(width, height) * 0.135)
    );
    const qrRenderSize = Math.min(
      1024,
      Math.max(512, Math.round(qrCodeSize * effectiveScale * dimensionMultiplier))
    );
    const qrDataUrl = await generateBrandedQrDataUrl(absoluteQrUrl, {
      size: qrRenderSize,
      fgColor: qrPalette.fgColor,
      fgColorEnd: qrPalette.eyeColor,
      eyeColor: qrPalette.eyeColor,
      bgColor: '#FFFFFF',
      quietZoneModules: 4,
      cornerRadius: 0,
      logoVariant: 'fan',
    });
    const qrImg = await loadImageForCanvas(qrDataUrl);
    if (qrImg) {
      const boxPad = 10;
      const labelH = 18;
      const boxW = qrCodeSize + boxPad * 2;
      const boxH = qrCodeSize + boxPad * 2 + labelH;
      const boxX = width - outerPad - boxW;
      const boxY = dividerY - boxH - 14;
      ctx.save();
      ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.96)' : 'rgba(18, 18, 21, 0.92)';
      ctx.strokeStyle = isLight ? 'rgba(24, 22, 19, 0.18)' : 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1.5;
      roundRectPath(ctx, boxX, boxY, boxW, boxH, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      roundRectPath(ctx, boxX + boxPad, boxY + boxPad, qrCodeSize, qrCodeSize, 6);
      ctx.fill();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(qrImg, boxX + boxPad, boxY + boxPad, qrCodeSize, qrCodeSize);

      ctx.font = `600 11px "JetBrains Mono", monospace`;
      ctx.fillStyle = isLight ? 'rgba(24, 22, 19, 0.72)' : 'rgba(255, 255, 255, 0.76)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        (opts.qrLabel || 'SCAN').slice(0, 12),
        boxX + boxW / 2,
        boxY + boxPad + qrCodeSize + 10
      );
      ctx.restore();
      qrRegion = {
        x: boxX,
        y: boxY,
        w: boxW,
        h: boxH,
        url: absoluteQrUrl,
      };
    }
  }

  for (const layer of card.textLayers || []) {
    if (!layer.visible || !layer.text.trim()) continue;
    ctx.save();
    ctx.translate((width * layer.x) / 100, (height * layer.y) / 100);
    ctx.rotate((layer.rotation * Math.PI) / 180);
    const layerFontSize = Math.max(1, (width * layer.fontSize) / 100);
    const fontFamily = getCanvasFontFamily(layer.font, layer.customFontFamily);
    if ('letterSpacing' in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
        `${(width * layer.letterSpacing) / 1000}px`;
    }
    ctx.textBaseline = 'middle';
    const lineHeight = layerFontSize * layer.lineHeight;
    const maxWidth = width * 0.9;
    const lines: Array<Array<{ text: string; style?: CardTextRangeStylePatch }>> = [[]];
    const lineWidths = [0];
    const setRunFont = (style?: CardTextRangeStylePatch) => {
      const baseWeight = layer.fontWeight || (layer.bold ? 700 : 400);
      const weight = style?.bold === undefined ? baseWeight : style.bold ? 700 : 400;
      ctx.font = `${style?.italic ?? layer.italic ? 'italic ' : ''}${weight} ${layerFontSize}px ${fontFamily}`;
    };

    for (const run of getCardTextRuns(layer.text, layer.textStyles)) {
      const tokens = run.text.match(/\n|[^\S\n]+|[^\s]+/g) || [];
      for (const token of tokens) {
        if (token === '\n') {
          lines.push([]);
          lineWidths.push(0);
          continue;
        }
        setRunFont(run.style);
        const tokenWidth = ctx.measureText(token).width;
        const lineIndex = lines.length - 1;
        if (lineWidths[lineIndex] > 0 && lineWidths[lineIndex] + tokenWidth > maxWidth) {
          lines.push([]);
          lineWidths.push(0);
        }
        const currentLine = lines.length - 1;
        lines[currentLine].push({ text: token, style: run.style });
        lineWidths[currentLine] += tokenWidth;
      }
    }

    const firstLineY = -((lines.length - 1) * lineHeight) / 2;
    for (const [lineIndex, line] of lines.entries()) {
      const y = firstLineY + lineIndex * lineHeight;
      const lineWidth = lineWidths[lineIndex];
      let x =
        layer.align === 'center'
          ? -lineWidth / 2
          : layer.align === 'right'
            ? -lineWidth
            : 0;
      for (const run of line) {
        const style = run.style;
        setRunFont(style);
        const runWidth = ctx.measureText(run.text).width;
        ctx.globalAlpha =
          layer.opacity *
          (style?.opacity ?? 1) *
          (!style?.color ? layer.gradient?.opacity ?? 1 : 1);
        ctx.shadowColor = layer.shadow?.color || 'transparent';
        ctx.shadowBlur = (width * (layer.shadow?.blur || 0)) / 1000;
        ctx.shadowOffsetX = (width * (layer.shadow?.offsetX || 0)) / 1000;
        ctx.shadowOffsetY = (width * (layer.shadow?.offsetY || 0)) / 1000;
        if (style?.highlightColor) {
          ctx.fillStyle = style.highlightColor;
          ctx.fillRect(x - 2, y - lineHeight * 0.42, runWidth + 4, lineHeight * 0.84);
        }

        if (style?.color) {
          ctx.fillStyle = style.color;
        } else if (layer.gradient) {
          if (layer.gradient.type === 'radial') {
            const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, width * 0.45);
            for (const stop of layer.gradient.stops || [
              { color: layer.gradient.from, position: 0 },
              { color: layer.gradient.to, position: 100 },
            ]) {
              gradient.addColorStop(stop.position / 100, stop.color);
            }
            ctx.fillStyle = gradient;
          } else {
            const radians = ((layer.gradient.angle - 90) * Math.PI) / 180;
            const halfWidth = width * 0.45;
            const dx = Math.cos(radians) * halfWidth;
            const dy = Math.sin(radians) * halfWidth;
            const gradient = ctx.createLinearGradient(-dx, -dy, dx, dy);
            for (const stop of layer.gradient.stops || [
              { color: layer.gradient.from, position: 0 },
              { color: layer.gradient.to, position: 100 },
            ]) {
              gradient.addColorStop(stop.position / 100, stop.color);
            }
            ctx.fillStyle = gradient;
          }
        } else {
          ctx.fillStyle = layer.color;
        }
        ctx.textAlign = 'left';
        ctx.shadowColor = layer.shadow?.color || 'transparent';
        if (layer.outline && layer.outline.width > 0) {
          ctx.strokeStyle = layer.outline.color;
          ctx.lineWidth = (width * layer.outline.width) / 1000;
          ctx.strokeText(run.text, x, y, maxWidth);
        }
        ctx.fillText(run.text, x, y, maxWidth);
        if (style?.underline) {
          ctx.strokeStyle = style.color || layer.color;
          ctx.lineWidth = Math.max(1, layerFontSize / 16);
          ctx.beginPath();
          ctx.moveTo(x, y + lineHeight * 0.28);
          ctx.lineTo(x + runWidth, y + lineHeight * 0.28);
          ctx.stroke();
        }
        x += runWidth;
      }
    }
    ctx.restore();
  }

  const format = opts.format || 'png';
  const mimeType =
    format === 'jpg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
  const quality =
    typeof opts.quality === 'number' && Number.isFinite(opts.quality)
      ? Math.min(1, Math.max(0.1, opts.quality))
      : 0.92;
  const dataUrl = canvas.toDataURL(mimeType, quality);
  if (!dataUrl.startsWith(`data:${mimeType};`)) {
    throw new Error(`This browser cannot export ${format.toUpperCase()} images.`);
  }
  return {
    dataUrl,
    width,
    height,
    ctaRegion,
    attributionRegion,
    qrRegion,
  };
}

function drawSealMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  variant: BadgeSealVariant
): void {
  const [viewX, viewY, viewSize] = BADGE_SEAL_VIEWBOX.split(' ').map(Number);
  const scale = size / viewSize;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.translate(-viewX, -viewY);

  const gradient = badgeSealGradient(variant);
  if (gradient) {
    const fill = ctx.createLinearGradient(6, 3, 18, 21);
    fill.addColorStop(0, gradient[0]);
    fill.addColorStop(1, gradient[1]);
    ctx.fillStyle = fill;
  } else {
    ctx.fillStyle = badgeSealFill(variant);
  }
  ctx.fill(new Path2D(BADGE_SEAL_PATH));

  ctx.strokeStyle = badgeSealStroke(variant);
  ctx.lineWidth = BADGE_TICK_STROKE_WIDTH;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(new Path2D(BADGE_TICK_PATH));
  ctx.restore();
}

export async function renderCardToDataUrl(
  card: CardState,
  customWatermarkOrOptions?: string | RenderCardOptions
): Promise<string> {
  const rendered = await renderCardWithRegions(card, customWatermarkOrOptions);
  return rendered.dataUrl;
}

const MAX_UPLOAD_DATA_URL_LENGTH = 3_500_000;

export async function renderCardPngForUpload(
  card: CardState,
  customWatermarkOrOptions?: string | RenderCardOptions
): Promise<string> {
  const baseOptions: RenderCardOptions =
    typeof customWatermarkOrOptions === 'string'
      ? { customWatermark: customWatermarkOrOptions }
      : { ...(customWatermarkOrOptions || {}) };

  const multipliers = [1, 0.75, 0.55, 0.4];
  let lastDataUrl = '';
  for (const multiplier of multipliers) {
    lastDataUrl = await renderCardToDataUrl(card, {
      ...baseOptions,
      format: 'png',
      scale: 1,
      dimensionMultiplier: multiplier,
    });
    if (lastDataUrl.length <= MAX_UPLOAD_DATA_URL_LENGTH) {
      return lastDataUrl;
    }
  }
  return lastDataUrl;
}

function buildDownloadFilename(
  card: CardState,
  ext: string,
  resolutionPreset?: CardExportResolutionPreset
): string {
  const rawQuote = card.quote.trim() || 'Running a milestone beats jogging a few steps';
  const slug = rawQuote
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  const suffix = resolutionPreset === '4k' ? '-4k-hd' : '';
  return `logtocard-${slug || 'card'}${suffix}.${ext}`;
}

function triggerFileDownload(href: string, filename: string): void {
  const link = document.createElement('a');
  link.download = filename;
  link.href = href;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function exportCardToPdf(
  card: CardState,
  customWatermarkOrOptions?: string | RenderCardOptions
): Promise<void> {
  const baseOptions =
    typeof customWatermarkOrOptions === 'string'
      ? { customWatermark: customWatermarkOrOptions }
      : customWatermarkOrOptions || {};
  const rendered = await renderCardWithRegions(card, {
    ...baseOptions,
    format: 'png',
    scale: baseOptions.scale && baseOptions.scale >= 2 ? baseOptions.scale : 2,
  });
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: rendered.width >= rendered.height ? 'landscape' : 'portrait',
    unit: 'px',
    format: [rendered.width, rendered.height],
    hotfixes: ['px_scaling'],
    compress: true,
  });
  doc.setProperties({
    title: card.quote.trim().slice(0, 120) || 'LogToCard Card',
    subject: 'Clickable Editorial Card · LogToCard by Kontyra',
    author: stripAttributionAt(card.author) || 'Kontyra Teams',
    creator: 'LogToCard · Kontyra',
  });
  doc.addImage(
    rendered.dataUrl,
    'PNG',
    0,
    0,
    rendered.width,
    rendered.height,
    undefined,
    'FAST'
  );

  if (rendered.ctaRegion) {
    const r = rendered.ctaRegion;
    doc.link(r.x, r.y, r.w, r.h, { url: r.url });
  }
  doc.link(
    rendered.attributionRegion.x,
    rendered.attributionRegion.y,
    rendered.attributionRegion.w,
    rendered.attributionRegion.h,
    { url: rendered.attributionRegion.url }
  );
  if (rendered.qrRegion) {
    const q = rendered.qrRegion;
    doc.link(q.x, q.y, q.w, q.h, { url: q.url });
  }

  const pdfBlob = doc.output('blob');
  const pdfObjectUrl = URL.createObjectURL(pdfBlob);
  try {
    triggerFileDownload(
      pdfObjectUrl,
      buildDownloadFilename(card, 'pdf', baseOptions.resolutionPreset)
    );
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(pdfObjectUrl), 15000);
  }
}

export async function exportCardToSvg(
  card: CardState,
  customWatermarkOrOptions?: string | RenderCardOptions
): Promise<void> {
  const baseOptions =
    typeof customWatermarkOrOptions === 'string'
      ? { customWatermark: customWatermarkOrOptions }
      : customWatermarkOrOptions || {};
  const rendered = await renderCardWithRegions(card, {
    ...baseOptions,
    format: 'png',
    scale: baseOptions.scale && baseOptions.scale >= 2 ? baseOptions.scale : 2,
  });
  const linkOverlays = [
    rendered.ctaRegion,
    rendered.attributionRegion,
    rendered.qrRegion,
  ]
    .filter((region): region is ExportLinkRegion => Boolean(region))
    .map(
      (region) =>
        `<a href="${escapeXmlAttr(region.url)}" target="_blank" rel="noopener noreferrer"><rect x="${Math.round(region.x)}" y="${Math.round(region.y)}" width="${Math.round(region.w)}" height="${Math.round(region.h)}" fill="transparent" /></a>`
    )
    .join('\n  ');
  const svg = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${rendered.width} ${rendered.height}" width="${rendered.width}" height="${rendered.height}">`,
    `  <title>${escapeXmlAttr(card.quote.trim().slice(0, 120) || 'LogToCard Card')}</title>`,
    `  <image href="${rendered.dataUrl}" x="0" y="0" width="${rendered.width}" height="${rendered.height}" />`,
    `  ${linkOverlays}`,
    `</svg>`,
  ].join('\n');
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);
  try {
    triggerFileDownload(
      objectUrl,
      buildDownloadFilename(card, 'svg', baseOptions.resolutionPreset)
    );
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
}

export async function copyCardImageToClipboard(
  card: CardState,
  customWatermarkOrOptions?: string | RenderCardOptions
): Promise<void> {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    throw new Error('Image clipboard copy is not supported in this browser.');
  }
  const baseOptions =
    typeof customWatermarkOrOptions === 'string'
      ? { customWatermark: customWatermarkOrOptions }
      : customWatermarkOrOptions || {};
  const dataUrl = await renderCardToDataUrl(card, {
    ...baseOptions,
    format: 'png',
  });
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}

export async function exportCardToImage(
  card: CardState,
  customWatermarkOrOptions?: string | RenderCardOptions,
  requestedFormat?: CardExportFormat
): Promise<void> {
  const baseOptions =
    typeof customWatermarkOrOptions === 'string'
      ? { customWatermark: customWatermarkOrOptions }
      : customWatermarkOrOptions || {};
  const format = requestedFormat || baseOptions.format || 'png';
  if (format === 'pdf') {
    await exportCardToPdf(card, baseOptions);
    return;
  }
  if (format === 'svg') {
    await exportCardToSvg(card, baseOptions);
    return;
  }
  const options: RenderCardOptions = { ...baseOptions, format };
  const dataUrl = await renderCardToDataUrl(card, options);
  triggerFileDownload(
    dataUrl,
    buildDownloadFilename(card, format, baseOptions.resolutionPreset)
  );
}

export async function exportCardToPng(
  card: CardState,
  customWatermarkOrOptions?: string | RenderCardOptions
): Promise<void> {
  await exportCardToImage(card, customWatermarkOrOptions, 'png');
}
