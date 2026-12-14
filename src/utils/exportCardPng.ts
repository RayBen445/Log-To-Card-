import { CardFontId, CardState } from '../types/card';

function getCanvasFontFamily(font: CardFontId): string {
  switch (font) {
    case 'serif':
      return '"Playfair Display", Georgia, serif';
    case 'mono':
      return '"JetBrains Mono", monospace';
    case 'book':
      return 'Georgia, "Times New Roman", serif';
    case 'condensed':
      return '"Arial Narrow", Arial, sans-serif';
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

export async function renderCardToDataUrl(
  card: CardState,
  customWatermark?: string
): Promise<string> {
  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }

  const isWide = card.aspectRatio === '16:9';
  const width = isWide ? 1600 : 1200;
  const height = isWide ? 900 : 1200;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }

  // 1. Background fill per theme (pure monochrome + warm archival paper)
  if (card.theme === 'midnight-dark') {
    ctx.fillStyle = '#09090B';
    ctx.fillRect(0, 0, width, height);

    const glow = ctx.createRadialGradient(
      width * 0.18,
      height * 0.15,
      20,
      width * 0.18,
      height * 0.15,
      width * 0.72
    );
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
    glow.addColorStop(0.55, 'rgba(255, 255, 255, 0.02)');
    glow.addColorStop(1, 'rgba(9, 9, 11, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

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

    const orb1 = ctx.createRadialGradient(
      width * 0.82,
      height * 0.18,
      10,
      width * 0.82,
      height * 0.18,
      width * 0.45
    );
    orb1.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
    orb1.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = orb1;
    ctx.fillRect(0, 0, width, height);

    const orb2 = ctx.createRadialGradient(
      width * 0.15,
      height * 0.85,
      10,
      width * 0.15,
      height * 0.85,
      width * 0.45
    );
    orb2.addColorStop(0, 'rgba(161, 161, 170, 0.12)');
    orb2.addColorStop(1, 'rgba(161, 161, 170, 0)');
    ctx.fillStyle = orb2;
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
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.12)';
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
  } else {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = '#09090B';
    ctx.lineWidth = 4;
    ctx.strokeRect(36, 36, width - 72, height - 72);
  }

  const isLight =
    card.theme === 'warm-paper' ||
    card.theme === 'bold-monochrome' ||
    card.theme === 'citrus-pop' ||
    card.theme === 'rose-clay';
  const primaryText =
    card.theme === 'warm-paper'
      ? '#181613'
      : card.theme === 'bold-monochrome'
        ? '#09090B'
        : card.theme === 'citrus-pop'
          ? '#1E2712'
          : card.theme === 'rose-clay'
            ? '#34201E'
            : '#FAFAFA';
  const secondaryText =
    card.theme === 'warm-paper'
      ? '#6A6358'
      : card.theme === 'bold-monochrome'
        ? '#52525B'
        : card.theme === 'citrus-pop'
          ? '#465337'
          : card.theme === 'rose-clay'
            ? '#65443D'
            : card.theme === 'ocean-dusk'
              ? '#CFFAFE'
              : card.theme === 'blueprint'
                ? '#E0F2FE'
                : '#A1A1AA';
  const dividerColor =
    card.theme === 'warm-paper'
      ? 'rgba(24, 22, 19, 0.14)'
      : card.theme === 'bold-monochrome'
        ? 'rgba(9, 9, 11, 0.18)'
        : card.theme === 'citrus-pop'
          ? 'rgba(38, 53, 28, 0.2)'
          : card.theme === 'rose-clay'
            ? 'rgba(81, 51, 45, 0.2)'
            : card.theme === 'ocean-dusk'
              ? 'rgba(207, 250, 254, 0.24)'
              : card.theme === 'blueprint'
                ? 'rgba(224, 242, 254, 0.28)'
                : 'rgba(255, 255, 255, 0.14)';
  const accentColor =
    card.theme === 'warm-paper'
      ? '#3F3A34'
      : card.theme === 'bold-monochrome'
        ? '#09090B'
        : card.theme === 'ocean-dusk'
          ? '#67E8F9'
          : card.theme === 'citrus-pop'
            ? '#506B2A'
            : card.theme === 'blueprint'
              ? '#7DD3FC'
              : card.theme === 'rose-clay'
                ? '#8D5145'
                : '#FAFAFA';

  ctx.save();
  ctx.font = `600 26px "JetBrains Mono", monospace`;
  ctx.fillStyle = isLight ? 'rgba(24, 22, 19, 0.05)' : 'rgba(255, 255, 255, 0.05)';
  ctx.translate(width / 2, height / 2);
  ctx.rotate(-Math.PI / 12);
  for (let y = -height; y <= height; y += 220) {
    for (let x = -width; x <= width; x += 420) {
      ctx.fillText('KONTYRA · LOG IT SHIP IT', x, y);
    }
  }
  ctx.restore();

  const outerPad =
    card.theme === 'glass-gradient' ? (isWide ? 128 : 136) : isWide ? 112 : 116;
  const contentWidth = width - outerPad * 2;
  const fontFamily = getCanvasFontFamily(card.font);
  const rawQuote = card.quote.trim() || 'Running a milestone beats jogging a few steps';

  const charCount = rawQuote.length;
  let fontSize: number;
  if (isWide) {
    if (charCount <= 60) fontSize = card.font === 'mono' ? 52 : 62;
    else if (charCount <= 120) fontSize = card.font === 'mono' ? 42 : 50;
    else if (charCount <= 200) fontSize = card.font === 'mono' ? 34 : 40;
    else fontSize = card.font === 'mono' ? 28 : 34;
  } else {
    if (charCount <= 60) fontSize = card.font === 'mono' ? 54 : 66;
    else if (charCount <= 120) fontSize = card.font === 'mono' ? 44 : 54;
    else if (charCount <= 200) fontSize = card.font === 'mono' ? 36 : 44;
    else fontSize = card.font === 'mono' ? 30 : 36;
  }

  const fontWeight = card.font === 'serif' ? '600' : card.font === 'mono' ? '500' : '600';
  ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
  const lines = wrapText(ctx, rawQuote, contentWidth);
  const lineHeight = Math.round(fontSize * 1.28);

  ctx.fillStyle = accentColor;
  ctx.fillRect(outerPad, outerPad, 44, 5);

  const footerHeight = 84;
  const topSpace = outerPad + 48;
  const bottomSpace = height - outerPad - footerHeight;
  const totalTextHeight = lines.length * lineHeight;
  const startY = Math.max(
    topSpace + fontSize,
    topSpace + (bottomSpace - topSpace - totalTextHeight) / 2 + fontSize * 0.85
  );

  ctx.fillStyle = primaryText;
  ctx.textBaseline = 'alphabetic';
  lines.forEach((line, index) => {
    ctx.fillText(line, outerPad, startY + index * lineHeight);
  });

  const dividerY = height - outerPad - 64;
  ctx.strokeStyle = dividerColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(outerPad, dividerY);
  ctx.lineTo(width - outerPad, dividerY);
  ctx.stroke();

  const authorText = card.author.trim();
  const footerTextY = height - outerPad - 18;

  if (authorText) {
    ctx.font = `500 26px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillStyle = primaryText;
    ctx.fillText(authorText, outerPad, footerTextY);
  } else {
    ctx.font = `500 24px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillStyle = secondaryText;
    ctx.fillText('Captured note', outerPad, footerTextY);
  }

  if (card.showWatermark) {
    const watermark =
      customWatermark && customWatermark.trim()
        ? customWatermark.trim().slice(0, 48)
        : 'LogToCard · Kontyra';
    ctx.font = `500 22px "JetBrains Mono", monospace`;
    ctx.fillStyle = isLight ? 'rgba(24, 22, 19, 0.55)' : 'rgba(255, 255, 255, 0.55)';
    const wmWidth = ctx.measureText(watermark).width;
    ctx.fillText(watermark, width - outerPad - wmWidth, footerTextY);

  }

  return canvas.toDataURL('image/png');
}

export async function exportCardToPng(
  card: CardState,
  customWatermark?: string
): Promise<void> {
  const dataUrl = await renderCardToDataUrl(card, customWatermark);
  const rawQuote = card.quote.trim() || 'Running a milestone beats jogging a few steps';
  const link = document.createElement('a');
  const slug = rawQuote
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  link.download = `logtocard-${slug || 'card'}.png`;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
