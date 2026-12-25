import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  FileText,
  Layers,
  Loader2,
  Package,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import { CardPreview } from './CardPreview';
import {
  CardOwnerBadge,
  CardState,
  getCardPixelDimensions,
} from '../types/card';
import { splitTextIntoCarouselSlides } from '../utils/carouselSplit';
import { renderCardToDataUrl } from '../utils/exportCardPng';
import { buildZipBlob, dataUrlToUint8Array } from '../utils/zipExport';

interface CarouselBuilderModalProps {
  open: boolean;
  onClose: () => void;
  baseCard: CardState;
  initialRawText?: string;
  customWatermark?: string;
  brandName?: string;
  brandAccentColor?: string;
  brandLogoUrl?: string;
  ownerBadge?: CardOwnerBadge;
}

export const CarouselBuilderModal: React.FC<CarouselBuilderModalProps> = ({
  open,
  onClose,
  baseCard,
  initialRawText,
  customWatermark,
  brandName,
  brandAccentColor,
  brandLogoUrl,
  ownerBadge,
}) => {
  const seedSlides = () => {
    const source = (initialRawText || baseCard.quote || '').trim();
    const split = splitTextIntoCarouselSlides(source, 10);
    if (split.length >= 2) return split;
    if (split.length === 1) {
      return [
        split[0],
        'Add your key takeaway, data point, or lesson for slide 2.',
        'Wrap up with a clear call to action or link on your final slide.',
      ];
    }
    return [
      'Hook your readers with one sharp insight.',
      'Break down the core step, idea, or lesson clearly.',
      'Close with a takeaway worth bookmarking or sharing.',
    ];
  };

  const [slides, setSlides] = useState<string[]>(seedSlides);
  const [activeIndex, setActiveIndex] = useState(0);
  const [rawPaste, setRawPaste] = useState('');
  const [showSlideNumbers, setShowSlideNumbers] = useState(true);
  const [showSplitter, setShowSplitter] = useState(false);
  const [exporting, setExporting] = useState<'zip' | 'pdf' | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const safeIndex = Math.min(Math.max(0, activeIndex), Math.max(0, slides.length - 1));

  const slideCards = useMemo<CardState[]>(() => {
    const total = slides.length;
    return slides.map((text, idx) => {
      const slideTag = `${String(idx + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
      return {
        ...baseCard,
        quote: text,
        mode: showSlideNumbers ? 'announcement' : baseCard.mode,
        modeMeta: showSlideNumbers
          ? {
              ...(baseCard.modeMeta || {}),
              badge: slideTag,
            }
          : baseCard.modeMeta,
      };
    });
  }, [slides, baseCard, showSlideNumbers]);

  if (!open) return null;

  const handleAutoSplit = () => {
    const split = splitTextIntoCarouselSlides(rawPaste, 10);
    if (split.length === 0) {
      setErrorMessage('Paste a thread, announcement, or paragraph list to split.');
      return;
    }
    setSlides(split.slice(0, 10));
    setActiveIndex(0);
    setShowSplitter(false);
    setErrorMessage(null);
    setStatusMessage(`Split into ${split.length} slide${split.length === 1 ? '' : 's'}.`);
  };

  const handleUpdateSlide = (idx: number, value: string) => {
    setSlides((prev) => prev.map((s, i) => (i === idx ? value : s)));
  };

  const handleAddSlide = () => {
    if (slides.length >= 10) return;
    setSlides((prev) => [...prev, 'New slide text...']);
    setActiveIndex(slides.length);
  };

  const handleRemoveSlide = (idx: number) => {
    if (slides.length <= 2) return;
    setSlides((prev) => prev.filter((_, i) => i !== idx));
    setActiveIndex((prev) => Math.max(0, Math.min(prev, slides.length - 2)));
  };

  const handleMoveSlide = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= slides.length) return;
    setSlides((prev) => {
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
    setActiveIndex(target);
  };

  const renderOptions = {
    customWatermark,
    brandName,
    brandAccentColor,
    brandLogoUrl,
    ownerBadge,
    format: 'png' as const,
    scale: 1 as const,
  };

  const handleExportZip = async () => {
    if (exporting) return;
    setExporting('zip');
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const entries = [];
      for (let i = 0; i < slideCards.length; i += 1) {
        const dataUrl = await renderCardToDataUrl(slideCards[i], renderOptions);
        const filename = `slide-${String(i + 1).padStart(2, '0')}.png`;
        entries.push({ filename, data: dataUrlToUint8Array(dataUrl) });
      }
      const blob = buildZipBlob(entries);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `logtocard-carousel-${slideCards.length}-slides.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatusMessage(`Downloaded ${slideCards.length} numbered PNG slides as a ZIP.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not export carousel ZIP.');
    } finally {
      setExporting(null);
    }
  };

  const handleExportPdf = async () => {
    if (exporting) return;
    setExporting('pdf');
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const dims = getCardPixelDimensions(baseCard.aspectRatio, baseCard.customDimensions);
      const orientation = dims.width > dims.height ? 'landscape' : 'portrait';
      const pdf = new jsPDF({
        orientation,
        unit: 'px',
        format: [dims.width, dims.height],
        hotfixes: ['px_scaling'],
      });

      for (let i = 0; i < slideCards.length; i += 1) {
        if (i > 0) pdf.addPage([dims.width, dims.height], orientation);
        const dataUrl = await renderCardToDataUrl(slideCards[i], renderOptions);
        pdf.addImage(dataUrl, 'PNG', 0, 0, dims.width, dims.height, undefined, 'FAST');
      }
      pdf.save(`logtocard-carousel-${slideCards.length}-slides.pdf`);
      setStatusMessage(`Exported ${slideCards.length}-page carousel PDF.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not export carousel PDF.');
    } finally {
      setExporting(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Multi-slide Carousel Builder"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-[#27272A] dark:bg-[#121215]">
        {/* Header */}
        <header className="flex items-center justify-between gap-3 border-b border-zinc-200 px-5 py-4 dark:border-[#27272A]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-white">
              <Layers className="h-4 w-4 shrink-0" />
              <span className="truncate">Carousel Builder</span>
              <span className="font-mono text-xs font-normal text-zinc-500 tabular-nums">
                {slides.length} slides
              </span>
            </div>
            <p className="text-xs text-zinc-500">
              Inherits your Studio theme, font, ratio, and brand settings.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close carousel builder"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          {/* Left: Slide Preview + Swipe Controls */}
          <div className="space-y-4">
            <div className="flex items-center justify-center rounded-2xl border border-zinc-200 bg-zinc-100/70 p-4 sm:p-6 dark:border-[#27272A] dark:bg-[#09090B]">
              <div className="w-full max-w-[400px]">
                <CardPreview
                  pulseKey={safeIndex}
                  card={slideCards[safeIndex]}
                  customWatermark={customWatermark}
                  brandName={brandName}
                  brandAccentColor={brandAccentColor}
                  brandLogoUrl={brandLogoUrl}
                  ownerBadge={ownerBadge}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safeIndex === 0}
                  onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-800 disabled:opacity-40 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Prev
                </button>
                <span className="font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
                  Slide {safeIndex + 1} / {slides.length}
                </span>
                <button
                  type="button"
                  disabled={safeIndex >= slides.length - 1}
                  onClick={() => setActiveIndex((i) => Math.min(slides.length - 1, i + 1))}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-800 disabled:opacity-40 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 cursor-pointer"
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <label className="inline-flex min-h-9 items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showSlideNumbers}
                  onChange={(e) => setShowSlideNumbers(e.target.checked)}
                  className="h-4 w-4 accent-zinc-950 dark:accent-white"
                />
                Slide numbers (01 / {String(slides.length).padStart(2, '0')})
              </label>
            </div>
          </div>

          {/* Right: Slide Editor + Thread Splitter */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowSplitter((v) => !v)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {showSplitter ? 'Hide Thread Splitter' : 'Paste & Auto-Split'}
              </button>
              <button
                type="button"
                disabled={slides.length >= 10}
                onClick={handleAddSlide}
                className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-800 disabled:opacity-40 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Slide
              </button>
            </div>

            {showSplitter && (
              <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-[#27272A] dark:bg-[#09090B]">
                <textarea
                  rows={4}
                  value={rawPaste}
                  onChange={(e) => setRawPaste(e.target.value)}
                  placeholder="Paste a thread, numbered list, or multi-paragraph post..."
                  className="w-full resize-none rounded-lg border border-zinc-200 bg-white p-2.5 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#121215] dark:text-white"
                />
                <button
                  type="button"
                  onClick={handleAutoSplit}
                  className="min-h-9 w-full rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer"
                >
                  Split into Slides (up to 10)
                </button>
              </div>
            )}

            <div className="max-h-[380px] space-y-2 overflow-y-auto pr-1">
              {slides.map((text, idx) => {
                const isActive = idx === safeIndex;
                return (
                  <div
                    key={idx}
                    onClick={() => setActiveIndex(idx)}
                    className={`rounded-xl border p-2.5 transition-colors cursor-pointer ${
                      isActive
                        ? 'border-zinc-950 bg-zinc-50 dark:border-white dark:bg-[#09090B]'
                        : 'border-zinc-200 bg-white dark:border-[#27272A] dark:bg-[#121215]'
                    }`}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-zinc-500 tabular-nums">
                        Slide {String(idx + 1).padStart(2, '0')}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMoveSlide(idx, -1);
                          }}
                          aria-label={`Move slide ${idx + 1} earlier`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-zinc-200 text-zinc-600 disabled:opacity-30 dark:border-[#27272A] dark:text-zinc-300 cursor-pointer"
                        >
                          <ArrowLeft className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === slides.length - 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMoveSlide(idx, 1);
                          }}
                          aria-label={`Move slide ${idx + 1} later`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-zinc-200 text-zinc-600 disabled:opacity-30 dark:border-[#27272A] dark:text-zinc-300 cursor-pointer"
                        >
                          <ArrowRight className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={slides.length <= 2}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveSlide(idx);
                          }}
                          aria-label={`Remove slide ${idx + 1}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-zinc-200 text-zinc-500 hover:text-red-600 disabled:opacity-30 dark:border-[#27272A] dark:text-zinc-400 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      value={text}
                      maxLength={320}
                      onFocus={() => setActiveIndex(idx)}
                      onChange={(e) => handleUpdateSlide(idx, e.target.value)}
                      className="w-full resize-none rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#121215] dark:text-white"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <footer className="flex flex-col gap-3 border-t border-zinc-200 px-5 py-4 dark:border-[#27272A] sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 text-xs">
            {errorMessage && (
              <span className="font-medium text-red-600 dark:text-red-400">{errorMessage}</span>
            )}
            {statusMessage && !errorMessage && (
              <span className="font-medium text-emerald-700 dark:text-emerald-300">{statusMessage}</span>
            )}
            {!errorMessage && !statusMessage && (
              <span className="text-zinc-500">Exports directly in your browser.</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => void handleExportZip()}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-4 text-xs font-semibold text-zinc-900 hover:bg-zinc-100 disabled:opacity-50 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
            >
              {exporting === 'zip' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Package className="h-3.5 w-3.5" />
              )}
              Numbered PNGs (ZIP)
            </button>
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => void handleExportPdf()}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
            >
              {exporting === 'pdf' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileText className="h-3.5 w-3.5" />
              )}
              Single PDF
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};
