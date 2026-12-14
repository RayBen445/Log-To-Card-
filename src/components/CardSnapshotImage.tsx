import React, { useEffect, useState } from 'react';
import { CardState, CARD_FONTS, CARD_THEMES } from '../types/card';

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

  // Crisp fallback live preview when PNG hasn't been uploaded to R2 yet
  const fontClass =
    card.font === 'serif' || card.font === 'book'
      ? 'font-serif'
      : card.font === 'mono'
        ? 'font-mono'
        : 'font-sans';
  const fontFamily = CARD_FONTS.find((font) => font.id === card.font)?.cssFamily;

  return (
    <div
      className={`relative flex w-full flex-col justify-between overflow-hidden rounded-xl border p-5 ${theme.previewBgClass} ${theme.previewBorderClass} ${
        card.aspectRatio === '16:9' ? 'aspect-video' : 'aspect-square'
      }`}
    >
      <div>
        <div
          className="h-1 w-6 rounded-full"
          style={{ backgroundColor: theme.accentBarColor }}
        />
      </div>
      <p
        className={`my-auto text-sm sm:text-base font-semibold leading-snug line-clamp-4 ${fontClass} ${theme.quoteTextClass}`}
        style={card.font === 'condensed' || card.font === 'book' ? { fontFamily } : undefined}
      >
        {card.quote}
      </p>
      <div
        className={`flex items-center justify-between border-t pt-2.5 text-[11px] ${theme.dividerClass} ${theme.metaTextClass}`}
      >
        <span className="truncate font-medium">
          {card.author || 'Captured note'}
        </span>
        {card.showWatermark && (
          <span className="font-mono opacity-60 shrink-0 ml-2">LogToCard</span>
        )}
      </div>
    </div>
  );
};
