import React from 'react';
import { CARD_FONTS, CARD_THEMES, CardState } from '../types/card';

interface CardPreviewProps {
  card: CardState;
  pulseKey: number;
  customWatermark?: string;
}

export const CardPreview: React.FC<CardPreviewProps> = ({
  card,
  pulseKey,
  customWatermark,
}) => {
  const theme = CARD_THEMES[card.theme];
  const isWide = card.aspectRatio === '16:9';
  const rawQuote = card.quote.trim() || 'Running a milestone beats jogging a few steps';
  const charCount = rawQuote.length;

  let fontSizeClass: string;
  if (isWide) {
    if (charCount <= 60) {
      fontSizeClass =
        card.font === 'mono' ? 'text-[15px] sm:text-[1.45rem]' : 'text-[17px] sm:text-[1.7rem]';
    } else if (charCount <= 120) {
      fontSizeClass =
        card.font === 'mono' ? 'text-sm sm:text-xl' : 'text-[15px] sm:text-[1.4rem]';
    } else if (charCount <= 200) {
      fontSizeClass =
        card.font === 'mono' ? 'text-xs sm:text-lg' : 'text-sm sm:text-xl';
    } else {
      fontSizeClass = 'text-xs sm:text-base';
    }
  } else {
    if (charCount <= 60) {
      fontSizeClass =
        card.font === 'mono' ? 'text-base sm:text-[1.6rem]' : 'text-lg sm:text-[1.95rem]';
    } else if (charCount <= 120) {
      fontSizeClass =
        card.font === 'mono' ? 'text-sm sm:text-xl' : 'text-base sm:text-[1.55rem]';
    } else if (charCount <= 200) {
      fontSizeClass =
        card.font === 'mono' ? 'text-xs sm:text-lg' : 'text-sm sm:text-xl';
    } else {
      fontSizeClass = 'text-xs sm:text-base';
    }
  }

  const fontFamilyClass =
    card.font === 'serif' || card.font === 'book'
      ? 'font-serif'
      : card.font === 'mono'
        ? 'font-mono'
        : 'font-sans';
  const fontFamily = CARD_FONTS.find((font) => font.id === card.font)?.cssFamily;

  const isLight =
    card.theme === 'warm-paper' ||
    card.theme === 'bold-monochrome' ||
    card.theme === 'citrus-pop' ||
    card.theme === 'rose-clay';
  const isGlass = card.theme === 'glass-gradient';
  const isAnimatedGradient =
    card.theme === 'glass-gradient' ||
    card.theme === 'ocean-dusk' ||
    card.theme === 'citrus-pop' ||
    card.theme === 'rose-clay';
  const isBoldMono = card.theme === 'bold-monochrome';
  const watermarkLabel = customWatermark?.trim() || 'LogToCard · Kontyra';

  return (
    <div className="w-full min-w-0 flex items-center justify-center">
      <div
        key={pulseKey}
        className={`relative w-full min-w-0 overflow-hidden transition-transform duration-200 ${
          isWide ? 'aspect-[16/9] max-w-[580px]' : 'aspect-square max-w-[440px]'
        } ${
          isBoldMono ? 'rounded-none border-2 border-zinc-950' : 'rounded-xl sm:rounded-2xl border'
        } ${theme.previewBgClass} ${theme.previewBorderClass} ${isAnimatedGradient ? 'card-gradient-motion' : ''} shadow-[0_18px_45px_-12px_rgba(0,0,0,0.22)] dark:shadow-[0_24px_60px_-15px_rgba(0,0,0,0.75)]`}
      >
        {card.theme === 'midnight-dark' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 18% 12%, rgba(255, 255, 255, 0.09), transparent 58%)',
            }}
          />
        )}

        {card.theme === 'warm-paper' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 42%, rgba(255,255,255,0.45), rgba(208,194,170,0.24) 95%)',
            }}
          />
        )}

        {isGlass && (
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
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none flex flex-wrap items-center justify-center gap-8 -rotate-12 scale-125 opacity-[0.06]"
        >
          {Array.from({ length: 16 }).map((_, i) => (
            <span key={i} className="font-mono text-xs tracking-widest uppercase whitespace-nowrap">
              KONTYRA · LOG IT SHIP IT
            </span>
          ))}
        </div>

        <div
          className={`relative z-10 flex h-full w-full min-w-0 flex-col justify-between ${
            isGlass
              ? 'p-3.5 sm:p-8'
              : isWide
                ? 'p-4 sm:p-9'
                : 'p-5 sm:p-10'
          }`}
        >
          {isGlass ? (
            <div className="flex h-full w-full min-w-0 flex-col justify-between rounded-xl border border-white/20 bg-white/[0.045] p-4 sm:p-7 backdrop-blur-md">
              <div className="flex items-center justify-between">
                <div
                  className="h-1 w-8 rounded-full"
                  style={{ backgroundColor: theme.accentBarColor }}
                />
              </div>

              <div className="my-auto py-2 min-w-0">
                <p
                  className={`${fontFamilyClass} ${fontSizeClass} ${theme.quoteTextClass} font-semibold leading-[1.3] tracking-tight break-words [overflow-wrap:anywhere] whitespace-pre-wrap`}
                  style={card.font === 'condensed' || card.font === 'book' ? { fontFamily } : undefined}
                >
                  {rawQuote}
                </p>
              </div>

              <div className={`flex items-center justify-between gap-3 border-t pt-3 ${theme.dividerClass}`}>
                <span
                  className={`text-xs sm:text-sm font-medium truncate min-w-0 ${
                    card.author.trim() ? theme.quoteTextClass : theme.metaTextClass
                  }`}
                >
                  {card.author.trim() || 'Captured note'}
                </span>
                {card.showWatermark && (
                  <span className="font-mono text-[10px] sm:text-[11px] text-white/55 whitespace-nowrap shrink-0">
                    {watermarkLabel}
                  </span>
                )}
              </div>
            </div>
          ) : (
            <>
              <div>
                <div
                  className={`h-1 w-8 ${isBoldMono ? '' : 'rounded-full'}`}
                  style={{ backgroundColor: theme.accentBarColor }}
                />
              </div>

              <div className="my-auto py-3 min-w-0">
                <p
                  className={`${fontFamilyClass} ${fontSizeClass} ${theme.quoteTextClass} font-semibold leading-[1.3] tracking-tight break-words [overflow-wrap:anywhere] whitespace-pre-wrap`}
                  style={card.font === 'condensed' || card.font === 'book' ? { fontFamily } : undefined}
                >
                  {rawQuote}
                </p>
              </div>

              <div className={`flex items-center justify-between gap-3 border-t pt-3.5 ${theme.dividerClass}`}>
                <span
                  className={`text-xs sm:text-sm font-medium truncate min-w-0 ${
                    card.author.trim() ? theme.quoteTextClass : theme.metaTextClass
                  }`}
                >
                  {card.author.trim() || 'Captured note'}
                </span>
                {card.showWatermark && (
                  <span
                    className={`font-mono text-[10px] sm:text-[11px] whitespace-nowrap shrink-0 ${
                      isLight ? 'text-zinc-900/55' : 'text-white/50'
                    }`}
                  >
                    {watermarkLabel}
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
