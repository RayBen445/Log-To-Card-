import React from 'react';
import { motion } from 'motion/react';
import { Sparkles, X } from 'lucide-react';
import { MOTION_BASE } from './MotionPrimitives';

interface ProAccessNoticeProps {
  onDismiss: () => void;
}

export const ProAccessNotice: React.FC<ProAccessNoticeProps> = ({ onDismiss }) => (
  <motion.aside
    role="status"
    aria-live="polite"
    initial={{ opacity: 0, y: 16, scale: 0.97 }}
    animate={{ opacity: 1, y: 0, scale: 1 }}
    exit={{ opacity: 0, y: 12, scale: 0.97 }}
    transition={MOTION_BASE}
    className="fixed bottom-20 right-4 z-[70] w-[min(24rem,calc(100vw-2rem))] rounded-2xl border border-zinc-200 bg-white p-4 shadow-xl dark:border-[#3F3F46] dark:bg-[#18181B] sm:bottom-5"
  >
    <div className="flex items-start gap-3">
      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-700 dark:bg-[#27272A] dark:text-zinc-200">
        <Sparkles className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
          Pro access is in progress
        </h2>
        <p className="mt-1 text-xs leading-5 text-zinc-600 dark:text-zinc-400">
          We’re actively working to make Pro available. Upgrades aren’t open yet, so this won’t change your plan or charge you. You can keep using Starter while we get access ready.
        </p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss Pro availability message"
        className="rounded-md p-1 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-950 dark:hover:bg-[#27272A] dark:hover:text-white"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  </motion.aside>
);
