import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { MOTION_BASE, MOTION_FAST } from './MotionPrimitives';

interface QuickClipModalProps {
  open: boolean;
  onClose: () => void;
  onOpenBookmarkletDocs: () => void;
  onSubmitClip: (quote: string, author: string) => void;
}

export function QuickClipModal({
  open,
  onClose,
  onOpenBookmarkletDocs,
  onSubmitClip,
}: QuickClipModalProps) {
  const [quote, setQuote] = useState('');
  const [author, setAuthor] = useState('');
  const quoteRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;

    const previouslyFocused = document.activeElement;
    quoteRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
    };
  }, [open, onClose]);

  const trimmedQuote = quote.trim();

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="quick-clip-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={MOTION_FAST}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <motion.section
            key="quick-clip-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="quick-clip-title"
            aria-describedby="quick-clip-description"
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={MOTION_BASE}
            className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-[#27272A] dark:bg-[#121215] sm:p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="quick-clip-title" className="text-lg font-semibold text-zinc-950 dark:text-white">
                  Clip a passage
                </h2>
                <p id="quick-clip-description" className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  Turn a selected passage into a card to style and share.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close clip dialog"
                className="rounded-lg p-2 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form
              className="mt-5 space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (trimmedQuote) onSubmitClip(trimmedQuote, author.trim().slice(0, 48));
              }}
            >
              <div>
                <label htmlFor="quick-clip-quote" className="mb-1.5 block text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  Passage
                </label>
                <textarea
                  ref={quoteRef}
                  id="quick-clip-quote"
                  value={quote}
                  onChange={(event) => setQuote(event.target.value.slice(0, 2400))}
                  maxLength={2400}
                  rows={5}
                  required
                  placeholder="Paste or type the passage you want to clip"
                  className="w-full resize-y rounded-xl border border-zinc-300 bg-white px-3.5 py-3 text-sm leading-relaxed text-zinc-950 outline-none transition focus:border-zinc-500 focus:ring-2 focus:ring-zinc-400/30 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-zinc-500"
                />
                <p className="mt-1 text-right text-xs text-zinc-500" aria-live="polite">
                  {quote.length}/2400
                </p>
              </div>

              <div>
                <label htmlFor="quick-clip-author" className="mb-1.5 block text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  Attribution <span className="font-normal text-zinc-500">(optional)</span>
                </label>
                <input
                  id="quick-clip-author"
                  value={author}
                  onChange={(event) => setAuthor(event.target.value.slice(0, 48))}
                  maxLength={48}
                  placeholder="Author or source"
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 outline-none transition focus:border-zinc-500 focus:ring-2 focus:ring-zinc-400/30 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:border-zinc-500"
                />
              </div>

              <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  onClick={onOpenBookmarkletDocs}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-600 underline underline-offset-4 transition hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
                >
                  Set up the bookmarklet
                </button>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!trimmedQuote}
                    className="rounded-lg bg-zinc-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 cursor-pointer"
                  >
                    Create card
                  </button>
                </div>
              </div>
            </form>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
