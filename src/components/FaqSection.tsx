import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Minus, Plus } from 'lucide-react';
import {
  BUSINESS_EXTRA_SEAT_PRICE_NGN,
  BUSINESS_MONTHLY_PRICE_NGN,
  BUSINESS_MONTHLY_PRICE_USD,
  BUSINESS_TEAM_MEMBER_LIMIT,
  FREE_MONTHLY_PROMO_CREDITS,
  FREE_PROMO_CREDIT_CAP,
  FREE_STARTER_CREDITS,
  PRO_MONTHLY_PRICE_NGN,
  PRO_MONTHLY_PRICE_USD,
} from '../types/credits';
import { MOTION_EASE, MOTION_FAST, RevealSection } from './MotionPrimitives';

interface FaqItem {
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'Are my notes or exported cards uploaded to a server?',
    answer:
      'No. All text balancing and PNG, JPG, or WebP rendering happen locally inside your browser using the HTML5 Canvas API. Nothing you type in the generator is transmitted to or stored on Kontyra servers unless you explicitly save a card or upload an asset.',
  },
  {
    question: 'What export formats, resolutions, and embeds are supported?',
    answer:
      'LogToCard exports crisp PNG, JPG, and WebP files plus multi-card ZIP archives. Free accounts export at 1× resolution, while Pro and Business support up to 4×—such as 4800 × 4800 px square cards and 6400 × 3600 px wide cards. You can also embed any public Studio or Scratch Card onto external websites using card-only iframe links.',
  },
  {
    question: 'How do Scratch Cards and Redeem Code reveals work?',
    answer:
      'Anyone can design and share interactive foil Scratch Cards in Scratch Studio. Official credit redeem code drops are launched exclusively from Admin onto a Scratch Card—when viewers scratch the foil open on /scratch/:id, Explore, or an embed, they get 1-click buttons to copy or redeem the code straight into their credit balance.',
  },
  {
    question: 'How do Credits work across Free, Pro, and Business?',
    answer: `Free accounts receive ${FREE_STARTER_CREDITS} starter credits plus ${FREE_MONTHLY_PROMO_CREDITS} promotional credits each month (capped at ${FREE_PROMO_CREDIT_CAP} unused promotional credits) and spend 2 credits per standard save or 30-day renewal across both Studio Cards and Scratch Cards. Active Pro (₦${PRO_MONTHLY_PRICE_NGN.toLocaleString()}/mo · $${PRO_MONTHLY_PRICE_USD}/mo) and Business (₦${BUSINESS_MONTHLY_PRICE_NGN.toLocaleString()}/mo · $${BUSINESS_MONTHLY_PRICE_USD}/mo) subscribers save and renew at 0 credits subject to fair-use protections, and purchased credits are always preserved.`,
  },
  {
    question: 'Can I customize the watermark or use Official Team affiliation?',
    answer: `The LogToCard · Kontyra footer attribution mark is permanent across all cards. Upgrading to Pro (₦${PRO_MONTHLY_PRICE_NGN.toLocaleString()}/mo) or Business (₦${BUSINESS_MONTHLY_PRICE_NGN.toLocaleString()}/mo, starting at ${BUSINESS_TEAM_MEMBER_LIMIT} seats with expandable add-on seats at ₦${BUSINESS_EXTRA_SEAT_PRICE_NGN.toLocaleString()}/seat) unlocks personal and team Brand Kits with custom header watermarks and SVG logos, while verified teams can affiliate member cards with an official team badge.`,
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
