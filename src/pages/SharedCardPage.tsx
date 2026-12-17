import React, { useEffect, useState } from 'react';
import useSWR from 'swr';
import { Check, Copy, Download, ExternalLink, Loader2, Maximize2 } from 'lucide-react';
import { apiGetPublicCard } from '../services/cardRepository';
import { CardFullScreenModal } from '../components/CardFullScreenModal';
import { CardPreview } from '../components/CardPreview';
import { ProBadge } from '../components/ProBadge';
import { PublicCardComments } from '../components/PublicCardComments';

interface SharedCardPageProps {
  cardId: string;
  serverToken?: string | null;
  onRequireSignIn: () => void;
  onPromptFeedback?: () => void;
}

export const SharedCardPage: React.FC<SharedCardPageProps> = ({
  cardId,
  serverToken,
  onRequireSignIn,
  onPromptFeedback,
}) => {
  const { data: card, error, isLoading } = useSWR(
    cardId ? `/api/public-cards/${cardId}` : null,
    () => apiGetPublicCard(cardId)
  );
  const [copied, setCopied] = useState<'card' | 'image' | null>(null);
  const [fullScreenOpen, setFullScreenOpen] = useState(false);

  useEffect(() => {
    if (card) document.title = `${card.quote.slice(0, 58)} · LogToCard`;
  }, [card]);

  const copyLink = async (kind: 'card' | 'image') => {
    const path = kind === 'card' ? `/c/${encodeURIComponent(cardId)}` : `/image/${encodeURIComponent(cardId)}`;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 1800);
      onPromptFeedback?.();
    } catch {
      setCopied(null);
    }
  };

  if (isLoading) return <div className="mx-auto flex min-h-[50vh] items-center justify-center gap-2 px-4 text-sm text-zinc-500"><Loader2 className="size-4 animate-spin" /> Loading card…</div>;
  if (error || !card) return <section className="mx-auto flex min-h-[50vh] max-w-xl flex-col items-center justify-center gap-3 px-4 text-center"><h1 className="text-xl font-semibold text-zinc-950 dark:text-white">Card unavailable</h1><p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">This card may be private, archived, or no longer available.</p><a href="/" className="mt-2 rounded-lg bg-zinc-950 px-4 py-2 text-sm font-semibold text-white dark:bg-white dark:text-zinc-950">Visit LogToCard</a></section>;

  return (
    <section className="mx-auto w-full max-w-4xl px-4 py-7 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-2xl">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <a href="/" className="text-sm font-semibold tracking-tight text-zinc-950 dark:text-white">LogToCard</a>
          <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
            {card.ownerUsername ? `Shared by @${card.ownerUsername}` : 'Public card'}
            {card.ownerIsPro && <ProBadge />}
          </span>
        </header>
        <CardPreview card={card} pulseKey={0} />
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-3 dark:border-[#27272A] dark:bg-[#121215]">
          <p className="min-w-0 flex-1 text-xs leading-relaxed text-zinc-500">A public card from LogToCard. Share the card page or its PNG image.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setFullScreenOpen(true)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:text-zinc-200 dark:hover:bg-[#09090B] cursor-pointer"><Maximize2 className="size-3.5" />Full Screen</button>
            <button type="button" onClick={() => void copyLink('card')} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:text-zinc-200 dark:hover:bg-[#09090B] cursor-pointer">{copied === 'card' ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}{copied === 'card' ? 'Copied' : 'Copy card link'}</button>
            <button type="button" onClick={() => void copyLink('image')} disabled={!card.hasImageSnapshot} title={!card.hasImageSnapshot ? 'The creator has not saved a PNG snapshot yet.' : 'Copy direct PNG link'} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 dark:border-[#27272A] dark:text-zinc-200 dark:hover:bg-[#09090B] cursor-pointer">{copied === 'image' ? <Check className="size-3.5" /> : <ExternalLink className="size-3.5" />}{copied === 'image' ? 'Copied' : 'Copy image link'}</button>
            {card.hasImageSnapshot && <a href={`/image/${encodeURIComponent(card.id)}`} download className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white dark:bg-white dark:text-zinc-950"><Download className="size-3.5" /> PNG</a>}
          </div>
        </div>
        <PublicCardComments
          cardId={card.id}
          serverToken={serverToken}
          onRequireSignIn={onRequireSignIn}
        />
        <p className="mt-4 text-center text-xs text-zinc-500">Made with LogToCard</p>
      </div>

      <CardFullScreenModal
        open={fullScreenOpen}
        onClose={() => setFullScreenOpen(false)}
        card={card}
        title={card.ownerUsername ? `@${card.ownerUsername}` : 'Public Card'}
        permalinkPath={`/c/${encodeURIComponent(card.id)}`}
      />
    </section>
  );
};
