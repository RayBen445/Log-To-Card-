import React from 'react';
import { motion } from 'motion/react';
import {
  CARD_FONTS,
  CARD_THEMES,
  CardOwnerBadge,
  CardState,
  getCardPixelDimensions,
  getCardTextRuns,
  resolveCardLayout,
  sanitizeSafeCardHref,
  sanitizeSafeImageUrl,
  stripAttributionAt,
} from '../types/card';
import { CardShapeView } from './CardShapeView';
import { MOTION_BASE, MOTION_EASE } from './MotionPrimitives';
import { VerifiedBadge } from './VerifiedBadge';
import { resolveCardOwnerSeal } from '../utils/cardOwnerSeal';

interface CardPreviewProps {
  card: CardState;
  pulseKey: number;
  customWatermark?: string;
  brandName?: string;
  brandAccentColor?: string;
  brandLogoUrl?: string;
  ownerBadge?: CardOwnerBadge;
  interactiveLinks?: boolean;
  ctaHref?: string;
  attributionHref?: string;
}

const SNOW_PARTICLES = Array.from({ length: 28 }, (_, i) => {
  const seed = (n: number) => {
    const x = Math.sin(i * 91.7 + n * 173.3) * 43758.5453;
    return x - Math.floor(x);
  };
  return {
    id: i,
    left: `${(seed(1) * 96 + 2).toFixed(1)}%`,
    top: `${(seed(2) * 94 + 3).toFixed(1)}%`,
    size: Math.round(2 + seed(3) * 4),
    opacity: Number((0.18 + seed(4) * 0.4).toFixed(2)),
    duration: `${(6.5 + seed(5) * 6).toFixed(1)}s`,
    delay: `${(-seed(6) * 5).toFixed(1)}s`,
    dx: `${((seed(7) - 0.5) * 14).toFixed(1)}px`,
    dy: `${(-6 - seed(8) * 12).toFixed(1)}px`,
  };
});

function gradientStopColor(color: string, opacity: number): string {
  const channels = color.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i);
  if (!channels) return color;
  return `rgba(${parseInt(channels[1], 16)}, ${parseInt(channels[2], 16)}, ${parseInt(
    channels[3],
    16
  )}, ${opacity})`;
}

export const CardPreview: React.FC<CardPreviewProps> = ({
  card,
  pulseKey,
  customWatermark,
  brandName,
  brandAccentColor,
  brandLogoUrl,
  ownerBadge,
  interactiveLinks = false,
  ctaHref,
  attributionHref,
}) => {
  const theme = CARD_THEMES[card.theme] || CARD_THEMES['midnight-dark'];
  const layout = resolveCardLayout(card.layout);
  const dims = getCardPixelDimensions(card.aspectRatio, card.customDimensions);
  const isWide = dims.width > dims.height * 1.15;
  const isTall = dims.height > dims.width * 1.15;
  const headline = card.modeMeta?.headline?.trim() || '';
  const rawQuote = card.quote.trim() || 'Running a milestone beats jogging a few steps';
  const charCount = rawQuote.length;

  const isMono = card.font === 'mono' || card.font === 'ibm-mono';

  let headlineSizeClass = '';
  if (headline) {
    const hLen = headline.length;
    if (isWide) {
      headlineSizeClass =
        hLen <= 34
          ? 'text-[17px] sm:text-[1.58rem]'
          : hLen <= 60
            ? 'text-[15px] sm:text-[1.35rem]'
            : 'text-sm sm:text-[1.18rem]';
    } else {
      headlineSizeClass =
        hLen <= 34
          ? 'text-lg sm:text-[1.82rem]'
          : hLen <= 60
            ? 'text-base sm:text-[1.5rem]'
            : 'text-sm sm:text-[1.28rem]';
    }
  }

  let fontSizeClass: string;
  if (headline) {
    if (isWide) {
      fontSizeClass =
        charCount <= 90
          ? isMono
            ? 'text-xs sm:text-[1.02rem]'
            : 'text-[13px] sm:text-[1.12rem]'
          : charCount <= 170
            ? 'text-xs sm:text-[0.98rem]'
            : 'text-[11px] sm:text-sm';
    } else {
      fontSizeClass =
        charCount <= 90
          ? isMono
            ? 'text-[13px] sm:text-[1.08rem]'
            : 'text-sm sm:text-[1.18rem]'
          : charCount <= 170
            ? 'text-xs sm:text-[1.02rem]'
            : 'text-xs sm:text-sm';
    }
  } else if (isWide) {
    if (charCount <= 60) {
      fontSizeClass = isMono
        ? 'text-[15px] sm:text-[1.4rem]'
        : 'text-[17px] sm:text-[1.68rem]';
    } else if (charCount <= 120) {
      fontSizeClass = isMono ? 'text-sm sm:text-xl' : 'text-[15px] sm:text-[1.38rem]';
    } else if (charCount <= 200) {
      fontSizeClass = isMono ? 'text-xs sm:text-lg' : 'text-sm sm:text-xl';
    } else {
      fontSizeClass = 'text-xs sm:text-base';
    }
  } else {
    if (charCount <= 60) {
      fontSizeClass = isMono ? 'text-base sm:text-[1.5rem]' : 'text-lg sm:text-[1.8rem]';
    } else if (charCount <= 120) {
      fontSizeClass = isMono ? 'text-sm sm:text-xl' : 'text-base sm:text-[1.45rem]';
    } else if (charCount <= 200) {
      fontSizeClass = isMono ? 'text-xs sm:text-lg' : 'text-sm sm:text-xl';
    } else {
      fontSizeClass = 'text-xs sm:text-base';
    }
  }

  const fontConfig = CARD_FONTS.find((font) => font.id === card.font);
  const fontFamily = card.customFontFamily?.trim()
    ? `"${card.customFontFamily.replace(/"/g, '')}", "Plus Jakarta Sans", sans-serif`
    : fontConfig?.cssFamily || '"Plus Jakarta Sans", sans-serif';

  const isLight = theme.isLight;
  const isGlass = card.theme === 'glass-gradient';
  const isAnimatedGradient =
    card.theme === 'glass-gradient' ||
    card.theme === 'ocean-dusk' ||
    card.theme === 'citrus-pop' ||
    card.theme === 'rose-clay' ||
    theme.collection === 'festive' ||
    theme.collection === 'premium';
  const isBoldMono = card.theme === 'bold-monochrome';
  const customBrandLabel =
    stripAttributionAt(customWatermark || '') || stripAttributionAt(brandName || '');
  const ownerSealVariant = resolveCardOwnerSeal({
    username: ownerBadge?.username ?? card.ownerUsername,
    isOfficial: ownerBadge?.isOfficial ?? card.ownerIsOfficial,
    officialBadge: ownerBadge?.officialBadge ?? card.ownerOfficialBadge,
    isVerified: ownerBadge?.isVerified ?? card.ownerIsVerified,
    isPro: ownerBadge?.isPro ?? card.ownerIsPro,
    preferredBadge: ownerBadge?.preferredBadge ?? card.ownerPreferredBadge,
  });
  const activeLogoUrl = card.imageMedia?.logoImageUrl || brandLogoUrl || '';
  const bgImageUrl = card.imageMedia?.backgroundImageUrl || '';
  const overlayOpacity =
    typeof card.imageMedia?.overlayOpacity === 'number'
      ? card.imageMedia.overlayOpacity / 100
      : 0.55;

  const accentColor =
    brandAccentColor && /^#[0-9A-Fa-f]{6}$/.test(brandAccentColor)
      ? brandAccentColor
      : theme.accentBarColor;

  const effectivePattern =
    layout.patternOverlay !== 'auto'
      ? layout.patternOverlay
      : card.theme === 'festive-snowfall'
        ? 'snow'
        : card.theme === 'festive-champagne' ||
            card.theme === 'festive-pine' ||
            card.theme === 'festive-crimson'
          ? 'sparkles'
          : card.theme === 'blueprint'
            ? 'grid'
            : 'none';

  const headlineAlign = layout.headlineAlign || layout.textAlign;
  const bodyAlign = layout.bodyAlign || layout.textAlign;

  const toTextAlignClass = (align: 'left' | 'center' | 'right') =>
    align === 'center' ? 'text-center' : align === 'right' ? 'text-right' : 'text-left';

  const toTransformOrigin = (align: 'left' | 'center' | 'right') =>
    align === 'center' ? 'center' : align === 'right' ? 'right center' : 'left center';

  const headlineAlignClass = toTextAlignClass(headlineAlign);
  const bodyAlignClass = toTextAlignClass(bodyAlign);

  const justifyBarClass =
    layout.textAlign === 'center'
      ? 'justify-center'
      : layout.textAlign === 'right'
        ? 'justify-end'
        : 'justify-start';

  const verticalAlignClass =
    layout.verticalAlign === 'top'
      ? 'mb-auto pt-1'
      : layout.verticalAlign === 'bottom'
        ? 'mt-auto pb-1'
        : 'my-auto';

  const paddingClass =
    layout.paddingScale === 'airy'
      ? isWide
        ? 'p-5 sm:p-11'
        : 'p-6 sm:p-12'
      : layout.paddingScale === 'compact'
        ? isWide
          ? 'p-3 sm:p-6'
          : 'p-3.5 sm:p-7'
        : isGlass
          ? 'p-3.5 sm:p-8'
          : isWide
            ? 'p-4 sm:p-9'
            : 'p-5 sm:p-10';

  const glowOpacity = (layout.backdropStrength / 100) * 0.22;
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

  const footerPrimaryText =
    mode === 'greeting' && modeMeta.sender?.trim()
      ? `From ${stripAttributionAt(modeMeta.sender)}`
      : stripAttributionAt(card.author) || 'Captured note';
  const authorHandle = (modeMeta.authorHandle || '')
    .trim()
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .slice(0, 32);
  const authorAvatarUrl = sanitizeSafeImageUrl(modeMeta.authorAvatarUrl) || '';
  const footerAttributionLabel =
    stripAttributionAt(card.customWatermark || '') || 'LogToCard · Kontyra';

  const maxCardWidthClass = isWide
    ? 'max-w-[580px]'
    : isTall
      ? 'max-w-[330px]'
      : 'max-w-[440px]';

  return (
    <div className="w-full min-w-0 flex items-center justify-center">
      <motion.div
        key={pulseKey}
        initial={{ opacity: 0.86, scale: 0.978, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={MOTION_BASE}
        style={{ aspectRatio: `${dims.width} / ${dims.height}`, containerType: 'inline-size' }}
        className={`relative w-full min-w-0 overflow-hidden ${maxCardWidthClass} ${
          isBoldMono ? 'rounded-none border-2 border-zinc-950' : 'rounded-xl sm:rounded-2xl border'
        } ${theme.previewBgClass} ${theme.previewBorderClass} ${
          isAnimatedGradient ? 'card-gradient-motion' : ''
        } shadow-[0_18px_45px_-12px_rgba(0,0,0,0.22)] dark:shadow-[0_24px_60px_-15px_rgba(0,0,0,0.75)]`}
      >
        {bgImageUrl && (
          <>
            <img
              src={bgImageUrl}
              alt=""
              crossOrigin="anonymous"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                backgroundColor: isLight
                  ? `rgba(245, 241, 232, ${overlayOpacity})`
                  : `rgba(9, 9, 11, ${overlayOpacity})`,
              }}
            />
          </>
        )}

        {layout.backdropStrength > 0 && !isLight && (
          <div
            aria-hidden="true"
            className="card-glow-breathe pointer-events-none absolute inset-0"
            style={{
              background: `radial-gradient(circle at 22% 18%, rgba(255,255,255,${glowOpacity}), transparent 62%)`,
            }}
          />
        )}

        {card.theme === 'warm-paper' && !bgImageUrl && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 42%, rgba(255,255,255,0.45), rgba(208,194,170,0.24) 95%)',
            }}
          />
        )}

        {effectivePattern === 'grid' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-35"
            style={{
              backgroundImage: `linear-gradient(to right, ${
                isLight ? 'rgba(15,23,42,0.12)' : 'rgba(125,211,252,0.18)'
              } 1px, transparent 1px), linear-gradient(to bottom, ${
                isLight ? 'rgba(15,23,42,0.12)' : 'rgba(125,211,252,0.18)'
              } 1px, transparent 1px)`,
              backgroundSize: '24px 24px',
            }}
          />
        )}

        {(effectivePattern === 'snow' || effectivePattern === 'sparkles') && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            {SNOW_PARTICLES.map((p) => (
              <span
                key={p.id}
                className="card-particle-float absolute rounded-full"
                style={{
                  left: p.left,
                  top: p.top,
                  width: `${p.size}px`,
                  height: `${p.size}px`,
                  opacity: p.opacity,
                  ['--particle-duration' as string]: p.duration,
                  ['--particle-delay' as string]: p.delay,
                  ['--particle-dx' as string]: p.dx,
                  ['--particle-dy' as string]: p.dy,
                  backgroundColor:
                    effectivePattern === 'snow'
                      ? isLight
                        ? '#0F172A'
                        : '#E0F2FE'
                      : isLight
                        ? '#9E7432'
                        : '#F3D5A5',
                }}
              />
            ))}
          </div>
        )}

        {layout.accentStyle === 'frame' && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-3 sm:inset-4 rounded-lg border ${
              isLight ? 'border-zinc-900/20' : 'border-white/20'
            }`}
          />
        )}

        {isGlass && !bgImageUrl && (
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-12 -right-12 h-56 w-56 rounded-full opacity-25 blur-3xl"
              style={{ background: 'rgba(255, 255, 255, 0.35)' }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-14 -left-10 h-52 w-52 rounded-full opacity-20 blur-3xl"
              style={{ background: 'rgba(161, 161, 170, 0.35)' }}
            />
          </>
        )}

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-14 bottom-16 z-0 overflow-hidden select-none flex flex-wrap items-center justify-center gap-8 -rotate-12 scale-110 opacity-[0.04]"
        >
          {Array.from({ length: 16 }).map((_, i) => (
            <span
              key={i}
              className="font-mono text-xs tracking-widest uppercase whitespace-nowrap"
            >
              KONTYRA · LOG IT SHIP IT
            </span>
          ))}
        </div>

        <div
          className={`relative z-10 flex h-full w-full min-w-0 flex-col justify-between ${paddingClass}`}
        >
          <div
            className={`${
              isGlass
                ? 'flex h-full w-full min-w-0 flex-col justify-between rounded-xl border border-white/20 bg-white/[0.045] p-4 sm:p-7 backdrop-blur-md'
                : 'flex h-full w-full min-w-0 flex-col justify-between'
            }`}
          >
            {/* Header Strip */}
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: 0.03, ease: MOTION_EASE }}
              className={`flex items-center min-h-[20px] gap-3 ${
                customBrandLabel || activeLogoUrl
                  ? 'justify-between'
                  : modeTopKicker && layout.textAlign !== 'center'
                    ? 'justify-between'
                    : justifyBarClass
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {activeLogoUrl && (
                  <span
                    className={`inline-flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border p-1 ${
                      isLight
                        ? 'border-zinc-900/15 bg-zinc-900/[0.06]'
                        : 'border-white/20 bg-zinc-950/80'
                    }`}
                  >
                    <img
                      src={activeLogoUrl}
                      alt="Card logo"
                      crossOrigin="anonymous"
                      className="h-full w-full object-contain"
                    />
                  </span>
                )}
                {layout.accentStyle === 'bar' &&
                  (activeLogoUrl ? (
                    modeTopKicker ? (
                      <span
                        aria-hidden="true"
                        className={`h-3.5 w-px shrink-0 ${
                          isLight ? 'bg-zinc-900/20' : 'bg-white/25'
                        }`}
                      />
                    ) : null
                  ) : (
                    <div
                      className={`h-1 w-8 shrink-0 ${isBoldMono ? '' : 'rounded-full'}`}
                      style={{ backgroundColor: accentColor }}
                    />
                  ))}
                {layout.accentStyle === 'quotes' && (
                  <span
                    aria-hidden="true"
                    className="font-serif text-3xl sm:text-4xl leading-none font-bold shrink-0"
                    style={{ color: accentColor }}
                  >
                    “
                  </span>
                )}
                {modeTopKicker && (
                  <span
                    className="font-mono text-[10px] sm:text-[11px] uppercase tracking-wider truncate"
                    style={{ color: accentColor }}
                  >
                    {modeTopKicker}
                  </span>
                )}
              </div>

              {customBrandLabel && (
                <span
                  className={`font-mono text-[10px] sm:text-[11px] uppercase tracking-wider truncate max-w-[55%] ${
                    isLight ? 'text-zinc-900/65' : 'text-white/65'
                  }`}
                >
                  {customBrandLabel}
                </span>
              )}
            </motion.div>

            {/* Body */}
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, delay: 0.06, ease: MOTION_EASE }}
              className={`${verticalAlignClass} py-2.5 min-w-0`}
            >
              <div style={{ fontFamily }}>
                {headline && (
                  <h2
                    className={`${headlineSizeClass} ${theme.quoteTextClass} ${headlineAlignClass} font-bold leading-[1.18] tracking-tight break-words [overflow-wrap:anywhere]`}
                    style={{
                      transform:
                        layout.fontScale !== 1 ? `scale(${layout.fontScale})` : undefined,
                      transformOrigin: toTransformOrigin(headlineAlign),
                    }}
                  >
                    {headline}
                  </h2>
                )}
                {headline && layout.showHeadlineDivider && (
                  <div
                    aria-hidden="true"
                    className={`mt-3 mb-2.5 flex ${
                      headlineAlign === 'center'
                        ? 'justify-center'
                        : headlineAlign === 'right'
                          ? 'justify-end'
                          : 'justify-start'
                    }`}
                  >
                    <span
                      className={`block h-[3px] w-10 ${isBoldMono ? 'rounded-none' : 'rounded-full'}`}
                      style={{ backgroundColor: accentColor }}
                    />
                  </div>
                )}
                <p
                  className={`${
                    headline
                      ? `${layout.showHeadlineDivider ? 'mt-0' : 'mt-2 sm:mt-2.5'} font-medium opacity-85 leading-[1.38]`
                      : 'font-semibold leading-[1.3] tracking-tight'
                  } ${fontSizeClass} ${theme.quoteTextClass} ${bodyAlignClass} break-words [overflow-wrap:anywhere] whitespace-pre-wrap`}
                  style={{
                    transform:
                      layout.fontScale !== 1 ? `scale(${layout.fontScale})` : undefined,
                    transformOrigin: toTransformOrigin(bodyAlign),
                  }}
                >
                  {rawQuote}
                </p>
              </div>
              {mode === 'announcement' && modeMeta.ctaText?.trim() && (() => {
                const resolvedHref =
                  sanitizeSafeCardHref(modeMeta.ctaUrl) ||
                  sanitizeSafeCardHref(ctaHref) ||
                  (interactiveLinks ? '/studio' : undefined);
                const isExternal = Boolean(resolvedHref && /^https?:\/\//i.test(resolvedHref));
                if (interactiveLinks && resolvedHref) {
                  return (
                    <div className={`mt-2.5 ${bodyAlignClass}`}>
                      <a
                        href={resolvedHref}
                        target={isExternal ? '_blank' : undefined}
                        rel={isExternal ? 'noopener noreferrer' : undefined}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                        className="relative z-10 pointer-events-auto inline-flex items-center gap-1 font-mono text-[11px] sm:text-xs underline decoration-current/45 underline-offset-4 transition-opacity hover:opacity-80 cursor-pointer"
                        style={{ color: accentColor }}
                      >
                        {modeMeta.ctaText.trim()}
                      </a>
                    </div>
                  );
                }
                return (
                  <p
                    className={`mt-2.5 font-mono text-[11px] sm:text-xs ${bodyAlignClass}`}
                    style={{ color: accentColor }}
                  >
                    {modeMeta.ctaText.trim()}
                  </p>
                );
              })()}
            </motion.div>

            {/* Footer */}
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: 0.09, ease: MOTION_EASE }}
              className={`flex items-center justify-between gap-3 border-t pt-3 ${theme.dividerClass}`}
            >
              {interactiveLinks && /^changelog\//i.test(card.author.trim()) ? (
                <a
                  href="/changelog"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  className={`relative z-10 pointer-events-auto inline-flex min-w-0 items-center gap-1.5 text-xs sm:text-sm font-medium underline-offset-4 hover:underline cursor-pointer ${theme.quoteTextClass}`}
                >
                  {authorAvatarUrl && (
                    <img
                      src={authorAvatarUrl}
                      alt=""
                      crossOrigin="anonymous"
                      className="h-5 w-5 sm:h-6 sm:w-6 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/20 shrink-0"
                    />
                  )}
                  <span className="truncate">{footerPrimaryText}</span>
                  {authorHandle && (
                    <span className={`font-mono text-[10.5px] sm:text-[11px] font-normal truncate ${theme.metaTextClass}`}>
                      @{authorHandle}
                    </span>
                  )}
                  {ownerSealVariant && (
                    <VerifiedBadge variant={ownerSealVariant} size={14} interactive={false} />
                  )}
                </a>
              ) : (
                <span
                  className={`inline-flex min-w-0 items-center gap-1.5 text-xs sm:text-sm font-medium ${
                    card.author.trim() || (mode === 'greeting' && modeMeta.sender?.trim())
                      ? theme.quoteTextClass
                      : theme.metaTextClass
                  }`}
                >
                  {authorAvatarUrl && (
                    <img
                      src={authorAvatarUrl}
                      alt=""
                      crossOrigin="anonymous"
                      className="h-5 w-5 sm:h-6 sm:w-6 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/20 shrink-0"
                    />
                  )}
                  <span className="truncate">{footerPrimaryText}</span>
                  {authorHandle && (
                    <span className={`font-mono text-[10.5px] sm:text-[11px] font-normal truncate ${theme.metaTextClass}`}>
                      @{authorHandle}
                    </span>
                  )}
                  {ownerSealVariant && (
                    <VerifiedBadge variant={ownerSealVariant} size={14} interactive={false} />
                  )}
                </span>
              )}
              {interactiveLinks ? (
                <a
                  href={sanitizeSafeCardHref(attributionHref) || '/'}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  className={`relative z-10 pointer-events-auto font-mono text-[10px] sm:text-[11px] whitespace-nowrap shrink-0 underline-offset-4 hover:underline cursor-pointer ${
                    isLight ? 'text-zinc-900/65 hover:text-zinc-950' : 'text-white/60 hover:text-white'
                  }`}
                >
                  {footerAttributionLabel}
                </a>
              ) : (
                <span
                  className={`font-mono text-[10px] sm:text-[11px] whitespace-nowrap shrink-0 ${
                    isLight ? 'text-zinc-900/60' : 'text-white/55'
                  }`}
                >
                  {footerAttributionLabel}
                </span>
              )}
            </motion.div>
          </div>
          {(card.imageMedia?.imageLayers || []).map((layer, index) => (
            <div
              key={layer.id}
              className="pointer-events-none absolute overflow-hidden"
              style={{
                left: `${layer.x}%`,
                top: `${layer.y}%`,
                width: `${layer.width}%`,
                height: `${layer.height}%`,
                transform: `translate(-50%, -50%) rotate(${layer.rotation}deg)`,
                opacity: layer.opacity,
                zIndex: 40 + index,
              }}
            >
              <img
                src={layer.imageUrl}
                alt=""
                crossOrigin="anonymous"
                className="absolute inset-0 h-full w-full"
                style={{
                  objectFit: layer.fit === 'fill' ? 'fill' : layer.fit,
                  filter: `blur(${layer.effects.blur / 10}cqw) brightness(${layer.effects.brightness}%) contrast(${layer.effects.contrast}%) saturate(${layer.effects.saturation}%) grayscale(${layer.effects.grayscale}%)`,
                }}
              />
              {layer.effects.overlayColor && layer.effects.overlayOpacity > 0 && (
                <div
                  aria-hidden="true"
                  className="absolute inset-0"
                  style={{
                    backgroundColor: layer.effects.overlayColor,
                    opacity: layer.effects.overlayOpacity,
                  }}
                />
              )}
            </div>
          ))}
          {(card.shapes || []).map((shape, index) =>
            shape.visible ? <CardShapeView key={shape.id} shape={shape} order={index} /> : null
          )}
          {(card.textLayers || []).map((layer, index) => {
            if (!layer.visible || !layer.text.trim()) return null;
            const gradientStops = layer.gradient
              ? layer.gradient.stops || [
                  { color: layer.gradient.from, position: 0 },
                  { color: layer.gradient.to, position: 100 },
                ]
              : [];
            const gradientStopsCss = gradientStops
              .map(
                (stop) =>
                  `${gradientStopColor(
                    stop.color,
                    layer.gradient?.opacity ?? 1
                  )} ${stop.position}%`
              )
              .join(', ');
            const gradient = layer.gradient
              ? layer.gradient.type === 'radial'
                ? `radial-gradient(circle, ${gradientStopsCss})`
                : `linear-gradient(${layer.gradient.angle}deg, ${gradientStopsCss})`
              : undefined;
            return (
              <div
                key={layer.id}
                className="pointer-events-none absolute z-20 max-w-[90%] whitespace-pre-wrap break-words"
                style={{
                  left: `${layer.x}%`,
                  top: `${layer.y}%`,
                  transform: `translate(-50%, -50%) rotate(${layer.rotation}deg)`,
                  opacity: layer.opacity,
                  width: 'max-content',
                  maxWidth: '90%',
                  fontFamily: layer.customFontFamily?.trim()
                    ? `"${layer.customFontFamily.replace(/"/g, '')}", sans-serif`
                    : CARD_FONTS.find((font) => font.id === layer.font)?.cssFamily,
                  fontSize: `${layer.fontSize}cqw`,
                  fontWeight: layer.fontWeight || (layer.bold ? 700 : 400),
                  fontStyle: layer.italic ? 'italic' : 'normal',
                  textAlign: layer.align,
                  color: gradient ? 'transparent' : layer.color,
                  backgroundImage: gradient,
                  backgroundClip: gradient ? 'text' : undefined,
                  WebkitBackgroundClip: gradient ? 'text' : undefined,
                  WebkitTextFillColor: gradient ? 'transparent' : undefined,
                  letterSpacing: `${layer.letterSpacing / 10}cqw`,
                  lineHeight: layer.lineHeight,
                  textShadow: layer.shadow
                    ? `${layer.shadow.offsetX / 10}cqw ${layer.shadow.offsetY / 10}cqw ${layer.shadow.blur / 10}cqw ${layer.shadow.color}`
                    : undefined,
                  WebkitTextStroke: layer.outline
                    ? `${layer.outline.width / 10}cqw ${layer.outline.color}`
                    : undefined,
                  zIndex: 80 + index,
                }}
              >
                {getCardTextRuns(layer.text, layer.textStyles).map((run, runIndex) => (
                  <span
                    key={`${layer.id}-run-${runIndex}`}
                    style={
                      run.style
                        ? {
                            color: run.style.color,
                            opacity: run.style.opacity,
                            fontWeight:
                              run.style.bold === undefined
                                ? undefined
                                : run.style.bold
                                  ? 700
                                  : 400,
                            fontStyle:
                              run.style.italic === undefined
                                ? undefined
                                : run.style.italic
                                  ? 'italic'
                                  : 'normal',
                            textDecoration: run.style.underline ? 'underline' : undefined,
                            backgroundColor: run.style.highlightColor,
                            backgroundImage: run.style.color && gradient ? 'none' : undefined,
                            backgroundClip:
                              run.style.color && gradient ? 'initial' : undefined,
                            WebkitBackgroundClip:
                              run.style.color && gradient ? 'initial' : undefined,
                            WebkitTextFillColor:
                              run.style.color && gradient ? run.style.color : undefined,
                          }
                        : undefined
                    }
                  >
                    {run.text}
                  </span>
                ))}
              </div>
            );
          })}
        </div>
      </motion.div>
    </div>
  );
};
