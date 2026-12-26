import React from 'react';
import { PricingSection, PlanTier } from '../components/PricingSection';
import { Check, Sparkles, Shield, ArrowLeft } from 'lucide-react';
import {
  BUSINESS_EXTRA_SEAT_PRICE_NGN,
  BUSINESS_MONTHLY_PRICE_NGN,
  BUSINESS_SAVED_CARD_LIMIT,
  BUSINESS_TEAM_MEMBER_LIMIT,
  PRO_MONTHLY_PRICE_NGN,
  PRO_SAVED_CARD_LIMIT,
  STARTER_SAVED_CARD_LIMIT,
} from '../types/credits';

interface PricingPageProps {
  onSelectPlan: (plan: PlanTier, options?: { businessSeats?: number }) => void;
  onNavigateHome: () => void;
  currentPlan?: PlanTier;
}

export const PricingPage: React.FC<PricingPageProps> = ({
  onSelectPlan,
  onNavigateHome,
  currentPlan = 'starter',
}) => {
  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#09090B] text-zinc-950 dark:text-[#FAFAFA]">
      {/* Top Header Navigation */}
      <header className="sticky top-0 z-40 border-b border-zinc-200/80 liquid-glass-bar bg-white/80 dark:bg-[#121216]/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 sm:px-6 h-16">
          <button
            type="button"
            onClick={onNavigateHome}
            className="flex items-center gap-2 text-sm font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Studio</span>
          </button>

          <div className="flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-full border border-zinc-200 dark:border-white/10 liquid-glass">
            <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
            <span>Current Plan: <strong className="capitalize">{currentPlan}</strong></span>
          </div>
        </div>
      </header>

      {/* Pricing Section */}
      <PricingSection onSelectPlan={onSelectPlan} />

      {/* Feature Comparison Matrix */}
      <section className="py-16 sm:py-24 border-b border-zinc-200 dark:border-[#27272A] bg-white/50 dark:bg-[#121216]/50">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight font-display">
              Detailed Plan Comparison
            </h2>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              Compare features, storage limits, and team collaboration across all three tiers.
            </p>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-zinc-200 dark:border-[#27272A] liquid-glass">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 dark:border-[#27272A] bg-zinc-100/70 dark:bg-[#18181C]/70 text-zinc-950 dark:text-white font-semibold">
                <tr>
                  <th className="p-4 sm:p-5">Capability</th>
                  <th className="p-4 sm:p-5 text-center">Free (₦0)</th>
                  <th className="p-4 sm:p-5 text-center">Pro (₦{PRO_MONTHLY_PRICE_NGN.toLocaleString()}/mo)</th>
                  <th className="p-4 sm:p-5 text-center">Business (₦{BUSINESS_MONTHLY_PRICE_NGN.toLocaleString()}/mo)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-[#27272A] text-zinc-700 dark:text-zinc-300">
                <tr>
                  <td className="p-4 sm:p-5 font-medium text-zinc-950 dark:text-white">Saved Card Limit</td>
                  <td className="p-4 sm:p-5 text-center tabular-nums">Up to {STARTER_SAVED_CARD_LIMIT}</td>
                  <td className="p-4 sm:p-5 text-center tabular-nums">Up to {PRO_SAVED_CARD_LIMIT}</td>
                  <td className="p-4 sm:p-5 text-center tabular-nums">Up to {BUSINESS_SAVED_CARD_LIMIT.toLocaleString()}</td>
                </tr>
                <tr>
                  <td className="p-4 sm:p-5 font-medium text-zinc-950 dark:text-white">Save &amp; Renewal Cost</td>
                  <td className="p-4 sm:p-5 text-center">2 Credits</td>
                  <td className="p-4 sm:p-5 text-center font-medium text-emerald-600 dark:text-emerald-400">0 Credits (Free)</td>
                  <td className="p-4 sm:p-5 text-center font-medium text-emerald-600 dark:text-emerald-400">0 Credits (Free)</td>
                </tr>
                <tr>
                  <td className="p-4 sm:p-5 font-medium text-zinc-950 dark:text-white">Starter &amp; Promo Credits</td>
                  <td className="p-4 sm:p-5 text-center">30 Starter + 10/mo</td>
                  <td className="p-4 sm:p-5 text-center text-zinc-400">Not required</td>
                  <td className="p-4 sm:p-5 text-center text-zinc-400">Not required</td>
                </tr>
                <tr>
                  <td className="p-4 sm:p-5 font-medium text-zinc-950 dark:text-white">Card Retention</td>
                  <td className="p-4 sm:p-5 text-center">30 days</td>
                  <td className="p-4 sm:p-5 text-center">While subscribed</td>
                  <td className="p-4 sm:p-5 text-center">While subscribed</td>
                </tr>
                <tr>
                  <td className="p-4 sm:p-5 font-medium text-zinc-950 dark:text-white">Image Exports</td>
                  <td className="p-4 sm:p-5 text-center">1× Standard</td>
                  <td className="p-4 sm:p-5 text-center">Up to 4× High-Res</td>
                  <td className="p-4 sm:p-5 text-center">Up to 4× High-Res</td>
                </tr>
                <tr>
                  <td className="p-4 sm:p-5 font-medium text-zinc-950 dark:text-white">Themes &amp; Typography</td>
                  <td className="p-4 sm:p-5 text-center">12 Themes · 5 Fonts</td>
                  <td className="p-4 sm:p-5 text-center">All Themes · Custom Fonts</td>
                  <td className="p-4 sm:p-5 text-center">All Themes · Custom Fonts</td>
                </tr>
                <tr>
                  <td className="p-4 sm:p-5 font-medium text-zinc-950 dark:text-white">Team Members</td>
                  <td className="p-4 sm:p-5 text-center">1 (Personal)</td>
                  <td className="p-4 sm:p-5 text-center">1 (Solo)</td>
                  <td className="p-4 sm:p-5 text-center font-semibold text-indigo-600 dark:text-indigo-400">
                    {BUSINESS_TEAM_MEMBER_LIMIT} base seats + ₦{BUSINESS_EXTRA_SEAT_PRICE_NGN.toLocaleString()}/extra seat
                  </td>
                </tr>
                <tr>
                  <td className="p-4 sm:p-5 font-medium text-zinc-950 dark:text-white">Scratch Card Campaigns</td>
                  <td className="p-4 sm:p-5 text-center">Basic creation</td>
                  <td className="p-4 sm:p-5 text-center">Advanced foils</td>
                  <td className="p-4 sm:p-5 text-center font-medium">Full Commercial</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Trust & Safeguards */}
      <section className="py-16 mx-auto max-w-4xl px-4 sm:px-6 text-center">
        <div className="flex flex-col items-center gap-4 p-8 rounded-2xl border border-zinc-200 dark:border-[#27272A] liquid-glass">
          <Shield className="h-8 w-8 text-indigo-500" />
          <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
            100% Purchased Credit Safety &amp; 30-Day Downgrade Grace
          </h3>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl leading-relaxed">
            Purchased credits are never removed upon upgrading or downgrading. When downgrading from paid plans, you enjoy a full 30-day grace period to select your favourite cards to retain or export before any storage trimming occurs.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4 mt-2">
            {currentPlan === 'business' ? (
              <div className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-zinc-300 dark:border-white/20 text-sm font-medium text-zinc-900 dark:text-white">
                <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                Business Plan Active
              </div>
            ) : currentPlan === 'pro' ? (
              <>
                <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-zinc-300 dark:border-white/20 text-sm font-medium text-zinc-900 dark:text-white">
                  <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  Pro Plan Active
                </div>
                <button
                  type="button"
                  onClick={() => onSelectPlan('business')}
                  className="px-5 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-sm font-medium hover:opacity-90 transition-opacity cursor-pointer"
                >
                  Upgrade to Business — ₦{BUSINESS_MONTHLY_PRICE_NGN.toLocaleString()}/mo
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onSelectPlan('pro')}
                  className="px-5 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-sm font-medium hover:opacity-90 transition-opacity cursor-pointer"
                >
                  Upgrade to Pro — ₦{PRO_MONTHLY_PRICE_NGN.toLocaleString()}/mo
                </button>
                <button
                  type="button"
                  onClick={() => onSelectPlan('business')}
                  className="px-5 py-2.5 rounded-xl border border-zinc-300 dark:border-white/20 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  Upgrade to Business — ₦{BUSINESS_MONTHLY_PRICE_NGN.toLocaleString()}/mo
                </button>
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
