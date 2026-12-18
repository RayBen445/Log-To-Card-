import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Minus, Plus } from 'lucide-react';
import { MOTION_EASE, MOTION_FAST, RevealSection } from './MotionPrimitives';

interface FaqItem {
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'Are my notes or exported cards uploaded to a server?',
    answer:
      'No. All text balancing and PNG rendering happen locally inside your browser using the HTML5 Canvas API. Nothing you type in the generator is transmitted to or stored on Kontyra servers unless you explicitly save a card or upload an asset.',
  },
  {
    question: 'What PNG resolutions and aspect ratios are supported?',
    answer:
      'LogToCard exports lossless PNGs. Free accounts export at 1× base resolution, while Pro and Business support export scales up to 4×—for example, 4800 × 4800 px square cards and 6400 × 3600 px wide cards. Image exports never spend credits.',
  },
  {
    question: 'How do Credits work across Free, Pro, and Business?',
    answer:
      'Free accounts receive 30 starter credits plus 10 promotional credits each month (capped at 30 unused promotional credits) and spend 2 credits per standard save or 30-day renewal across both Studio Cards and Scratch Cards. Active Pro ($9.99/month) and Business ($24.99/month) subscribers save and renew at 0 credits subject to fair-use protections, and purchased credits are always preserved across plan changes.',
  },
  {
    question: 'Can I remove or customize the LogToCard watermark?',
    answer:
      'The LogToCard · Kontyra attribution mark is permanent across all cards. Upgrading to LogToCard Pro ($9.99/month) or Business ($24.99/month, up to 5 team members) unlocks Brand Kits with your own handle, studio name, custom header watermark, and brand logo.',
  },
];

export const FaqSection: React.FC = () => {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section
      id="faq"
      className="border-b border-zinc-200 dark:border-[#27272A] py-12 sm:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <RevealSection className="mb-7 sm:mb-12">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">
            FAQ
          </p>
          <h2
            className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]"
            style={{ textWrap: 'balance' }}
          >
            Common questions
          </h2>
        </RevealSection>

        <RevealSection delay={0.05} className="divide-y divide-zinc-200/80 border rounded-2xl liquid-glass px-5 sm:px-7 dark:divide-white/10">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div key={item.question}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-4 sm:gap-6 py-4 sm:py-5 text-left transition-colors hover:text-zinc-700 dark:hover:text-zinc-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-white cursor-pointer"
                >
                  <span className="text-sm sm:text-base font-medium text-zinc-950 dark:text-[#FAFAFA]">
                    {item.question}
                  </span>
                  <motion.span
                    animate={{ rotate: isOpen ? 180 : 0 }}
                    transition={MOTION_FAST}
                    className="flex h-8 w-8 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-md border border-zinc-200 text-zinc-600 dark:border-[#27272A] dark:text-zinc-400"
                  >
                    {isOpen ? (
                      <Minus className="h-3.5 w-3.5" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                  </motion.span>
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      key="content"
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18, ease: MOTION_EASE }}
                      className="pb-5 pr-2 sm:pr-10 text-xs sm:text-sm leading-relaxed text-zinc-600 dark:text-zinc-400"
                    >
                      {item.answer}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </RevealSection>
      </div>
    </section>
  );
};
