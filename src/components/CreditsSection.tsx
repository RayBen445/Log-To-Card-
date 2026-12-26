import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Check,
  Coins,
  Gift,
  History,
  Loader2,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  apiLookupCreditRecipient,
  apiGetAvailableRedeemCodes,
  apiRedeemCode,
  apiRemoveCredits,
  apiTransferCredits,
  createIdempotencyKey,
} from '../services/creditsApi';
import {
  AvailableRedeemCode,
  CreditSummary,
  CreditTransactionType,
  formatCreditAmount,
  formatCreditLabel,
} from '../types/credits';

interface CreditsSectionProps {
  token: string | null;
  summary: CreditSummary | null;
  loading?: boolean;
  variant?: 'account' | 'dashboard';
  initialRedeemCode?: string;
  onRefresh: () => Promise<void>;
  onSummaryUpdate: (summary: CreditSummary) => void;
}

type ActiveCreditPanel = 'ledger' | 'redeem' | 'offers' | 'transfer' | 'remove';

const TYPE_LABELS: Record<CreditTransactionType, string> = {
  initial_grant: 'Initial Grant',
  monthly_promo_grant: 'Monthly Promo Grant',
  credit_purchase: 'Purchased Credits',
  legacy_card_adjustment: 'Existing Card Adjustment',
  card_create: 'New Card',
  card_renew: 'Retention Renewal',
  transfer_out: 'Transfer Sent',
  transfer_in: 'Transfer Received',
  manual_remove: 'Removed Credits',
  redeem_code: 'Code Redeemed',
  admin_adjustment: 'Admin Adjustment',
  api_render: 'API Render',
};

export const CreditsSection: React.FC<CreditsSectionProps> = ({
  token,
  summary,
  loading = false,
  variant = 'dashboard',
  initialRedeemCode,
  onRefresh,
  onSummaryUpdate,
}) => {
  const [panel, setPanel] = useState<ActiveCreditPanel>(
    initialRedeemCode ? 'redeem' : 'ledger'
  );
  const [ledgerFilter, setLedgerFilter] = useState<'all' | 'credit' | 'debit'>('all');
  const [ledgerLimit, setLedgerLimit] = useState(5);
  const [redemptionsLimit, setRedemptionsLimit] = useState(5);
  const [refreshing, setRefreshing] = useState(false);
  const [availableCodes, setAvailableCodes] = useState<AvailableRedeemCode[]>([]);
  const [loadingCodes, setLoadingCodes] = useState(false);
  const [codesError, setCodesError] = useState<string | null>(null);

  // Redeem code state
  const [redeemInput, setRedeemInput] = useState(initialRedeemCode || '');
  const [redeemKey, setRedeemKey] = useState(() => createIdempotencyKey('rdm'));
  const [redeemBusy, setRedeemBusy] = useState(false);
  const [redeemFeedback, setRedeemFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!initialRedeemCode) return;
    setRedeemInput(initialRedeemCode.toUpperCase());
    setRedeemFeedback(null);
    setPanel('redeem');
  }, [initialRedeemCode]);

  // Transfer state (two-step confirmation)
  const [recipientQuery, setRecipientQuery] = useState('');
  const [matchedRecipient, setMatchedRecipient] = useState<{
    username: string;
    fullName: string;
  } | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [transferAmount, setTransferAmount] = useState('2');
  const [transferNote, setTransferNote] = useState('');
  const [transferReviewOpen, setTransferReviewOpen] = useState(false);
  const [transferKey, setTransferKey] = useState(() => createIdempotencyKey('trf'));
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferFeedback, setTransferFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  // Voluntary remove state (two-step confirmation)
  const [removeAmount, setRemoveAmount] = useState('2');
  const [removeReason, setRemoveReason] = useState('');
  const [removeReviewOpen, setRemoveReviewOpen] = useState(false);
  const [removeKey, setRemoveKey] = useState(() => createIdempotencyKey('rmv'));
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeFeedback, setRemoveFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const filteredTransactions = useMemo(() => {
    if (!summary) return [];
    return summary.transactions.filter((tx) => {
      if (ledgerFilter === 'credit') return tx.amount > 0;
      if (ledgerFilter === 'debit') return tx.amount < 0;
      return true;
    });
  }, [summary, ledgerFilter]);

  useEffect(() => {
    if (panel !== 'offers' || !token) return;
    let active = true;
    setLoadingCodes(true);
    setCodesError(null);
    void apiGetAvailableRedeemCodes(token)
      .then((codes) => {
        if (active) setAvailableCodes(codes);
      })
      .catch((err) => {
        if (active) {
          setCodesError(
            err instanceof Error ? err.message : 'Could not load creator redeem codes.'
          );
        }
      })
      .finally(() => {
        if (active) setLoadingCodes(false);
      });
    return () => {
      active = false;
    };
  }, [panel, token]);

  if (!token) {
    return (
      <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#121215]">
        <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
          <Coins className="h-4 w-4 text-zinc-500" />
          <span>Credits &amp; Ledger</span>
        </div>
        <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
          Credit balances, transfers, and code redemptions require a LogToCard server session. Sign in with your username/email or Kontyra ID to access credits.
        </p>
      </div>
    );
  }

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleRedeemSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = redeemInput.trim().toUpperCase();
    if (!cleaned) {
      setRedeemFeedback({ kind: 'error', text: 'Enter a redeem code first.' });
      return;
    }
    setRedeemBusy(true);
    setRedeemFeedback(null);
    try {
      const res = await apiRedeemCode(token, {
        code: cleaned,
        idempotencyKey: redeemKey,
      });
      onSummaryUpdate(res.summary);
      setRedeemInput('');
      setRedeemKey(createIdempotencyKey('rdm'));
      setRedeemFeedback({
        kind: 'success',
        text: `Redeemed +${formatCreditLabel(res.creditsAwarded)}. New balance: ${formatCreditLabel(res.summary.balance)}.`,
      });
    } catch (err) {
      const typedErr = err as Error & { summary?: CreditSummary };
      if (typedErr.summary) {
        onSummaryUpdate(typedErr.summary);
      }
      setRedeemKey(createIdempotencyKey('rdm'));
      setRedeemFeedback({
        kind: 'error',
        text: typedErr.message || 'Code redemption failed.',
      });
    } finally {
      setRedeemBusy(false);
    }
  };

  const handleLookupRecipient = async (): Promise<{
    username: string;
    fullName: string;
  } | null> => {
    const clean = recipientQuery.trim().replace(/^@/, '').toLowerCase();
    if (clean.length < 3) {
      setTransferFeedback({
        kind: 'error',
        text: 'Enter at least 3 characters of the recipient username.',
      });
      return null;
    }
    setLookupBusy(true);
    setTransferFeedback(null);
    try {
      const res = await apiLookupCreditRecipient(token, clean);
      setMatchedRecipient(res.recipient);
      return res.recipient;
    } catch (err) {
      setMatchedRecipient(null);
      setTransferReviewOpen(false);
      setTransferFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Recipient lookup failed.',
      });
      return null;
    } finally {
      setLookupBusy(false);
    }
  };

  const handlePrepareTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setTransferFeedback(null);
    const parsedAmount = Number(transferAmount);
    if (!Number.isInteger(parsedAmount) || parsedAmount <= 0) {
      setTransferFeedback({
        kind: 'error',
        text: 'Enter a positive whole number of credits to transfer.',
      });
      return;
    }
    if (summary && parsedAmount > summary.balance) {
      setTransferFeedback({
        kind: 'error',
        text: `Insufficient credits. Available balance: ${summary.balance}.`,
      });
      return;
    }

    const cleanQuery = recipientQuery.trim().replace(/^@/, '').toLowerCase();
    const target =
      matchedRecipient && matchedRecipient.username === cleanQuery
        ? matchedRecipient
        : await handleLookupRecipient();
    if (!target) return;

    setTransferKey(createIdempotencyKey('trf'));
    setTransferReviewOpen(true);
  };

  const handleConfirmTransfer = async () => {
    if (!matchedRecipient) return;
    const parsedAmount = Number(transferAmount);
    setTransferBusy(true);
    setTransferFeedback(null);
    try {
      const res = await apiTransferCredits(token, {
        recipientUsername: matchedRecipient.username,
        amount: parsedAmount,
        note: transferNote.trim() || undefined,
        confirmed: true,
        idempotencyKey: transferKey,
      });
      onSummaryUpdate(res.summary);
      setTransferReviewOpen(false);
      setRecipientQuery('');
      setMatchedRecipient(null);
      setTransferNote('');
      setTransferKey(createIdempotencyKey('trf'));
      setTransferFeedback({
        kind: 'success',
        text: `Sent ${parsedAmount} credits to @${res.recipient.username}. Reference: ${res.transferId}`,
      });
    } catch (err) {
      setTransferFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Credit transfer failed.',
      });
    } finally {
      setTransferBusy(false);
    }
  };

  const handlePrepareRemove = (e: React.FormEvent) => {
    e.preventDefault();
    setRemoveFeedback(null);
    const parsed = Number(removeAmount);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      setRemoveFeedback({
        kind: 'error',
        text: 'Enter a positive whole number of credits to remove.',
      });
      return;
    }
    if (summary && parsed > summary.balance) {
      setRemoveFeedback({
        kind: 'error',
        text: `Cannot remove more than your available balance (${summary.balance}).`,
      });
      return;
    }
    setRemoveKey(createIdempotencyKey('rmv'));
    setRemoveReviewOpen(true);
  };

  const handleConfirmRemove = async () => {
    const parsed = Number(removeAmount);
    setRemoveBusy(true);
    setRemoveFeedback(null);
    try {
      const res = await apiRemoveCredits(token, {
        amount: parsed,
        reason: removeReason.trim() || undefined,
        confirmed: true,
        idempotencyKey: removeKey,
      });
      onSummaryUpdate(res.summary);
      setRemoveReviewOpen(false);
      setRemoveReason('');
      setRemoveKey(createIdempotencyKey('rmv'));
      setRemoveFeedback({
        kind: 'success',
        text: `Removed ${parsed} credits from your balance. Remaining: ${res.summary.balance} credits.`,
      });
    } catch (err) {
      setRemoveFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not remove credits.',
      });
    } finally {
      setRemoveBusy(false);
    }
  };

  const parsedTransferAmt = Number(transferAmount) || 0;
  const parsedRemoveAmt = Number(removeAmount) || 0;

  return (
    <section
      aria-label="Credit balance and ledger"
      className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-6 dark:border-[#27272A] dark:bg-[#121215] space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-200 pb-4 dark:border-[#27272A]">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
            <Coins className="h-4 w-4 text-zinc-500" />
            <span>
              {variant === 'account' ? 'Credits, Sharing & Redemption' : 'Credit Economy'}
            </span>
          </div>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {summary?.unlimitedCreditsEnabled
              ? 'Owner unlimited mode: creation and retention costs are waived · Transfers use your actual balance'
              : summary?.plan === 'pro' || summary?.plan === 'business'
                ? `${summary.plan === 'business' ? 'Business' : 'Pro'} plan: standard saves & 30d renewals are 0 credits (fair-use protections apply) · Edits, previews & exports are free`
                : `New card: ${summary?.costs.createCard ?? 2} credits · Renew 30d: ${summary?.costs.renewRetention ?? 2} credits · Edit card & PNG export: Free`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleManualRefresh()}
          disabled={refreshing || loading}
          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50 self-start sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing || loading ? 'animate-spin' : ''}`} />
          Refresh Balance
        </button>
      </div>

      {/* Balance Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-[#27272A] dark:bg-[#09090B]">
          <div className="text-[11px] font-medium text-zinc-500">Available Credits</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-zinc-950 dark:text-white">
            {summary
              ? summary.unlimitedCreditsEnabled
                ? '∞'
                : formatCreditAmount(summary.balance)
              : '—'}
          </div>
          {summary?.buckets && (
            <div className="mt-1 text-[10px] text-zinc-500 tabular-nums">
              Promo {formatCreditAmount(summary.buckets.promotional)} · Redeemed {formatCreditAmount(summary.buckets.redeemed)} · Purchased {formatCreditAmount(summary.buckets.purchased)}
            </div>
          )}
        </div>
        <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-[#27272A] dark:bg-[#09090B]">
          <div className="text-[11px] font-medium text-zinc-500">Total Received</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-zinc-950 dark:text-white">
            {summary ? formatCreditAmount(summary.totalReceived) : '—'}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-[#27272A] dark:bg-[#09090B]">
          <div className="text-[11px] font-medium text-zinc-500">Total Spent</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-zinc-950 dark:text-white">
            {summary ? formatCreditAmount(summary.totalSpent) : '—'}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-[#27272A] dark:bg-[#09090B]">
          <div className="text-[11px] font-medium text-zinc-500">Monthly Promo &amp; Protection</div>
          <div className="mt-1 text-xs font-medium text-zinc-800 dark:text-zinc-200 leading-snug">
            {summary?.buckets
              ? `Free gets 30 starter + ${summary.buckets.monthlyPromoGrant}/mo promo (cap ${summary.buckets.promotionalCap}). Purchased credits stay safe across plan changes.`
              : '30 starter credits + 10 monthly promo credits (capped at 30 unused). Purchased credits stay safe across plan changes.'}
          </div>
        </div>
      </div>

      {/* Action Switcher */}
      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-[#27272A] dark:bg-[#09090B]">
        {(
          [
            { id: 'ledger', label: 'Ledger & Redemptions', Icon: History },
            { id: 'redeem', label: 'Redeem Code', Icon: Gift },
            { id: 'offers', label: 'Creator Codes', Icon: Bell },
            { id: 'transfer', label: 'Share Credits', Icon: Send },
            { id: 'remove', label: 'Remove Credits', Icon: Trash2 },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = panel === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setPanel(id)}
              className={`inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                  : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* PANEL 1: Auditable Ledger + Redemption Attempts History */}
      {panel === 'ledger' && (
        <div className="space-y-5">
          <div>
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Credit Ledger ({filteredTransactions.length})
              </h3>
              <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'credit', label: 'Credits (+)' },
                    { id: 'debit', label: 'Debits (-)' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setLedgerFilter(opt.id);
                      setLedgerLimit(5);
                    }}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                      ledgerFilter === opt.id
                        ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                        : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredTransactions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-200 p-6 text-center text-xs text-zinc-500 dark:border-[#27272A]">
                {loading ? 'Loading credit ledger...' : 'No ledger entries match this filter.'}
              </div>
            ) : (
              <div>
                <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-[#27272A]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] text-zinc-500 dark:border-[#27272A] dark:bg-[#09090B]">
                      <tr>
                        <th className="px-3 py-2.5 font-medium">Type &amp; Description</th>
                        <th className="px-3 py-2.5 font-medium text-right">Amount</th>
                        <th className="px-3 py-2.5 font-medium text-right">Balance</th>
                        <th className="px-3 py-2.5 font-medium">Ref / ID</th>
                        <th className="px-3 py-2.5 font-medium text-right">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 dark:divide-[#27272A]">
                      {filteredTransactions.slice(0, ledgerLimit).map((tx) => (
                        <tr key={tx.id} className="hover:bg-zinc-50/60 dark:hover:bg-white/[0.02]">
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-zinc-900 dark:text-zinc-100">
                              {TYPE_LABELS[tx.type] || tx.type}
                            </div>
                            <div className="text-[11px] text-zinc-500">{tx.description}</div>
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-mono font-semibold tabular-nums ${
                              tx.amount >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-zinc-900 dark:text-zinc-200'
                            }`}
                          >
                            {tx.amount > 0 ? `+${tx.amount}` : tx.amount}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-[11px] tabular-nums text-zinc-500">
                            {tx.previousBalance} →{' '}
                            <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                              {tx.newBalance}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[10px] text-zinc-500">
                            <div>{tx.referenceId}</div>
                            <div className="opacity-70">{tx.id} · {tx.status}</div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-[11px] text-zinc-500 whitespace-nowrap">
                            {new Date(tx.createdAtMs).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {filteredTransactions.length > ledgerLimit && (
                  <div className="mt-3 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setLedgerLimit((prev) => prev + Math.min(10, filteredTransactions.length - prev))}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer shadow-sm transition-colors"
                    >
                      +{Math.min(10, filteredTransactions.length - ledgerLimit)} more
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Credit Redemption Attempts (Success + Failed) */}
          <div>
            <h3 className="mb-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Credit Redemption History ({summary?.redemptionAttempts.length || 0})
            </h3>
            {!summary || summary.redemptionAttempts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-200 p-5 text-center text-xs text-zinc-500 dark:border-[#27272A]">
                No code redemption attempts recorded yet.
              </div>
            ) : (
              <div>
                <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-[#27272A]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] text-zinc-500 dark:border-[#27272A] dark:bg-[#09090B]">
                      <tr>
                        <th className="px-3 py-2 font-medium">Code</th>
                        <th className="px-3 py-2 font-medium">Outcome</th>
                        <th className="px-3 py-2 font-medium text-right">Credits</th>
                        <th className="px-3 py-2 font-medium">Details</th>
                        <th className="px-3 py-2 font-medium text-right">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 dark:divide-[#27272A]">
                      {summary.redemptionAttempts.slice(0, redemptionsLimit).map((attempt) => (
                        <tr key={attempt.id}>
                          <td className="px-3 py-2 font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                            {attempt.codeEntered}
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px]">
                            <span
                              className={
                                attempt.success
                                  ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                                  : 'font-semibold text-amber-600 dark:text-amber-400'
                              }
                            >
                              {attempt.success ? 'Success' : 'Failed'}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {attempt.success ? `+${attempt.creditsAwarded}` : '0'}
                          </td>
                          <td className="px-3 py-2 text-[11px] text-zinc-500">{attempt.reason}</td>
                          <td className="px-3 py-2 text-right font-mono text-[11px] text-zinc-500 whitespace-nowrap">
                            {new Date(attempt.createdAtMs).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {summary.redemptionAttempts.length > redemptionsLimit && (
                  <div className="mt-3 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setRedemptionsLimit((prev) => prev + Math.min(10, summary.redemptionAttempts.length - prev))}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer shadow-sm transition-colors"
                    >
                      +{Math.min(10, summary.redemptionAttempts.length - redemptionsLimit)} more
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PANEL 2: Redeem Code */}
      {panel === 'redeem' && (
        <form onSubmit={(e) => void handleRedeemSubmit(e)} className="space-y-4">
          <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-[#27272A] dark:bg-[#09090B] space-y-3">
            <div>
              <h3 className="text-xs font-semibold text-zinc-950 dark:text-white">
                Redeem a Credit Code
              </h3>
              <p className="mt-1 text-xs text-zinc-500">
                Codes are case-insensitive. Successful and unsuccessful attempts are logged in your redemption history.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                maxLength={40}
                value={redeemInput}
                onChange={(e) => setRedeemInput(e.target.value.toUpperCase())}
                placeholder="Enter code (e.g. LTC-WELCOME20)"
                aria-label="Redemption code"
                className="flex-1 min-h-[42px] rounded-lg border border-zinc-200 bg-white px-3.5 font-mono text-sm uppercase text-zinc-950 focus:border-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#121215] dark:text-white dark:focus:border-white"
              />
              <button
                type="submit"
                disabled={redeemBusy}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-[#09090B] px-5 text-xs sm:text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {redeemBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Gift className="h-4 w-4" />
                )}
                Validate &amp; Redeem
              </button>
            </div>

            {redeemFeedback && (
              <p
                role={redeemFeedback.kind === 'error' ? 'alert' : 'status'}
                className={`text-xs font-medium ${
                  redeemFeedback.kind === 'success'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-zinc-900 dark:text-amber-300'
                }`}
              >
                {redeemFeedback.text}
              </p>
            )}
          </div>
        </form>
      )}

      {panel === 'offers' && (
        <section className="space-y-3">
          <div>
            <h3 className="text-xs font-semibold text-zinc-950 dark:text-white">
              Creator-published redeem codes
            </h3>
            <p className="mt-1 text-xs text-zinc-500">
              Only codes explicitly published by the creator appear here.
            </p>
          </div>
          {codesError && (
            <p role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-800 dark:text-amber-200">
              {codesError}
            </p>
          )}
          {loadingCodes ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-zinc-200 p-8 text-xs text-zinc-500 dark:border-[#27272A]">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading creator codes...
            </div>
          ) : availableCodes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-200 p-8 text-center text-xs text-zinc-500 dark:border-[#27272A]">
              {codesError ? 'Creator codes could not be loaded.' : 'No public creator codes are available right now.'}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {availableCodes.map((code) => (
                <article
                  key={code.id}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-[#27272A] dark:bg-[#09090B]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="font-mono text-sm font-bold tracking-wide text-zinc-950 dark:text-white">
                        {code.code}
                      </div>
                      <div className="shrink-0 rounded-full bg-emerald-500/10 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        +{formatCreditLabel(code.creditReward)}
                      </div>
                    </div>
                    {code.note && (
                      <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
                        {code.note}
                      </p>
                    )}
                    <p className="mt-2 text-[11px] text-zinc-500">
                      {code.expiresAtMs
                        ? `Expires ${new Date(code.expiresAtMs).toLocaleDateString()}`
                        : 'No expiration date'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRedeemInput(code.code);
                      setRedeemFeedback(null);
                      setPanel('redeem');
                    }}
                    className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <Gift className="h-3.5 w-3.5" />
                    Redeem this code
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* PANEL 3: Share Credits (Transfer with Recipient Verification + Confirmation) */}
      {panel === 'transfer' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => void handlePrepareTransfer(e)}
            className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-[#27272A] dark:bg-[#09090B] space-y-3.5"
          >
            <div>
              <h3 className="text-xs font-semibold text-zinc-950 dark:text-white">
                Share Credits with Another LogToCard User
              </h3>
              <p className="mt-1 text-xs text-zinc-500">
                Look up the recipient by username and verify their account details before confirming. Transfers are irreversible once confirmed.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="min-w-0 sm:col-span-2">
                <label
                  htmlFor="credit-recipient-input"
                  className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Recipient Username
                </label>
                <div className="flex min-w-0 gap-2">
                  <input
                    id="credit-recipient-input"
                    type="text"
                    maxLength={40}
                    value={recipientQuery}
                    onChange={(e) => {
                      setRecipientQuery(e.target.value);
                      setMatchedRecipient(null);
                      setTransferReviewOpen(false);
                    }}
                    placeholder="@username"
                    className="min-w-0 flex-1 min-h-[40px] rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#121215] dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={lookupBusy}
                    onClick={() => void handleLookupRecipient()}
                    className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <Search className="h-3.5 w-3.5" />
                    {lookupBusy ? 'Checking...' : 'Find User'}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="credit-transfer-amount"
                  className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Credits to Send
                </label>
                <input
                  id="credit-transfer-amount"
                  type="number"
                  min={1}
                  max={Math.max(1, summary?.balance || 1)}
                  step={1}
                  value={transferAmount}
                  onChange={(e) => {
                    setTransferAmount(e.target.value);
                    setTransferReviewOpen(false);
                  }}
                  className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-white px-3 font-mono text-sm tabular-nums text-zinc-950 dark:border-[#27272A] dark:bg-[#121215] dark:text-white"
                />
              </div>
            </div>

            {matchedRecipient && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-xs">
                <div>
                  <span className="font-semibold text-zinc-950 dark:text-white">
                    Verified recipient: @{matchedRecipient.username}
                  </span>
                  <span className="ml-2 text-zinc-500">({matchedRecipient.fullName})</span>
                </div>
                <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              </div>
            )}

            <div>
              <label
                htmlFor="credit-transfer-note"
                className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
              >
                Optional Note
              </label>
              <input
                id="credit-transfer-note"
                type="text"
                maxLength={120}
                value={transferNote}
                onChange={(e) => setTransferNote(e.target.value)}
                placeholder="e.g. For our team launch cards"
                className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#121215] dark:text-white"
              />
            </div>

            {!transferReviewOpen && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={lookupBusy || !summary || summary.balance <= 0}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#09090B] px-4 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer disabled:opacity-50"
                >
                  Review Transfer
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </form>

          {transferReviewOpen && matchedRecipient && summary && (
            <div className="rounded-xl border border-zinc-950/30 bg-white p-4 dark:border-white/30 dark:bg-[#09090B] space-y-3">
              <div className="flex items-start gap-2.5 text-xs">
                <ShieldAlert className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-zinc-950 dark:text-white">
                    Confirm Irreversible Credit Transfer
                  </div>
                  <p className="mt-1 text-zinc-600 dark:text-zinc-400">
                    Sending <strong className="font-mono">{parsedTransferAmt}</strong> credits to{' '}
                    <strong>@{matchedRecipient.username}</strong> ({matchedRecipient.fullName}). Your balance will change from{' '}
                    <span className="font-mono">{summary.balance}</span> to{' '}
                    <span className="font-mono">{summary.balance - parsedTransferAmt}</span>. Transfers cannot be undone after confirmation.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  disabled={transferBusy}
                  onClick={() => setTransferReviewOpen(false)}
                  className="min-h-[38px] rounded-lg border border-zinc-200 px-3.5 text-xs font-medium text-zinc-700 dark:border-[#27272A] dark:text-zinc-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={transferBusy}
                  onClick={() => void handleConfirmTransfer()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#09090B] px-4 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer disabled:opacity-50"
                >
                  {transferBusy ? 'Sending...' : `Confirm & Send ${parsedTransferAmt} Credits`}
                </button>
              </div>
            </div>
          )}

          {transferFeedback && (
            <p
              role={transferFeedback.kind === 'error' ? 'alert' : 'status'}
              className={`text-xs font-medium ${
                transferFeedback.kind === 'success'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-zinc-900 dark:text-amber-300'
              }`}
            >
              {transferFeedback.text}
            </p>
          )}
        </div>
      )}

      {/* PANEL 4: Voluntary Removal of Unused Credits */}
      {panel === 'remove' && (
        <div className="space-y-4">
          <form
            onSubmit={handlePrepareRemove}
            className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-[#27272A] dark:bg-[#09090B] space-y-3.5"
          >
            <div>
              <h3 className="text-xs font-semibold text-zinc-950 dark:text-white">
                Voluntarily Remove Unused Credits
              </h3>
              <p className="mt-1 text-xs text-zinc-500">
                Permanently remove unused credits from your own balance. Removed credits are recorded in your ledger and cannot generate credits for any other account.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="credit-remove-amount"
                  className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Credits to Remove
                </label>
                <input
                  id="credit-remove-amount"
                  type="number"
                  min={1}
                  max={Math.max(1, summary?.balance || 1)}
                  step={1}
                  value={removeAmount}
                  onChange={(e) => {
                    setRemoveAmount(e.target.value);
                    setRemoveReviewOpen(false);
                  }}
                  className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-white px-3 font-mono text-sm tabular-nums text-zinc-950 dark:border-[#27272A] dark:bg-[#121215] dark:text-white"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="credit-remove-reason"
                  className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Optional Reason
                </label>
                <input
                  id="credit-remove-reason"
                  type="text"
                  maxLength={120}
                  value={removeReason}
                  onChange={(e) => setRemoveReason(e.target.value)}
                  placeholder="e.g. Clearing unused promo balance"
                  className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#121215] dark:text-white"
                />
              </div>
            </div>

            {!removeReviewOpen && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!summary || summary.balance <= 0}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-4 text-xs font-semibold text-zinc-900 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#121215] dark:text-white dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                >
                  Review Removal
                </button>
              </div>
            )}
          </form>

          {removeReviewOpen && summary && (
            <div className="rounded-xl border border-zinc-950/30 bg-white p-4 dark:border-white/30 dark:bg-[#09090B] space-y-3">
              <div className="flex items-start gap-2.5 text-xs">
                <ShieldAlert className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-zinc-950 dark:text-white">
                    Confirm Credit Removal
                  </div>
                  <p className="mt-1 text-zinc-600 dark:text-zinc-400">
                    You are removing <strong className="font-mono">{parsedRemoveAmt}</strong> credits from your balance (
                    <span className="font-mono">{summary.balance}</span> →{' '}
                    <span className="font-mono">{summary.balance - parsedRemoveAmt}</span>). This action cannot be undone.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  disabled={removeBusy}
                  onClick={() => setRemoveReviewOpen(false)}
                  className="min-h-[38px] rounded-lg border border-zinc-200 px-3.5 text-xs font-medium text-zinc-700 dark:border-[#27272A] dark:text-zinc-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={removeBusy}
                  onClick={() => void handleConfirmRemove()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#09090B] px-4 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer disabled:opacity-50"
                >
                  {removeBusy ? 'Removing...' : `Confirm Remove ${parsedRemoveAmt} Credits`}
                </button>
              </div>
            </div>
          )}

          {removeFeedback && (
            <p
              role={removeFeedback.kind === 'error' ? 'alert' : 'status'}
              className={`text-xs font-medium ${
                removeFeedback.kind === 'success'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-zinc-900 dark:text-amber-300'
              }`}
            >
              {removeFeedback.text}
            </p>
          )}
        </div>
      )}

      {/* Credit Purchase Readiness Notice (No Payment Checkout or Invented Prices) */}
      <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-[11px] text-zinc-600 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-400">
        {summary?.purchaseReadiness.message ||
          'Direct credit purchases are not enabled yet. Use redeem codes or transfers from other LogToCard creators.'}
      </div>
    </section>
  );
};
