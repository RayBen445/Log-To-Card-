import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { MOTION_BASE } from './MotionPrimitives';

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
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="cookie-banner"
          role="region"
          aria-label="Cookie notice"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          transition={MOTION_BASE}
          className="fixed bottom-[68px] md:bottom-4 left-3 right-3 md:left-72 z-30 mx-auto max-w-2xl rounded-xl border border-zinc-200 bg-white/95 px-3.5 py-2.5 shadow-lg backdrop-blur-md dark:border-[#27272A] dark:bg-[#121215]/95"
        >
          <div className="flex items-center justify-between gap-3">
            <p className="text-[11px] sm:text-xs leading-snug text-zinc-600 dark:text-zinc-400 min-w-0">
              Theme and preferences stay local.{' '}
              <button
                type="button"
                onClick={onOpenCookiePolicy}
                className="font-medium text-zinc-950 underline underline-offset-2 hover:opacity-75 dark:text-white cursor-pointer whitespace-nowrap"
              >
                Cookie Policy
              </button>
            </p>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onDismiss}
                className="rounded-lg bg-[#09090B] px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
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
        </motion.div>
      )}
    </AnimatePresence>
  );
};
