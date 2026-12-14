import React from 'react';
import { X } from 'lucide-react';

interface CookieBannerProps {
  visible: boolean;
  onDismiss: () => void;
  onOpenCookiePolicy: () => void;
}

export const CookieBanner: React.FC<CookieBannerProps> = ({
  visible,
  onDismiss,
  onOpenCookiePolicy,
}) => {
  if (!visible) return null;

  return (
    <div
      role="region"
      aria-label="Cookie notice"
      className="fixed bottom-20 md:bottom-4 left-4 right-4 md:left-72 z-30 mx-auto max-w-3xl rounded-xl border border-zinc-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur-md dark:border-[#27272A] dark:bg-[#121215]/95"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
          LogToCard stores only your theme and notice preferences locally. Cards never leave your browser.{' '}
          <button
            type="button"
            onClick={onOpenCookiePolicy}
            className="font-medium text-zinc-950 underline underline-offset-2 hover:opacity-75 dark:text-white cursor-pointer"
          >
            Cookie Policy
          </button>
        </p>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-lg bg-[#09090B] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
          >
            Got it
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss cookie notice"
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
