import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { RotateCcw, Sparkles } from 'lucide-react';
import { CardState, getCardPixelDimensions } from '../types/card';
import { ScratchFoilStyle, ScratchLogoVariant } from '../services/cardRepository';
import { getBrandMarkSvgMarkup } from './BrandLogo';
import { CardPreview } from './CardPreview';
import { MOTION_EASE } from './MotionPrimitives';

interface ScratchCardCanvasProps {
  card: CardState;
  coverPrompt: string;
  foilStyle: ScratchFoilStyle;
  logoVariant: ScratchLogoVariant;
  revealed: boolean;
  onReveal: () => void;
  allowReset?: boolean;
  onReset?: () => void;
}

interface FoilPalette {
  bgStart: string;
  bgMid: string;
  bgEnd: string;
  highlightRadial: string;
  sheenColor: string;
  frameColor: string;
  inkColor: string;
  subInkColor: string;
  emblemBg: string;
  emblemBorder: string;
  ringColor: string;
  progressTrackClass: string;
  progressFillColor: string;
}

const FOIL_PALETTES: Record<ScratchFoilStyle, FoilPalette> = {
  silver: {
    bgStart: '#D4D4D8',
    bgMid: '#F4F4F5',
    bgEnd: '#9F9FA9',
    highlightRadial: 'rgba(255,255,255,0.62)',
    sheenColor: 'rgba(255,255,255,0.44)',
    frameColor: 'rgba(9,9,11,0.18)',
    inkColor: '#09090B',
    subInkColor: 'rgba(9,9,11,0.66)',
    emblemBg: 'rgba(255,255,255,0.8)',
    emblemBorder: 'rgba(9,9,11,0.22)',
    ringColor: 'rgba(9,9,11,0.12)',
    progressTrackClass: 'bg-zinc-200 dark:bg-zinc-800',
    progressFillColor: '#71717A',
  },
  brass: {
    bgStart: '#C99E32',
    bgMid: '#F6E3A1',
    bgEnd: '#9E781C',
    highlightRadial: 'rgba(255,251,232,0.58)',
    sheenColor: 'rgba(255,248,214,0.42)',
    frameColor: 'rgba(28,22,7,0.24)',
    inkColor: '#191407',
    subInkColor: 'rgba(25,20,7,0.72)',
    emblemBg: 'rgba(255,248,224,0.78)',
    emblemBorder: 'rgba(25,20,7,0.26)',
    ringColor: 'rgba(25,20,7,0.14)',
    progressTrackClass: 'bg-amber-200/70 dark:bg-zinc-800',
    progressFillColor: '#D4AF37',
  },
  obsidian: {
    bgStart: '#18181B',
    bgMid: '#26262C',
    bgEnd: '#09090B',
    highlightRadial: 'rgba(255,255,255,0.11)',
    sheenColor: 'rgba(255,255,255,0.08)',
    frameColor: 'rgba(255,255,255,0.18)',
    inkColor: '#FAFAFA',
    subInkColor: 'rgba(250,250,250,0.68)',
    emblemBg: 'rgba(255,255,255,0.08)',
    emblemBorder: 'rgba(255,255,255,0.24)',
    ringColor: 'rgba(255,255,255,0.12)',
    progressTrackClass: 'bg-zinc-200 dark:bg-zinc-800',
    progressFillColor: '#FAFAFA',
  },
  sparkle: {
    bgStart: '#23232F',
    bgMid: '#3C3C4E',
    bgEnd: '#13131A',
    highlightRadial: 'rgba(226,232,240,0.22)',
    sheenColor: 'rgba(255,255,255,0.2)',
    frameColor: 'rgba(255,255,255,0.22)',
    inkColor: '#FFFFFF',
    subInkColor: 'rgba(255,255,255,0.76)',
    emblemBg: 'rgba(255,255,255,0.12)',
    emblemBorder: 'rgba(255,255,255,0.3)',
    ringColor: 'rgba(255,255,255,0.16)',
    progressTrackClass: 'bg-zinc-200 dark:bg-zinc-800',
    progressFillColor: '#E4E4E7',
  },
  'rose-gold': {
    bgStart: '#D8A392',
    bgMid: '#F5DDD5',
    bgEnd: '#A96F5E',
    highlightRadial: 'rgba(255,244,240,0.58)',
    sheenColor: 'rgba(255,240,234,0.42)',
    frameColor: 'rgba(38,20,16,0.22)',
    inkColor: '#261410',
    subInkColor: 'rgba(38,20,16,0.7)',
    emblemBg: 'rgba(255,244,240,0.76)',
    emblemBorder: 'rgba(38,20,16,0.24)',
    ringColor: 'rgba(38,20,16,0.12)',
    progressTrackClass: 'bg-rose-200/60 dark:bg-zinc-800',
    progressFillColor: '#C58673',
  },
  emerald: {
    bgStart: '#0D3326',
    bgMid: '#184F3C',
    bgEnd: '#071F17',
    highlightRadial: 'rgba(243,213,165,0.22)',
    sheenColor: 'rgba(243,213,165,0.14)',
    frameColor: 'rgba(243,213,165,0.3)',
    inkColor: '#F7E7C6',
    subInkColor: 'rgba(247,231,198,0.74)',
    emblemBg: 'rgba(243,213,165,0.12)',
    emblemBorder: 'rgba(243,213,165,0.36)',
    ringColor: 'rgba(243,213,165,0.18)',
    progressTrackClass: 'bg-emerald-950/20 dark:bg-zinc-800',
    progressFillColor: '#D4B072',
  },
};

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

export const ScratchCardCanvas: React.FC<ScratchCardCanvasProps> = ({
  card,
  coverPrompt,
  foilStyle,
  logoVariant,
  revealed,
  onReveal,
  allowReset = false,
  onReset,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const strokeCountRef = useRef(0);
  const lastPaintedRef = useRef<{
    width: number;
    height: number;
    coverPrompt: string;
    foilStyle: ScratchFoilStyle;
    logoVariant: ScratchLogoVariant;
  } | null>(null);
  const [progressPct, setProgressPct] = useState(0);

  const dims = getCardPixelDimensions(card.aspectRatio, card.customDimensions);
  const isWide = dims.width > dims.height * 1.15;
  const isTall = dims.height > dims.width * 1.15;
  const maxCardWidthClass = isWide
    ? 'max-w-[580px]'
    : isTall
      ? 'max-w-[330px]'
      : 'max-w-[440px]';

  const palette = FOIL_PALETTES[foilStyle] || FOIL_PALETTES.silver;

  const paintFoil = useCallback((force = false) => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas || revealed) return;

    const layoutWidth = container.clientWidth;
    const layoutHeight = container.clientHeight;
    if (layoutWidth < 10 || layoutHeight < 10) return;

    const width = Math.max(220, Math.round(layoutWidth));
    const height = Math.max(180, Math.round(layoutHeight));

    const prev = lastPaintedRef.current;
    if (
      !force &&
      prev &&
      Math.abs(prev.width - width) <= 2 &&
      Math.abs(prev.height - height) <= 2 &&
      prev.coverPrompt === coverPrompt &&
      prev.foilStyle === foilStyle &&
      prev.logoVariant === logoVariant
    ) {
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    lastPaintedRef.current = {
      width,
      height,
      coverPrompt,
      foilStyle,
      logoVariant,
    };

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';

    // Base multi-stop metallic gradient
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, palette.bgStart);
    grad.addColorStop(0.42, palette.bgMid);
    grad.addColorStop(0.75, palette.bgStart);
    grad.addColorStop(1, palette.bgEnd);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Specular lighting sweep
    const radial = ctx.createRadialGradient(
      width * 0.28,
      height * 0.22,
      12,
      width * 0.35,
      height * 0.32,
      Math.max(width, height) * 0.72
    );
    radial.addColorStop(0, palette.highlightRadial);
    radial.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, width, height);

    // Brushed metallic grain
    ctx.strokeStyle = palette.sheenColor;
    ctx.lineWidth = 0.85;
    for (let i = -height; i < width + height; i += 11) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i - height * 0.55, height);
      ctx.stroke();
    }

    // Fine crosshatch / sparkle texture depending on finish
    if (foilStyle === 'sparkle' || foilStyle === 'emerald' || foilStyle === 'brass') {
      const count = foilStyle === 'sparkle' ? 76 : 42;
      for (let i = 0; i < count; i += 1) {
        const px = (Math.sin(i * 41.3 + 0.7) * 0.5 + 0.5) * width;
        const py = (Math.cos(i * 73.9 + 1.1) * 0.5 + 0.5) * height;
        const r = foilStyle === 'sparkle' ? (i % 3) * 0.7 + 0.75 : (i % 2) * 0.55 + 0.6;
        ctx.fillStyle =
          i % 2 === 0
            ? foilStyle === 'emerald'
              ? 'rgba(247,231,198,0.34)'
              : 'rgba(255,255,255,0.4)'
            : 'rgba(255,255,255,0.16)';
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Double recessed luxury foil border + precision corner ticks
    const insetOuter = Math.max(12, Math.round(Math.min(width, height) * 0.04));
    const insetInner = insetOuter + 5;
    ctx.strokeStyle = palette.frameColor;
    ctx.lineWidth = 1;
    ctx.strokeRect(insetOuter, insetOuter, width - insetOuter * 2, height - insetOuter * 2);
    ctx.strokeStyle = palette.ringColor;
    ctx.strokeRect(insetInner, insetInner, width - insetInner * 2, height - insetInner * 2);

    const tickLen = Math.max(10, Math.round(Math.min(width, height) * 0.042));
    ctx.strokeStyle = palette.emblemBorder;
    ctx.lineWidth = 1.5;
    const corners = [
      [insetOuter, insetOuter, 1, 1],
      [width - insetOuter, insetOuter, -1, 1],
      [insetOuter, height - insetOuter, 1, -1],
      [width - insetOuter, height - insetOuter, -1, -1],
    ];
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + dy * tickLen);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + dx * tickLen, cy);
      ctx.stroke();
    }

    // Center embossed medallion & concentric dial ring
    const centerX = width / 2;
    const centerY = height / 2;
    const minSide = Math.min(width, height);
    const sealRadius = Math.max(28, Math.min(52, minSide * 0.145));
    const medallionY = centerY - Math.min(34, minSide * 0.09);

    ctx.strokeStyle = palette.ringColor;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(centerX, medallionY, sealRadius + 9, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle radial tick marks around medallion
    for (let deg = 0; deg < 360; deg += 15) {
      const rad = (deg * Math.PI) / 180;
      const r1 = sealRadius + 4;
      const r2 = deg % 45 === 0 ? sealRadius + 8 : sealRadius + 6;
      ctx.beginPath();
      ctx.moveTo(centerX + Math.cos(rad) * r1, medallionY + Math.sin(rad) * r1);
      ctx.lineTo(centerX + Math.cos(rad) * r2, medallionY + Math.sin(rad) * r2);
      ctx.stroke();
    }

    ctx.fillStyle = palette.emblemBg;
    ctx.strokeStyle = palette.emblemBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(centerX, medallionY, sealRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Prompt typography
    const promptFontSize = Math.max(14, Math.min(22, Math.round(width * 0.044)));
    ctx.fillStyle = palette.inkColor;
    ctx.textAlign = 'center';
    ctx.font = `700 ${promptFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    const promptLines = wrapCanvasText(ctx, coverPrompt || 'Scratch to reveal', width * 0.72);
    const lineStep = Math.round(promptFontSize * 1.28);
    const startTextY = medallionY + sealRadius + Math.max(24, minSide * 0.08);
    promptLines.forEach((line, idx) => {
      ctx.fillText(line, centerX, startTextY + idx * lineStep);
    });

    ctx.fillStyle = palette.subInkColor;
    ctx.font = `500 ${Math.max(10, Math.round(width * 0.025))}px "JetBrains Mono", monospace`;
    ctx.fillText(
      'SCRATCH FOIL TO UNCOVER',
      centerX,
      startTextY + promptLines.length * lineStep + 10
    );

    // Draw selected SVG logo emblem in center medallion
    const markup = getBrandMarkSvgMarkup(logoVariant, palette.inkColor, 96);
    const logoImg = new Image();
    logoImg.onload = () => {
      if (!canvasRef.current || revealed || strokeCountRef.current > 0) return;
      const drawCtx = canvasRef.current.getContext('2d');
      if (!drawCtx) return;
      drawCtx.save();
      drawCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawCtx.globalCompositeOperation = 'source-over';

      // Crisp center emblem SVG mark
      drawCtx.globalAlpha = 0.96;
      const iconSize = Math.max(26, sealRadius * 1.02);
      drawCtx.drawImage(
        logoImg,
        centerX - iconSize / 2,
        medallionY - iconSize / 2,
        iconSize,
        iconSize
      );
      drawCtx.restore();
    };
    logoImg.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;

    ctx.restore();
    setProgressPct(0);
    strokeCountRef.current = 0;
  }, [coverPrompt, foilStyle, logoVariant, palette, revealed]);

  useEffect(() => {
    if (revealed) {
      lastPaintedRef.current = null;
      isDrawingRef.current = false;
      lastPointRef.current = null;
      setProgressPct(100);
      return;
    }
    const frame = window.requestAnimationFrame(() => paintFoil(false));
    const observer = new ResizeObserver(() => paintFoil(false));
    if (containerRef.current) observer.observe(containerRef.current);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [paintFoil, revealed]);

  const computeClearedRatio = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return 0;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return 0;
    const { width, height } = canvas;
    if (!width || !height) return 0;

    const imageData = ctx.getImageData(0, 0, width, height).data;
    let sampled = 0;
    let transparent = 0;
    for (let i = 3; i < imageData.length; i += 64) {
      sampled += 1;
      if (imageData[i] < 40) transparent += 1;
    }
    if (sampled === 0) return 0;
    const ratio = Math.round((transparent / sampled) * 100);
    setProgressPct(ratio);
    if (ratio >= 52 && !revealed) {
      onReveal();
    }
    return ratio;
  }, [onReveal, revealed]);

  useEffect(() => {
    const handleWindowRelease = () => {
      if (!isDrawingRef.current) return;
      isDrawingRef.current = false;
      lastPointRef.current = null;
      computeClearedRatio();
    };
    window.addEventListener('pointerup', handleWindowRelease);
    window.addEventListener('pointercancel', handleWindowRelease);
    return () => {
      window.removeEventListener('pointerup', handleWindowRelease);
      window.removeEventListener('pointercancel', handleWindowRelease);
    };
  }, [computeClearedRatio]);

  const scratchAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || revealed) return;
    if (canvas.width === 0 || canvas.height === 0) {
      paintFoil(true);
    }
    if (canvas.width === 0 || canvas.height === 0) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const brushSize = Math.max(34, Math.min(52, rect.width * 0.11));

    ctx.save();
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = brushSize;

    const prev = lastPointRef.current;
    ctx.beginPath();
    if (prev) {
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(x, y);
      ctx.stroke();
    } else {
      ctx.arc(x, y, brushSize / 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle jagged foil-flake chips along the stroke rim for realism
    for (let k = 0; k < 5; k += 1) {
      const angle = (strokeCountRef.current * 1.9 + k * 1.25) % (Math.PI * 2);
      const dist = brushSize * (0.42 + (k % 3) * 0.12);
      const chipR = 2 + (k % 3) * 1.5;
      ctx.beginPath();
      ctx.arc(x + Math.cos(angle) * dist, y + Math.sin(angle) * dist, chipR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    lastPointRef.current = { x, y };
    strokeCountRef.current += 1;
    if (strokeCountRef.current % 3 === 0) {
      computeClearedRatio();
    }
  };

  return (
    <div className="w-full space-y-3">
      <div
        ref={containerRef}
        className={`relative mx-auto w-full ${maxCardWidthClass} overflow-hidden rounded-xl sm:rounded-2xl shadow-[0_22px_55px_-15px_rgba(0,0,0,0.28)] dark:shadow-[0_26px_65px_-15px_rgba(0,0,0,0.8)] select-none`}
      >
        <CardPreview card={card} pulseKey={revealed ? 1 : 0} interactiveLinks={revealed} />

        {/* Interactive Scratch Foil Layer */}
        <motion.div
          animate={revealed ? { opacity: 0, scale: 1.025 } : { opacity: 1, scale: 1 }}
          transition={{ duration: 0.38, ease: MOTION_EASE }}
          className={`absolute inset-0 z-20 ${revealed ? 'pointer-events-none' : ''}`}
        >
          <canvas
            ref={canvasRef}
            aria-label="Scratch-off foil overlay"
            draggable={false}
            onDragStart={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              if (revealed) return;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Pointer capture is optional in some browsers/iframes
              }
              isDrawingRef.current = true;
              lastPointRef.current = null;
              scratchAt(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (!isDrawingRef.current || revealed) return;
              if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
                isDrawingRef.current = false;
                lastPointRef.current = null;
                computeClearedRatio();
                return;
              }
              scratchAt(e.clientX, e.clientY);
            }}
            onPointerUp={(e) => {
              try {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              } catch {
                // Ignore
              }
              if (!isDrawingRef.current) return;
              isDrawingRef.current = false;
              lastPointRef.current = null;
              computeClearedRatio();
            }}
            onPointerCancel={() => {
              isDrawingRef.current = false;
              lastPointRef.current = null;
            }}
            className={`block h-full w-full touch-none select-none ${
              revealed ? 'pointer-events-none' : 'cursor-crosshair'
            }`}
          />
        </motion.div>
      </div>

      {/* Tactile Foil Progress & Centered Re-seal Control (No instant Reveal Now bypass) */}
      <div className={`mx-auto w-full ${maxCardWidthClass} space-y-2.5 pt-1`}>
        <div className={`h-1 w-full overflow-hidden rounded-full ${palette.progressTrackClass}`}>
          <div
            className="h-full rounded-full transition-all duration-150"
            style={{
              width: `${revealed ? 100 : Math.min(100, Math.round((progressPct / 52) * 100))}%`,
              backgroundColor: palette.progressFillColor,
            }}
          />
        </div>

        <div className="flex flex-col items-center justify-center gap-2.5 text-center text-xs">
          <div className="inline-flex items-center justify-center gap-1.5 text-zinc-600 dark:text-zinc-400">
            <Sparkles className="h-3.5 w-3.5 text-zinc-950 dark:text-white shrink-0" />
            {revealed ? (
              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                Card unlocked
              </span>
            ) : (
              <span className="font-mono tabular-nums">
                {progressPct > 0
                  ? `${progressPct}% scratched · keep going`
                  : 'Rub across the foil to uncover'}
              </span>
            )}
          </div>

          {allowReset && revealed && onReset && (
            <button
              type="button"
              onClick={() => {
                setProgressPct(0);
                onReset();
              }}
              className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-4 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Re-seal Foil
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
