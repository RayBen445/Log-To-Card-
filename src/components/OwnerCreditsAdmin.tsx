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
} from 'lucide-react';
import {
  apiOwnerAdjustCredits,
  apiOwnerCreateRedeemCodes,
  apiOwnerGetPlatformConfig,
  apiOwnerGetRedeemCodes,
  apiOwnerToggleRedeemCode,
  apiOwnerUpdatePlatformConfig,
} from '../services/creditsApi';
import {
  PlatformConfig,
  RedeemCodeRecord,
  RedemptionAttempt,
} from '../types/credits';

interface OwnerCreditsAdminProps {
  getToken: () => Promise<string | null>;
  mode: 'codes' | 'config';
}

export const OwnerCreditsAdmin: React.FC<OwnerCreditsAdminProps> = ({
  getToken,
  mode,
}) => {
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
  const [creatingCodes, setCreatingCodes] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Admin credit adjustment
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
  const [proCreditsInput, setProCreditsInput] = useState('');
  const [purchasesEnabled, setPurchasesEnabled] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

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
        const res = await apiOwnerGetPlatformConfig(token);
        setConfig(res.config);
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
        setProCreditsInput(
          res.config.proCreditAllocation !== null ? String(res.config.proCreditAllocation) : ''
        );
        setPurchasesEnabled(res.config.creditPurchasesEnabled);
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
      });
      setCodes((prev) => [...res.codes, ...prev]);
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

  const handleAdjustCredits = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = await getToken();
    if (!token) return;
    setAdjusting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiOwnerAdjustCredits(token, {
        username: adjUsername.trim(),
        delta: Number(adjDelta),
        reason: adjReason.trim(),
        referenceId: adjRef.trim() || undefined,
      });
      setNotice(
        `Adjusted @${adjUsername.trim().replace(/^@/, '')} (${res.transaction.amount > 0 ? `+${res.transaction.amount}` : res.transaction.amount}). New balance: ${res.balance} credits.`
      );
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
        proCreditAllocation,
        creditPurchasesEnabled: purchasesEnabled,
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
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
          <Check className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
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
                  min={1}
                  max={100000}
                  required
                  value={creditReward}
                  onChange={(e) => setCreditReward(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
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
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                Redeem Codes ({codes.length})
              </h2>
              <button
                type="button"
                onClick={() => void loadData()}
                className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Refresh
              </button>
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
                      <th className="px-3 py-2.5 font-medium">Code</th>
                      <th className="px-3 py-2.5 font-medium text-right">Reward</th>
                      <th className="px-3 py-2.5 font-medium text-right">Usage</th>
                      <th className="px-3 py-2.5 font-medium">Per User</th>
                      <th className="px-3 py-2.5 font-medium">Expires</th>
                      <th className="px-3 py-2.5 font-medium">Status</th>
                      <th className="px-3 py-2.5 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-[#27272A]">
                    {codes.map((c) => (
                      <tr key={c.id}>
                        <td className="px-3 py-2.5 font-mono font-semibold text-zinc-950 dark:text-white">
                          <div>{c.code}</div>
                          {c.note && (
                            <div className="font-sans text-[11px] font-normal text-zinc-500">
                              {c.note}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          +{c.creditReward}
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
                        <td className="px-3 py-2.5 font-mono text-[11px]">
                          {c.active ? 'Active' : 'Inactive'}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard.writeText(c.code);
                                setCopiedId(c.id);
                                setTimeout(() => setCopiedId(null), 1500);
                              }}
                              className="inline-flex min-h-[30px] items-center gap-1 rounded border border-zinc-200 px-2 text-[11px] text-zinc-600 hover:bg-zinc-100 dark:border-[#27272A] dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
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
                              className="inline-flex min-h-[30px] items-center gap-1 rounded border border-zinc-200 px-2 text-[11px] font-medium text-zinc-800 hover:bg-zinc-100 dark:border-[#27272A] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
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

          {/* Authorized Credit Adjustment Form */}
          <form
            onSubmit={(e) => void handleAdjustCredits(e)}
            className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#121215] space-y-4"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-white">
              <ShieldCheck className="h-4 w-4 text-zinc-500" />
              <span>Authorized Credit Adjustment / Transfer Reversal</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                type="text"
                required
                value={adjUsername}
                onChange={(e) => setAdjUsername(e.target.value)}
                placeholder="@username"
                className="min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
              <input
                type="number"
                required
                step={1}
                value={adjDelta}
                onChange={(e) => setAdjDelta(e.target.value)}
                placeholder="Delta (e.g. +10 or -4)"
                className="min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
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
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={adjusting}
                className="min-h-[40px] rounded-lg bg-[#09090B] px-5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer disabled:opacity-50"
              >
                {adjusting ? 'Applying...' : 'Apply Credit Adjustment'}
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
                className="h-4 w-4 rounded border-zinc-300"
              />
              <span>Automatically delete cards that expire without renewal</span>
            </label>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={purchasesEnabled}
              onChange={(e) => setPurchasesEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-zinc-300"
            />
            <span>
              Mark direct credit purchase readiness enabled (checkout provider currently{' '}
              <span className="font-mono">{config.creditPurchaseProvider}</span>)
            </span>
          </label>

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
      )}
    </div>
  );
};
