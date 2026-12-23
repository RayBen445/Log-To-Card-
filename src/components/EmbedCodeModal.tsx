import React, { useMemo, useState } from 'react';
import { Check, Code2, Copy, ExternalLink, X } from 'lucide-react';

interface EmbedCodeModalProps {
  open: boolean;
  onClose: () => void;
  embedType: 'card' | 'scratch';
  cardId: string;
  title?: string;
}

export const EmbedCodeModal: React.FC<EmbedCodeModalProps> = ({
  open,
  onClose,
  embedType,
  cardId,
  title,
}) => {
  const [themeMode, setThemeMode] = useState<'auto' | 'dark' | 'light'>('auto');
  const [heightPx, setHeightPx] = useState<440 | 520 | 620>(520);
  const [copied, setCopied] = useState(false);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://logtocard.kontyra.name.ng';
  const embedPath =
    embedType === 'scratch'
      ? `/embed/scratch/${encodeURIComponent(cardId)}`
      : `/embed/card/${encodeURIComponent(cardId)}`;
  const embedUrl = `${origin}${embedPath}${themeMode === 'auto' ? '' : `?theme=${themeMode}`}`;

  const iframeTitle = (title || (embedType === 'scratch' ? 'LogToCard Scratch Card' : 'LogToCard Card'))
    .replace(/"/g, '&quot;')
    .slice(0, 100);

  const snippet = useMemo(
    () =>
      `<iframe src="${embedUrl}" title="${iframeTitle}" width="100%" height="${heightPx}" style="border:0;border-radius:16px;overflow:hidden;max-width:480px;" loading="lazy" allow="clipboard-write"></iframe>`,
    [embedUrl, iframeTitle, heightPx]
  );

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="embed-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 shadow-2xl dark:border-[#27272A] dark:bg-[#121215] space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-zinc-500">
              <Code2 className="h-3.5 w-3.5" />
              <span>Embed {embedType === 'scratch' ? 'Scratch Card' : 'Card'}</span>
            </div>
            <h2
              id="embed-modal-title"
              className="mt-1 text-base font-semibold text-zinc-950 dark:text-white"
            >
              Add to any website, Notion, or blog
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close embed modal"
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950 dark:hover:bg-zinc-800 dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <span className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Background Theme
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]">
              {(
                [
                  { id: 'auto', label: 'Auto' },
                  { id: 'dark', label: 'Dark' },
                  { id: 'light', label: 'Light' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setThemeMode(opt.id)}
                  className={`rounded-md py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    themeMode === opt.id
                      ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-white'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Iframe Height
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]">
              {([440, 520, 620] as const).map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setHeightPx(h)}
                  className={`rounded-md py-1.5 text-[11px] font-mono font-medium transition-colors cursor-pointer ${
                    heightPx === h
                      ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-white'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {h}px
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <label
            htmlFor="embed-iframe-code"
            className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5"
          >
            HTML Embed Code
          </label>
          <textarea
            id="embed-iframe-code"
            readOnly
            rows={4}
            value={snippet}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full rounded-xl border border-zinc-200 bg-zinc-50 p-3 font-mono text-[11px] leading-relaxed text-zinc-800 focus:border-zinc-950 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 dark:focus:border-white"
          />
          <p className="mt-1.5 text-[11px] text-zinc-500">
            {embedType === 'scratch'
              ? 'Visitors can scratch the metallic foil directly inside the embedded frame.'
              : 'Renders a clean card-only view with your theme, typography, and artwork.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-100 dark:border-[#27272A]">
          <a
            href={embedUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-[#27272A] dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Preview Embed
          </a>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#09090B] px-4 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied Embed Code' : 'Copy Embed Code'}
          </button>
        </div>
      </div>
    </div>
  );
};
