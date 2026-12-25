import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  Download,
  FolderOpen,
  Loader2,
  Package,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { CardOwnerBadge, CardState } from '../types/card';
import {
  DraftStatus,
  QueuedCardDraft,
  buildQueueScheduleCsv,
  createDraftId,
  loadDraftQueue,
  saveDraftQueue,
} from '../utils/draftQueue';
import { renderCardToDataUrl } from '../utils/exportCardPng';
import { buildZipBlob, dataUrlToUint8Array } from '../utils/zipExport';

interface DraftQueueModalProps {
  open: boolean;
  onClose: () => void;
  currentCard: CardState;
  onLoadCardIntoStudio: (card: CardState) => void;
  customWatermark?: string;
  brandName?: string;
  brandAccentColor?: string;
  brandLogoUrl?: string;
  ownerBadge?: CardOwnerBadge;
}

export const DraftQueueModal: React.FC<DraftQueueModalProps> = ({
  open,
  onClose,
  currentCard,
  onLoadCardIntoStudio,
  customWatermark,
  brandName,
  brandAccentColor,
  brandLogoUrl,
  ownerBadge,
}) => {
  const [items, setItems] = useState<QueuedCardDraft[]>(() => loadDraftQueue());
  const [label, setLabel] = useState('');
  const [campaign, setCampaign] = useState('Weekly');
  const [scheduledFor, setScheduledFor] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [filterCampaign, setFilterCampaign] = useState<string>('All');
  const [exportingZip, setExportingZip] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const campaigns = useMemo(() => {
    const set = new Set<string>();
    items.forEach((it) => {
      if (it.campaign.trim()) set.add(it.campaign.trim());
    });
    return ['All', ...Array.from(set).sort()];
  }, [items]);

  const visibleItems = useMemo(() => {
    return items
      .filter((it) => filterCampaign === 'All' || it.campaign === filterCampaign)
      .sort((a, b) => (a.scheduledFor || '9999').localeCompare(b.scheduledFor || '9999'));
  }, [items, filterCampaign]);

  if (!open) return null;

  const commit = (next: QueuedCardDraft[]) => {
    setItems(next);
    saveDraftQueue(next);
  };

  const handleSaveCurrent = (e: React.FormEvent) => {
    e.preventDefault();
    const safeQuote = currentCard.quote.trim();
    if (!safeQuote) {
      setErrorMessage('Write quote text in Studio before queueing a draft.');
      return;
    }
    const nextItem: QueuedCardDraft = {
      id: createDraftId(),
      label: label.trim() || safeQuote.slice(0, 32),
      campaign: campaign.trim() || 'General',
      scheduledFor: scheduledFor.trim(),
      status: 'draft',
      card: { ...currentCard },
      createdAtMs: Date.now(),
    };
    commit([nextItem, ...items]);
    setLabel('');
    setErrorMessage(null);
    setStatusMessage(`Saved "${nextItem.label}" to your draft queue.`);
  };

  const handleToggleStatus = (id: string) => {
    const order: DraftStatus[] = ['draft', 'ready', 'exported'];
    const next = items.map((it) => {
      if (it.id !== id) return it;
      const nextStatus = order[(order.indexOf(it.status) + 1) % order.length];
      return { ...it, status: nextStatus };
    });
    commit(next);
  };

  const handleDelete = (id: string) => {
    commit(items.filter((it) => it.id !== id));
  };

  const handleBatchExport = async () => {
    if (exportingZip || visibleItems.length === 0) return;
    setExportingZip(true);
    setExportProgress(0);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const entries = [];
      for (let i = 0; i < visibleItems.length; i += 1) {
        const it = visibleItems[i];
        const dataUrl = await renderCardToDataUrl(it.card, {
          customWatermark,
          brandName,
          brandAccentColor,
          brandLogoUrl,
          ownerBadge,
          format: 'png',
          scale: 1,
        });
        const slug =
          (it.label || it.campaign || `card-${i + 1}`)
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '')
            .slice(0, 32) || `card-${i + 1}`;
        const filename = `${String(i + 1).padStart(2, '0')}-${slug}.png`;
        entries.push({ filename, data: dataUrlToUint8Array(dataUrl) });
        setExportProgress(Math.round(((i + 1) / visibleItems.length) * 100));
      }

      const csvBytes = new TextEncoder().encode(buildQueueScheduleCsv(visibleItems));
      entries.push({ filename: 'schedule.csv', data: csvBytes });

      const blob = buildZipBlob(entries);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const tagSlug =
        filterCampaign === 'All'
          ? 'all-campaigns'
          : filterCampaign.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      a.download = `logtocard-queue-${tagSlug}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      const exportedIds = new Set(visibleItems.map((it) => it.id));
      commit(
        items.map((it) => (exportedIds.has(it.id) ? { ...it, status: 'exported' } : it))
      );
      setStatusMessage(
        `Exported ${visibleItems.length} card${visibleItems.length === 1 ? '' : 's'} + schedule.csv.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Batch ZIP export failed.');
    } finally {
      setExportingZip(false);
      setExportProgress(0);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Scheduled Draft Queue"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-[#27272A] dark:bg-[#121215]">
        <header className="flex items-center justify-between gap-3 border-b border-zinc-200 px-5 py-4 dark:border-[#27272A]">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-white">
              <CalendarClock className="h-4 w-4 shrink-0" />
              <span>Scheduled Draft Queue</span>
              <span className="font-mono text-xs font-normal text-zinc-500 tabular-nums">
                {items.length} saved locally
              </span>
            </div>
            <p className="text-xs text-zinc-500">
              Plan weekly series in your browser and batch-export PNGs with a schedule manifest.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close draft queue"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-[#27272A] dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Save Current Card Form */}
          <form
            onSubmit={handleSaveCurrent}
            className="grid grid-cols-1 gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 dark:border-[#27272A] dark:bg-[#09090B] sm:grid-cols-12"
          >
            <input
              type="text"
              maxLength={48}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Draft title (optional)"
              className="min-h-10 rounded-lg border border-zinc-200 bg-white px-3 text-xs text-zinc-950 sm:col-span-4 dark:border-[#27272A] dark:bg-[#121215] dark:text-white"
            />
            <input
              type="text"
              maxLength={28}
              value={campaign}
              onChange={(e) => setCampaign(e.target.value)}
              placeholder="Campaign tag"
              className="min-h-10 rounded-lg border border-zinc-200 bg-white px-3 text-xs text-zinc-950 sm:col-span-3 dark:border-[#27272A] dark:bg-[#121215] dark:text-white"
            />
            <input
              type="date"
              value={scheduledFor}
              onChange={(e) => setScheduledFor(e.target.value)}
              className="min-h-10 rounded-lg border border-zinc-200 bg-white px-2.5 font-mono text-xs text-zinc-950 sm:col-span-3 dark:border-[#27272A] dark:bg-[#121215] dark:text-white"
            />
            <button
              type="submit"
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white hover:bg-zinc-800 sm:col-span-2 dark:bg-white dark:text-[#09090B] cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Queue
            </button>
          </form>

          {/* Campaign Filter Strip */}
          {campaigns.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {campaigns.map((tag) => {
                const active = filterCampaign === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setFilterCampaign(tag)}
                    className={`min-h-8 rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          )}

          {/* Queue Rows */}
          {visibleItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-200 p-10 text-center dark:border-[#27272A]">
              <FolderOpen className="mx-auto mb-2 h-6 w-6 text-zinc-400" />
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                No queued drafts yet.
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Save your current Studio card above to build a weekly batch export.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 dark:divide-[#27272A] dark:border-[#27272A]">
              {visibleItems.map((it) => (
                <div
                  key={it.id}
                  className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="truncate font-semibold text-zinc-950 dark:text-white">
                        {it.label}
                      </span>
                      <span className="font-mono text-[11px] text-zinc-500">
                        {it.campaign}
                      </span>
                      {it.scheduledFor && (
                        <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                          · {it.scheduledFor}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-xs text-zinc-600 dark:text-zinc-400">
                      {it.card.quote}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(it.id)}
                      className="min-h-8 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 font-mono text-[11px] uppercase text-zinc-700 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 cursor-pointer"
                    >
                      {it.status}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onLoadCardIntoStudio(it.card);
                        onClose();
                      }}
                      className="min-h-8 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 cursor-pointer"
                    >
                      Load
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(it.id)}
                      aria-label={`Remove ${it.label}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 text-zinc-500 hover:text-red-600 dark:border-[#27272A] dark:text-zinc-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <footer className="flex flex-col gap-3 border-t border-zinc-200 px-5 py-4 dark:border-[#27272A] sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 text-xs">
            {errorMessage && (
              <span className="font-medium text-red-600 dark:text-red-400">{errorMessage}</span>
            )}
            {statusMessage && !errorMessage && (
              <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-300">
                <Check className="h-3.5 w-3.5" />
                {statusMessage}
              </span>
            )}
            {!errorMessage && !statusMessage && (
              <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                Includes schedule.csv manifest
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={exportingZip || visibleItems.length === 0}
            onClick={() => void handleBatchExport()}
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-[#09090B] cursor-pointer whitespace-nowrap"
          >
            {exportingZip ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Exporting {exportProgress}%
              </>
            ) : (
              <>
                <Package className="h-3.5 w-3.5" />
                Batch Export {visibleItems.length} Card{visibleItems.length === 1 ? '' : 's'} (ZIP)
                <Download className="h-3 w-3 opacity-70" />
              </>
            )}
          </button>
        </footer>
      </div>
    </div>
  );
};
