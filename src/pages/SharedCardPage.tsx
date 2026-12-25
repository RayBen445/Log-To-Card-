import React, { useEffect, useState } from 'react';
import useSWR from 'swr';
import { Check, Code2, Copy, Download, ExternalLink, Flag, Loader2, Maximize2, QrCode } from 'lucide-react';
import { apiGetPublicCard } from '../services/cardRepository';
import { AppSelect } from '../components/AppSelect';
import { CardFullScreenModal } from '../components/CardFullScreenModal';
import { CardPreview } from '../components/CardPreview';
import { EmbedCodeModal } from '../components/EmbedCodeModal';
import { UserBadges } from '../components/VerifiedBadge';
import { PublicCardComments } from '../components/PublicCardComments';
import { ReportModal } from '../components/ReportModal';
import { CardExportFormat, exportCardToImage } from '../utils/exportCardPng';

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
  const [embedOpen, setEmbedOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<CardExportFormat>('png');
  const [export4k, setExport4k] = useState(false);
  const [includeQr, setIncludeQr] = useState(false);
  const [exporting, setExporting] = useState(false);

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

  const handleExport = async () => {
    if (!card) return;
    setExporting(true);
    try {
      await exportCardToImage(
        card,
        {
          customWatermark: card.customWatermark,
          scale: 2,
          resolutionPreset: export4k ? '4k' : 'standard',
          includeQr,
          qrUrl: `/c/${encodeURIComponent(card.id)}`,
          attributionUrl: card.ownerUsername
            ? `/@${encodeURIComponent(card.ownerUsername)}`
            : '/',
        },
        exportFormat
      );
      onPromptFeedback?.();
    } finally {
      setExporting(false);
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
            {card.ownerUsername ? (
              <a
                href={`/@${encodeURIComponent(card.ownerUsername)}`}
                className="hover:text-zinc-950 hover:underline dark:hover:text-white"
              >
                Shared by @{card.ownerUsername}
              </a>
            ) : (
              'Public card'
            )}
            <UserBadges
              isOfficial={card.ownerUsername?.toLowerCase() === 'logtocard'}
              isVerified={card.ownerIsVerified}
              isPro={card.ownerIsPro}
              size={19}
            />
          </span>
        </header>
        <CardPreview
          card={card}
          pulseKey={0}
          interactiveLinks
          attributionHref={
            card.ownerUsername ? `/@${encodeURIComponent(card.ownerUsername)}` : '/'
          }
        />
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border liquid-glass p-3.5">
          <p className="min-w-0 flex-1 text-xs leading-relaxed text-zinc-500">
            Share the link, embed on your site, or export a PNG, QR-stamped image, or clickable PDF.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setFullScreenOpen(true)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:text-zinc-200 dark:hover:bg-[#09090B] cursor-pointer"><Maximize2 className="size-3.5" />Full Screen</button>
            <button type="button" onClick={() => setEmbedOpen(true)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:text-zinc-200 dark:hover:bg-[#09090B] cursor-pointer"><Code2 className="size-3.5" />Embed</button>
            <button type="button" onClick={() => setReportOpen(true)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-500 hover:border-red-500/30 hover:text-red-600 dark:border-[#27272A] dark:text-zinc-400 dark:hover:text-red-400 cursor-pointer"><Flag className="size-3.5" />Report</button>
            <button type="button" onClick={() => void copyLink('card')} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:text-zinc-200 dark:hover:bg-[#09090B] cursor-pointer">{copied === 'card' ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}{copied === 'card' ? 'Copied' : 'Copy link'}</button>
            {card.hasImageSnapshot && <button type="button" onClick={() => void copyLink('image')} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:text-zinc-200 dark:hover:bg-[#09090B] cursor-pointer">{copied === 'image' ? <Check className="size-3.5" /> : <ExternalLink className="size-3.5" />}{copied === 'image' ? 'Copied' : 'Image link'}</button>}
            <button
              type="button"
              aria-pressed={includeQr}
              onClick={() => setIncludeQr((v) => !v)}
              title="Stamp scannable QR code onto exported card"
              className={`inline-flex min-h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium cursor-pointer ${
                includeQr
                  ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                  : 'border-zinc-200 text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:text-zinc-200 dark:hover:bg-[#09090B]'
              }`}
            >
              <QrCode className="size-3.5" />
              QR
            </button>
            <button
              type="button"
              aria-pressed={export4k}
              onClick={() => setExport4k((v) => !v)}
              title="Export in true 4K HD (3840px long edge)"
              className={`inline-flex min-h-9 items-center rounded-lg border px-2.5 text-xs font-mono font-semibold cursor-pointer whitespace-nowrap ${
                export4k
                  ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                  : 'border-zinc-200 text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:text-zinc-200 dark:hover:bg-[#09090B]'
              }`}
            >
              4K HD
            </button>
            <AppSelect
              aria-label="Download format"
              menuTitle="Download format"
              value={exportFormat}
              onChange={(e) => setExportFormat(e.target.value as CardExportFormat)}
              className="min-h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
            >
              <option value="png">PNG</option>
              <option value="pdf">PDF (Links)</option>
              <option value="svg">SVG (Links)</option>
              <option value="jpg">JPG</option>
              <option value="webp">WebP</option>
            </AppSelect>
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExport()}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 disabled:opacity-60 cursor-pointer"
            >
              <Download className="size-3.5" />
              {exporting
                ? 'Exporting…'
                : export4k
                  ? `Export 4K HD ${exportFormat.toUpperCase()}`
                  : `Export ${exportFormat.toUpperCase()}`}
            </button>
          </div>
        </div>
        <PublicCardComments
          cardId={card.id}
          serverToken={serverToken}
          onRequireSignIn={onRequireSignIn}
        />
        <p className="mt-4 text-center text-xs text-zinc-500">
          Made with{' '}
          <a href="/studio" className="underline underline-offset-4 hover:text-zinc-900 dark:hover:text-white">
            LogToCard by Kontyra
          </a>
        </p>
      </div>

      <CardFullScreenModal
        open={fullScreenOpen}
        onClose={() => setFullScreenOpen(false)}
        card={card}
        title={card.ownerUsername ? `@${card.ownerUsername}` : 'Public Card'}
        permalinkPath={`/c/${encodeURIComponent(card.id)}`}
      />

      <EmbedCodeModal
        open={embedOpen}
        onClose={() => setEmbedOpen(false)}
        embedType="card"
        cardId={card.id}
        title={card.quote.slice(0, 80)}
      />

      <ReportModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        targetType="card"
        targetId={card.id}
        targetLabel={card.ownerUsername ? `card by @${card.ownerUsername}` : 'this card'}
        serverToken={serverToken}
      />
    </section>
  );
};
