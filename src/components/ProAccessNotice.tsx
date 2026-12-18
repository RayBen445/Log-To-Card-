import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, CreditCard, Loader2, Sparkles, X } from 'lucide-react';
import {
  apiGetBillingStatus,
  apiInitializePaystackCheckout,
  BillingStatusResponse,
} from '../services/creditsApi';
import {
  BUSINESS_MONTHLY_PRICE_USD,
  BUSINESS_SAVED_CARD_LIMIT,
  BUSINESS_TEAM_MEMBER_LIMIT,
  PRO_MONTHLY_PRICE_USD,
  PRO_SAVED_CARD_LIMIT,
} from '../types/credits';
import { MOTION_BASE } from './MotionPrimitives';

interface ProAccessNoticeProps {
  selectedPlan?: 'pro' | 'business';
  isSignedIn?: boolean;
  serverToken?: string | null;
  onNavigateSignIn?: () => void;
  onNavigateAccount?: () => void;
  onDismiss: () => void;
}

export const ProAccessNotice: React.FC<ProAccessNoticeProps> = ({
  selectedPlan = 'pro',
  isSignedIn = false,
  serverToken = null,
  onNavigateSignIn,
  onNavigateAccount,
  onDismiss,
}) => {
  const [billing, setBilling] = useState<BillingStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingStatus(true);
    void apiGetBillingStatus()
      .then((res) => {
        if (active) setBilling(res);
      })
      .catch(() => {
        if (active) setBilling(null);
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, [selectedPlan]);

  const isBusiness = selectedPlan === 'business';
  const planTitle = isBusiness ? 'LogToCard Business' : 'LogToCard Pro';
  const priceLabel = isBusiness
    ? `$${BUSINESS_MONTHLY_PRICE_USD}/mo`
    : `$${PRO_MONTHLY_PRICE_USD}/mo`;
  const limitLabel = isBusiness
    ? `${BUSINESS_SAVED_CARD_LIMIT.toLocaleString()} saved cards · up to ${BUSINESS_TEAM_MEMBER_LIMIT} team members`
    : `${PRO_SAVED_CARD_LIMIT} saved cards · personal Brand Kit & 4× PNG exports`;

  const planConfigured = billing
    ? isBusiness
      ? billing.businessPlanConfigured
      : billing.proPlanConfigured
    : false;
  const paystackReady = Boolean(billing?.paystackConfigured && planConfigured);

  const handleCheckout = async () => {
    if (!serverToken) return;
    setCheckoutBusy(true);
    setError(null);
    try {
      const res = await apiInitializePaystackCheckout(serverToken, selectedPlan);
      window.location.assign(res.authorizationUrl);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not start Paystack checkout.'
      );
      setCheckoutBusy(false);
    }
  };

  return (
    <motion.aside
      role="status"
      aria-live="polite"
      initial={{ opacity: 0, y: 16, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 12, scale: 0.97 }}
      transition={MOTION_BASE}
      className="fixed bottom-20 right-4 z-[70] w-[min(25rem,calc(100vw-2rem))] rounded-2xl border liquid-glass p-4 shadow-2xl sm:bottom-5"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-700 dark:bg-[#27272A] dark:text-zinc-200">
          {paystackReady ? (
            <CreditCard className="h-4 w-4" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
              {planTitle} — {priceLabel}
            </h2>
            <p className="mt-1 text-xs leading-5 text-zinc-600 dark:text-zinc-400">
              0-credit standard saves &amp; renewals, {limitLabel}. Purchased credits stay preserved across plan changes.
            </p>
          </div>

          {loadingStatus ? (
            <div className="flex items-center gap-1.5 text-xs text-zinc-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Checking billing status…
            </div>
          ) : !isSignedIn ? (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  onDismiss();
                  onNavigateSignIn?.();
                }}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#09090B] px-3 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer"
              >
                Sign in to upgrade
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : paystackReady && serverToken ? (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                disabled={checkoutBusy}
                onClick={() => void handleCheckout()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#09090B] px-3.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 disabled:opacity-50 cursor-pointer"
              >
                {checkoutBusy ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Opening Paystack…
                  </>
                ) : (
                  <>
                    Upgrade via Paystack
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                Paystack billing endpoints are wired and waiting for your server Paystack secret key &amp; plan code in environment config. Your current plan and credits are unchanged.
              </p>
              {onNavigateAccount && (
                <button
                  type="button"
                  onClick={() => {
                    onDismiss();
                    onNavigateAccount();
                  }}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-zinc-200 px-2.5 text-[11px] font-medium text-zinc-800 hover:bg-zinc-100 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/5 cursor-pointer"
                >
                  Open Account &amp; Storage
                </button>
              )}
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {error}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss plan upgrade notice"
          className="rounded-md p-1 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-950 dark:hover:bg-[#27272A] dark:hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </motion.aside>
  );
};
