import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy, Download, ExternalLink, QrCode, X } from 'lucide-react';
import { CardOwnerBadge, CardState } from '../types/card';
import { CardExportFormat, exportCardToImage } from '../utils/exportCardPng';
import { AppSelect } from './AppSelect';
import { CardPreview } from './CardPreview';
import { MOTION_EASE, MOTION_FAST } from './MotionPrimitives';

interface CardFullScreenModalProps {
  open: boolean;
  onClose: () => void;
  card: CardState | null;
  ownerBadge?: CardOwnerBadge;
  title?: string;
  subtitle?: string;
  permalinkPath?: string;
  attributionHref?: string;
  onOpenPermalink?: () => void;
}

export const CardFullScreenModal: React.FC<CardFullScreenModalProps> = ({
  open,
  onClose,
  card,
  ownerBadge,
  title,
  subtitle,
  permalinkPath,
  attributionHref,
  onOpenPermalink,
}) => {
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [exportFormat, setExportFormat] = useState<CardExportFormat>('png');
  const [export4k, setExport4k] = useState(false);
  const [includeQr, setIncludeQr] = useState(false);

  const hasCardLink = Boolean(permalinkPath);

  useEffect(() => {
    if (!open || !hasCardLink) {
      setIncludeQr(false);
    }
  }, [open, hasCardLink, permalinkPath]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const fullPermalink =
    permalinkPath && typeof window !== 'undefined'
      ? `${window.location.origin}${permalinkPath.startsWith('/') ? permalinkPath : `/${permalinkPath}`}`
      : typeof window !== 'undefined'
        ? window.location.href
        : '';

  const handleCopyLink = async () => {
    if (!fullPermalink) return;
    try {
      await navigator.clipboard.writeText(fullPermalink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = async () => {
    if (!card) return;
    setDownloading(true);
    try {
      await exportCardToImage(
        card,
        {
          ownerBadge,
          customWatermark: card.customWatermark,
          scale: 2,
          resolutionPreset: export4k ? '4k' : 'standard',
          includeQr: includeQr && hasCardLink,
          qrUrl: hasCardLink ? permalinkPath : undefined,
          attributionUrl: attributionHref || permalinkPath || '/',
        },
        exportFormat
      );
    } finally {
      setDownloading(false);
    }
  };

  const maxWidthClass =
    card?.aspectRatio === '9:16'
      ? 'max-w-[360px]'
      : card?.aspectRatio === '4:5'
        ? 'max-w-[440px]'
        : card?.aspectRatio === '16:9'
          ? 'max-w-[780px]'
          : 'max-w-[540px]';

  return (
    <AnimatePresence>
      {open && card && (
        <motion.div
          key="card-fullscreen-modal"
          role="dialog"
          aria-modal="true"
          aria-label={title || 'Full screen card view'}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={MOTION_FAST}
          className="fixed inset-0 z-[90] flex flex-col bg-zinc-950/82 backdrop-blur-xl p-3 sm:p-6 overflow-y-auto"
          onClick={onClose}
        >
          {/* Floating Action Header */}
          <div
            className="mx-auto flex w-full max-w-5xl flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 rounded-2xl border border-white/15 bg-zinc-900/60 backdrop-blur-2xl p-3 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_18px_40px_-14px_rgba(0,0,0,0.65)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              {title && (
                <div className="truncate text-sm font-semibold text-white">{title}</div>
              )}
              {subtitle && (
                <div className="truncate text-xs text-zinc-400">{subtitle}</div>
              )}
              {!title && !subtitle && (
                <div className="text-xs font-medium text-zinc-300">Full-Screen View</div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {permalinkPath && (
                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs font-medium text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Link Copied' : 'Copy Link'}
                </button>
              )}

              {permalinkPath &&
                (onOpenPermalink ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenPermalink();
                    }}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs font-medium text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open Link
                  </button>
                ) : (
                  <a
                    href={permalinkPath}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open Link
                  </a>
                ))}

              {hasCardLink && (
                <button
                  type="button"
                  aria-pressed={includeQr}
                  onClick={() => setIncludeQr((prev) => !prev)}
                  title="Stamp this card's QR code onto export"
                  className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-xs font-medium cursor-pointer ${
                    includeQr
                      ? 'border-white bg-white text-zinc-950'
                      : 'border-zinc-700 bg-zinc-950 text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  <QrCode className="h-3.5 w-3.5" />
                  QR
                </button>
              )}

              <button
                type="button"
                aria-pressed={export4k}
                onClick={() => setExport4k((prev) => !prev)}
                title="Export in true 4K HD (3840px long edge)"
                className={`inline-flex min-h-[34px] items-center rounded-lg border px-2.5 text-xs font-mono font-semibold cursor-pointer whitespace-nowrap ${
                  export4k
                    ? 'border-white bg-white text-zinc-950'
                    : 'border-zinc-700 bg-zinc-950 text-zinc-200 hover:bg-zinc-800'
                }`}
              >
                4K HD
              </button>

              <AppSelect
                aria-label="Full screen export format"
                menuTitle="Export format"
                value={exportFormat}
                onChange={(e) => setExportFormat(e.target.value as CardExportFormat)}
                className="min-h-[34px] rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs font-medium text-zinc-200"
              >
                <option value="png">PNG</option>
                <option value="pdf">PDF (Links)</option>
                <option value="svg">SVG (Links)</option>
                <option value="jpg">JPG</option>
                <option value="webp">WebP</option>
              </AppSelect>

              <button
                type="button"
                disabled={downloading}
                onClick={() => void handleDownload()}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 disabled:opacity-60 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                {downloading
                  ? 'Exporting…'
                  : export4k
                    ? `Export 4K HD ${exportFormat.toUpperCase()}`
                    : `Export ${exportFormat.toUpperCase()}`}
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close full-screen view"
                className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-zinc-700 bg-zinc-950 text-zinc-300 hover:bg-zinc-800 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Centered Card Stage */}
          <div className="my-auto flex flex-1 w-full items-center justify-center py-4 min-h-0">
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ duration: 0.22, ease: MOTION_EASE }}
              className={`w-full ${maxWidthClass} my-auto max-h-[82vh] overflow-auto`}
              onClick={(e) => e.stopPropagation()}
            >
              <CardPreview
                card={card}
                ownerBadge={ownerBadge}
                pulseKey={0}
                interactiveLinks
                attributionHref={attributionHref || permalinkPath || '/'}
              />
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
