import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Gift,
  Loader2,
  Power,
  RefreshCw,
  Settings,
  ShieldCheck,
  Ticket,
  Trash2,
} from 'lucide-react';
import { AppSelect } from './AppSelect';
import { ConfirmDialog } from './ConfirmDialog';
import {
  apiOwnerAdjustCredits,
  apiOwnerCreateRedeemCodes,
  apiOwnerDeleteRedeemCodes,
  apiOwnerGetPlatformConfig,
  apiOwnerGetRedeemCodes,
  apiOwnerGetSelfEntitlements,
  apiOwnerGrantProTrial,
  apiOwnerToggleRedeemCode,
  apiOwnerUpdatePlatformConfig,
  apiOwnerUpdateSelfEntitlements,
} from '../services/creditsApi';
import {
  BUSINESS_EXTRA_SEAT_PRICE_NGN,
  BUSINESS_EXTRA_SEAT_PRICE_USD,
  formatCreditAmount,
  formatCreditLabel,
  OFFICIAL_TEAM_MEMBER_LIMIT,
  PlatformConfig,
  PRO_TEAM_MEMBER_LIMIT,
  RedeemCodeRecord,
  RedemptionAttempt,
  WorkspacePlanTier,
} from '../types/credits';

import type { UserRole } from '../types/roles';

interface OwnerCreditsAdminProps {
  getToken: () => Promise<string | null>;
  mode: 'codes' | 'config';
  actorRole?: UserRole;
  onEntitlementsUpdated?: () => Promise<void>;
  onCreateScratchFromCode?: (params: {
    code: string;
    creditReward: number;
    note?: string;
  }) => void;
}

export const OwnerCreditsAdmin: React.FC<OwnerCreditsAdminProps> = ({
  getToken,
  mode,
  actorRole = 'owner',
  onEntitlementsUpdated,
  onCreateScratchFromCode,
}) => {
  const isPrimaryOwner = actorRole === 'owner';
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Redeem codes + global attempt history
  const [codes, setCodes] = useState<RedeemCodeRecord[]>([]);
  const [attempts, setAttempts] = useState<RedemptionAttempt[]>([]);
  const [batchMode, setBatchMode] = useState<'single' | 'batch'>('single');
  const [singleCode, setSingleCode] = useState('');
  const [batchCount, setBatchCount] = useState('5');
  const [batchPrefix, setBatchPrefix] = useState('LTC');
  const [creditReward, setCreditReward] = useState('20');
  const [maxUses, setMaxUses] = useState('1');
  const [maxUsesPerUser, setMaxUsesPerUser] = useState('1');
  const [expiresAtInput, setExpiresAtInput] = useState('');
  const [codeNote, setCodeNote] = useState('');
  const [publishToCredits, setPublishToCredits] = useState(false);
  const [creatingCodes, setCreatingCodes] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [selectedCodeIds, setSelectedCodeIds] = useState<string[]>([]);
  const [deletingCodes, setDeletingCodes] = useState(false);
  const [pendingDeleteCodesMode, setPendingDeleteCodesMode] = useState<{
    deleteAll: boolean;
    ids: string[];
    confirmation: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastCreatedCodes, setLastCreatedCodes] = useState<RedeemCodeRecord[]>([]);

  // Admin credit adjustment
  const [adjTarget, setAdjTarget] = useState<'user' | 'all'>('user');
  const [adjUsername, setAdjUsername] = useState('');
  const [adjDelta, setAdjDelta] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [adjRef, setAdjRef] = useState('');
  const [adjusting, setAdjusting] = useState(false);

  // Platform config
  const [config, setConfig] = useState<PlatformConfig | null>(null);
  const [proRetentionInput, setProRetentionInput] = useState('');
  const [warningDaysInput, setWarningDaysInput] = useState('7, 3, 1');
  const [autoDeleteExpired, setAutoDeleteExpired] = useState(true);
  const [proStorageInput, setProStorageInput] = useState('500');
  const [businessStorageInput, setBusinessStorageInput] = useState('2500');
  const [businessTeamLimitInput, setBusinessTeamLimitInput] = useState('5');
  const [proTeamLimitInput, setProTeamLimitInput] = useState(String(PRO_TEAM_MEMBER_LIMIT));
  const [officialTeamLimitInput, setOfficialTeamLimitInput] = useState(
    String(OFFICIAL_TEAM_MEMBER_LIMIT)
  );
  const [extraSeatPriceNgnInput, setExtraSeatPriceNgnInput] = useState(
    String(BUSINESS_EXTRA_SEAT_PRICE_NGN)
  );
  const [extraSeatPriceUsdInput, setExtraSeatPriceUsdInput] = useState(
    String(BUSINESS_EXTRA_SEAT_PRICE_USD)
  );
  const [starterStorageInput, setStarterStorageInput] = useState('100');
  const [cardCreateCostInput, setCardCreateCostInput] = useState('2');
  const [cardRenewCostInput, setCardRenewCostInput] = useState('2');
  const [monthlyPromoInput, setMonthlyPromoInput] = useState('10');
  const [promoCapInput, setPromoCapInput] = useState('30');
  const [downgradeGraceInput, setDowngradeGraceInput] = useState('30');
  const [fairUseHourlyInput, setFairUseHourlyInput] = useState('120');
  const [fairUseDailyInput, setFairUseDailyInput] = useState('600');
  const [proCreditsInput, setProCreditsInput] = useState('');
  const [purchasesEnabled, setPurchasesEnabled] = useState(false);
  const [apiRenderEnabled, setApiRenderEnabled] = useState(true);
  const [apiRenderCostInput, setApiRenderCostInput] = useState('0.25');
  const [apiRateLimitHourlyInput, setApiRateLimitHourlyInput] = useState('120');
  const [apiRateLimitDailyInput, setApiRateLimitDailyInput] = useState('1000');
  const [savingConfig, setSavingConfig] = useState(false);
  const [ownerPlan, setOwnerPlan] = useState<WorkspacePlanTier>('starter');
  const [unlimitedCreditsEnabled, setUnlimitedCreditsEnabled] = useState(false);
  const [savingOwnerEntitlements, setSavingOwnerEntitlements] = useState(false);
  const [trialDays, setTrialDays] = useState('7');
  const [trialPlan, setTrialPlan] = useState<'pro' | 'business'>('pro');
  const [trialTarget, setTrialTarget] = useState<'all' | 'users'>('all');
  const [trialIdentifiers, setTrialIdentifiers] = useState('');
  const [grantingTrial, setGrantingTrial] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      if (!token) {
        setError('Admin session token unavailable.');
        return;
      }
      if (mode === 'codes') {
        const res = await apiOwnerGetRedeemCodes(token);
        setCodes(res.codes);
        setAttempts(res.attempts);
      } else {
        const [res, ownerEntitlements] = await Promise.all([
          apiOwnerGetPlatformConfig(token),
          apiOwnerGetSelfEntitlements(token),
        ]);
        setConfig(res.config);
        setOwnerPlan(ownerEntitlements.plan);
        setUnlimitedCreditsEnabled(ownerEntitlements.unlimitedCreditsEnabled);
        setProRetentionInput(
          res.config.proRetentionDays !== null ? String(res.config.proRetentionDays) : ''
        );
        setWarningDaysInput(
          (res.config.retentionWarningDays && res.config.retentionWarningDays.length > 0
            ? res.config.retentionWarningDays
            : [7, 3, 1]
          ).join(', ')
        );
        setAutoDeleteExpired(res.config.autoDeleteExpiredCards !== false);
        setProStorageInput(String(res.config.proStorageLimit));
        setBusinessStorageInput(String(res.config.businessStorageLimit ?? 2500));
        setBusinessTeamLimitInput(String(res.config.businessTeamMemberLimit ?? 5));
        setProTeamLimitInput(String(res.config.proTeamMemberLimit ?? PRO_TEAM_MEMBER_LIMIT));
        setOfficialTeamLimitInput(
          String(res.config.officialTeamMemberLimit ?? OFFICIAL_TEAM_MEMBER_LIMIT)
        );
        setExtraSeatPriceNgnInput(
          String(res.config.businessExtraSeatPriceNgn ?? BUSINESS_EXTRA_SEAT_PRICE_NGN)
        );
        setExtraSeatPriceUsdInput(
          String(res.config.businessExtraSeatPriceUsd ?? BUSINESS_EXTRA_SEAT_PRICE_USD)
        );
        setStarterStorageInput(String(res.config.starterSavedCardLimit));
        setCardCreateCostInput(String(res.config.cardCreateCost));
        setCardRenewCostInput(String(res.config.cardRenewCost ?? 2));
        setMonthlyPromoInput(String(res.config.freeMonthlyPromoCredits ?? 10));
        setPromoCapInput(String(res.config.freePromoCreditCap ?? 30));
        setDowngradeGraceInput(String(res.config.downgradeGraceDays ?? 30));
        setFairUseHourlyInput(String(res.config.fairUseHourlyLimit ?? 120));
        setFairUseDailyInput(String(res.config.fairUseDailyLimit ?? 600));
        setProCreditsInput(
          res.config.proCreditAllocation !== null ? String(res.config.proCreditAllocation) : ''
        );
        setPurchasesEnabled(res.config.creditPurchasesEnabled);
        setApiRenderEnabled(res.config.apiRenderEnabled !== false);
        setApiRenderCostInput(String(res.config.apiRenderCost ?? 0.25));
        setApiRateLimitHourlyInput(String(res.config.apiRateLimitHourly ?? 120));
        setApiRateLimitDailyInput(String(res.config.apiRateLimitDaily ?? 1000));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load owner credit data.');
    } finally {
      setLoading(false);
    }
  }, [getToken, mode]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = await getToken();
    if (!token) return;
    setCreatingCodes(true);
    setError(null);
    setNotice(null);
    try {
      const expiresAtMs = expiresAtInput.trim()
        ? Date.parse(`${expiresAtInput.trim()}T23:59:59Z`)
        : null;
      const res = await apiOwnerCreateRedeemCodes(token, {
        code: batchMode === 'single' ? singleCode.trim() : undefined,
        count: batchMode === 'batch' ? Number(batchCount) : 1,
        prefix: batchMode === 'batch' ? batchPrefix.trim() : undefined,
        creditReward: Number(creditReward),
        maxUses: Number(maxUses),
        maxUsesPerUser: Number(maxUsesPerUser),
        expiresAtMs,
        note: codeNote.trim() || undefined,
        isPublic: publishToCredits,
      });
      setCodes((prev) => [...res.codes, ...prev]);
      setLastCreatedCodes(res.codes);
      setSingleCode('');
      setCodeNote('');
      setNotice(
        `Created ${res.codes.length} redeem code${res.codes.length === 1 ? '' : 's'}: ${res.codes
          .slice(0, 4)
          .map((c) => c.code)
          .join(', ')}${res.codes.length > 4 ? '...' : ''}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create redeem code(s).');
    } finally {
      setCreatingCodes(false);
    }
  };

  const handleToggleCode = async (item: RedeemCodeRecord) => {
    const token = await getToken();
    if (!token) return;
    setTogglingId(item.id);
    setError(null);
    try {
      const res = await apiOwnerToggleRedeemCode(token, item.id, !item.active);
      setCodes((prev) => prev.map((c) => (c.id === res.code.id ? res.code : c)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not toggle code status.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDeleteCodes = (deleteAll: boolean) => {
    const ids = deleteAll ? [] : selectedCodeIds;
    if (!deleteAll && ids.length === 0) return;
    const confirmation = deleteAll
      ? `Permanently delete all ${codes.length} redeem codes? Redemption history will be retained.`
      : `Permanently delete ${ids.length} selected redeem code${ids.length === 1 ? '' : 's'}? Redemption history will be retained.`;
    setPendingDeleteCodesMode({ deleteAll, ids, confirmation });
  };

  const executeDeleteCodes = async () => {
    if (!pendingDeleteCodesMode) return;
    const { deleteAll, ids } = pendingDeleteCodesMode;

    const token = await getToken();
    if (!token) {
      setError('Admin session token unavailable.');
      return;
    }
    setDeletingCodes(true);
    setError(null);
    setNotice(null);
    try {
      const result = await apiOwnerDeleteRedeemCodes(
        token,
        deleteAll ? { all: true } : { ids }
      );
      setCodes((current) =>
        deleteAll
          ? []
          : current.filter((code) => !ids.includes(code.id))
      );
      setSelectedCodeIds([]);
      setPendingDeleteCodesMode(null);
      setNotice(`Deleted ${result.deletedCount} redeem code${result.deletedCount === 1 ? '' : 's'}. Redemption history was retained.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete redeem codes.');
    } finally {
      setDeletingCodes(false);
    }
  };

  const handleAdjustCredits = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = await getToken();
    if (!token) return;
    setAdjusting(true);
    setError(null);
    setNotice(null);
    try {
      const parsedDelta = Number(adjDelta);
      const res = await apiOwnerAdjustCredits(token, {
        target: adjTarget,
        username: adjTarget === 'user' ? adjUsername.trim() : undefined,
        delta: parsedDelta,
        reason: adjReason.trim(),
        referenceId: adjRef.trim() || undefined,
      });
      if (adjTarget === 'all') {
        const appliedDelta = res.delta ?? parsedDelta;
        const deltaStr =
          appliedDelta > 0
            ? `+${formatCreditAmount(appliedDelta)}`
            : formatCreditAmount(appliedDelta);
        setNotice(
          `Applied ${deltaStr} credit drop to ${res.affectedUsers ?? 0} user(s)${
            res.skippedUsers ? ` (${res.skippedUsers} skipped to avoid negative balance)` : ''
          }.`
        );
      } else {
        const amt = res.transaction?.amount ?? parsedDelta;
        const amtStr = amt > 0 ? `+${formatCreditAmount(amt)}` : formatCreditAmount(amt);
        setNotice(
          `Adjusted @${adjUsername.trim().replace(/^@/, '')} (${amtStr}). New balance: ${formatCreditLabel(res.balance ?? 0)}.`
        );
      }
      setAdjUsername('');
      setAdjDelta('');
      setAdjReason('');
      setAdjRef('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not apply credit adjustment.');
    } finally {
      setAdjusting(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = await getToken();
    if (!token) return;
    setSavingConfig(true);
    setError(null);
    setNotice(null);
    try {
      const proRetentionDays = proRetentionInput.trim()
        ? Number(proRetentionInput.trim())
        : null;
      const proCreditAllocation = proCreditsInput.trim()
        ? Number(proCreditsInput.trim())
        : null;
      const parsedWarningDays = warningDaysInput
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 30);
      const res = await apiOwnerUpdatePlatformConfig(token, {
        proRetentionDays,
        retentionWarningDays: parsedWarningDays.length > 0 ? parsedWarningDays : [7, 3, 1],
        autoDeleteExpiredCards: autoDeleteExpired,
        proStorageLimit: Number(proStorageInput) || 500,
        businessStorageLimit: Number(businessStorageInput) || 2500,
        businessTeamMemberLimit: Number(businessTeamLimitInput) || 5,
        proTeamMemberLimit: Number(proTeamLimitInput) || PRO_TEAM_MEMBER_LIMIT,
        officialTeamMemberLimit: Number(officialTeamLimitInput) || OFFICIAL_TEAM_MEMBER_LIMIT,
        businessExtraSeatPriceNgn:
          Number(extraSeatPriceNgnInput) || BUSINESS_EXTRA_SEAT_PRICE_NGN,
        businessExtraSeatPriceUsd:
          Number(extraSeatPriceUsdInput) || BUSINESS_EXTRA_SEAT_PRICE_USD,
        starterSavedCardLimit: Number(starterStorageInput),
        cardCreateCost: Number(cardCreateCostInput),
        cardRenewCost: Number(cardRenewCostInput),
        freeMonthlyPromoCredits: Number(monthlyPromoInput),
        freePromoCreditCap: Number(promoCapInput),
        downgradeGraceDays: Number(downgradeGraceInput) || 30,
        fairUseHourlyLimit: Number(fairUseHourlyInput) || 120,
        fairUseDailyLimit: Number(fairUseDailyInput) || 600,
        proCreditAllocation,
        creditPurchasesEnabled: purchasesEnabled,
        apiRenderEnabled,
        apiRenderCost: Number.isFinite(Number(apiRenderCostInput))
          ? Math.max(0, Number(apiRenderCostInput))
          : 0.25,
        apiRateLimitHourly: Math.max(1, Math.round(Number(apiRateLimitHourlyInput) || 120)),
        apiRateLimitDaily: Math.max(1, Math.round(Number(apiRateLimitDailyInput) || 1000)),
      });
      setConfig(res.config);
      setWarningDaysInput(
        (res.config.retentionWarningDays || [7, 3, 1]).join(', ')
      );
      setNotice('Platform configuration saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save configuration.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleUpdateOwnerEntitlements = async (
    patch: { plan: WorkspacePlanTier } | { unlimitedCreditsEnabled: boolean }
  ) => {
    const token = await getToken();
    if (!token) {
      setError('Admin session token unavailable.');
      return;
    }
    setSavingOwnerEntitlements(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await apiOwnerUpdateSelfEntitlements(token, patch);
      setOwnerPlan(updated.plan);
      setUnlimitedCreditsEnabled(updated.unlimitedCreditsEnabled);
      await onEntitlementsUpdated?.();
      setNotice('Your owner access settings were updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update owner access settings.');
    } finally {
      setSavingOwnerEntitlements(false);
    }
  };

  const handleGrantProTrial = async (event: React.FormEvent) => {
    event.preventDefault();
    const token = await getToken();
    if (!token) {
      setError('Admin session token unavailable.');
      return;
    }
    const identifiers = trialIdentifiers
      .split(/[,\n]/)
      .map((identifier) => identifier.trim())
      .filter(Boolean);
    setGrantingTrial(true);
    setError(null);
    setNotice(null);
    try {
      const result = await apiOwnerGrantProTrial(token, {
        target: trialTarget,
        plan: trialPlan,
        days: Number(trialDays),
        identifiers: trialTarget === 'users' ? identifiers : undefined,
      });
      const planLabel = trialPlan === 'business' ? 'Business' : 'Pro';
      setNotice(
        `Granted a ${trialDays}-day ${planLabel} trial to ${result.affectedUsers} user${result.affectedUsers === 1 ? '' : 's'}.`
      );
      setTrialIdentifiers('');
      const refreshed = await apiOwnerGetPlatformConfig(token);
      setConfig(refreshed.config);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not grant plan trial.');
    } finally {
      setGrantingTrial(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm text-zinc-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading administrator controls...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-zinc-900 dark:text-amber-200"
        >
          {error}
        </p>
      )}
      {notice && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
          <div className="flex items-center gap-2 min-w-0">
            <Check className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
          {onCreateScratchFromCode && lastCreatedCodes.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const first = lastCreatedCodes[0];
                onCreateScratchFromCode({
                  code: first.code,
                  creditReward: first.creditReward,
                  note: first.note,
                });
              }}
              className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg bg-zinc-950 px-3 text-[11px] font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer whitespace-nowrap"
            >
              <Ticket className="h-3.5 w-3.5" />
              Send as Scratch Card ({lastCreatedCodes[0].code})
            </button>
          )}
        </div>
      )}

      {mode === 'codes' && (
        <>
          {/* Generate Single or Batch Redeem Codes */}
          <form
            onSubmit={(e) => void handleCreateCodes(e)}
            className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#121215] space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3 dark:border-[#27272A]">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-white">
                <Gift className="h-4 w-4 text-zinc-500" />
                <span>Generate Redeem Codes</span>
              </div>
              <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]">
                {(['single', 'batch'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setBatchMode(m)}
                    className={`rounded-md px-3 py-1 text-xs font-medium capitalize cursor-pointer ${
                      batchMode === m
                        ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                        : 'text-zinc-500'
                    }`}
                  >
                    {m === 'single' ? 'Single Code' : 'Batch (1–100)'}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {batchMode === 'single' ? (
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                    Code String
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={32}
                    value={singleCode}
                    onChange={(e) => setSingleCode(e.target.value.toUpperCase())}
                    placeholder="KONTYRA-50"
                    className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm uppercase text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      Batch Count (1–100)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      required
                      value={batchCount}
                      onChange={(e) => setBatchCount(e.target.value)}
                      className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      Prefix
                    </label>
                    <input
                      type="text"
                      maxLength={12}
                      value={batchPrefix}
                      onChange={(e) => setBatchPrefix(e.target.value.toUpperCase())}
                      placeholder="LTC"
                      className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm uppercase text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Credit Reward
                </label>
                <input
                  type="number"
                  min={0.01}
                  max={100000}
                  step="0.01"
                  required
                  value={creditReward}
                  onChange={(e) => setCreditReward(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {['0.50', '1', '5', '10', '20', '50'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCreditReward(preset)}
                      className={`rounded border px-1.5 py-0.5 font-mono text-[10px] cursor-pointer ${
                        creditReward === preset
                          ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                          : 'border-zinc-200 text-zinc-500 hover:text-zinc-900 dark:border-[#27272A] dark:hover:text-white'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Max Total Uses
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000000}
                  required
                  value={maxUses}
                  onChange={(e) => setMaxUses(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Max Uses Per User
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={maxUsesPerUser}
                  onChange={(e) => setMaxUsesPerUser(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Expiration Date (Optional, UTC)
                </label>
                <input
                  type="date"
                  value={expiresAtInput}
                  onChange={(e) => setExpiresAtInput(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Internal Note (Optional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={codeNote}
                  onChange={(e) => setCodeNote(e.target.value)}
                  placeholder="Campaign or batch label"
                  className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
              </div>
              <label className="sm:col-span-2 lg:col-span-3 flex items-start gap-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs dark:border-[#27272A] dark:bg-[#09090B]">
                <input
                  type="checkbox"
                  checked={publishToCredits}
                  onChange={(e) => setPublishToCredits(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-zinc-300 accent-zinc-950 focus:ring-2 focus:ring-zinc-500 dark:border-zinc-600 dark:accent-white"
                />
                <span>
                  <span className="block font-medium text-zinc-900 dark:text-zinc-100">
                    Publish to the Credits page
                  </span>
                  <span className="mt-0.5 block text-zinc-500">
                    Signed-in users can find and redeem this code.
                  </span>
                </span>
              </label>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={creatingCodes}
                className="min-h-[40px] rounded-lg bg-[#09090B] px-5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer disabled:opacity-50"
              >
                {creatingCodes
                  ? 'Creating...'
                  : batchMode === 'single'
                    ? 'Create Code'
                    : 'Generate Code Batch'}
              </button>
            </div>
          </form>

          {/* Existing Codes Table */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#121215] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                  Redeem Codes ({codes.length})
                </h2>
                <p className="mt-1 text-[11px] text-zinc-500">
                  Deleting a code does not remove its redemption history.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {codes.length > 0 && (
                  <>
                    <button
                      type="button"
                      disabled={deletingCodes}
                      onClick={() => void handleDeleteCodes(false)}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-red-300 px-2.5 text-[11px] font-medium text-red-700 disabled:opacity-50 dark:border-red-900 dark:text-red-300"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete selected ({selectedCodeIds.length})
                    </button>
                    <button
                      type="button"
                      disabled={deletingCodes}
                      onClick={() => void handleDeleteCodes(true)}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-red-300 px-2.5 text-[11px] font-medium text-red-700 disabled:opacity-50 dark:border-red-900 dark:text-red-300"
                    >
                      Delete all
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => void loadData()}
                  className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Refresh
                </button>
              </div>
            </div>

            {codes.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-500">
                No redeem codes created yet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-[#27272A]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] text-zinc-500 dark:border-[#27272A] dark:bg-[#09090B]">
                    <tr>
                      <th className="px-3 py-2.5 font-medium">
                        <input
                          type="checkbox"
                          aria-label="Select all redeem codes"
                          checked={codes.length > 0 && selectedCodeIds.length === codes.length}
                          className="h-4 w-4 rounded border-zinc-300 accent-zinc-950 focus:ring-2 focus:ring-zinc-500 dark:border-zinc-600 dark:accent-white"
                          onChange={(event) =>
                            setSelectedCodeIds(
                              event.target.checked ? codes.map((code) => code.id) : []
                            )
                          }
                        />
                      </th>
                      <th className="px-3 py-2.5 font-medium">Code</th>
                      <th className="px-3 py-2.5 font-medium text-right">Reward</th>
                      <th className="px-3 py-2.5 font-medium text-right">Usage</th>
                      <th className="px-3 py-2.5 font-medium">Per User</th>
                      <th className="px-3 py-2.5 font-medium">Expires</th>
                      <th className="px-3 py-2.5 font-medium">Visibility</th>
                      <th className="px-3 py-2.5 font-medium">Status</th>
                      <th className="px-3 py-2.5 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-[#27272A]">
                    {codes.map((c) => (
                      <tr key={c.id}>
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            aria-label={`Select code ${c.code}`}
                            checked={selectedCodeIds.includes(c.id)}
                            className="h-4 w-4 rounded border-zinc-300 accent-zinc-950 focus:ring-2 focus:ring-zinc-500 dark:border-zinc-600 dark:accent-white"
                            onChange={(event) =>
                              setSelectedCodeIds((current) =>
                                event.target.checked
                                  ? [...current, c.id]
                                  : current.filter((id) => id !== c.id)
                              )
                            }
                          />
                        </td>
                        <td className="px-3 py-2.5 font-mono font-semibold text-zinc-950 dark:text-white">
                          <div>{c.code}</div>
                          {c.note && (
                            <div className="font-sans text-[11px] font-normal text-zinc-500">
                              {c.note}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          +{formatCreditAmount(c.creditReward)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {c.usedCount} / {c.maxUses}
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums">
                          {c.maxUsesPerUser}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-zinc-500">
                          {c.expiresAtMs ? new Date(c.expiresAtMs).toLocaleDateString() : 'Never'}
                        </td>
                        <td className="px-3 py-2.5 text-[11px]">
                          {c.isPublic ? 'Public' : 'Private'}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px]">
                          {c.active ? 'Active' : 'Inactive'}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {onCreateScratchFromCode && c.active && (
                              <button
                                type="button"
                                onClick={() =>
                                  onCreateScratchFromCode({
                                    code: c.code,
                                    creditReward: c.creditReward,
                                    note: c.note,
                                  })
                                }
                                title="Turn this redeem code into an interactive Scratch Card"
                                className="inline-flex min-h-[30px] items-center gap-1 rounded border border-zinc-300 bg-zinc-950 px-2 text-[11px] font-medium text-white hover:bg-zinc-800 dark:border-white/20 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
                              >
                                <Ticket className="h-3 w-3" />
                                Scratch Card
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard.writeText(c.code);
                                setCopiedId(c.id);
                                setTimeout(() => setCopiedId(null), 1500);
                              }}
                              className="inline-flex min-h-[30px] items-center gap-1 rounded border border-zinc-200 px-2 text-[11px] text-zinc-600 hover:bg-zinc-100 dark:border-[#27272A] dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                            >
                              {copiedId === c.id ? (
                                <Check className="h-3 w-3" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              Copy
                            </button>
                            <button
                              type="button"
                              disabled={togglingId === c.id}
                              onClick={() => void handleToggleCode(c)}
                              className="inline-flex min-h-[30px] items-center gap-1 rounded border border-zinc-200 px-2 text-[11px] font-medium text-zinc-800 hover:bg-zinc-100 dark:border-[#27272A] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                            >
                              <Power className="h-3 w-3" />
                              {c.active ? 'Deactivate' : 'Activate'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Authorized Credit Adjustment / All-Users Drop Form */}
          <form
            onSubmit={(e) => void handleAdjustCredits(e)}
            className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#121215] space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-white">
                <ShieldCheck className="h-4 w-4 text-zinc-500" />
                <span>Authorized Credit Adjustment / Drop</span>
              </div>
              {isPrimaryOwner && (
                <div
                  role="group"
                  aria-label="Credit drop target"
                  className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]"
                >
                  <button
                    type="button"
                    onClick={() => setAdjTarget('user')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                      adjTarget === 'user'
                        ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                        : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    Single User
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjTarget('all')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                      adjTarget === 'all'
                        ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                        : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    All Users
                  </button>
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              {adjTarget === 'user' ? (
                <input
                  type="text"
                  required
                  value={adjUsername}
                  onChange={(e) => setAdjUsername(e.target.value)}
                  placeholder="@username"
                  className="min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
              ) : (
                <div className="flex min-h-[40px] items-center rounded-lg border border-dashed border-zinc-300 bg-zinc-50 px-3 text-xs font-medium text-zinc-600 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300">
                  Every user account
                </div>
              )}
              <div>
                <input
                  type="number"
                  required
                  step="0.01"
                  value={adjDelta}
                  onChange={(e) => setAdjDelta(e.target.value)}
                  placeholder="Delta (e.g. 0.50 or -4)"
                  className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
              </div>
              <input
                type="text"
                required
                minLength={4}
                maxLength={180}
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                placeholder="Audit reason (required)"
                className="min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
              <input
                type="text"
                maxLength={80}
                value={adjRef}
                onChange={(e) => setAdjRef(e.target.value)}
                placeholder="Ref ID (optional, e.g. trf_...)"
                className="min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
                <span>Quick drop:</span>
                {['0.50', '1', '5', '10'].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setAdjDelta(val)}
                    className="rounded border border-zinc-200 px-2 py-0.5 font-mono text-[10px] text-zinc-600 hover:border-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-300 dark:hover:text-white cursor-pointer"
                  >
                    +{val}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                disabled={adjusting}
                className="min-h-[40px] rounded-lg bg-[#09090B] px-5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer disabled:opacity-50"
              >
                {adjusting
                  ? 'Applying...'
                  : adjTarget === 'all'
                    ? 'Drop Credits to All Users'
                    : 'Apply Credit Adjustment'}
              </button>
            </div>
          </form>

          {/* Global Redemption Audit Log */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#121215] space-y-3">
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
              Global Redemption Attempts ({attempts.length})
            </h2>
            {attempts.length === 0 ? (
              <p className="py-5 text-center text-xs text-zinc-500">
                No redemption attempts logged yet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-[#27272A]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] text-zinc-500 dark:border-[#27272A] dark:bg-[#09090B]">
                    <tr>
                      <th className="px-3 py-2 font-medium">User</th>
                      <th className="px-3 py-2 font-medium">Code</th>
                      <th className="px-3 py-2 font-medium">Result</th>
                      <th className="px-3 py-2 font-medium text-right">Credits</th>
                      <th className="px-3 py-2 font-medium">Reason</th>
                      <th className="px-3 py-2 font-medium text-right">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-[#27272A]">
                    {attempts.slice(0, 60).map((a) => (
                      <tr key={a.id}>
                        <td className="px-3 py-2 font-mono">@{a.username}</td>
                        <td className="px-3 py-2 font-mono font-semibold">{a.codeEntered}</td>
                        <td className="px-3 py-2 font-mono text-[11px]">
                          {a.success ? 'Success' : 'Failed'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {a.success ? `+${a.creditsAwarded}` : '0'}
                        </td>
                        <td className="px-3 py-2 text-[11px] text-zinc-500">{a.reason}</td>
                        <td className="px-3 py-2 text-right font-mono text-[11px] text-zinc-500 whitespace-nowrap">
                          {new Date(a.createdAtMs).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {mode === 'config' && config && (
        <>
        <form
          onSubmit={(event) => void handleGrantProTrial(event)}
          className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#121215] space-y-4"
        >
          <div className="border-b border-zinc-200 pb-3 dark:border-[#27272A]">
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
              Grant a Pro or Business Trial
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              All-users trials include existing accounts and new sign-ups until the campaign ends. Targeted trials return users or admins to their base plan when they expire.
            </p>
            {config.globalProTrialExpiresAtMs &&
              config.globalProTrialExpiresAtMs > Date.now() && (
                <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  Current all-user Pro trial ends{' '}
                  {new Date(config.globalProTrialExpiresAtMs).toLocaleString()}.
                </p>
              )}
            {config.globalBusinessTrialExpiresAtMs &&
              config.globalBusinessTrialExpiresAtMs > Date.now() && (
                <p className="mt-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  Current all-user Business trial ends{' '}
                  {new Date(config.globalBusinessTrialExpiresAtMs).toLocaleString()}.
                </p>
              )}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Plan tier
              </label>
              <AppSelect
                aria-label="Trial plan tier"
                menuTitle="Plan tier"
                value={trialPlan}
                onChange={(event) =>
                  setTrialPlan(event.target.value as 'pro' | 'business')
                }
                className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              >
                <option value="pro">Pro (500 cards)</option>
                <option value="business">Business (2,500 cards &amp; teams)</option>
              </AppSelect>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Trial length (days)
              </label>
              <input
                type="number"
                min={1}
                max={3650}
                required
                value={trialDays}
                onChange={(event) => setTrialDays(event.target.value)}
                className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Audience
              </label>
              <AppSelect
                aria-label="Trial audience"
                menuTitle="Audience"
                value={trialTarget}
                onChange={(event) =>
                  setTrialTarget(event.target.value as 'all' | 'users')
                }
                className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              >
                <option value="all">All users (including future sign-ups)</option>
                <option value="users">Selected users or admins</option>
              </AppSelect>
            </div>
            {trialTarget === 'users' && (
              <div className="sm:col-span-3">
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Usernames or emails (comma or newline separated)
                </label>
                <textarea
                  required
                  rows={2}
                  value={trialIdentifiers}
                  onChange={(event) => setTrialIdentifiers(event.target.value)}
                  placeholder="@username, person@example.com"
                  className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
              </div>
            )}
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={grantingTrial}
              className="min-h-10 rounded-lg bg-zinc-950 px-5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] disabled:opacity-50"
            >
              {grantingTrial
                ? 'Granting...'
                : `Grant ${trialPlan === 'business' ? 'Business' : 'Pro'} Trial`}
            </button>
          </div>
        </form>
        <section className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#121215] space-y-4">
          <div className="border-b border-zinc-200 pb-3 dark:border-[#27272A]">
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
              Owner Account Access
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              These self-service overrides apply only to your owner account. Unlimited mode waives card creation and retention credit costs; transfers still use your actual balance.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-[#27272A] dark:bg-[#09090B]">
              <div>
                <div className="text-sm font-semibold text-zinc-950 dark:text-white">
                  Owner plan
                </div>
                <p className="mt-1 text-xs text-zinc-500">
                  {ownerPlan === 'business'
                    ? 'Business features (2,500 cards & teams) active.'
                    : ownerPlan === 'pro'
                      ? 'Pro features (500 cards) active.'
                      : 'Free Starter plan is active.'}
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-1 dark:border-[#27272A] dark:bg-[#121215]">
                {(['starter', 'pro', 'business'] as const).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    disabled={savingOwnerEntitlements}
                    onClick={() => void handleUpdateOwnerEntitlements({ plan: tier })}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold capitalize transition-colors disabled:opacity-50 cursor-pointer ${
                      ownerPlan === tier
                        ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                        : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
                    }`}
                  >
                    {tier === 'starter' ? 'Free' : tier}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-[#27272A] dark:bg-[#09090B]">
              <div>
                <div className="text-sm font-semibold text-zinc-950 dark:text-white">
                  Unlimited credit costs
                </div>
                <p className="mt-1 text-xs text-zinc-500">
                  {unlimitedCreditsEnabled
                    ? 'Creation and retention credit costs are waived.'
                    : 'Normal credit charges are active.'}
                </p>
              </div>
              <button
                type="button"
                disabled={savingOwnerEntitlements}
                onClick={() =>
                  void handleUpdateOwnerEntitlements({
                    unlimitedCreditsEnabled: !unlimitedCreditsEnabled,
                  })
                }
                aria-pressed={unlimitedCreditsEnabled}
                className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold disabled:opacity-50 ${
                  unlimitedCreditsEnabled
                    ? 'bg-emerald-700 text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500'
                    : 'border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-100 dark:border-[#3F3F46] dark:bg-[#18181B] dark:text-white dark:hover:bg-zinc-800'
                }`}
              >
                <Power className="h-3.5 w-3.5" />
                {unlimitedCreditsEnabled ? 'Turn off' : 'Turn on'}
              </button>
            </div>
          </div>
        </section>
        <form
          onSubmit={(e) => void handleSaveConfig(e)}
          className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#121215] space-y-5"
        >
          <div className="flex items-center gap-2 border-b border-zinc-200 pb-3 text-sm font-semibold text-zinc-950 dark:border-[#27272A] dark:text-white">
            <Settings className="h-4 w-4 text-zinc-500" />
            <span>Platform Credit &amp; Plan Parameters</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-[#27272A] dark:bg-[#09090B]">
              <div className="text-[11px] text-zinc-500">Free Initial Credits</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums">
                {config.freeInitialCredits}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-[#27272A] dark:bg-[#09090B]">
              <div className="text-[11px] text-zinc-500">New Card Cost</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums">
                {config.cardCreateCost}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-[#27272A] dark:bg-[#09090B]">
              <div className="text-[11px] text-zinc-500">Renew 30d Cost</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums">
                {config.cardRenewCost}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-[#27272A] dark:bg-[#09090B]">
              <div className="text-[11px] text-zinc-500">Free Retention</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums">
                {config.freeRetentionDays}d
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Starter Card Limit
              </label>
              <input
                type="number"
                min={1}
                max={10000}
                required
                value={starterStorageInput}
                onChange={(e) => setStarterStorageInput(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Credits per New Card
              </label>
              <input
                type="number"
                min={0}
                max={100000}
                required
                value={cardCreateCostInput}
                onChange={(e) => setCardCreateCostInput(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Pro Retention Days (&ge;30, blank = unlimited)
              </label>
              <input
                type="number"
                min={30}
                max={3650}
                value={proRetentionInput}
                onChange={(e) => setProRetentionInput(e.target.value)}
                placeholder="Blank = never expires"
                className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Pro Credit Allocation (blank = unset)
              </label>
              <input
                type="number"
                min={0}
                value={proCreditsInput}
                onChange={(e) => setProCreditsInput(e.target.value)}
                placeholder="Unset unless configured"
                className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Pro Card Storage Limit
              </label>
              <input
                type="number"
                min={25}
                max={10000}
                required
                value={proStorageInput}
                onChange={(e) => setProStorageInput(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Business Card Storage Limit
              </label>
              <input
                type="number"
                min={100}
                max={50000}
                required
                value={businessStorageInput}
                onChange={(e) => setBusinessStorageInput(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Business Base Seat Limit
              </label>
              <input
                type="number"
                min={2}
                max={100}
                required
                value={businessTeamLimitInput}
                onChange={(e) => setBusinessTeamLimitInput(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Pro Team Seat Limit
              </label>
              <input
                type="number"
                min={1}
                max={25}
                required
                value={proTeamLimitInput}
                onChange={(e) => setProTeamLimitInput(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Official Team Default Seats
              </label>
              <input
                type="number"
                min={1}
                max={500}
                required
                value={officialTeamLimitInput}
                onChange={(e) => setOfficialTeamLimitInput(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Extra Seat Price (NGN)
              </label>
              <input
                type="number"
                min={100}
                max={1000000}
                required
                value={extraSeatPriceNgnInput}
                onChange={(e) => setExtraSeatPriceNgnInput(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Extra Seat Price (USD)
              </label>
              <input
                type="number"
                min={0.5}
                max={1000}
                step="0.01"
                required
                value={extraSeatPriceUsdInput}
                onChange={(e) => setExtraSeatPriceUsdInput(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Free Monthly Promo Refill
              </label>
              <input
                type="number"
                min={0}
                max={1000}
                required
                value={monthlyPromoInput}
                onChange={(e) => setMonthlyPromoInput(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Free Promo Credit Cap
              </label>
              <input
                type="number"
                min={0}
                max={1000}
                required
                value={promoCapInput}
                onChange={(e) => setPromoCapInput(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Renew 30d Cost (Free)
              </label>
              <input
                type="number"
                min={0}
                max={1000}
                required
                value={cardRenewCostInput}
                onChange={(e) => setCardRenewCostInput(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Downgrade Grace Days
              </label>
              <input
                type="number"
                min={1}
                max={180}
                required
                value={downgradeGraceInput}
                onChange={(e) => setDowngradeGraceInput(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Fair-Use Hourly / Daily Save Cap
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={10}
                  max={5000}
                  required
                  aria-label="Fair-use hourly save cap"
                  value={fairUseHourlyInput}
                  onChange={(e) => setFairUseHourlyInput(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
                <input
                  type="number"
                  min={20}
                  max={20000}
                  required
                  aria-label="Fair-use daily save cap"
                  value={fairUseDailyInput}
                  onChange={(e) => setFairUseDailyInput(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Expiration Warning Intervals (days before expiry)
              </label>
              <input
                type="text"
                value={warningDaysInput}
                onChange={(e) => setWarningDaysInput(e.target.value)}
                placeholder="7, 3, 1"
                className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
            </div>

            <label className="flex items-center gap-2.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer pt-4">
              <input
                type="checkbox"
                checked={autoDeleteExpired}
                onChange={(e) => setAutoDeleteExpired(e.target.checked)}
                className="h-4 w-4 rounded border-zinc-300 accent-zinc-950 focus:ring-2 focus:ring-zinc-500 dark:border-zinc-600 dark:accent-white"
              />
              <span>Automatically delete cards that expire without renewal</span>
            </label>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={purchasesEnabled}
              onChange={(e) => setPurchasesEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-zinc-300 accent-zinc-950 focus:ring-2 focus:ring-zinc-500 dark:border-zinc-600 dark:accent-white"
            />
            <span>
              Mark direct credit purchase readiness enabled (checkout provider currently{' '}
              <span className="font-mono">{config.creditPurchaseProvider}</span>)
            </span>
          </label>

          <div className="border-t border-zinc-200 pt-5 dark:border-[#27272A] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                  Headless Render API (v1)
                </h3>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Controls credit metering and per-key rate limits for <span className="font-mono">/api/v1/render</span>. Cache hits remain free.
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={apiRenderEnabled}
                  onChange={(e) => setApiRenderEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-zinc-300 accent-zinc-950 focus:ring-2 focus:ring-zinc-500 dark:border-zinc-600 dark:accent-white"
                />
                <span>API Enabled</span>
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Credits per Render
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.05"
                  required
                  value={apiRenderCostInput}
                  onChange={(e) => setApiRenderCostInput(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Hourly Limit (per key)
                </label>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  required
                  value={apiRateLimitHourlyInput}
                  onChange={(e) => setApiRateLimitHourlyInput(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Daily Limit (per key)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100000}
                  required
                  value={apiRateLimitDailyInput}
                  onChange={(e) => setApiRateLimitDailyInput(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingConfig}
              className="min-h-[40px] rounded-lg bg-[#09090B] px-5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer disabled:opacity-50"
            >
              {savingConfig ? 'Saving...' : 'Save Platform Config'}
            </button>
          </div>
        </form>
        </>
      )}
      <ConfirmDialog
        open={Boolean(pendingDeleteCodesMode)}
        title="Delete redeem codes"
        description={pendingDeleteCodesMode?.confirmation || ''}
        confirmLabel="Delete codes"
        tone="danger"
        busy={deletingCodes}
        onConfirm={() => void executeDeleteCodes()}
        onCancel={() => setPendingDeleteCodesMode(null)}
      />
    </div>
  );
};
