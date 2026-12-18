import React from 'react';
import { Check } from 'lucide-react';

export const ProBadge: React.FC = () => (
  <span
    title="Premium"
    aria-label="Premium member"
    className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-[#171a18] text-white ring-1 ring-amber-500/50 align-middle select-none dark:bg-[#171a18] dark:text-white dark:ring-amber-400/60"
  >
    <Check className="h-2.5 w-2.5" strokeWidth={3} aria-hidden="true" />
  </span>
);
