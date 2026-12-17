import React from 'react';
import { Check } from 'lucide-react';

export const ProBadge: React.FC = () => (
  <span
    title="Pro"
    aria-label="Pro user"
    className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-zinc-950 text-white ring-1 ring-zinc-950/15 align-middle select-none dark:bg-white dark:text-[#09090B] dark:ring-white/20"
  >
    <Check className="h-2.5 w-2.5" strokeWidth={3} aria-hidden="true" />
  </span>
);
