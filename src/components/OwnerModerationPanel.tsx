import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Flag,
  Loader2,
  RefreshCw,
  Scale,
  Search,
  Shield,
  ShieldAlert,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import {
  AdminManagedUser,
  AppealRecord,
  apiOwnerGetAppeals,
  apiOwnerGetReports,
  apiOwnerGetUsers,
  apiOwnerModerateUser,
  apiOwnerReviewAppeal,
  apiOwnerSetUserRole,
  apiOwnerUpdateReportStatus,
  SafetyReportRecord,
} from '../services/cardRepository';

interface OwnerModerationPanelProps {
  getToken: () => Promise<string | null>;
  currentUserId?: string | null;
  onOpenCreatorProfile: (username: string) => void;
}

type ModerationSection = 'reports' | 'appeals' | 'users';

export const OwnerModerationPanel: React.FC<OwnerModerationPanelProps> = ({
  getToken,
  currentUserId,
  onOpenCreatorProfile,
}) => {
  const [section, setSection] = useState<ModerationSection>('reports');
  const [reports, setReports] = useState<SafetyReportRecord[]>([]);
  const [appeals, setAppeals] = useState<AppealRecord[]>([]);
  const [users, setUsers] = useState<AdminManagedUser[]>([]);
  const [threshold, setThreshold] = useState(15);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [reportFilter, setReportFilter] = useState<'all' | 'open' | 'reviewed' | 'resolved' | 'dismissed'>('open');
  const [userSearch, setUserSearch] = useState('');
  const [newAdminIdentifier, setNewAdminIdentifier] = useState('');
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});

  // Moderation action drawer/modal state
  const [pendingAction, setPendingAction] = useState<{
    userId: string;
    username: string;
    action: 'suspend' | 'ban';
    reason: string;
    durationDays: string;
  } | null>(null);

  const loadAll = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const token = await getToken();
        if (!token) {
          setError('Admin session token unavailable.');
          return;
        }
        const [reportsRes, appealsRes, usersRes] = await Promise.all([
          apiOwnerGetReports(token),
          apiOwnerGetAppeals(token),
          apiOwnerGetUsers(token),
        ]);
        setReports(reportsRes.reports);
        setThreshold(reportsRes.autoSuspendThreshold || 15);
        setAppeals(appealsRes);
        setUsers(usersRes.users);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load moderation data.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [getToken]
  );

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  const stats = useMemo(() => {
    return {
      openReports: reports.filter((r) => r.status === 'open').length,
      pendingAppeals: appeals.filter((a) => a.status === 'pending').length,
      suspendedUsers: users.filter((u) => u.accountStatus === 'suspended').length,
      bannedUsers: users.filter((u) => u.accountStatus === 'banned').length,
    };
  }, [reports, appeals, users]);

  const filteredReports = useMemo(() => {
    if (reportFilter === 'all') return reports;
    return reports.filter((r) => r.status === reportFilter);
  }, [reports, reportFilter]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.username.toLowerCase().includes(q) ||
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const handleUpdateReportStatus = async (
    reportId: string,
    status: SafetyReportRecord['status']
  ) => {
    const token = await getToken();
    if (!token) return;
    setBusyKey(`rpt:${reportId}`);
    setError(null);
    setNotice(null);
    try {
      await apiOwnerUpdateReportStatus(token, reportId, status);
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update report status.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmModeration = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!pendingAction) return;
    const token = await getToken();
    if (!token) return;
    setBusyKey(`usr:${pendingAction.userId}`);
    setError(null);
    setNotice(null);
    try {
      const days =
        pendingAction.action === 'suspend' && pendingAction.durationDays
          ? Number(pendingAction.durationDays)
          : null;
      await apiOwnerModerateUser(token, pendingAction.userId, {
        action: pendingAction.action,
        reason: pendingAction.reason.trim() || undefined,
        durationDays: days && Number.isFinite(days) && days > 0 ? days : null,
      });
      setNotice(
        pendingAction.action === 'ban'
          ? `@${pendingAction.username} has been banned.`
          : `@${pendingAction.username} has been suspended.`
      );
      setPendingAction(null);
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update account status.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleReinstate = async (userId: string, username: string) => {
    const token = await getToken();
    if (!token) return;
    setBusyKey(`usr:${userId}`);
    setError(null);
    setNotice(null);
    try {
      await apiOwnerModerateUser(token, userId, {
        action: 'reinstate',
        resetReports: true,
      });
      setNotice(`@${username} has been reinstated and open reports were resolved.`);
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reinstate user.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleAppealDecision = async (
    appeal: AppealRecord,
    decision: 'approved' | 'rejected'
  ) => {
    const token = await getToken();
    if (!token) return;
    setBusyKey(`apl:${appeal.id}`);
    setError(null);
    setNotice(null);
    try {
      await apiOwnerReviewAppeal(
        token,
        appeal.id,
        decision,
        (adminNotes[appeal.id] || '').trim() || undefined
      );
      setNotice(
        decision === 'approved'
          ? `Approved @${appeal.username}'s appeal and reinstated their account.`
          : `Declined @${appeal.username}'s appeal.`
      );
      setAdminNotes((prev) => ({ ...prev, [appeal.id]: '' }));
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not review appeal.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSetAdminRole = async (
    identifier: string,
    grantAdmin: boolean,
    displayLabel?: string
  ) => {
    const clean = identifier.trim();
    if (!clean) return;
    const token = await getToken();
    if (!token) return;
    setBusyKey(`role:${clean}`);
    setError(null);
    setNotice(null);
    try {
      const res = await apiOwnerSetUserRole(token, clean, grantAdmin);
      setNotice(
        grantAdmin
          ? `Granted admin access to @${res.user.username}.`
          : `Removed admin access from @${displayLabel || res.user.username}.`
      );
      if (grantAdmin) setNewAdminIdentifier('');
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update admin access.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#121215] sm:p-5">
        <div>
          <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
            Moderation &amp; Safety Reports
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            Accounts are automatically suspended after reaching{' '}
            <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-200">
              {threshold}
            </span>{' '}
            unique signed-in reports and can submit an appeal for review.
          </p>
        </div>
        <button
          type="button"
          disabled={refreshing}
          onClick={() => void loadAll(true)}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Summary metrics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#121215]">
          <div className="text-[11px] font-medium text-zinc-500">Open Reports</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-zinc-950 dark:text-white">
            {stats.openReports}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#121215]">
          <div className="text-[11px] font-medium text-zinc-500">Pending Appeals</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {stats.pendingAppeals}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#121215]">
          <div className="text-[11px] font-medium text-zinc-500">Suspended</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-zinc-950 dark:text-white">
            {stats.suspendedUsers}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#121215]">
          <div className="text-[11px] font-medium text-zinc-500">Banned</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-red-600 dark:text-red-400">
            {stats.bannedUsers}
          </div>
        </div>
      </div>

      {/* Section tabs */}
      <div className="flex flex-wrap gap-1 rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-[#27272A] dark:bg-[#09090B]">
        {(
          [
            { id: 'reports', label: 'Reports', count: stats.openReports, Icon: Flag },
            { id: 'appeals', label: 'Appeals', count: stats.pendingAppeals, Icon: Scale },
            { id: 'users', label: 'Users', count: users.length, Icon: Users },
          ] as const
        ).map(({ id, label, count, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={`inline-flex min-h-9 flex-1 items-center justify-center gap-2 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer ${
              section === id
                ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
            {count > 0 && (
              <span className="rounded-full bg-zinc-950/10 px-1.5 py-0.5 font-mono text-[10px] dark:bg-white/15">
                {count}
              </span>
            )}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </p>
      )}

      {/* Inline suspend/ban confirmation form */}
      {pendingAction && (
        <form
          onSubmit={(event) => void handleConfirmModeration(event)}
          className="rounded-2xl border border-amber-500/40 bg-amber-500/5 p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-white">
            {pendingAction.action === 'ban' ? (
              <Ban className="h-4 w-4 text-red-600 dark:text-red-400" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            )}
            <span>
              {pendingAction.action === 'ban' ? 'Ban' : 'Suspend'} @{pendingAction.username}
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              maxLength={400}
              value={pendingAction.reason}
              onChange={(event) =>
                setPendingAction((cur) =>
                  cur ? { ...cur, reason: event.target.value } : cur
                )
              }
              placeholder="Reason shown to user (optional)"
              className="sm:col-span-2 min-h-10 rounded-lg border border-zinc-200 bg-white px-3 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
            />
            {pendingAction.action === 'suspend' && (
              <select
                value={pendingAction.durationDays}
                onChange={(event) =>
                  setPendingAction((cur) =>
                    cur ? { ...cur, durationDays: event.target.value } : cur
                  )
                }
                aria-label="Suspension duration"
                className="min-h-10 rounded-lg border border-zinc-200 bg-white px-3 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              >
                <option value="">Until reviewed / appealed</option>
                <option value="1">1 day</option>
                <option value="3">3 days</option>
                <option value="7">7 days</option>
                <option value="30">30 days</option>
              </select>
            )}
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setPendingAction(null)}
              className="min-h-9 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busyKey === `usr:${pendingAction.userId}`}
              className={`min-h-9 rounded-lg px-4 text-xs font-semibold text-white cursor-pointer disabled:opacity-50 ${
                pendingAction.action === 'ban'
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-amber-600 hover:bg-amber-700'
              }`}
            >
              {pendingAction.action === 'ban' ? 'Confirm Ban' : 'Confirm Suspend'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-zinc-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading moderation queue...
        </div>
      ) : section === 'reports' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {(['open', 'reviewed', 'resolved', 'dismissed', 'all'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setReportFilter(status)}
                className={`min-h-8 rounded-lg border px-2.5 text-xs font-medium capitalize cursor-pointer ${
                  reportFilter === status
                    ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                    : 'border-zinc-200 bg-white text-zinc-600 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-400'
                }`}
              >
                {status}
              </button>
            ))}
          </div>

          {filteredReports.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-200 p-10 text-center text-sm text-zinc-500 dark:border-[#27272A]">
              No {reportFilter === 'all' ? '' : `${reportFilter} `}reports found.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredReports.map((report) => {
                const isBusy =
                  busyKey === `rpt:${report.id}` ||
                  (report.targetUserId ? busyKey === `usr:${report.targetUserId}` : false);
                return (
                  <article
                    key={report.id}
                    className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#121215] space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-red-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-red-700 dark:text-red-300">
                            {report.reason}
                          </span>
                          <span className="text-xs font-semibold text-zinc-950 dark:text-white">
                            {report.targetUsername ? (
                              <button
                                type="button"
                                onClick={() => onOpenCreatorProfile(report.targetUsername!)}
                                className="hover:underline cursor-pointer"
                              >
                                {report.targetLabel}
                              </button>
                            ) : (
                              report.targetLabel
                            )}
                          </span>
                          {report.targetAccountStatus && report.targetAccountStatus !== 'active' && (
                            <span
                              className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                                report.targetAccountStatus === 'banned'
                                  ? 'bg-red-600/15 text-red-700 dark:text-red-300'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {report.targetAccountStatus}
                            </span>
                          )}
                          {typeof report.targetActiveReportCount === 'number' && (
                            <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-[10px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                              {report.targetActiveReportCount}/{threshold} reports
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 text-xs text-zinc-600 dark:text-zinc-300">
                          {report.details || 'No extra details provided.'}
                        </p>
                        <div className="mt-1.5 text-[11px] font-mono text-zinc-500">
                          Reported by {report.reporterUsername ? `@${report.reporterUsername}` : 'Guest'} ·{' '}
                          {new Date(report.createdAtMs).toLocaleString()}
                        </div>
                      </div>

                      <select
                        aria-label="Report status"
                        disabled={isBusy}
                        value={report.status}
                        onChange={(event) =>
                          void handleUpdateReportStatus(
                            report.id,
                            event.target.value as SafetyReportRecord['status']
                          )
                        }
                        className="min-h-8 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-medium text-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                      >
                        <option value="open">Open</option>
                        <option value="reviewed">Reviewed</option>
                        <option value="resolved">Resolved</option>
                        <option value="dismissed">Dismissed</option>
                      </select>
                    </div>

                    {report.targetUserId && report.targetUsername && (
                      <div className="flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-2.5 dark:border-[#27272A]">
                        {report.targetAccountStatus === 'active' ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                setPendingAction({
                                  userId: report.targetUserId!,
                                  username: report.targetUsername!,
                                  action: 'suspend',
                                  reason: `Suspended due to report: ${report.reason}`,
                                  durationDays: '',
                                })
                              }
                              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 text-xs font-semibold text-amber-800 dark:text-amber-300 cursor-pointer"
                            >
                              <ShieldAlert className="h-3.5 w-3.5" />
                              Suspend @{report.targetUsername}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                setPendingAction({
                                  userId: report.targetUserId!,
                                  username: report.targetUsername!,
                                  action: 'ban',
                                  reason: `Banned due to report: ${report.reason}`,
                                  durationDays: '',
                                })
                              }
                              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 text-xs font-semibold text-red-700 dark:text-red-300 cursor-pointer"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              Ban @{report.targetUsername}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleReinstate(report.targetUserId!, report.targetUsername!)
                            }
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            Reinstate @{report.targetUsername}
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : section === 'appeals' ? (
        appeals.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-200 p-10 text-center text-sm text-zinc-500 dark:border-[#27272A]">
            No appeal requests submitted yet.
          </div>
        ) : (
          <div className="space-y-3">
            {appeals.map((appeal) => {
              const isBusy = busyKey === `apl:${appeal.id}`;
              return (
                <article
                  key={appeal.id}
                  className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#121215] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-zinc-950 dark:text-white">
                        @{appeal.username}
                      </span>
                      <span className="text-zinc-500">{appeal.email}</span>
                      <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-[10px] uppercase text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                        {appeal.accountStatusAtAppeal}
                      </span>
                    </div>
                    <span
                      className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                        appeal.status === 'pending'
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : appeal.status === 'approved'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-red-500/15 text-red-700 dark:text-red-300'
                      }`}
                    >
                      {appeal.status}
                    </span>
                  </div>
                  {appeal.reasonAtAppeal && (
                    <p className="text-[11px] text-zinc-500">
                      Original reason: {appeal.reasonAtAppeal}
                    </p>
                  )}
                  <p className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-800 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200">
                    {appeal.message}
                  </p>
                  {appeal.adminNote && appeal.status !== 'pending' && (
                    <p className="text-xs text-zinc-500">Admin note: {appeal.adminNote}</p>
                  )}
                  {appeal.status === 'pending' && (
                    <div className="flex flex-col gap-2 border-t border-zinc-100 pt-3 sm:flex-row sm:items-center dark:border-[#27272A]">
                      <input
                        type="text"
                        maxLength={400}
                        value={adminNotes[appeal.id] || ''}
                        onChange={(event) =>
                          setAdminNotes((prev) => ({
                            ...prev,
                            [appeal.id]: event.target.value,
                          }))
                        }
                        placeholder="Optional note to include with your decision..."
                        className="flex-1 min-h-9 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleAppealDecision(appeal, 'approved')}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve &amp; Reinstate
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleAppealDecision(appeal, 'rejected')}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
            <div className="relative max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                type="search"
                value={userSearch}
                onChange={(event) => setUserSearch(event.target.value)}
                placeholder="Search users by name, @username, or email..."
                className="min-h-9 w-full rounded-lg border border-zinc-200 bg-white pl-8 pr-3 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#121215] dark:text-white"
              />
            </div>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                void handleSetAdminRole(newAdminIdentifier, true);
              }}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50/70 p-2 dark:border-[#27272A] dark:bg-[#0E0E11]"
            >
              <span className="inline-flex items-center gap-1.5 pl-1 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                <Shield className="h-3.5 w-3.5" />
                Add admin
              </span>
              <input
                type="text"
                value={newAdminIdentifier}
                onChange={(event) => setNewAdminIdentifier(event.target.value)}
                placeholder="@username or email"
                aria-label="Username or email to grant admin access"
                className="min-h-9 w-52 max-w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs text-zinc-950 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
              />
              <button
                type="submit"
                disabled={
                  !newAdminIdentifier.trim() ||
                  busyKey === `role:${newAdminIdentifier.trim()}`
                }
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Make Admin
              </button>
            </form>
          </div>

          <div className="space-y-2.5">
            {filteredUsers.map((user) => {
              const isBusy = busyKey === `usr:${user.id}`;
              return (
                <div
                  key={user.id}
                  className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#27272A] dark:bg-[#121215]"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenCreatorProfile(user.username)}
                        className="text-sm font-semibold text-zinc-950 hover:underline dark:text-white cursor-pointer"
                      >
                        {user.fullName}
                      </button>
                      <span className="font-mono text-xs text-zinc-500">@{user.username}</span>
                      {user.isPrimaryOwner ? (
                        <span className="rounded bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-white dark:bg-white dark:text-[#09090B]">
                          Owner
                        </span>
                      ) : user.isOwner ? (
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-white dark:bg-zinc-200 dark:text-[#09090B]">
                          Admin
                        </span>
                      ) : null}
                      {user.accountStatus !== 'active' && (
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                            user.accountStatus === 'banned'
                              ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {user.autoSuspended ? 'Auto-suspended' : user.accountStatus}
                        </span>
                      )}
                      {user.openReportCount > 0 && (
                        <span className="rounded bg-red-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-red-700 dark:text-red-300">
                          {user.openReportCount}/{threshold} reports
                        </span>
                      )}
                      {user.pendingAppealsCount > 0 && (
                        <span className="rounded bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                          Appeal pending
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-zinc-500">
                      {user.email} · {user.publicCardCount} public cards
                      {user.suspendedUntilMs
                        ? ` · Until ${new Date(user.suspendedUntilMs).toLocaleDateString()}`
                        : ''}
                    </div>
                    {user.moderationReason && (
                      <div className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                        Reason: {user.moderationReason}
                      </div>
                    )}
                  </div>

                  {!user.isPrimaryOwner && user.id !== currentUserId && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {user.isOwner ? (
                        <button
                          type="button"
                          disabled={busyKey === `role:${user.id}`}
                          onClick={() => void handleSetAdminRole(user.id, false, user.username)}
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-zinc-200 cursor-pointer disabled:opacity-50"
                        >
                          <UserMinus className="h-3.5 w-3.5" />
                          Remove Admin
                        </button>
                      ) : user.accountStatus === 'active' ? (
                        <>
                          <button
                            type="button"
                            disabled={busyKey === `role:${user.id}`}
                            onClick={() => void handleSetAdminRole(user.id, true, user.username)}
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-zinc-200 cursor-pointer disabled:opacity-50"
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            Make Admin
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setPendingAction({
                                userId: user.id,
                                username: user.username,
                                action: 'suspend',
                                reason: '',
                                durationDays: '',
                              })
                            }
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 text-xs font-semibold text-amber-800 dark:text-amber-300 cursor-pointer"
                          >
                            <ShieldAlert className="h-3.5 w-3.5" />
                            Suspend
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setPendingAction({
                                userId: user.id,
                                username: user.username,
                                action: 'ban',
                                reason: '',
                                durationDays: '',
                              })
                            }
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 text-xs font-semibold text-red-700 dark:text-red-300 cursor-pointer"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            Ban
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleReinstate(user.id, user.username)}
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          Reinstate
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
