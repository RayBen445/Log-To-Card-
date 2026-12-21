import QRCode from 'qrcode';
import { getBrandMarkSvgMarkup, LogoVariant } from '../components/BrandLogo';

export interface BrandedQrOptions {
  size?: number;
  fgColor?: string;
  fgColorEnd?: string;
  bgColor?: string;
  eyeColor?: string;
  quietZoneModules?: number;
  logoVariant?: LogoVariant;
  showLogo?: boolean;
  cornerRadius?: number;
}

export interface QrColorPalette {
  fgColor: string;
  eyeColor: string;
  swatch: string;
  autoAdjusted?: boolean;
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function normalizeHexColor(input: string | null | undefined): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return null;
}

function hexToRgb(hex: string): Rgb {
  const clean = normalizeHexColor(hex) || '#09090B';
  return {
    r: parseInt(clean.slice(1, 3), 16),
    g: parseInt(clean.slice(3, 5), 16),
    b: parseInt(clean.slice(5, 7), 16),
  };
}

function rgbToHex({ r, g, b }: Rgb): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function rgbToHsl({ r, g, b }: Rgb): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  const l = (max + min) / 2;
  let s = 0;

  if (d !== 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }

  return { h, s, l };
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const hn = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = l - c / 2;
  let rn = 0;
  let gn = 0;
  let bn = 0;

  if (hn < 60) [rn, gn, bn] = [c, x, 0];
  else if (hn < 120) [rn, gn, bn] = [x, c, 0];
  else if (hn < 180) [rn, gn, bn] = [0, c, x];
  else if (hn < 240) [rn, gn, bn] = [0, x, c];
  else if (hn < 300) [rn, gn, bn] = [x, 0, c];
  else [rn, gn, bn] = [c, 0, x];

  return {
    r: (rn + m) * 255,
    g: (gn + m) * 255,
    b: (bn + m) * 255,
  };
}

function relativeLuminance({ r, g, b }: Rgb): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

function darkenUntilContrast(
  hex: string,
  bgHex: string,
  minContrast: number,
  maxLightnessCap = 0.42
): { hex: string; adjusted: boolean } {
  const bgRgb = hexToRgb(bgHex);
  const baseRgb = hexToRgb(hex);
  const hsl = rgbToHsl(baseRgb);

  if (contrastRatio(baseRgb, bgRgb) >= minContrast) {
    return { hex: rgbToHex(baseRgb), adjusted: false };
  }

  let l = Math.min(hsl.l, maxLightnessCap);
  const s = hsl.s < 0.08 ? hsl.s : Math.min(0.88, Math.max(hsl.s, 0.45));
  let candidate = hslToRgb(hsl.h, s, l);
  while (contrastRatio(candidate, bgRgb) < minContrast && l > 0.06) {
    l -= 0.025;
    candidate = hslToRgb(hsl.h, s, l);
  }
  return { hex: rgbToHex(candidate), adjusted: true };
}

/**
 * Turns any hex color (extracted from an image, foil theme, or custom picker)
 * into a cohesive, high-contrast QR palette that stays reliably scannable.
 */
export function deriveScanSafeQrPalette(
  rawHex: string,
  bgHex = '#FFFFFF'
): QrColorPalette {
  const normalized = normalizeHexColor(rawHex) || '#09090B';
  const baseHsl = rgbToHsl(hexToRgb(normalized));

  // Very desaturated neutrals stay crisp obsidian so they never look muddy
  if (baseHsl.s < 0.09) {
    return {
      fgColor: '#09090B',
      eyeColor: '#27272A',
      swatch: baseHsl.l > 0.72 ? '#52525B' : normalized,
      autoAdjusted: baseHsl.l > 0.55,
    };
  }

  const fgResult = darkenUntilContrast(normalized, bgHex, 5.2, 0.36);
  // Finder eyes sit a touch brighter/richer than modules for a tailored two-tone finish
  const eyeSeed = rgbToHex(
    hslToRgb(
      baseHsl.h,
      Math.min(0.92, Math.max(baseHsl.s, 0.58)),
      Math.min(0.46, Math.max(0.28, baseHsl.l))
    )
  );
  const eyeResult = darkenUntilContrast(eyeSeed, bgHex, 4.1, 0.46);

  return {
    fgColor: fgResult.hex,
    eyeColor: eyeResult.hex,
    swatch: normalized,
    autoAdjusted: fgResult.adjusted,
  };
}

/**
 * Samples a dominant color from an image (avatar or cover photo) on a tiny
 * offscreen canvas and returns a scan-safe QR palette. Returns null if the
 * image cannot be read due to CORS or load errors.
 */
export function extractImageQrPalette(
  imageUrl: string,
  bgHex = '#FFFFFF'
): Promise<QrColorPalette | null> {
  if (!imageUrl || typeof document === 'undefined') {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      try {
        const sampleSize = 32;
        const canvas = document.createElement('canvas');
        canvas.width = sampleSize;
        canvas.height = sampleSize;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, sampleSize, sampleSize);
        const { data } = ctx.getImageData(0, 0, sampleSize, sampleSize);

        // 12 hue buckets weighted by vibrancy so background walls/shadows don't dominate
        const buckets = Array.from({ length: 12 }, () => ({
          weight: 0,
          r: 0,
          g: 0,
          b: 0,
        }));
        let fallbackWeight = 0;
        let fr = 0;
        let fg = 0;
        let fb = 0;

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 180) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];

          fallbackWeight += 1;
          fr += r;
          fg += g;
          fb += b;

          const { h, s, l } = rgbToHsl({ r, g, b });
          // Skip near-white highlights, crushed blacks, and flat grays
          if (l < 0.08 || l > 0.92 || s < 0.16) continue;

          const bucketIndex = Math.floor(h / 30) % 12;
          const midtoneBias = 1 - Math.abs(l - 0.48) * 1.4;
          const weight = Math.max(0.1, s * s * Math.max(0.25, midtoneBias));
          const bucket = buckets[bucketIndex];
          bucket.weight += weight;
          bucket.r += r * weight;
          bucket.g += g * weight;
          bucket.b += b * weight;
        }

        let best = buckets[0];
        for (const bucket of buckets) {
          if (bucket.weight > best.weight) best = bucket;
        }

        let dominantHex: string;
        if (best && best.weight > 0.5) {
          dominantHex = rgbToHex({
            r: best.r / best.weight,
            g: best.g / best.weight,
            b: best.b / best.weight,
          });
        } else if (fallbackWeight > 0) {
          dominantHex = rgbToHex({
            r: fr / fallbackWeight,
            g: fg / fallbackWeight,
            b: fb / fallbackWeight,
          });
        } else {
          resolve(null);
          return;
        }

        resolve(deriveScanSafeQrPalette(dominantHex, bgHex));
      } catch {
        // Likely tainted canvas (CORS)
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = imageUrl;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function isInFinderPattern(row: number, col: number, count: number): boolean {
  const inTopLeft = row < 7 && col < 7;
  const inTopRight = row < 7 && col >= count - 7;
  const inBottomLeft = row >= count - 7 && col < 7;
  return inTopLeft || inTopRight || inBottomLeft;
}

function loadSvgAsImage(svgMarkup: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const encoded = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = encoded;
  });
}

function drawFinderEye(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  moduleSize: number,
  eyeColor: string,
  bgColor: string
) {
  const outer = moduleSize * 7;
  const innerCut = moduleSize * 5;
  const dot = moduleSize * 3;

  // Outer rounded frame
  ctx.fillStyle = eyeColor;
  drawRoundedRect(ctx, x, y, outer, outer, moduleSize * 1.75);
  ctx.fill();

  // Inner cutout
  ctx.fillStyle = bgColor;
  drawRoundedRect(
    ctx,
    x + moduleSize,
    y + moduleSize,
    innerCut,
    innerCut,
    moduleSize * 1.1
  );
  ctx.fill();

  // Center rounded dot
  ctx.fillStyle = eyeColor;
  drawRoundedRect(
    ctx,
    x + moduleSize * 2,
    y + moduleSize * 2,
    dot,
    dot,
    moduleSize * 0.85
  );
  ctx.fill();
}

/**
 * Generates a high-contrast, branded LogToCard QR code data URL with rounded
 * modules, custom rounded finder eyes, optional two-tone gradient, and a
 * centered brand mark. Uses error correction level 'H' (30%) for reliability.
 */
export async function generateBrandedQrDataUrl(
  url: string,
  options: BrandedQrOptions = {}
): Promise<string> {
  const size = options.size ?? 440;
  const bgColor = options.bgColor ?? '#FFFFFF';
  const fgColor = options.fgColor ?? '#09090B';
  const fgColorEnd = options.fgColorEnd;
  const eyeColor = options.eyeColor ?? fgColor;
  const quietZone = options.quietZoneModules ?? 2;
  const logoVariant: LogoVariant = options.logoVariant ?? 'fan';
  const showLogo = options.showLogo !== false;
  const cornerRadius = options.cornerRadius ?? Math.round(size * 0.06);

  const qr = QRCode.create(url, { errorCorrectionLevel: 'H' });
  const moduleCount = qr.modules.size;
  const totalModules = moduleCount + quietZone * 2;
  const moduleSize = size / totalModules;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return QRCode.toDataURL(url, {
      width: size,
      margin: quietZone,
      color: { dark: fgColor, light: bgColor },
      errorCorrectionLevel: 'H',
    });
  }

  // Clean background plate
  ctx.fillStyle = bgColor;
  if (cornerRadius > 0) {
    drawRoundedRect(ctx, 0, 0, size, size, cornerRadius);
    ctx.fill();
  } else {
    ctx.fillRect(0, 0, size, size);
  }

  // Center logo exclusion box (keeps modules cleanly cleared around the emblem)
  const logoPlateSize = showLogo ? Math.round(size * 0.21) : 0;
  const logoPadModules = 0.55;
  const logoHalf = logoPlateSize / 2 + moduleSize * logoPadModules;
  const center = size / 2;

  // Draw rounded data modules (solid or gentle diagonal gradient)
  if (fgColorEnd && fgColorEnd.toUpperCase() !== fgColor.toUpperCase()) {
    const modGrad = ctx.createLinearGradient(0, 0, size, size);
    modGrad.addColorStop(0, fgColor);
    modGrad.addColorStop(1, fgColorEnd);
    ctx.fillStyle = modGrad;
  } else {
    ctx.fillStyle = fgColor;
  }
  const dotSize = moduleSize * 0.86;
  const dotOffset = (moduleSize - dotSize) / 2;
  const dotRadius = dotSize * 0.34;

  for (let row = 0; row < moduleCount; row += 1) {
    for (let col = 0; col < moduleCount; col += 1) {
      if (!qr.modules.get(row, col)) continue;
      if (isInFinderPattern(row, col, moduleCount)) continue;

      const cx = (col + quietZone + 0.5) * moduleSize;
      const cy = (row + quietZone + 0.5) * moduleSize;
      if (
        showLogo &&
        Math.abs(cx - center) < logoHalf &&
        Math.abs(cy - center) < logoHalf
      ) {
        continue;
      }

      const x = (col + quietZone) * moduleSize + dotOffset;
      const y = (row + quietZone) * moduleSize + dotOffset;
      drawRoundedRect(ctx, x, y, dotSize, dotSize, dotRadius);
      ctx.fill();
    }
  }

  // Draw the three rounded finder eyes
  const offset = quietZone * moduleSize;
  drawFinderEye(ctx, offset, offset, moduleSize, eyeColor, bgColor);
  drawFinderEye(
    ctx,
    offset + (moduleCount - 7) * moduleSize,
    offset,
    moduleSize,
    eyeColor,
    bgColor
  );
  drawFinderEye(
    ctx,
    offset,
    offset + (moduleCount - 7) * moduleSize,
    moduleSize,
    eyeColor,
    bgColor
  );

  // Draw centered LogToCard brand mark inside a crisp rounded tile
  if (showLogo) {
    const plateX = center - logoPlateSize / 2;
    const plateY = center - logoPlateSize / 2;
    const plateRadius = Math.round(logoPlateSize * 0.28);

    ctx.fillStyle = eyeColor;
    drawRoundedRect(ctx, plateX, plateY, logoPlateSize, logoPlateSize, plateRadius);
    ctx.fill();

    const markSize = Math.round(logoPlateSize * 0.68);
    const svg = getBrandMarkSvgMarkup(logoVariant, bgColor, markSize);
    const markImg = await loadSvgAsImage(svg);
    if (markImg) {
      ctx.drawImage(
        markImg,
        center - markSize / 2,
        center - markSize / 2,
        markSize,
        markSize
      );
    }
  }

  return canvas.toDataURL('image/png');
}
