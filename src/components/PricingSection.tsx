import React, { useState } from 'react';
import { Building2, Check, Loader2, X } from 'lucide-react';
import { apiSendSupportMessage } from '../services/cardRepository';
import {
  BUSINESS_EXTRA_SEAT_PRICE_NGN,
  BUSINESS_MONTHLY_PRICE_NGN,
  BUSINESS_SAVED_CARD_LIMIT,
  BUSINESS_TEAM_MEMBER_LIMIT,
  FREE_MONTHLY_PROMO_CREDITS,
  FREE_PROMO_CREDIT_CAP,
  FREE_STARTER_CREDITS,
  PRO_MONTHLY_PRICE_NGN,
  PRO_SAVED_CARD_LIMIT,
  STARTER_SAVED_CARD_LIMIT,
  WorkspacePlanTier,
} from '../types/credits';
import { RevealSection, StaggerContainer, StaggerItem } from './MotionPrimitives';

export type PlanTier = WorkspacePlanTier;

interface PricingSectionProps {
  onSelectPlan: (plan: PlanTier, options?: { businessSeats?: number }) => void;
}

const STARTER_FEATURES = [
  `${FREE_STARTER_CREDITS} starter credits + ${FREE_MONTHLY_PROMO_CREDITS}/mo promo refill (capped at ${FREE_PROMO_CREDIT_CAP} unused)`,
  '2 credits per save or renewal (Studio & Scratch Cards) · Edits, shares & reveals free',
  `Up to ${STARTER_SAVED_CARD_LIMIT} saved cards · 30-day card retention with expiry alerts`,
  '12 Core & Festive themes, 5 built-in fonts & 1× lossless PNG/ZIP exports',
  'Limited personal Brand Kit preview + permanent LogToCard · Kontyra mark',
];

const PRO_FEATURES = [
  '0 credits for standard saves & renewals (fair-use safeguards apply)',
  `Up to ${PRO_SAVED_CARD_LIMIT} saved cards · Retained while subscribed`,
  'All 16 Studio & Scratch themes, luxury fonts & custom font uploads (.woff2/.ttf)',
  'Personal Brand Kit, SVG logo badge & header watermark',
  'Up to 4× ultra-high-resolution PNG exports + full card analytics',
];

const BUSINESS_FEATURES = [
  'Everything in Pro + 0-credit standard saves & renewals across your team',
  `Up to ${BUSINESS_SAVED_CARD_LIMIT.toLocaleString()} saved cards · Retained while subscribed`,
  `Starts with ${BUSINESS_TEAM_MEMBER_LIMIT} team seats (add extra seats anytime for ₦${BUSINESS_EXTRA_SEAT_PRICE_NGN.toLocaleString()}/seat)`,
  'Shared team Brand Kit & protected team cards',
  'Full commercial Scratch Card workflows & campaign controls',
];

export const PricingSection: React.FC<PricingSectionProps> = ({
  onSelectPlan,
}) => {
  const [businessSeats, setBusinessSeats] = useState(BUSINESS_TEAM_MEMBER_LIMIT);
  const extraBusinessSeats = Math.max(0, businessSeats - BUSINESS_TEAM_MEMBER_LIMIT);
  const businessTotalNgn =
    BUSINESS_MONTHLY_PRICE_NGN + extraBusinessSeats * BUSINESS_EXTRA_SEAT_PRICE_NGN;
  const [inquiryOpen, setInquiryOpen] = useState(false);
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [volume, setVolume] = useState('10–25 seats / high API volume');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [inquiryError, setInquiryError] = useState<string | null>(null);

  const handleInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setInquiryError(null);
    const composed = [
      `[Custom / Enterprise Inquiry]`,
      company.trim() ? `Company: ${company.trim()}` : '',
      volume.trim() ? `Scope: ${volume.trim()}` : '',
      details.trim(),
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await apiSendSupportMessage({
        email: email.trim(),
        message: composed.slice(0, 800),
      });
      setSubmitted(true);
    } catch (err) {
      setInquiryError(err instanceof Error ? err.message : 'Could not send inquiry.');
    } finally {
      setSubmitting(false);
    }
  };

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
            className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]"
            style={{ textWrap: 'balance' }}
          >
            Simple plans built around effortless saving.
          </h2>
          <p className="mt-2.5 text-sm sm:text-base text-zinc-600 dark:text-zinc-400">
            Spend credits on Free, or unlock credit-free standard saves and permanent subscribed retention on Pro and Business. Purchased credits are always preserved.
          </p>
        </RevealSection>

        <StaggerContainer className="mx-auto grid max-w-6xl grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6 items-stretch">
          {/* Free Starter Tier */}
          <StaggerItem className="motion-interactive-card flex flex-col justify-between rounded-2xl border liquid-glass p-5 sm:p-7">
            <div>
              <div className="flex items-baseline justify-between gap-4">
                <h3 className="text-base sm:text-lg font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                  Free
                </h3>
                <span className="text-xs text-zinc-500">Individual creators</span>
              </div>

              <div className="mt-4 sm:mt-5 flex items-baseline gap-1.5 tabular-nums">
                <span className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                  ₦0
                </span>
                <span className="text-sm text-zinc-500">/ month</span>
              </div>

              <p className="mt-2.5 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Start creating Studio Cards and Scratch Cards right away with monthly promotional credits.
              </p>

              <ul className="mt-5 pt-5 sm:mt-6 sm:pt-6 space-y-2.5 border-t border-zinc-200/80 dark:border-white/10">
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
              className="mt-6 sm:mt-8 w-full min-h-[44px] rounded-lg border border-zinc-300/80 liquid-glass-bar px-4 py-2.5 text-sm font-medium text-zinc-950 transition-colors duration-150 hover:opacity-90 dark:border-white/10 dark:text-[#FAFAFA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-white cursor-pointer"
            >
              Start Free
            </button>
          </StaggerItem>

          {/* Pro Tier */}
          <StaggerItem className="motion-interactive-card flex flex-col justify-between rounded-2xl border border-zinc-950 bg-zinc-950/95 backdrop-blur-xl text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_12px_32px_-12px_rgba(0,0,0,0.45)] dark:border-white/20 dark:bg-[#141418]/90 p-5 sm:p-7">
            <div>
              <div className="flex items-baseline justify-between gap-4">
                <h3 className="text-base sm:text-lg font-semibold text-white">Pro</h3>
                <span className="text-xs font-medium text-zinc-300">
                  For solo publishers
                </span>
              </div>

              <div className="mt-4 sm:mt-5 flex items-baseline gap-1.5 tabular-nums">
                <span className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
                  ₦{PRO_MONTHLY_PRICE_NGN.toLocaleString()}
                </span>
                <span className="text-sm text-zinc-400">/ month</span>
              </div>

              <p className="mt-2.5 text-xs sm:text-sm text-zinc-300 leading-relaxed">
                Save &amp; renew without spending credits, export at up to 4× resolution, and unlock custom branding.
              </p>

              <ul className="mt-5 pt-5 sm:mt-6 sm:pt-6 space-y-2.5 border-t border-white/15">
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
              Get Pro — ₦{PRO_MONTHLY_PRICE_NGN.toLocaleString()}/mo
            </button>
          </StaggerItem>

          {/* Business Tier */}
          <StaggerItem className="motion-interactive-card flex flex-col justify-between rounded-2xl border liquid-glass p-5 sm:p-7">
            <div>
              <div className="flex items-baseline justify-between gap-4">
                <h3 className="text-base sm:text-lg font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                  Business
                </h3>
                <span className="text-xs text-zinc-500">
                  {BUSINESS_TEAM_MEMBER_LIMIT}+ expandable seats
                </span>
              </div>

              <div className="mt-4 sm:mt-5 flex items-baseline gap-1.5 tabular-nums">
                <span className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                  ₦{businessTotalNgn.toLocaleString()}
                </span>
                <span className="text-sm text-zinc-500">/ month</span>
              </div>

              <p className="mt-2.5 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Shared workspaces, commercial Scratch Card controls, and 2,500-card storage for small teams.
              </p>

              <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50/80 px-3 py-2 dark:border-white/10 dark:bg-[#09090B]/70">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-zinc-950 dark:text-white">
                    {businessSeats} seats
                  </div>
                  <div className="text-[11px] text-zinc-500 truncate">
                    {extraBusinessSeats > 0
                      ? `${BUSINESS_TEAM_MEMBER_LIMIT} base + ${extraBusinessSeats} extra`
                      : `₦${BUSINESS_EXTRA_SEAT_PRICE_NGN.toLocaleString()}/extra seat`}
                  </div>
                </div>
                <div className="inline-flex items-center gap-0.5 rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-[#27272A] dark:bg-[#121216] shrink-0">
                  <button
                    type="button"
                    aria-label="Decrease Business seats"
                    disabled={businessSeats <= BUSINESS_TEAM_MEMBER_LIMIT}
                    onClick={() =>
                      setBusinessSeats((prev) => Math.max(BUSINESS_TEAM_MEMBER_LIMIT, prev - 1))
                    }
                    className="flex h-7 w-7 items-center justify-center rounded text-xs font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-35 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    −
                  </button>
                  <button
                    type="button"
                    aria-label="Increase Business seats"
                    disabled={businessSeats >= 100}
                    onClick={() => setBusinessSeats((prev) => Math.min(100, prev + 1))}
                    className="flex h-7 w-7 items-center justify-center rounded text-xs font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-35 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              <ul className="mt-4 pt-4 sm:mt-5 sm:pt-5 space-y-2.5 border-t border-zinc-200/80 dark:border-white/10">
                {BUSINESS_FEATURES.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2.5 text-xs sm:text-sm text-zinc-700 dark:text-zinc-300"
                  >
                    <Check className="h-4 w-4 text-zinc-700 dark:text-zinc-300 mt-0.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => onSelectPlan('business', { businessSeats })}
              className="mt-6 sm:mt-8 w-full min-h-[44px] rounded-lg bg-[#09090B] px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-white cursor-pointer"
            >
              Get Business — ₦{businessTotalNgn.toLocaleString()}/mo
            </button>
          </StaggerItem>
        </StaggerContainer>

        <div className="mx-auto mt-6 flex max-w-6xl flex-col items-start justify-between gap-3 rounded-2xl border border-zinc-200/80 liquid-glass px-5 py-4 sm:flex-row sm:items-center dark:border-white/10">
          <div className="flex items-start gap-3">
            <Building2 className="mt-0.5 h-5 w-5 shrink-0 text-zinc-700 dark:text-zinc-300" />
            <div>
              <p className="text-sm font-semibold text-zinc-950 dark:text-white">
                Need Custom / Enterprise volume or dedicated API quotas?
              </p>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Talk with us about custom seat bundles, higher Headless Render API limits, dedicated support, or tailored branding.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setSubmitted(false);
              setInquiryError(null);
              setInquiryOpen(true);
            }}
            className="min-h-10 shrink-0 rounded-lg border border-zinc-950 px-4 text-xs font-semibold text-zinc-950 hover:bg-zinc-950 hover:text-white dark:border-white dark:text-white dark:hover:bg-white dark:hover:text-[#09090B] cursor-pointer whitespace-nowrap"
          >
            Custom / Enterprise inquiry
          </button>
        </div>

        <p className="mx-auto mt-5 max-w-3xl text-center text-xs text-zinc-500 dark:text-zinc-400">
          Editing, previewing, exporting within plan limits, sharing links, and opening scratch cards never deduct credits. If a paid plan is canceled, you keep a 30-day grace period to choose saved cards to keep or download extras before excess slots are cleaned up.
        </p>
      </div>

      {inquiryOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Custom and Enterprise inquiry"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInquiryOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-[#27272A] dark:bg-[#121215]">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-zinc-950 dark:text-white">
                Custom / Enterprise inquiry
              </h3>
              <button
                type="button"
                aria-label="Close inquiry modal"
                onClick={() => setInquiryOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {submitted ? (
              <div className="space-y-4 text-center py-3">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <Check className="h-5 w-5" />
                </div>
                <p className="text-sm font-medium text-zinc-950 dark:text-white">
                  Inquiry sent to our team
                </p>
                <p className="text-xs text-zinc-500">
                  We received your request in our Founder Inbox and will follow up at <strong className="text-zinc-900 dark:text-zinc-200">{email}</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => setInquiryOpen(false)}
                  className="min-h-9 w-full rounded-lg bg-zinc-950 text-xs font-semibold text-white dark:bg-white dark:text-[#09090B] cursor-pointer"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleInquirySubmit(e)} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Company / Organization
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="Acme Inc."
                    className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Work email
                  </label>
                  <input
                    type="email"
                    required
                    maxLength={120}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Estimated need
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={volume}
                    onChange={(e) => setVolume(e.target.value)}
                    className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Tell us what you need
                  </label>
                  <textarea
                    rows={3}
                    required
                    minLength={10}
                    maxLength={500}
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    placeholder="Custom Render API throughput, white-label exports, seat volume..."
                    className="w-full rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                  />
                </div>
                {inquiryError && (
                  <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                    {inquiryError}
                  </p>
                )}
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setInquiryOpen(false)}
                    className="min-h-9 rounded-lg border border-zinc-200 px-3.5 text-xs font-medium text-zinc-600 dark:border-[#3F3F46] dark:text-zinc-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-[#09090B] cursor-pointer"
                  >
                    {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Send inquiry
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
