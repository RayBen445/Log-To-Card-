import React, { useEffect, useState } from 'react';
import { CardState, CARD_FONTS, CARD_THEMES, resolveCardLayout } from '../types/card';

interface CardSnapshotImageProps {
  imageUrl: string;
  card: CardState;
  getAuthToken: () => Promise<string | null>;
}

export const CardSnapshotImage: React.FC<CardSnapshotImageProps> = ({
  imageUrl,
  card,
  getAuthToken,
}) => {
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(() =>
    imageUrl && imageUrl.startsWith('https://') ? imageUrl : null
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!imageUrl) {
      setResolvedSrc(null);
      setFailed(false);
      return;
    }

    if (imageUrl.startsWith('https://')) {
      setResolvedSrc(imageUrl);
      setFailed(false);
      return;
    }

    if (!imageUrl.startsWith('/api/media/')) {
      setResolvedSrc(null);
      setFailed(true);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;

    void (async () => {
      try {
        const token = await getAuthToken();
        if (!token || cancelled) return;
        const resp = await fetch(imageUrl, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!resp.ok) {
          if (!cancelled) setFailed(true);
          return;
        }
        const blob = await resp.blob();
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setResolvedSrc(objectUrl);
        setFailed(false);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [imageUrl, getAuthToken]);

  const theme = CARD_THEMES[card.theme] || CARD_THEMES['midnight-dark'];
  const layout = resolveCardLayout(card.layout);

  if (resolvedSrc && !failed) {
    return (
      <div
        className={`relative w-full overflow-hidden rounded-xl border border-zinc-200 dark:border-[#27272A] bg-zinc-100 dark:bg-[#09090B] ${
          card.aspectRatio === '16:9' ? 'aspect-video' : 'aspect-square'
        }`}
      >
        <img
          src={resolvedSrc}
          alt={card.quote}
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      </div>
    );
  }

  const fontConfig = CARD_FONTS.find((font) => font.id === card.font);
  const fontFamily = card.customFontFamily?.trim()
    ? `"${card.customFontFamily.replace(/"/g, '')}", "Plus Jakarta Sans", sans-serif`
    : fontConfig?.cssFamily || '"Plus Jakarta Sans", sans-serif';

  const textAlignClass =
    layout.textAlign === 'center'
      ? 'text-center'
      : layout.textAlign === 'right'
        ? 'text-right'
        : 'text-left';

  return (
    <div
      className={`relative flex w-full flex-col justify-between overflow-hidden rounded-xl border p-5 ${theme.previewBgClass} ${theme.previewBorderClass} ${
        card.aspectRatio === '16:9' ? 'aspect-video' : 'aspect-square'
      }`}
    >
      <div
        className={`flex ${
          layout.textAlign === 'center'
            ? 'justify-center'
            : layout.textAlign === 'right'
              ? 'justify-end'
              : 'justify-start'
        }`}
      >
        {layout.accentStyle === 'quotes' ? (
          <span
            aria-hidden="true"
            className="font-serif text-2xl font-bold leading-none"
            style={{ color: theme.accentBarColor }}
          >
            “
          </span>
        ) : layout.accentStyle !== 'none' ? (
          <div
            className="h-1 w-6 rounded-full"
            style={{ backgroundColor: theme.accentBarColor }}
          />
        ) : null}
      </div>
      <p
        className={`my-auto text-sm sm:text-base font-semibold leading-snug line-clamp-4 break-words [overflow-wrap:anywhere] ${textAlignClass} ${theme.quoteTextClass}`}
        style={{ fontFamily }}
      >
        {card.quote}
      </p>
      <div
        className={`flex items-center justify-between gap-2 border-t pt-2.5 text-[11px] ${theme.dividerClass} ${theme.metaTextClass}`}
      >
        <span className="truncate font-medium">
          {card.author || 'Captured note'}
        </span>
        <span
          className={`font-mono text-[10px] whitespace-nowrap shrink-0 ${
            theme.isLight ? 'text-zinc-900/55' : 'text-white/55'
          }`}
        >
          LogToCard · Kontyra
        </span>
      </div>
    </div>
  );
};
