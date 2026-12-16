import React from 'react';
import { Check } from 'lucide-react';

export const ProBadge: React.FC = () => (
  <span
    title="Pro"
    aria-label="Pro user"
    className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-white"
  >
    <Check className="h-2.5 w-2.5" strokeWidth={3} />
  </span>
);
