import React from 'react';
import {
  CARD_FONTS,
  CARD_THEMES,
  CardState,
  getCardPixelDimensions,
  resolveCardLayout,
} from '../types/card';

interface CardPreviewProps {
  card: CardState;
  pulseKey: number;
  customWatermark?: string;
  brandName?: string;
  brandAccentColor?: string;
  brandLogoUrl?: string;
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
  };
});

export const CardPreview: React.FC<CardPreviewProps> = ({
  card,
  pulseKey,
  customWatermark,
  brandName,
  brandAccentColor,
  brandLogoUrl,
}) => {
  const theme = CARD_THEMES[card.theme] || CARD_THEMES['midnight-dark'];
  const layout = resolveCardLayout(card.layout);
  const dims = getCardPixelDimensions(card.aspectRatio, card.customDimensions);
  const isWide = dims.width > dims.height * 1.15;
  const isTall = dims.height > dims.width * 1.15;
  const rawQuote = card.quote.trim() || 'Running a milestone beats jogging a few steps';
  const charCount = rawQuote.length;

  const isMono = card.font === 'mono' || card.font === 'ibm-mono';

  let fontSizeClass: string;
  if (isWide) {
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
  const customBrandLabel = customWatermark?.trim() || brandName?.trim() || '';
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

  const textAlignClass =
    layout.textAlign === 'center'
      ? 'text-center'
      : layout.textAlign === 'right'
        ? 'text-right'
        : 'text-left';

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
      ? `From ${modeMeta.sender.trim()}`
      : card.author.trim() || 'Captured note';

  const maxCardWidthClass = isWide
    ? 'max-w-[580px]'
    : isTall
      ? 'max-w-[330px]'
      : 'max-w-[440px]';

  return (
    <div className="w-full min-w-0 flex items-center justify-center">
      <div
        key={pulseKey}
        style={{ aspectRatio: `${dims.width} / ${dims.height}` }}
        className={`relative w-full min-w-0 overflow-hidden transition-transform duration-200 ${maxCardWidthClass} ${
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
            className="pointer-events-none absolute inset-0"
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
                className="absolute rounded-full"
                style={{
                  left: p.left,
                  top: p.top,
                  width: `${p.size}px`,
                  height: `${p.size}px`,
                  opacity: p.opacity,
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
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none flex flex-wrap items-center justify-center gap-8 -rotate-12 scale-125 opacity-[0.055]"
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
            <div
              className={`flex items-center min-h-[20px] gap-3 ${
                customBrandLabel || activeLogoUrl || modeTopKicker
                  ? 'justify-between'
                  : justifyBarClass
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {activeLogoUrl && (
                  <img
                    src={activeLogoUrl}
                    alt="Card logo"
                    crossOrigin="anonymous"
                    className="h-6 w-6 sm:h-7 sm:w-7 rounded-md object-cover border border-white/20 shrink-0"
                  />
                )}
                {layout.accentStyle === 'bar' && (
                  <div
                    className={`h-1 w-8 shrink-0 ${isBoldMono ? '' : 'rounded-full'}`}
                    style={{ backgroundColor: accentColor }}
                  />
                )}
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
            </div>

            {/* Body */}
            <div className={`${verticalAlignClass} py-2.5 min-w-0`}>
              <p
                className={`${fontSizeClass} ${theme.quoteTextClass} ${textAlignClass} font-semibold leading-[1.3] tracking-tight break-words [overflow-wrap:anywhere] whitespace-pre-wrap`}
                style={{
                  fontFamily,
                  transform:
                    layout.fontScale !== 1 ? `scale(${layout.fontScale})` : undefined,
                  transformOrigin:
                    layout.textAlign === 'center'
                      ? 'center'
                      : layout.textAlign === 'right'
                        ? 'right center'
                        : 'left center',
                }}
              >
                {rawQuote}
              </p>
              {mode === 'announcement' && modeMeta.ctaText?.trim() && (
                <p
                  className={`mt-2.5 font-mono text-[11px] sm:text-xs ${textAlignClass}`}
                  style={{ color: accentColor }}
                >
                  {modeMeta.ctaText.trim()}
                </p>
              )}
            </div>

            {/* Footer */}
            <div
              className={`flex items-center justify-between gap-3 border-t pt-3 ${theme.dividerClass}`}
            >
              <span
                className={`text-xs sm:text-sm font-medium truncate min-w-0 ${
                  card.author.trim() || (mode === 'greeting' && modeMeta.sender?.trim())
                    ? theme.quoteTextClass
                    : theme.metaTextClass
                }`}
              >
                {footerPrimaryText}
              </span>
              <span
                className={`font-mono text-[10px] sm:text-[11px] whitespace-nowrap shrink-0 ${
                  isLight ? 'text-zinc-900/60' : 'text-white/55'
                }`}
              >
                {card.customWatermark || 'LogToCard · Kontyra'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
