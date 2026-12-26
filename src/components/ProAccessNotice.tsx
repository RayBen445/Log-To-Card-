import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowRight, CreditCard, Loader2, Sparkles, X, Shield, Check } from 'lucide-react';
import {
  apiGetBillingStatus,
  apiInitializePaystackCheckout,
  BillingStatusResponse,
} from '../services/creditsApi';
import {
  BUSINESS_EXTRA_SEAT_PRICE_NGN,
  BUSINESS_MONTHLY_PRICE_NGN,
  BUSINESS_SAVED_CARD_LIMIT,
  BUSINESS_TEAM_MEMBER_LIMIT,
  PRO_MONTHLY_PRICE_NGN,
  PRO_SAVED_CARD_LIMIT,
} from '../types/credits';
import { MOTION_BASE } from './MotionPrimitives';

interface ProAccessNoticeProps {
  selectedPlan?: 'pro' | 'business';
  initialBusinessSeats?: number;
  modalMode?: boolean;
  limitContext?: {
    kind: 'storage' | 'credits' | 'general';
    message?: string;
  };
  isSignedIn?: boolean;
  serverToken?: string | null;
  onNavigateSignIn?: () => void;
  onNavigateAccount?: () => void;
  onNavigateCredits?: () => void;
  onDismiss: () => void;
}

export const ProAccessNotice: React.FC<ProAccessNoticeProps> = ({
  selectedPlan: initialPlan = 'pro',
  initialBusinessSeats = BUSINESS_TEAM_MEMBER_LIMIT,
  modalMode = true,
  limitContext,
  isSignedIn = false,
  serverToken = null,
  onNavigateSignIn,
  onNavigateAccount,
  onNavigateCredits,
  onDismiss,
}) => {
  const [activeTab, setActiveTab] = useState<'pro' | 'business'>(initialPlan);
  const [businessSeats, setBusinessSeats] = useState<number>(
    Math.min(100, Math.max(BUSINESS_TEAM_MEMBER_LIMIT, Math.round(initialBusinessSeats)))
  );
  const [billing, setBilling] = useState<BillingStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialPlan);
  }, [initialPlan]);

  useEffect(() => {
    setBusinessSeats(
      Math.min(100, Math.max(BUSINESS_TEAM_MEMBER_LIMIT, Math.round(initialBusinessSeats)))
    );
  }, [initialBusinessSeats]);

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
  }, [activeTab]);

  const isBusiness = activeTab === 'business';
  const baseSeats = billing?.seatAddon?.baseSeats ?? BUSINESS_TEAM_MEMBER_LIMIT;
  const seatPriceNgn = billing?.seatAddon?.priceNgn ?? BUSINESS_EXTRA_SEAT_PRICE_NGN;
  const resolvedSeats = Math.min(100, Math.max(baseSeats, businessSeats));
  const extraSeatCount = Math.max(0, resolvedSeats - baseSeats);
  const totalBusinessPriceNgn = BUSINESS_MONTHLY_PRICE_NGN + extraSeatCount * seatPriceNgn;
  const planTitle = isBusiness ? 'LogToCard Business' : 'LogToCard Pro';
  const priceLabel = isBusiness
    ? `₦${totalBusinessPriceNgn.toLocaleString()}/mo`
    : `₦${PRO_MONTHLY_PRICE_NGN.toLocaleString()}/mo`;
  const limitLabel = isBusiness
    ? `${BUSINESS_SAVED_CARD_LIMIT.toLocaleString()} saved cards · ${resolvedSeats} team seats · shared workspaces`
    : `${PRO_SAVED_CARD_LIMIT} saved cards · personal Brand Kit & up to 4× PNG exports`;

  const paystackReady = Boolean(billing?.paystackConfigured || billing?.checkoutReady);

  const handleCheckout = async () => {
    if (!serverToken) {
      onNavigateSignIn?.();
      return;
    }
    setCheckoutBusy(true);
    setError(null);
    try {
      const res = await apiInitializePaystackCheckout(
        serverToken,
        activeTab,
        activeTab === 'business' ? { totalSeats: resolvedSeats } : undefined
      );
      window.location.assign(res.authorizationUrl);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not start Paystack checkout.'
      );
      setCheckoutBusy(false);
    }
  };

  if (modalMode) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-sm animate-in fade-in duration-200"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 8 }}
          transition={MOTION_BASE}
          className="relative w-full max-w-lg rounded-2xl border border-zinc-200 dark:border-[#27272A] bg-white dark:bg-[#121216] p-6 shadow-2xl"
        >
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close dialog"
            className="absolute top-4 right-4 rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950 dark:hover:bg-zinc-800 dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="flex items-center gap-3 mb-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:bg-indigo-400/10 dark:text-indigo-400">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 id="modal-title" className="text-lg font-bold text-zinc-950 dark:text-white font-display">
                Unlock Credit-Free Saving &amp; Extended Limits
              </h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Upgrade your subscription to remove credit requirements and expand storage.
              </p>
            </div>
          </div>

          {limitContext && (
            <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
              <strong className="font-semibold">Notice:</strong> {limitContext.message || (limitContext.kind === 'storage' ? 'You have reached your Free saved card storage limit.' : 'You need credits to save or renew on the Free plan.')}
            </div>
          )}

          {/* Tier Segmented Switcher */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 mb-6">
            <button
              type="button"
              onClick={() => setActiveTab('pro')}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                !isBusiness
                  ? 'bg-white dark:bg-[#1C1C22] text-zinc-950 dark:text-white shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              Pro (₦{PRO_MONTHLY_PRICE_NGN.toLocaleString()}/mo)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('business')}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                isBusiness
                  ? 'bg-white dark:bg-[#1C1C22] text-zinc-950 dark:text-white shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              Business (₦{BUSINESS_MONTHLY_PRICE_NGN.toLocaleString()}/mo)
            </button>
          </div>

          <div className="space-y-3 mb-6">
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-semibold text-zinc-950 dark:text-white">{planTitle}</span>
              <span className="font-display text-xl font-bold text-zinc-950 dark:text-white tabular-nums">{priceLabel}</span>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              {limitLabel}. Enjoy 0-credit standard saves &amp; renewals with permanent subscribed retention. Purchased credits remain untouched.
            </p>
            {isBusiness && (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-[#27272A] dark:bg-[#09090B]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-zinc-950 dark:text-white">
                      Team seats
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      {baseSeats} included · +₦{seatPriceNgn.toLocaleString()}/extra seat
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-[#27272A] dark:bg-[#121216]">
                    <button
                      type="button"
                      aria-label="Remove seat"
                      disabled={resolvedSeats <= baseSeats}
                      onClick={() => setBusinessSeats((prev) => Math.max(baseSeats, prev - 1))}
                      className="flex h-8 w-8 items-center justify-center rounded-md text-sm font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-35 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      −
                    </button>
                    <input
                      type="number"
                      aria-label="Total Business seats"
                      min={baseSeats}
                      max={100}
                      value={resolvedSeats}
                      onChange={(e) => {
                        const val = Math.round(Number(e.target.value));
                        if (Number.isFinite(val)) {
                          setBusinessSeats(Math.min(100, Math.max(baseSeats, val)));
                        }
                      }}
                      className="w-12 bg-transparent text-center font-mono text-sm font-semibold text-zinc-950 focus:outline-none dark:text-white tabular-nums"
                    />
                    <button
                      type="button"
                      aria-label="Add seat"
                      disabled={resolvedSeats >= 100}
                      onClick={() => setBusinessSeats((prev) => Math.min(100, prev + 1))}
                      className="flex h-8 w-8 items-center justify-center rounded-md text-sm font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-35 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
                {extraSeatCount > 0 && (
                  <p className="mt-2 border-t border-zinc-200 pt-2 font-mono text-[11px] text-zinc-600 dark:border-[#27272A] dark:text-zinc-400 tabular-nums">
                    ₦{BUSINESS_MONTHLY_PRICE_NGN.toLocaleString()} base + {extraSeatCount} extra × ₦{seatPriceNgn.toLocaleString()} = <strong className="text-zinc-950 dark:text-white">₦{totalBusinessPriceNgn.toLocaleString()}/mo</strong>
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="space-y-2 pt-2 border-t border-zinc-200 dark:border-[#27272A]">
            {loadingStatus ? (
              <div className="flex items-center gap-2 text-xs text-zinc-500 py-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Checking billing status…
              </div>
            ) : !isSignedIn ? (
              <button
                type="button"
                onClick={() => {
                  onDismiss();
                  onNavigateSignIn?.();
                }}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer"
              >
                Sign in to upgrade
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : paystackReady && serverToken ? (
              <button
                type="button"
                disabled={checkoutBusy}
                onClick={() => void handleCheckout()}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
              >
                {checkoutBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Opening Paystack…
                  </>
                ) : (
                  <>
                    Upgrade via Paystack ({priceLabel})
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Paystack integration is ready. Set <code className="font-mono text-[11px] bg-zinc-100 dark:bg-zinc-800 px-1 py-0.5 rounded">PAYSTACK_SECRET_KEY</code> in server environment variables to process live card billing, or use your credit wallet below.
                </p>
                <div className="flex gap-2">
                  {onNavigateCredits && (
                    <button
                      type="button"
                      onClick={() => {
                        onDismiss();
                        onNavigateCredits();
                      }}
                      className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-300 dark:border-white/20 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                      Open Credit Wallet
                    </button>
                  )}
                  {onNavigateAccount && (
                    <button
                      type="button"
                      onClick={() => {
                        onDismiss();
                        onNavigateAccount();
                      }}
                      className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-300 dark:border-white/20 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                      Manage Account
                    </button>
                  )}
                </div>
              </div>
            )}

            {error && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400 mt-2">
                {error}
              </p>
            )}
          </div>
        </motion.div>
      </div>
    );
  }

  // Toast mode fallback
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
          <CreditCard className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
              {planTitle} — {priceLabel}
            </h2>
            <p className="mt-1 text-xs leading-5 text-zinc-600 dark:text-zinc-400">
              0-credit standard saves &amp; renewals, {limitLabel}.
            </p>
          </div>
          <button
            type="button"
            disabled={checkoutBusy}
            onClick={() => void handleCheckout()}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 cursor-pointer"
          >
            Upgrade via Paystack
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notice"
          className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950 dark:hover:bg-[#27272A] dark:hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </motion.aside>
  );
};
