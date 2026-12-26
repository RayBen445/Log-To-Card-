import React, { useState } from 'react';
import { Layers, Link2, Loader2, X } from 'lucide-react';
import { ExtractedLinkResult, apiExtractLinkMeta } from '../services/cardRepository';

interface LinkImportModalProps {
  open: boolean;
  onClose: () => void;
  serverToken: string | null;
  onApplyToCard: (payload: { headline?: string; quote: string; author: string; ctaUrl: string }) => void;
  onSendToCarousel: (rawText: string) => void;
  onNavigateSignIn?: () => void;
}

export const LinkImportModal: React.FC<LinkImportModalProps> = ({
  open,
  onClose,
  serverToken,
  onApplyToCard,
  onSendToCarousel,
  onNavigateSignIn,
}) => {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ExtractedLinkResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleFetch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serverToken) {
      setError('Sign in to import metadata from links.');
      return;
    }
    const trimmed = url.trim();
    if (!trimmed) {
      setError('Paste a blog post, article, or changelog URL.');
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const data = await apiExtractLinkMeta(serverToken, trimmed);
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import that link.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Import Link to Card"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-[#27272A] dark:bg-[#121215]">
        <header className="flex items-center justify-between border-b border-zinc-200 px-5 py-4 dark:border-[#27272A]">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-white">
            <Link2 className="h-4 w-4" />
            Import Link to Card
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close link importer"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-[#27272A] dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="space-y-4 p-5">
          {!serverToken ? (
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-center dark:border-[#27272A] dark:bg-[#09090B]">
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Sign in to extract article titles, excerpts, and site names safely.
              </p>
              {onNavigateSignIn && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigateSignIn();
                  }}
                  className="mt-3 min-h-9 rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white dark:bg-white dark:text-[#09090B] cursor-pointer"
                >
                  Sign in
                </button>
              )}
            </div>
          ) : (
            <form onSubmit={(e) => void handleFetch(e)} className="flex gap-2">
              <input
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com/blog/launch-post"
                className="min-h-10 flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
              <button
                type="submit"
                disabled={loading}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-[#09090B] cursor-pointer whitespace-nowrap"
              >
                {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Fetch
              </button>
            </form>
          )}

          {error && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300">
              {error}
            </p>
          )}

          {result && (
            <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-[#27272A] dark:bg-[#09090B]">
              <div className="font-mono text-[11px] uppercase tracking-wide text-zinc-500">
                {result.siteName}
              </div>
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                {result.title}
              </h3>
              {result.excerpt && (
                <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {result.excerpt}
                </p>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                {result.excerpt && (
                  <button
                    type="button"
                    onClick={() => {
                      onApplyToCard({
                        headline: result.title,
                        quote: result.excerpt,
                        author: result.siteName,
                        ctaUrl: result.url,
                      });
                      onClose();
                    }}
                    className="min-h-9 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer"
                  >
                    Title + Excerpt
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onApplyToCard({
                      headline: '',
                      quote: result.title,
                      author: result.siteName,
                      ctaUrl: result.url,
                    });
                    onClose();
                  }}
                  className="min-h-9 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-medium text-zinc-900 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 cursor-pointer"
                >
                  Use Title
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const combined = [result.title, result.excerpt]
                      .filter(Boolean)
                      .join('\n\n');
                    onSendToCarousel(combined);
                    onClose();
                  }}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-medium text-zinc-900 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 cursor-pointer"
                >
                  <Layers className="h-3.5 w-3.5" />
                  Send to Carousel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
