import React from 'react';
import { LayoutGrid, PenLine, Send } from 'lucide-react';
import { RevealSection, StaggerContainer, StaggerItem } from './MotionPrimitives';

const STEPS = [
  {
    number: '01. Log It',
    icon: PenLine,
    description:
      'Drop in a fleeting note, developer release line, or clip a paragraph directly from any webpage.',
    sampleLabel: 'Captured note',
    sampleBody: '"Running a milestone beats jogging a few steps"',
  },
  {
    number: '02. Card It',
    icon: LayoutGrid,
    description:
      'Pick from curated monochrome and archival themes. Optical typography balancing scales margins automatically.',
    sampleLabel: 'Balanced layout',
    sampleBody: 'Midnight Dark · Geometric · 1:1',
  },
  {
    number: '03. Ship It',
    icon: Send,
    description:
      'Export a razor-sharp PNG, JPG, or WebP in one click—ready for X, LinkedIn, changelogs, or QR sharing.',
    sampleLabel: 'Export ready',
    sampleBody: '1200 × 1200 px PNG · 0.4s render',
  },
];

export const WorkflowSection: React.FC = () => {
  return (
    <section
      id="how-it-works"
      className="border-b border-zinc-200 dark:border-[#27272A] py-12 sm:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <RevealSection className="max-w-2xl mb-8 sm:mb-12 lg:mb-14">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">
            How It Works
          </p>
          <h2
            className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]"
            style={{ textWrap: 'balance' }}
          >
            From raw text to publish-ready card in three steps.
          </h2>
          <p className="mt-2.5 text-sm sm:text-base text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Built to eliminate design detours. Keep writing while LogToCard handles framing, spacing, and crisp export.
          </p>
        </RevealSection>

        <StaggerContainer className="grid grid-cols-1 md:grid-cols-3 border liquid-glass rounded-2xl divide-y md:divide-y-0 md:divide-x divide-zinc-200/80 dark:divide-white/10 overflow-hidden">
          {STEPS.map((step) => {
            const Icon = step.icon;
            return (
              <StaggerItem
                key={step.number}
                className="group flex flex-col justify-between p-5 sm:p-7 lg:p-8 transition-colors hover:bg-white/40 dark:hover:bg-white/[0.03]"
              >
                <div>
                  <div className="mb-4 flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-lg border border-zinc-200/80 liquid-glass-bar text-zinc-950 transition-transform duration-200 group-hover:-translate-y-0.5 dark:border-white/10 dark:text-[#FAFAFA]">
                    <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
                  </div>

                  <h3 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                    {step.number}
                  </h3>
                  <p className="mt-2 text-xs sm:text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {step.description}
                  </p>
                </div>

                <div className="mt-5 pt-4 sm:mt-7 sm:pt-5 border-t border-zinc-200 dark:border-[#27272A]">
                  <div className="text-[11px] font-medium text-zinc-500">
                    {step.sampleLabel}
                  </div>
                  <div className="mt-1 font-mono text-xs text-zinc-800 dark:text-zinc-300 tabular-nums truncate">
                    {step.sampleBody}
                  </div>
                </div>
              </StaggerItem>
            );
          })}
        </StaggerContainer>
      </div>
    </section>
  );
};
