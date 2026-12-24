import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  Clock,
  Copy,
  Gift,
  Loader2,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  formatCreditAmount,
  formatCreditLabel,
} from '../types/credits';
import { ScratchFoilStyle, ScratchLogoVariant } from '../services/cardRepository';
import { BrandMark, getBrandMarkSvgMarkup } from './BrandLogo';
import { MOTION_EASE } from './MotionPrimitives';

interface RedeemVoucherScratchCardProps {
  code: string;
  rewardAmount?: number | null;
  active?: boolean;
  remainingUses?: number | null;
  expiresAtMs?: number | null;
  coverPrompt?: string;
  message?: string;
  attribution?: string;
  foilStyle: ScratchFoilStyle;
  logoVariant: ScratchLogoVariant;
  revealed: boolean;
  onReveal: () => void;
  allowReset?: boolean;
  onReset?: () => void;
  isPreview?: boolean;
  isSignedIn?: boolean;
  redeeming?: boolean;
  redeemResult?: { kind: 'success' | 'error'; text: string } | null;
  onRedeem?: () => void;
  onSignInToRedeem?: () => void;
  onOpenWallet?: () => void;
}

interface VoucherPalette {
  foilStart: string;
  foilMid: string;
  foilEnd: string;
  sheen: string;
  ink: string;
  subInk: string;
  accentHex: string;
  ticketSurface: string;
  ticketBorder: string;
}

const VOUCHER_PALETTES: Record<ScratchFoilStyle, VoucherPalette> = {
  brass: {
    foilStart: '#C99E32',
    foilMid: '#F8E7AD',
    foilEnd: '#9E781C',
    sheen: 'rgba(255,250,224,0.45)',
    ink: '#1A1405',
    subInk: 'rgba(26,20,5,0.72)',
    accentHex: '#D4AF37',
    ticketSurface: 'from-[#17140D] via-[#11100C] to-[#0A0908]',
    ticketBorder: 'border-amber-400/35',
  },
  silver: {
    foilStart: '#C8C8CE',
    foilMid: '#F4F4F6',
    foilEnd: '#9696A1',
    sheen: 'rgba(255,255,255,0.52)',
    ink: '#09090B',
    subInk: 'rgba(9,9,11,0.68)',
    accentHex: '#D4D4D8',
    ticketSurface: 'from-[#17171A] via-[#111114] to-[#09090B]',
    ticketBorder: 'border-zinc-300/30',
  },
  obsidian: {
    foilStart: '#222226',
    foilMid: '#37373F',
    foilEnd: '#0D0D10',
    sheen: 'rgba(255,255,255,0.12)',
    ink: '#FAFAFA',
    subInk: 'rgba(250,250,250,0.68)',
    accentHex: '#A1A1AA',
    ticketSurface: 'from-[#121215] via-[#0E0E11] to-[#070709]',
    ticketBorder: 'border-white/20',
  },
  sparkle: {
    foilStart: '#28283A',
    foilMid: '#454560',
    foilEnd: '#14141E',
    sheen: 'rgba(226,232,240,0.22)',
    ink: '#FFFFFF',
    subInk: 'rgba(255,255,255,0.76)',
    accentHex: '#C4B5FD',
    ticketSurface: 'from-[#151420] via-[#100F18] to-[#09080E]',
    ticketBorder: 'border-violet-300/30',
  },
  'rose-gold': {
    foilStart: '#D8A392',
    foilMid: '#F7DFD7',
    foilEnd: '#A96F5E',
    sheen: 'rgba(255,244,240,0.45)',
    ink: '#261410',
    subInk: 'rgba(38,20,16,0.7)',
    accentHex: '#E8A594',
    ticketSurface: 'from-[#1C1211] via-[#140D0C] to-[#0B0707]',
    ticketBorder: 'border-rose-300/35',
  },
  emerald: {
    foilStart: '#0E3A2B',
    foilMid: '#1C5B45',
    foilEnd: '#072219',
    sheen: 'rgba(243,213,165,0.16)',
    ink: '#F7E7C6',
    subInk: 'rgba(247,231,198,0.76)',
    accentHex: '#34D399',
    ticketSurface: 'from-[#0D1E18] via-[#091612] to-[#060E0B]',
    ticketBorder: 'border-emerald-400/35',
  },
};

export const RedeemVoucherScratchCard: React.FC<RedeemVoucherScratchCardProps> = ({
  code,
  rewardAmount,
  active = true,
  remainingUses,
  expiresAtMs,
  coverPrompt,
  message,
  attribution,
  foilStyle,
  logoVariant,
  revealed,
  onReveal,
  allowReset = false,
  onReset,
  isPreview = false,
  isSignedIn = false,
  redeeming = false,
  redeemResult = null,
  onRedeem,
  onSignInToRedeem,
  onOpenWallet,
}) => {
  const palette = VOUCHER_PALETTES[foilStyle] || VOUCHER_PALETTES.brass;
  const foilContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const strokeCountRef = useRef(0);
  const [progressPct, setProgressPct] = useState(0);
  const [copied, setCopied] = useState(false);

  const rewardNumber =
    typeof rewardAmount === 'number' && Number.isFinite(rewardAmount) && rewardAmount > 0
      ? rewardAmount
      : null;
  const isMicroDrop = rewardNumber !== null && rewardNumber < 1;
  const isExpired = typeof expiresAtMs === 'number' && expiresAtMs <= Date.now();
  const isExhausted = typeof remainingUses === 'number' && remainingUses <= 0;
  const isUnavailable = !active || isExpired || isExhausted;
  const isRedeemed = redeemResult?.kind === 'success';

  const paintFoil = useCallback(() => {
    const container = foilContainerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas || revealed) return;

    const width = Math.max(220, Math.round(container.clientWidth));
    const height = Math.max(88, Math.round(container.clientHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';

    // Metallic gradient strip
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, palette.foilStart);
    grad.addColorStop(0.4, palette.foilMid);
    grad.addColorStop(0.7, palette.foilStart);
    grad.addColorStop(1, palette.foilEnd);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Diagonal brushed metallic sheen
    ctx.strokeStyle = palette.sheen;
    ctx.lineWidth = 1;
    for (let i = -height; i < width + height; i += 10) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i - height * 0.65, height);
      ctx.stroke();
    }

    // Security ticket guilloche border
    ctx.strokeStyle = palette.subInk;
    ctx.globalAlpha = 0.22;
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.25;
    ctx.strokeRect(7, 7, width - 14, height - 14);
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    // Embossed brand emblem on left
    const logoSvg = getBrandMarkSvgMarkup(logoVariant, palette.ink, 36);
    const img = new Image();
    img.onload = () => {
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 0.8;
      ctx.drawImage(img, 18, height / 2 - 14, 28, 28);
      ctx.restore();
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(logoSvg)}`;

    // Center prompt
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.ink;
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.fillText('SCRATCH TO UNLOCK CODE', width / 2 + 8, height / 2 - 8);
    ctx.fillStyle = palette.subInk;
    ctx.font = '500 11px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('Rub foil to reveal · click code to redeem', width / 2 + 8, height / 2 + 12);

    ctx.restore();
  }, [palette, logoVariant, revealed]);

  useEffect(() => {
    if (revealed) {
      setProgressPct(100);
      return;
    }
    setProgressPct(0);
    strokeCountRef.current = 0;
    const raf = window.requestAnimationFrame(paintFoil);
    return () => window.cancelAnimationFrame(raf);
  }, [revealed, paintFoil]);

  useEffect(() => {
    if (revealed) return;
    const node = foilContainerRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => paintFoil());
    ro.observe(node);
    return () => ro.disconnect();
  }, [revealed, paintFoil]);

  const measureProgress = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || revealed) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const { width, height } = canvas;
    if (width === 0 || height === 0) return;
    const data = ctx.getImageData(0, 0, width, height).data;
    let total = 0;
    let cleared = 0;
    for (let i = 3; i < data.length; i += 32) {
      total += 1;
      if (data[i] < 110) cleared += 1;
    }
    const pct = total > 0 ? Math.min(100, Math.round((cleared / total) * 100)) : 0;
    setProgressPct(pct);
    if (pct >= 38) {
      onReveal();
    }
  }, [revealed, onReveal]);

  const scratchAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || revealed) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (clientX - rect.left) * scaleX;
    const y = (clientY - rect.top) * scaleY;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(42, rect.width * 0.14) * scaleX;
    ctx.beginPath();
    if (lastPointRef.current) {
      ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
      ctx.lineTo(x, y);
      ctx.stroke();
    } else {
      ctx.arc(x, y, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    lastPointRef.current = { x, y };
    strokeCountRef.current += 1;
    if (strokeCountRef.current % 4 === 0) {
      measureProgress();
    }
  };

  const handleCodeClick = () => {
    if (!revealed || redeeming || isRedeemed || isPreview || isUnavailable) return;
    if (isSignedIn) {
      onRedeem?.();
    } else {
      onSignInToRedeem?.();
    }
  };

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    void navigator.clipboard.writeText(code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="w-full max-w-xl mx-auto">
      {/* Perforated Metallic Credit Voucher Ticket */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: MOTION_EASE }}
        className={`relative overflow-hidden rounded-3xl border bg-gradient-to-br ${palette.ticketSurface} ${palette.ticketBorder} text-white shadow-[0_24px_60px_-20px_rgba(0,0,0,0.65)]`}
      >
        {/* Top subtle foil rim highlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none h-1 w-full opacity-80"
          style={{
            background: `linear-gradient(90deg, ${palette.foilStart}, ${palette.foilMid}, ${palette.foilEnd})`,
          }}
        />

        {/* Ticket semicircular perforated notches */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -left-3.5 top-1/2 h-7 w-7 -translate-y-1/2 rounded-full border border-white/10 bg-[#F4F4F5] dark:bg-[#09090B]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-3.5 top-1/2 h-7 w-7 -translate-y-1/2 rounded-full border border-white/10 bg-[#F4F4F5] dark:bg-[#09090B]"
        />

        {/* Top Voucher Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-5 pb-4 sm:px-8 sm:pt-6">
          <div className="inline-flex items-center gap-2">
            <span
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/10"
              style={{ color: palette.accentHex }}
            >
              <Gift className="h-4 w-4" />
            </span>
            <div>
              <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-white/60">
                Credit Voucher Drop
              </div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                <BrandMark variant={logoVariant} size={13} className="!text-white" />
                <span>LogToCard</span>
              </div>
            </div>
          </div>

          <div className="text-right">
            <div
              className="inline-flex items-center gap-1 rounded-full border px-3 py-1 font-mono text-xs font-bold tabular-nums"
              style={{
                borderColor: `${palette.accentHex}55`,
                backgroundColor: `${palette.accentHex}18`,
                color: palette.accentHex,
              }}
            >
              <Sparkles className="h-3 w-3" />
              {rewardNumber !== null
                ? `+${formatCreditLabel(rewardNumber)}`
                : 'CREDIT GIFT'}
            </div>
            {isMicroDrop && (
              <div className="mt-1 font-mono text-[10px] uppercase tracking-wider text-white/45">
                Micro Drop Edition
              </div>
            )}
          </div>
        </div>

        {/* Copy / Headline */}
        <div className="px-6 pb-4 sm:px-8">
          <h2 className="text-lg sm:text-xl font-bold tracking-tight text-white">
            {coverPrompt ||
              (rewardNumber !== null
                ? `Scratch to claim +${formatCreditLabel(rewardNumber)}`
                : 'Scratch to unlock your credit code')}
          </h2>
          {message && (
            <p className="mt-1 text-xs sm:text-sm leading-relaxed text-white/65">
              {message}
            </p>
          )}
        </div>

        {/* Dashed Perforated Tear Line */}
        <div className="relative mx-5 flex items-center" aria-hidden="true">
          <div className="w-full border-t border-dashed border-white/20" />
        </div>

        {/* Scratch Window + Click-Code-To-Redeem Zone */}
        <div className="px-6 py-5 sm:px-8 sm:py-6 space-y-3">
          <div
            ref={foilContainerRef}
            className={`relative min-h-[108px] w-full overflow-hidden rounded-2xl border select-none ${
              revealed
                ? isRedeemed
                  ? 'border-emerald-400/50 bg-emerald-500/10'
                  : 'border-white/25 bg-white/[0.06]'
                : 'border-white/20 bg-zinc-900'
            }`}
          >
            {/* Revealed clickable redeem code */}
            <div className="flex min-h-[108px] flex-col items-center justify-center px-4 py-4 text-center">
              <button
                type="button"
                onClick={handleCodeClick}
                disabled={redeeming || isRedeemed || isPreview || isUnavailable}
                aria-label={
                  isRedeemed
                    ? `Redeemed code ${code}`
                    : isPreview
                      ? `Preview code ${code}`
                      : `Click to redeem code ${code}`
                }
                className={`group relative inline-flex max-w-full flex-col items-center gap-1 rounded-xl px-4 py-2 transition-all focus:outline-none focus:ring-2 focus:ring-white/40 ${
                  !revealed || isPreview || isUnavailable || isRedeemed
                    ? 'cursor-default'
                    : 'cursor-pointer hover:bg-white/10 active:scale-[0.98]'
                }`}
              >
                <span className="font-mono text-xl sm:text-3xl font-extrabold tracking-[0.14em] text-white break-all">
                  {code}
                </span>
                <span
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.14em]"
                  style={{
                    color: isRedeemed
                      ? '#6EE7B7'
                      : isUnavailable
                        ? '#FCD34D'
                        : palette.accentHex,
                  }}
                >
                  {redeeming ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Redeeming…
                    </>
                  ) : isRedeemed ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Redeemed!
                    </>
                  ) : isPreview ? (
                    'Preview · Recipients click code to redeem'
                  ) : isExpired ? (
                    'This voucher code has expired'
                  ) : isExhausted ? (
                    'All claims have been used'
                  ) : !active ? (
                    'This voucher is currently paused'
                  ) : isSignedIn ? (
                    'Click code to redeem instantly'
                  ) : (
                    'Click code to sign in & redeem'
                  )}
                </span>
              </button>

              {revealed && (
                <button
                  type="button"
                  onClick={handleCopy}
                  title="Copy redeem code"
                  className="absolute right-2.5 top-2.5 inline-flex h-8 items-center gap-1 rounded-lg border border-white/15 bg-black/40 px-2 font-mono text-[10px] text-white/75 hover:bg-white/15 hover:text-white cursor-pointer"
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              )}
            </div>

            {/* Interactive Metallic Foil Overlay */}
            {!revealed && (
              <canvas
                ref={canvasRef}
                role="img"
                aria-label="Scratchable metallic foil hiding a redeem code"
                onPointerDown={(e) => {
                  isDrawingRef.current = true;
                  lastPointRef.current = null;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  scratchAt(e.clientX, e.clientY);
                }}
                onPointerMove={(e) => {
                  if (!isDrawingRef.current) return;
                  scratchAt(e.clientX, e.clientY);
                }}
                onPointerUp={() => {
                  isDrawingRef.current = false;
                  lastPointRef.current = null;
                  measureProgress();
                }}
                onPointerCancel={() => {
                  isDrawingRef.current = false;
                  lastPointRef.current = null;
                }}
                className="absolute inset-0 h-full w-full touch-none cursor-grab active:cursor-grabbing"
              />
            )}
          </div>

          {/* Redemption Result Banner */}
          {redeemResult && (
            <div
              role={redeemResult.kind === 'error' ? 'alert' : 'status'}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                redeemResult.kind === 'success'
                  ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                  : 'border-amber-400/40 bg-amber-500/15 text-amber-200'
              }`}
            >
              <span>{redeemResult.text}</span>
              {onOpenWallet && redeemResult.kind === 'success' && (
                <button
                  type="button"
                  onClick={onOpenWallet}
                  className="underline underline-offset-2 font-semibold text-white cursor-pointer whitespace-nowrap"
                >
                  View Credit Wallet
                </button>
              )}
            </div>
          )}

          {/* Voucher Footer Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] font-mono text-white/50">
            <div className="inline-flex flex-wrap items-center gap-2">
              <span>{attribution || '@logtocard · Credits Drop'}</span>
              {typeof remainingUses === 'number' && !isUnavailable && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {remainingUses} claim{remainingUses === 1 ? '' : 's'} left
                  </span>
                </>
              )}
              {expiresAtMs && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    Ends {new Date(expiresAtMs).toLocaleDateString()}
                  </span>
                </>
              )}
              {rewardNumber !== null && !revealed && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Value +{formatCreditAmount(rewardNumber)}</span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              {!revealed ? (
                <>
                  <span className="tabular-nums">{progressPct}%</span>
                  <button
                    type="button"
                    onClick={onReveal}
                    className="rounded-md border border-white/15 bg-white/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white hover:bg-white/20 cursor-pointer"
                  >
                    Reveal
                  </button>
                </>
              ) : (
                allowReset &&
                onReset && (
                  <button
                    type="button"
                    onClick={onReset}
                    className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white hover:bg-white/20 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset Foil
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
