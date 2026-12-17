import React from 'react';
import { Check } from 'lucide-react';

export const ProBadge: React.FC = () => (
  <span
    title="Premium"
    aria-label="Premium member"
    className="inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-white/25 bg-[linear-gradient(145deg,rgba(255,255,255,0.42)_0%,rgba(255,255,255,0.14)_38%,rgba(23,26,24,0.92)_100%)] text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.72),0_2px_8px_rgba(0,0,0,0.24)] ring-1 ring-amber-400/55 backdrop-blur-md align-middle select-none dark:ring-amber-300/65"
  >
    <Check className="h-2.5 w-2.5" strokeWidth={3} aria-hidden="true" />
  </span>
);
