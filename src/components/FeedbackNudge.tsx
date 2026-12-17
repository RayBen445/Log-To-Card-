import React from 'react';
import { motion } from 'motion/react';
import { MessageSquare, X } from 'lucide-react';
import { MOTION_BASE } from './MotionPrimitives';

interface FeedbackNudgeProps {
  onDismiss: () => void;
  onOpenFeedback: () => void;
  onOpenSupport: () => void;
}

export const FeedbackNudge: React.FC<FeedbackNudgeProps> = ({
  onDismiss,
  onOpenFeedback,
  onOpenSupport,
}) => (
  <motion.aside
    role="status"
    aria-live="polite"
    initial={{ opacity: 0, y: 16, scale: 0.97 }}
    animate={{ opacity: 1, y: 0, scale: 1 }}
    exit={{ opacity: 0, y: 12, scale: 0.97 }}
    transition={MOTION_BASE}
    className="fixed bottom-20 right-4 z-[70] w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-zinc-200 bg-white p-4 shadow-xl dark:border-[#3F3F46] dark:bg-[#18181B] sm:bottom-5"
  >
    <div className="flex items-start gap-3">
      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-700 dark:bg-[#27272A] dark:text-zinc-200">
        <MessageSquare className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
          How did that go?
        </h2>
        <p className="mt-1 text-xs leading-5 text-zinc-600 dark:text-zinc-400">
          Tell us what worked or where you got stuck. Feature ideas can be shared publicly; support messages stay private.
        </p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss feedback prompt"
        className="rounded-md p-1 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-950 dark:hover:bg-[#27272A] dark:hover:text-white"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
    <div className="mt-4 flex flex-wrap gap-2 pl-12">
      <button
        type="button"
        onClick={onOpenFeedback}
        className="min-h-9 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white transition hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
      >
        Give feedback
      </button>
      <button
        type="button"
        onClick={onOpenSupport}
        className="min-h-9 rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 dark:border-[#3F3F46] dark:text-zinc-300 dark:hover:bg-[#27272A]"
      >
        Contact support
      </button>
    </div>
  </motion.aside>
);
