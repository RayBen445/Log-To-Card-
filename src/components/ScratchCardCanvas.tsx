import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Eye, RotateCcw, Sparkles } from 'lucide-react';
import { CardState } from '../types/card';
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

const FOIL_PALETTES: Record<
  ScratchFoilStyle,
  {
    bgStart: string;
    bgMid: string;
    bgEnd: string;
    sheenColor: string;
    inkColor: string;
    subInkColor: string;
    emblemBg: string;
    emblemBorder: string;
  }
> = {
  silver: {
    bgStart: '#D4D4D8',
    bgMid: '#F4F4F5',
    bgEnd: '#A1A1AA',
    sheenColor: 'rgba(255,255,255,0.42)',
    inkColor: '#09090B',
    subInkColor: 'rgba(9,9,11,0.68)',
    emblemBg: 'rgba(255,255,255,0.75)',
    emblemBorder: 'rgba(9,9,11,0.2)',
  },
  brass: {
    bgStart: '#D4AF37',
    bgMid: '#F5E199',
    bgEnd: '#A88220',
    sheenColor: 'rgba(255,250,220,0.44)',
    inkColor: '#181408',
    subInkColor: 'rgba(24,20,8,0.72)',
    emblemBg: 'rgba(255,248,225,0.74)',
    emblemBorder: 'rgba(24,20,8,0.24)',
  },
  obsidian: {
    bgStart: '#18181B',
    bgMid: '#27272A',
    bgEnd: '#09090B',
    sheenColor: 'rgba(255,255,255,0.1)',
    inkColor: '#FAFAFA',
    subInkColor: 'rgba(250,250,250,0.7)',
    emblemBg: 'rgba(255,255,255,0.08)',
    emblemBorder: 'rgba(255,255,255,0.24)',
  },
  sparkle: {
    bgStart: '#2E2E38',
    bgMid: '#4C4C5B',
    bgEnd: '#18181F',
    sheenColor: 'rgba(255,255,255,0.26)',
    inkColor: '#FFFFFF',
    subInkColor: 'rgba(255,255,255,0.78)',
    emblemBg: 'rgba(255,255,255,0.14)',
    emblemBorder: 'rgba(255,255,255,0.32)',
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
  const [progressPct, setProgressPct] = useState(0);

  const paintFoil = useCallback(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas || revealed) return;

    const rect = container.getBoundingClientRect();
    const width = Math.max(240, Math.round(rect.width));
    const height = Math.max(200, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';

    const palette = FOIL_PALETTES[foilStyle];
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, palette.bgStart);
    grad.addColorStop(0.45, palette.bgMid);
    grad.addColorStop(1, palette.bgEnd);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Brushed metallic grain & subtle diagonal shimmer stripes
    ctx.strokeStyle = palette.sheenColor;
    ctx.lineWidth = 1;
    for (let i = -height; i < width + height; i += 14) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i - height * 0.55, height);
      ctx.stroke();
    }

    if (foilStyle === 'sparkle') {
      for (let i = 0; i < 64; i += 1) {
        const px = ((Math.sin(i * 41.3) * 0.5 + 0.5) * width);
        const py = ((Math.cos(i * 73.9) * 0.5 + 0.5) * height);
        const r = (i % 3) + 0.9;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.45)' : 'rgba(244,244,245,0.22)';
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Center prompt copy & seal circle
    const centerX = width / 2;
    const centerY = height / 2;
    const sealSize = Math.min(width, height) * 0.24;

    ctx.fillStyle = palette.emblemBg;
    ctx.strokeStyle = palette.emblemBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(centerX, centerY - 28, sealSize * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.inkColor;
    ctx.textAlign = 'center';
    ctx.font = `700 ${Math.max(15, Math.round(width * 0.044))}px "Plus Jakarta Sans", system-ui, sans-serif`;
    const promptLines = wrapCanvasText(ctx, coverPrompt || 'Scratch to reveal', width * 0.76);
    const startTextY = centerY + sealSize * 0.48 + 18;
    promptLines.forEach((line, idx) => {
      ctx.fillText(line, centerX, startTextY + idx * 24);
    });

    ctx.fillStyle = palette.subInkColor;
    ctx.font = `500 ${Math.max(11, Math.round(width * 0.028))}px "JetBrains Mono", monospace`;
    ctx.fillText(
      'SCRATCH FOIL TO REVEAL',
      centerX,
      startTextY + promptLines.length * 24 + 14
    );

    // Draw selected SVG logo emblem in center + corner stamps
    const markup = getBrandMarkSvgMarkup(logoVariant, palette.inkColor, 96);
    const logoImg = new Image();
    logoImg.onload = () => {
      if (!canvasRef.current || revealed) return;
      const drawCtx = canvasRef.current.getContext('2d');
      if (!drawCtx) return;
      drawCtx.save();
      drawCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawCtx.globalCompositeOperation = 'source-over';

      // Subtle corner repeating SVG watermarks
      drawCtx.globalAlpha = 0.14;
      const cornerSize = 22;
      drawCtx.drawImage(logoImg, 18, 18, cornerSize, cornerSize);
      drawCtx.drawImage(logoImg, width - 18 - cornerSize, 18, cornerSize, cornerSize);
      drawCtx.drawImage(logoImg, 18, height - 18 - cornerSize, cornerSize, cornerSize);
      drawCtx.drawImage(logoImg, width - 18 - cornerSize, height - 18 - cornerSize, cornerSize, cornerSize);

      // Crisp center emblem SVG mark
      drawCtx.globalAlpha = 0.96;
      const iconSize = Math.max(30, sealSize * 0.62);
      drawCtx.drawImage(
        logoImg,
        centerX - iconSize / 2,
        centerY - 28 - iconSize / 2,
        iconSize,
        iconSize
      );
      drawCtx.restore();
    };
    logoImg.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;

    ctx.restore();
    setProgressPct(0);
    strokeCountRef.current = 0;
  }, [coverPrompt, foilStyle, logoVariant, revealed]);

  useEffect(() => {
    if (revealed) {
      setProgressPct(100);
      return;
    }
    const frame = window.requestAnimationFrame(() => paintFoil());
    const observer = new ResizeObserver(() => paintFoil());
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
    // Sample every 16th pixel for instant computation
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

  const scratchAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || revealed) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = canvas.width / Math.max(1, rect.width);
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(36, Math.min(54, rect.width * 0.11));

    const prev = lastPointRef.current;
    ctx.beginPath();
    if (prev) {
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(x, y);
      ctx.stroke();
    } else {
      ctx.arc(x, y, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    lastPointRef.current = { x, y };
    strokeCountRef.current += 1;
    if (strokeCountRef.current % 8 === 0) {
      computeClearedRatio();
    }
  };

  return (
    <div className="space-y-3">
      <div
        ref={containerRef}
        className="relative w-full overflow-hidden rounded-2xl border border-zinc-200 dark:border-[#27272A] shadow-xl select-none"
      >
        <CardPreview card={card} pulseKey={revealed ? 1 : 0} />

        {/* Interactive Scratch Foil Layer */}
        <motion.canvas
          ref={canvasRef}
          aria-label="Scratch-off foil overlay"
          animate={revealed ? { opacity: 0, scale: 1.02 } : { opacity: 1, scale: 1 }}
          transition={{ duration: 0.36, ease: MOTION_EASE }}
          onPointerDown={(e) => {
            if (revealed) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            isDrawingRef.current = true;
            lastPointRef.current = null;
            scratchAt(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (!isDrawingRef.current || revealed) return;
            scratchAt(e.clientX, e.clientY);
          }}
          onPointerUp={() => {
            if (!isDrawingRef.current) return;
            isDrawingRef.current = false;
            lastPointRef.current = null;
            computeClearedRatio();
          }}
          onPointerCancel={() => {
            isDrawingRef.current = false;
            lastPointRef.current = null;
          }}
          className={`absolute inset-0 z-20 h-full w-full touch-none ${
            revealed ? 'pointer-events-none' : 'cursor-crosshair'
          }`}
        />
      </div>

      {/* Status + Accessibility Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="inline-flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
          <Sparkles className="h-3.5 w-3.5 text-zinc-950 dark:text-white" />
          {revealed ? (
            <span className="font-medium text-emerald-700 dark:text-emerald-400">
              Card revealed
            </span>
          ) : (
            <span className="font-mono tabular-nums">
              {progressPct > 0
                ? `${progressPct}% scratched · keep going`
                : 'Drag across foil to scratch'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!revealed && (
            <button
              type="button"
              onClick={onReveal}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" />
              Reveal Now
            </button>
          )}
          {allowReset && revealed && onReset && (
            <button
              type="button"
              onClick={() => {
                setProgressPct(0);
                onReset();
              }}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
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
