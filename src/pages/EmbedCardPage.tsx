import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, Gift, Loader2 } from 'lucide-react';
import { CardPreview } from '../components/CardPreview';
import { ScratchCardCanvas } from '../components/ScratchCardCanvas';
import {
  apiGetPublicCard,
  apiGetScratchCard,
  apiTrackCardEvent,
  apiTrackScratchReveal,
  ScratchCardRecord,
  ServerCard,
} from '../services/cardRepository';
import { CardState, resolveCardLayout } from '../types/card';

interface EmbedCardPageProps {
  embedType: 'card' | 'scratch';
  embedId: string;
  embedTheme?: 'auto' | 'light' | 'dark';
}

export const EmbedCardPage: React.FC<EmbedCardPageProps> = ({
  embedType,
  embedId,
  embedTheme = 'auto',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const trackedRevealRef = useRef(false);

  const [card, setCard] = useState<ServerCard | null>(null);
  const [scratchCard, setScratchCard] = useState<ScratchCardRecord | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setCard(null);
    setScratchCard(null);
    setRevealed(false);
    trackedRevealRef.current = false;

    if (embedType === 'scratch') {
      void apiGetScratchCard(embedId)
        .then((record) => {
          if (!active) return;
          if (record.visibility !== 'public') {
            setError('This scratch card is private and cannot be embedded.');
            return;
          }
          setScratchCard(record);
        })
        .catch((err) => {
          if (!active) return;
          setError(err instanceof Error ? err.message : 'Scratch card unavailable.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      void apiGetPublicCard(embedId)
        .then((record) => {
          if (!active) return;
          setCard(record);
          void apiTrackCardEvent(record.id, 'view');
        })
        .catch((err) => {
          if (!active) return;
          setError(err instanceof Error ? err.message : 'Card unavailable.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }

    return () => {
      active = false;
    };
  }, [embedId, embedType]);

  useEffect(() => {
    if (embedTheme === 'light') {
      document.documentElement.classList.remove('dark');
    } else if (embedTheme === 'dark') {
      document.documentElement.classList.add('dark');
    }
  }, [embedTheme]);

  useEffect(() => {
    const node = containerRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const notifyParent = () => {
      const height = Math.ceil(node.getBoundingClientRect().height);
      if (height > 0 && window.parent && window.parent !== window) {
        window.parent.postMessage(
          { type: 'logtocard:embed-resize', id: embedId, embedType, height },
          '*'
        );
      }
    };
    notifyParent();
    const observer = new ResizeObserver(() => notifyParent());
    observer.observe(node);
    return () => observer.disconnect();
  }, [embedId, embedType, loading, card, scratchCard, revealed]);

  const scratchCardState = useMemo<CardState | null>(() => {
    if (!scratchCard) return null;
    const cleanBadge = scratchCard.headerBadge?.trim() || '';
    return {
      quote: scratchCard.revealMessage,
      author: scratchCard.attribution,
      theme: scratchCard.theme,
      font: scratchCard.font,
      aspectRatio: scratchCard.aspectRatio,
      showWatermark: true,
      mode: cleanBadge ? 'announcement' : 'quote',
      modeMeta: cleanBadge ? { badge: cleanBadge } : undefined,
      layout: resolveCardLayout(scratchCard.layout),
    };
  }, [scratchCard]);

  const shellBackgroundClass =
    embedTheme === 'light'
      ? 'bg-zinc-50 text-zinc-950'
      : embedTheme === 'dark'
        ? 'bg-[#09090B] text-white'
        : 'bg-transparent text-zinc-950 dark:text-white';

  const targetHref =
    embedType === 'scratch'
      ? `/scratch/${encodeURIComponent(embedId)}`
      : `/c/${encodeURIComponent(embedId)}`;

  return (
    <div
      ref={containerRef}
      className={`min-h-screen w-full flex flex-col items-center justify-center p-3 sm:p-4 ${shellBackgroundClass}`}
    >
      {loading ? (
        <div className="flex items-center gap-2 rounded-xl border border-zinc-200/80 bg-white/80 px-4 py-3 text-xs text-zinc-500 backdrop-blur-sm dark:border-white/10 dark:bg-zinc-950/80">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading card…
        </div>
      ) : error || (embedType === 'card' && !card) || (embedType === 'scratch' && (!scratchCard || !scratchCardState)) ? (
        <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 text-center dark:border-[#27272A] dark:bg-[#121215]">
          <p className="text-sm font-semibold text-zinc-950 dark:text-white">
            Embed unavailable
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {error || 'This card is private, archived, or no longer exists.'}
          </p>
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex items-center gap-1 rounded-lg bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-white dark:bg-white dark:text-zinc-950"
          >
            LogToCard
          </a>
        </div>
      ) : (
        <div className="w-full max-w-md mx-auto flex flex-col gap-2">
          {embedType === 'scratch' && scratchCard && scratchCardState ? (
            <ScratchCardCanvas
              card={scratchCardState}
              coverPrompt={scratchCard.coverPrompt}
              foilStyle={scratchCard.foilStyle}
              logoVariant={scratchCard.logoVariant}
              revealed={revealed}
              onReveal={() => {
                setRevealed(true);
                if (!trackedRevealRef.current) {
                  trackedRevealRef.current = true;
                  void apiTrackScratchReveal(scratchCard.id);
                }
              }}
              allowReset
              onReset={() => setRevealed(false)}
            />
          ) : card ? (
            <CardPreview
              pulseKey={0}
              interactiveLinks
              ownerBadge={{
                username: card.ownerUsername,
                isVerified: card.ownerIsVerified,
                isPro: card.ownerIsPro,
                isOfficial: card.ownerIsOfficial,
                officialBadge: card.ownerOfficialBadge,
                preferredBadge: card.ownerPreferredBadge,
              }}
              attributionHref={targetHref}
              card={{
                quote: card.quote,
                author: card.author,
                theme: card.theme,
                font: card.font,
                customFontFamily: card.customFontFamily,
                aspectRatio: card.aspectRatio,
                customDimensions: card.customDimensions,
                mode: card.mode,
                modeMeta: card.modeMeta,
                imageMedia: card.imageMedia,
                textLayers: card.textLayers,
                shapes: card.shapes,
                showWatermark: true,
                customWatermark: card.customWatermark,
                layout: card.layout,
              }}
            />
          ) : null}

          {embedType === 'scratch' && scratchCard?.redeemCode && revealed && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white/95 px-3 py-2 text-xs dark:border-[#27272A] dark:bg-[#121215]">
              <div className="flex items-center gap-2 min-w-0">
                <Gift className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="font-mono font-bold tracking-wide text-zinc-950 dark:text-white truncate">
                  {scratchCard.redeemCode}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(scratchCard.redeemCode!);
                    setCopiedCode(true);
                    window.setTimeout(() => setCopiedCode(false), 1500);
                  }}
                  className="inline-flex min-h-7 items-center gap-1 rounded-md border border-zinc-200 bg-zinc-50 px-2 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 cursor-pointer whitespace-nowrap"
                >
                  {copiedCode ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedCode ? 'Copied' : 'Copy'}
                </button>
                <a
                  href={`/credits?code=${encodeURIComponent(scratchCard.redeemCode)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-7 items-center gap-1 rounded-md bg-zinc-950 px-2.5 text-[11px] font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] whitespace-nowrap"
                >
                  Redeem
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end px-1">
            <a
              href={targetHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white transition-colors"
            >
              <span>LogToCard · Kontyra</span>
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
          </div>
        </div>
      )}
    </div>
  );
};
