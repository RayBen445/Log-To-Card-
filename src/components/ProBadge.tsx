import React from 'react';
import { Check } from 'lucide-react';

interface ProBadgeProps {
  official?: boolean;
}

export const ProBadge: React.FC<ProBadgeProps> = ({ official = false }) => (
  <span
    title={official ? 'Official Verified' : 'Pro Member'}
    aria-label={official ? 'Official verified account' : 'Pro member badge'}
    className={`inline-flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full text-white align-middle select-none shadow-sm ${
      official
        ? 'bg-gradient-to-br from-emerald-500 via-emerald-600 to-teal-700 ring-2 ring-emerald-400/60 dark:from-emerald-400 dark:via-emerald-500 dark:to-teal-600 dark:ring-emerald-300/70'
        : 'bg-gradient-to-br from-zinc-900 via-zinc-800 to-zinc-950 ring-2 ring-amber-500/60 dark:from-zinc-100 dark:via-zinc-200 dark:to-zinc-300 dark:text-[#09090B] dark:ring-amber-400/70'
    }`}
  >
    <Check
      className={`h-3 w-3 ${official ? 'text-white dark:text-zinc-950' : 'text-amber-300 dark:text-amber-600'}`}
      strokeWidth={3.25}
      aria-hidden="true"
    />
  </span>
);
