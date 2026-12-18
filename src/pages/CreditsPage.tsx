import React from 'react';
import { Coins } from 'lucide-react';
import { CreditsSection } from '../components/CreditsSection';
import { CreditSummary, PRO_MONTHLY_PRICE_NGN } from '../types/credits';
import { PlanTier } from '../components/PricingSection';

interface CreditsPageProps {
  serverToken: string | null;
  summary: CreditSummary | null;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onSummaryUpdate: (summary: CreditSummary) => void;
  onNavigateSignIn: () => void;
  onSelectPlan: (plan: PlanTier) => void;
}

export const CreditsPage: React.FC<CreditsPageProps> = ({
  serverToken,
  summary,
  loading,
  onRefresh,
  onSummaryUpdate,
  onNavigateSignIn,
  onSelectPlan,
}) => (
  <section className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
    <header className="mb-6 sm:mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div>
        <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-zinc-500">
          <Coins className="h-4 w-4" />
          Credit wallet &amp; Plans
        </div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-3xl">
          Credits &amp; Subscriptions
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-zinc-600 dark:text-zinc-400">
          Check your remaining balance, review activity, redeem codes, or upgrade to Pro for credit-free saving.
        </p>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => onSelectPlan?.('pro')}
          className="px-4 py-2 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
        >
          Upgrade to Pro (₦{PRO_MONTHLY_PRICE_NGN.toLocaleString()}/mo)
        </button>
      </div>
    </header>

    {serverToken ? (
      <CreditsSection
        token={serverToken}
        summary={summary}
        loading={loading}
        variant="account"
        onRefresh={onRefresh}
        onSummaryUpdate={onSummaryUpdate}
      />
    ) : (
      <div className="rounded-2xl border liquid-glass p-5">
        <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
          Sign in to view your credit wallet
        </h2>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          Credits are available with a LogToCard username/email or Kontyra server session.
        </p>
        <button
          type="button"
          onClick={onNavigateSignIn}
          className="mt-4 inline-flex min-h-10 items-center justify-center rounded-lg bg-zinc-950 px-4 text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
        >
          Sign in
        </button>
      </div>
    )}
  </section>
);
