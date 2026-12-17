import React from 'react';
import { Check } from 'lucide-react';
import { RevealSection, StaggerContainer, StaggerItem } from './MotionPrimitives';

export type PlanTier = 'starter' | 'pro';

interface PricingSectionProps {
  onSelectPlan: (plan: PlanTier) => void;
}

const STARTER_FEATURES = [
  '12 Core & Festive Season themes + 4 templates',
  '5 built-in fonts with Left & Center alignment',
  '30 starter credits (2 credits/new card, free edits & PNG exports)',
  '30-day card retention with 2-credit renewal + up to 100 saved cards (2 credits per new card)',
  'PNG/JPG/WebP & SVG logo uploads + permanent LogToCard · Kontyra mark',
];

const PRO_FEATURES = [
  'Everything in Free Starter',
  '4 Pro Studio themes, luxury fonts & custom font uploads (.woff2/.ttf)',
  'Custom Brand Kit, SVG logo badges & header watermark',
  '2× Retina & 4× ultra-high-resolution PNG exports',
  'Extended Pro card retention, advanced positioning & 500 saved cards + Analytics',
];

export const PricingSection: React.FC<PricingSectionProps> = ({
  onSelectPlan,
}) => {
  return (
    <section
      id="pricing"
      className="border-b border-zinc-200 dark:border-[#27272A] py-12 sm:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <RevealSection className="mx-auto max-w-2xl sm:text-center mb-8 sm:mb-14">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">
            Pricing
          </p>
          <h2
            className="text-xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]"
            style={{ textWrap: 'balance' }}
          >
            Simple pricing that scales with your publishing habit.
          </h2>
          <p className="mt-2.5 text-sm sm:text-base text-zinc-600 dark:text-zinc-400">
            Start carding thoughts right away for free. Pro access is in development, and we’ll share an update when upgrades are ready.
          </p>
        </RevealSection>

        <StaggerContainer className="mx-auto grid max-w-4xl grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 items-stretch">
          {/* Free Starter Tier */}
          <StaggerItem className="motion-interactive-card flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white dark:border-[#27272A] dark:bg-[#121215] p-5 sm:p-8">
            <div>
              <div className="flex items-baseline justify-between gap-4">
                <h3 className="text-base sm:text-lg font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                  Free Starter
                </h3>
                <span className="text-xs text-zinc-500">No card required</span>
              </div>

              <div className="mt-4 sm:mt-5 flex items-baseline gap-1.5 tabular-nums">
                <span className="text-3xl sm:text-4xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                  $0
                </span>
                <span className="text-sm text-zinc-500">/ month</span>
              </div>

              <p className="mt-2.5 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Everything you need to turn daily highlights and thoughts into clean visual cards.
              </p>

              <ul className="mt-5 pt-5 sm:mt-7 sm:pt-6 space-y-2.5 sm:space-y-3 border-t border-zinc-200 dark:border-[#27272A]">
                {STARTER_FEATURES.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2.5 text-xs sm:text-sm text-zinc-700 dark:text-zinc-300"
                  >
                    <Check className="h-4 w-4 text-zinc-400 dark:text-zinc-500 mt-0.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => onSelectPlan('starter')}
              className="mt-6 sm:mt-8 w-full min-h-[44px] rounded-lg border border-zinc-300 bg-zinc-50 px-4 py-2.5 text-sm font-medium text-zinc-950 transition-colors duration-150 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-white cursor-pointer"
            >
              Start Free
            </button>
          </StaggerItem>

          {/* Pro Tier */}
          <StaggerItem className="motion-interactive-card flex flex-col justify-between rounded-2xl border-2 border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-[#18181C] p-5 sm:p-8 shadow-xl shadow-black/10 dark:shadow-black/40">
            <div>
              <div className="flex items-baseline justify-between gap-4">
                <h3 className="text-base sm:text-lg font-semibold text-white">Pro</h3>
                <span className="text-xs font-medium text-zinc-300">
                  For creators & teams
                </span>
              </div>

              <div className="mt-4 sm:mt-5 flex items-baseline gap-1.5 tabular-nums">
                <span className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
                  $8
                </span>
                <span className="text-sm text-zinc-400">/ month</span>
              </div>

              <p className="mt-2.5 text-xs sm:text-sm text-zinc-300 leading-relaxed">
                Custom branding, HD exports, and unlimited card styles for consistent publishing.
              </p>

              <ul className="mt-5 pt-5 sm:mt-7 sm:pt-6 space-y-2.5 sm:space-y-3 border-t border-white/15">
                {PRO_FEATURES.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2.5 text-xs sm:text-sm text-zinc-200"
                  >
                    <Check className="h-4 w-4 text-white mt-0.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => onSelectPlan('pro')}
              className="mt-6 sm:mt-8 w-full min-h-[44px] rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-[#09090B] transition-colors duration-150 hover:bg-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer"
            >
              Get Pro — $8/mo
            </button>
          </StaggerItem>
        </StaggerContainer>
      </div>
    </section>
  );
};
