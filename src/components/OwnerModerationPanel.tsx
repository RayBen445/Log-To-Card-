import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Building2,
  CheckCircle2,
  Copy,
  Flag,
  KeyRound,
  Loader2,
  RefreshCw,
  Scale,
  Search,
  Shield,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { AppSelect } from './AppSelect';
import {
  AdminManagedTeam,
  AdminManagedUser,
  AppealRecord,
  apiOwnerAdjustUserReports,
  apiOwnerBulkDeleteReports,
  apiOwnerCreateOfficialTeam,
  apiOwnerCreateRecoveryLink,
  apiOwnerDeleteReport,
  apiOwnerGetAppeals,
  apiOwnerGetReports,
  apiOwnerGetTeams,
  apiOwnerGetUsers,
  apiOwnerModerateUser,
  apiOwnerReviewAppeal,
  apiOwnerSetTeamVerification,
  apiOwnerSetUserPlan,
  apiOwnerSetUserRole,
  apiOwnerSetUserVerification,
  apiOwnerUpdateReportStatus,
  apiOwnerUpdateTeamSeats,
  SafetyReportRecord,
} from '../services/cardRepository';
import { OfficialTeamFunction } from '../types/card';
import { WorkspacePlanTier } from '../types/credits';
import {
  ASSIGNABLE_STAFF_ROLES,
  resolveEffectiveRole,
  ROLE_META,
  type UserRole,
} from '../types/roles';
import { UserBadges, VerifiedBadge, officialSealVariant } from './VerifiedBadge';

interface OwnerModerationPanelProps {
  getToken: () => Promise<string | null>;
  currentUserId?: string | null;
  actorRole?: UserRole;
  onOpenCreatorProfile: (username: string) => void;
}

type ModerationSection = 'reports' | 'appeals' | 'users' | 'teams';

export const OwnerModerationPanel: React.FC<OwnerModerationPanelProps> = ({
  getToken,
  currentUserId,
  actorRole = 'owner',
  onOpenCreatorProfile,
}) => {
  const isPrimaryOwner = actorRole === 'owner';
  const isAdminOrOwner = actorRole === 'owner' || actorRole === 'admin';
  const canModerate = actorRole === 'owner' || actorRole === 'admin' || actorRole === 'moderator';
  const canIssueRecovery =
    actorRole === 'owner' || actorRole === 'admin' || actorRole === 'support';
  const [section, setSection] = useState<ModerationSection>('reports');
  const [reports, setReports] = useState<SafetyReportRecord[]>([]);
  const [appeals, setAppeals] = useState<AppealRecord[]>([]);
  const [users, setUsers] = useState<AdminManagedUser[]>([]);
  const [teams, setTeams] = useState<AdminManagedTeam[]>([]);
  const [userLabelDrafts, setUserLabelDrafts] = useState<Record<string, string>>({});
  const [teamLabelDrafts, setTeamLabelDrafts] = useState<Record<string, string>>({});
  const [teamFoundedDrafts, setTeamFoundedDrafts] = useState<Record<string, string>>({});
  const [teamOfficialDrafts, setTeamOfficialDrafts] = useState<Record<string, 'gold' | 'silver'>>({});
  const [teamSeatDrafts, setTeamSeatDrafts] = useState<Record<string, string>>({});
  const [newOfficialName, setNewOfficialName] = useState('');
  const [newOfficialFunction, setNewOfficialFunction] = useState<OfficialTeamFunction>('platform');
  const [newOfficialBadge, setNewOfficialBadge] = useState<'gold' | 'silver'>('gold');
  const [newOfficialAssignLogtocard, setNewOfficialAssignLogtocard] = useState(true);
  const [threshold, setThreshold] = useState(15);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [reportFilter, setReportFilter] = useState<'all' | 'open' | 'reviewed' | 'resolved' | 'dismissed'>('open');
  const [userSearch, setUserSearch] = useState('');
  const [newAdminIdentifier, setNewAdminIdentifier] = useState('');
  const [newRoleSelection, setNewRoleSelection] = useState<UserRole>('admin');
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});
  const [confirmDeleteReportId, setConfirmDeleteReportId] = useState<string | null>(null);
  const [selectedReportIds, setSelectedReportIds] = useState<string[]>([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [reportAdjustTarget, setReportAdjustTarget] = useState<{
    userId: string;
    username: string;
    currentCount: number;
    count: number;
    reason: string;
    details: string;
  } | null>(null);

  // Moderation action drawer/modal state
  const [pendingAction, setPendingAction] = useState<{
    userId: string;
    username: string;
    action: 'suspend' | 'ban';
    reason: string;
    durationDays: string;
  } | null>(null);
  const [recoveryLinkModal, setRecoveryLinkModal] = useState<{
    username: string;
    fullName: string;
    resetUrl: string;
    expiresAtMs: number;
  } | null>(null);
  const [recoveryCopied, setRecoveryCopied] = useState(false);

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
        const [reportsRes, appealsRes, usersRes, teamsRes] = await Promise.all([
          apiOwnerGetReports(token),
          apiOwnerGetAppeals(token),
          apiOwnerGetUsers(token),
          apiOwnerGetTeams(token),
        ]);
        setReports(reportsRes.reports);
        setThreshold(reportsRes.autoSuspendThreshold || 15);
        setAppeals(appealsRes);
        setUsers(usersRes.users);
        setTeams(teamsRes);
        setUserLabelDrafts((prev) => {
          const next = { ...prev };
          for (const u of usersRes.users) {
            if (next[u.id] === undefined) next[u.id] = u.verifiedSinceLabel || '';
          }
          return next;
        });
        setTeamLabelDrafts((prev) => {
          const next = { ...prev };
          for (const t of teamsRes) {
            if (next[t.id] === undefined) next[t.id] = t.verifiedSinceLabel || '';
          }
          return next;
        });
        setTeamFoundedDrafts((prev) => {
          const next = { ...prev };
          for (const t of teamsRes) {
            if (next[t.id] === undefined) next[t.id] = t.foundedLabel || '';
          }
          return next;
        });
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

  const handleDeleteReport = async (report: SafetyReportRecord) => {
    const token = await getToken();
    if (!token) return;
    setBusyKey(`rpt:${report.id}`);
    setError(null);
    setNotice(null);
    try {
      await apiOwnerDeleteReport(token, report.id);
      setConfirmDeleteReportId(null);
      setSelectedReportIds((prev) => prev.filter((id) => id !== report.id));
      setNotice(`Removed ${report.reason} report for ${report.targetLabel}.`);
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove report.');
    } finally {
      setBusyKey(null);
    }
  };

  const toggleSelectReport = (reportId: string) => {
    setConfirmBulkDelete(false);
    setSelectedReportIds((prev) =>
      prev.includes(reportId) ? prev.filter((id) => id !== reportId) : [...prev, reportId]
    );
  };

  const visibleReportIds = useMemo(
    () => filteredReports.map((r) => r.id),
    [filteredReports]
  );

  const allVisibleSelected =
    visibleReportIds.length > 0 &&
    visibleReportIds.every((id) => selectedReportIds.includes(id));

  const handleToggleSelectAllVisible = () => {
    setConfirmBulkDelete(false);
    if (allVisibleSelected) {
      setSelectedReportIds((prev) => prev.filter((id) => !visibleReportIds.includes(id)));
    } else {
      setSelectedReportIds((prev) => Array.from(new Set([...prev, ...visibleReportIds])));
    }
  };

  const handleBulkDeleteReports = async () => {
    if (selectedReportIds.length === 0) return;
    const token = await getToken();
    if (!token) return;
    setBusyKey('rpt:bulk');
    setError(null);
    setNotice(null);
    try {
      const res = await apiOwnerBulkDeleteReports(token, selectedReportIds);
      setSelectedReportIds([]);
      setConfirmBulkDelete(false);
      setNotice(
        `Removed ${res.removedCount} report${res.removedCount === 1 ? '' : 's'} from the queue.`
      );
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove selected reports.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleAdjustUserReports = async (action: 'add' | 'remove' | 'clear') => {
    if (!reportAdjustTarget) return;
    const token = await getToken();
    if (!token) return;
    setBusyKey(`adj:${reportAdjustTarget.userId}`);
    setError(null);
    setNotice(null);
    try {
      const res = await apiOwnerAdjustUserReports(token, reportAdjustTarget.userId, {
        action,
        ...(action !== 'clear' ? { count: reportAdjustTarget.count } : {}),
        ...(action === 'add'
          ? {
              reason: reportAdjustTarget.reason,
              details: reportAdjustTarget.details.trim() || undefined,
            }
          : {}),
      });
      setNotice(
        action === 'add'
          ? `Added ${res.addedCount} report${res.addedCount === 1 ? '' : 's'} to @${res.username} (${res.openReportCount}/${threshold}).${res.autoSuspended ? ' Account auto-suspended.' : ''}`
          : action === 'clear'
            ? `Cleared all active reports for @${res.username} (0/${threshold}).`
            : `Removed ${res.removedCount} report${res.removedCount === 1 ? '' : 's'} for @${res.username} (${res.openReportCount}/${threshold}).`
      );
      setReportAdjustTarget((cur) =>
        cur && cur.userId === res.userId
          ? { ...cur, currentCount: res.openReportCount, details: '' }
          : cur
      );
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not adjust report count.');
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

  const handleGenerateRecoveryLink = async (user: AdminManagedUser) => {
    const token = await getToken();
    if (!token) return;
    setBusyKey(`recover:${user.id}`);
    setError(null);
    setNotice(null);
    setRecoveryCopied(false);
    try {
      const res = await apiOwnerCreateRecoveryLink(token, user.id);
      setRecoveryLinkModal({
        username: res.username,
        fullName: res.fullName,
        resetUrl: res.resetUrl,
        expiresAtMs: res.expiresAtMs,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate recovery link.');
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

  const handleSetUserRole = async (
    identifier: string,
    nextRole: UserRole,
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
      const res = await apiOwnerSetUserRole(token, clean, nextRole);
      setNotice(
        nextRole === 'user'
          ? `Removed staff role from @${displayLabel || res.user.username}.`
          : `Assigned ${ROLE_META[nextRole].label} role to @${res.user.username}.`
      );
      if (clean === newAdminIdentifier.trim()) setNewAdminIdentifier('');
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update role.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSetVerification = async (
    identifier: string,
    nextVerified: boolean,
    displayLabel?: string,
    verifiedSinceLabel?: string
  ) => {
    const clean = identifier.trim();
    if (!clean) return;
    const token = await getToken();
    if (!token) return;
    setBusyKey(`verify:${clean}`);
    setError(null);
    setNotice(null);
    try {
      const payload =
        verifiedSinceLabel !== undefined
          ? { isVerified: nextVerified, verifiedSinceLabel }
          : { isVerified: nextVerified };
      const res = await apiOwnerSetUserVerification(token, clean, payload);
      setNotice(
        nextVerified
          ? `Updated Verified badge for @${displayLabel || res.user.username}${
              res.user.verifiedSinceLabel ? ` (${res.user.verifiedSinceLabel})` : ''
            }.`
          : `Removed Verified badge from @${displayLabel || res.user.username}.`
      );
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update verification badge.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSetUserPlan = async (
    userId: string,
    nextPlan: WorkspacePlanTier,
    username: string
  ) => {
    const token = await getToken();
    if (!token) return;
    setBusyKey(`plan:${userId}`);
    setError(null);
    setNotice(null);
    try {
      await apiOwnerSetUserPlan(token, userId, nextPlan);
      const planLabel =
        nextPlan === 'business' ? 'Business' : nextPlan === 'pro' ? 'Pro' : 'Free';
      setNotice(`Updated @${username} to the ${planLabel} plan.`);
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update user plan.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSetTeamOfficial = async (
    team: AdminManagedTeam,
    nextOfficial: boolean,
    badge?: 'gold' | 'silver'
  ) => {
    const token = await getToken();
    if (!token) return;
    setBusyKey(`team-official:${team.id}`);
    setError(null);
    setNotice(null);
    try {
      const res = await apiOwnerSetTeamVerification(token, team.id, {
        isOfficial: nextOfficial,
        ...(nextOfficial && badge ? { officialBadge: badge } : {}),
      });
      setNotice(
        nextOfficial
          ? `"${team.name}" is now an Official Team with the ${res.team.officialBadge} seal.`
          : `Removed official status from "${team.name}".`
      );
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update team official status.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSetTeamOfficialConfig = async (
    team: AdminManagedTeam,
    patch: { officialFunction?: OfficialTeamFunction | null; assignToLogtocard?: boolean }
  ) => {
    const token = await getToken();
    if (!token) return;
    setBusyKey(`team-official:${team.id}`);
    setError(null);
    setNotice(null);
    try {
      await apiOwnerSetTeamVerification(token, team.id, patch);
      setNotice(
        patch.assignToLogtocard === true
          ? `Moved "${team.name}" under @logtocard.`
          : patch.assignToLogtocard === false
            ? `Moved "${team.name}" to your personal owner account.`
            : `Updated function role for "${team.name}".`
      );
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update official team settings.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleUpdateTeamSeats = async (
    team: AdminManagedTeam,
    payload: { officialSeatLimit?: number | null; extraSeats?: number }
  ) => {
    const token = await getToken();
    if (!token) return;
    setBusyKey(`team-seats:${team.id}`);
    setError(null);
    setNotice(null);
    try {
      const res = await apiOwnerUpdateTeamSeats(token, team.id, payload);
      setTeamSeatDrafts((prev) => {
        const next = { ...prev };
        delete next[team.id];
        return next;
      });
      setNotice(
        payload.officialSeatLimit === null
          ? `Reset "${team.name}" to the default official seat cap (${res.team.memberLimit} seats).`
          : payload.officialSeatLimit !== undefined
            ? `Updated "${team.name}" seat capacity to ${res.team.memberLimit} seats.`
            : `Updated "${team.name}" extra seats to +${res.team.extraSeats} (${res.team.memberLimit} total seats).`
      );
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update team seat allocation.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateOfficialTeam = async (payload: {
    name: string;
    slug?: string;
    bio?: string;
    officialFunction: OfficialTeamFunction;
    officialBadge: 'gold' | 'silver';
    assignToLogtocard: boolean;
  }) => {
    const cleanName = payload.name.trim();
    if (cleanName.length < 2) return;
    const token = await getToken();
    if (!token) return;
    setBusyKey(`team-create:${payload.slug || payload.officialFunction}`);
    setError(null);
    setNotice(null);
    try {
      const res = await apiOwnerCreateOfficialTeam(token, {
        ...payload,
        name: cleanName,
      });
      setNewOfficialName('');
      setNotice(
        `Created Official Team "${res.team.name}"${res.team.ownedByLogtocard ? ' under @logtocard' : ''}.`
      );
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create official team.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSetTeamVerification = async (
    teamId: string,
    nextVerified: boolean,
    teamName: string,
    verifiedSinceLabel?: string
  ) => {
    const token = await getToken();
    if (!token) return;
    setBusyKey(`team-verify:${teamId}`);
    setError(null);
    setNotice(null);
    try {
      const res = await apiOwnerSetTeamVerification(token, teamId, {
        isVerified: nextVerified,
        verifiedSinceLabel,
      });
      setNotice(
        nextVerified
          ? `Verified team "${teamName}"${
              res.team.verifiedSinceLabel ? ` (${res.team.verifiedSinceLabel})` : ''
            }.`
          : `Removed verification from team "${teamName}".`
      );
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update team verification.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveTeamFoundedLabel = async (team: AdminManagedTeam) => {
    const token = await getToken();
    if (!token) return;
    const raw = (teamFoundedDrafts[team.id] ?? team.foundedLabel ?? '').trim();
    setBusyKey(`team-founded:${team.id}`);
    setError(null);
    setNotice(null);
    try {
      const res = await apiOwnerSetTeamVerification(token, team.id, {
        foundedLabel: raw,
      });
      setTeamFoundedDrafts((prev) => ({
        ...prev,
        [team.id]: res.team.foundedLabel || '',
      }));
      setNotice(
        res.team.foundedLabel
          ? `Updated founded date for "${team.name}" to "${res.team.foundedLabel}".`
          : `Reset founded date for "${team.name}" to its default creation date.`
      );
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update founded date.');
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
            { id: 'teams', label: 'Teams', count: teams.length, Icon: Building2 },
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
              <AppSelect
                value={pendingAction.durationDays}
                onChange={(event) =>
                  setPendingAction((cur) =>
                    cur ? { ...cur, durationDays: event.target.value } : cur
                  )
                }
                aria-label="Suspension duration"
                menuTitle="Suspension duration"
                className="min-h-10 rounded-lg border border-zinc-200 bg-white px-3 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              >
                <option value="">Until reviewed / appealed</option>
                <option value="1">1 day</option>
                <option value="3">3 days</option>
                <option value="7">7 days</option>
                <option value="30">30 days</option>
              </AppSelect>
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

      {/* Inline report count manager (1–15 add / remove / clear all) */}
      {reportAdjustTarget && (
        <div className="rounded-2xl border border-zinc-300 bg-zinc-50 p-4 sm:p-5 space-y-3 dark:border-[#3F3F46] dark:bg-[#0E0E11]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-white">
              <Flag className="h-4 w-4 text-red-600 dark:text-red-400" />
              <span>Manage Reports · @{reportAdjustTarget.username}</span>
              <span className="rounded bg-zinc-200 px-2 py-0.5 font-mono text-[11px] font-semibold text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
                {reportAdjustTarget.currentCount}/{threshold}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setReportAdjustTarget(null)}
              className="text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
            >
              Close
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Count
              <input
                type="number"
                min={1}
                max={threshold}
                value={reportAdjustTarget.count}
                onChange={(event) => {
                  const val = Math.max(
                    1,
                    Math.min(threshold, Math.floor(Number(event.target.value) || 1))
                  );
                  setReportAdjustTarget((cur) => (cur ? { ...cur, count: val } : cur));
                }}
                aria-label="Number of reports to add or remove"
                className="ml-2 min-h-9 w-16 rounded-lg border border-zinc-200 bg-white px-2 text-center font-mono text-xs text-zinc-950 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
              />
            </label>

            <div className="flex flex-wrap items-center gap-1">
              {[1, 3, 5, 10, threshold].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() =>
                    setReportAdjustTarget((cur) => (cur ? { ...cur, count: preset } : cur))
                  }
                  className={`min-h-8 rounded-lg border px-2 font-mono text-[11px] font-semibold cursor-pointer ${
                    reportAdjustTarget.count === preset
                      ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-zinc-300'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <AppSelect
              value={reportAdjustTarget.reason}
              onChange={(event) =>
                setReportAdjustTarget((cur) =>
                  cur ? { ...cur, reason: event.target.value } : cur
                )
              }
              aria-label="Report reason when adding"
              menuTitle="Report reason"
              className="min-h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs text-zinc-950 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
            >
              <option value="spam">Spam</option>
              <option value="harassment">Harassment</option>
              <option value="impersonation">Impersonation</option>
              <option value="inappropriate">Inappropriate</option>
              <option value="copyright">Copyright</option>
              <option value="other">Other</option>
            </AppSelect>

            <input
              type="text"
              maxLength={300}
              value={reportAdjustTarget.details}
              onChange={(event) =>
                setReportAdjustTarget((cur) =>
                  cur ? { ...cur, details: event.target.value } : cur
                )
              }
              placeholder="Optional note for added reports"
              className="min-h-9 w-full min-w-0 sm:w-auto sm:flex-1 rounded-lg border border-zinc-200 bg-white px-3 text-xs text-zinc-950 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyKey === `adj:${reportAdjustTarget.userId}`}
              onClick={() => void handleAdjustUserReports('add')}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              Add {reportAdjustTarget.count}
            </button>
            <button
              type="button"
              disabled={
                busyKey === `adj:${reportAdjustTarget.userId}` ||
                reportAdjustTarget.currentCount === 0
              }
              onClick={() => void handleAdjustUserReports('remove')}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-900 hover:bg-zinc-100 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              Remove {reportAdjustTarget.count}
            </button>
            <button
              type="button"
              disabled={
                busyKey === `adj:${reportAdjustTarget.userId}` ||
                reportAdjustTarget.currentCount === 0
              }
              onClick={() => void handleAdjustUserReports('clear')}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 text-xs font-semibold text-red-700 hover:bg-red-500/15 dark:text-red-300 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove All
            </button>
            <span className="text-[11px] text-zinc-500">
              Reaching {threshold}/{threshold} active reports automatically suspends the account (only the primary owner is exempt).
            </span>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-zinc-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading moderation queue...
        </div>
      ) : section === 'reports' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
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

            {filteredReports.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={handleToggleSelectAllVisible}
                    className="h-3.5 w-3.5 rounded border-zinc-300 accent-zinc-950 dark:accent-white"
                  />
                  Select all
                </label>

                {selectedReportIds.length > 0 && (
                  confirmBulkDelete ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyKey === 'rpt:bulk'}
                        onClick={() => void handleBulkDeleteReports()}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-red-600 px-2.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        Remove {selectedReportIds.length}
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === 'rpt:bulk'}
                        onClick={() => setConfirmBulkDelete(false)}
                        className="inline-flex min-h-8 items-center rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busyKey === 'rpt:bulk'}
                      onClick={() => setConfirmBulkDelete(true)}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 text-xs font-semibold text-red-700 dark:text-red-300 cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove selected ({selectedReportIds.length})
                    </button>
                  )
                )}
              </div>
            )}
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
                  busyKey === 'rpt:bulk' ||
                  (report.targetUserId ? busyKey === `usr:${report.targetUserId}` : false);
                const isSelected = selectedReportIds.includes(report.id);
                return (
                  <article
                    key={report.id}
                    className={`rounded-2xl border bg-white p-4 dark:bg-[#121215] space-y-3 ${
                      isSelected
                        ? 'border-zinc-950 dark:border-white'
                        : 'border-zinc-200 dark:border-[#27272A]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectReport(report.id)}
                          aria-label={`Select report for ${report.targetLabel}`}
                          className="mt-1 h-4 w-4 shrink-0 rounded border-zinc-300 accent-zinc-950 dark:accent-white cursor-pointer"
                        />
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
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <AppSelect
                          aria-label="Report status"
                          menuTitle="Report status"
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
                        </AppSelect>

                        {confirmDeleteReportId === report.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDeleteReport(report)}
                              className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-red-600 px-2.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteReportId(null)}
                              className="inline-flex min-h-8 items-center rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 cursor-pointer whitespace-nowrap"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteReportId(report.id)}
                            aria-label={`Remove report for ${report.targetLabel}`}
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-600 hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-700 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-400 dark:hover:border-red-500/40 dark:hover:text-red-300 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remove
                          </button>
                        )}
                      </div>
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
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            setReportAdjustTarget({
                              userId: report.targetUserId!,
                              username: report.targetUsername!,
                              currentCount: report.targetActiveReportCount || 0,
                              count: 1,
                              reason: report.reason || 'spam',
                              details: '',
                            })
                          }
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-zinc-300 cursor-pointer"
                        >
                          <Flag className="h-3.5 w-3.5" />
                          Adjust count
                        </button>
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

            {isPrimaryOwner && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void handleSetUserRole(newAdminIdentifier, newRoleSelection);
                }}
                className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50/70 p-2 dark:border-[#27272A] dark:bg-[#0E0E11]"
              >
                <span className="inline-flex items-center gap-1.5 pl-1 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  <Shield className="h-3.5 w-3.5" />
                  Assign role
                </span>
                <input
                  type="text"
                  value={newAdminIdentifier}
                  onChange={(event) => setNewAdminIdentifier(event.target.value)}
                  placeholder="@username or email"
                  aria-label="Username or email to assign staff role"
                  className="min-h-9 w-48 max-w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs text-zinc-950 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
                />
                <AppSelect
                  value={newRoleSelection}
                  onChange={(event) => setNewRoleSelection(event.target.value as UserRole)}
                  aria-label="Role to assign"
                  menuTitle="Role to assign"
                  className="min-h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-950 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
                >
                  {ASSIGNABLE_STAFF_ROLES.filter((r) => r !== 'user').map((r) => (
                    <option key={r} value={r}>
                      {ROLE_META[r].label}
                    </option>
                  ))}
                </AppSelect>
                <button
                  type="submit"
                  disabled={
                    !newAdminIdentifier.trim() ||
                    busyKey === `role:${newAdminIdentifier.trim()}`
                  }
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Assign
                </button>
              </form>
            )}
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
                      <UserBadges
                        isOfficial={user.username.toLowerCase() === 'logtocard'}
                        isVerified={user.isVerified}
                        isPro={user.plan === 'pro' || user.plan === 'business'}
                        size={19}
                      />
                      <span className="font-mono text-xs text-zinc-500">@{user.username}</span>
                      {(() => {
                        const rowRole = resolveEffectiveRole(user);
                        if (rowRole === 'user') return null;
                        return (
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${ROLE_META[rowRole].badgeClass}`}
                          >
                            {ROLE_META[rowRole].label}
                          </span>
                        );
                      })()}
                      {user.plan === 'business' ? (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-emerald-700 dark:text-emerald-300">
                          Business{user.businessTrialExpiresAtMs ? ' Trial' : ''}
                        </span>
                      ) : user.plan === 'pro' ? (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-700 dark:text-amber-300">
                          Pro{user.proTrialExpiresAtMs ? ' Trial' : ''}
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
                      {user.hasPassword === false && (
                        <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                          No password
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

                  {user.username.toLowerCase() !== 'logtocard' && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isAdminOrOwner && (!user.isPrimaryOwner || isPrimaryOwner) && (
                        <div
                          className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]"
                          role="group"
                          aria-label={`Plan for @${user.username}`}
                        >
                          {(['starter', 'pro', 'business'] as const).map((tier) => {
                            const isCurrent = user.plan === tier && (
                              (tier === 'business' && !user.businessTrialExpiresAtMs) ||
                              (tier === 'pro' && !user.proTrialExpiresAtMs) ||
                              tier === 'starter'
                            );
                            return (
                              <button
                                key={tier}
                                type="button"
                                disabled={busyKey === `plan:${user.id}`}
                                onClick={() => void handleSetUserPlan(user.id, tier, user.username)}
                                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                                  isCurrent
                                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                                    : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
                                }`}
                              >
                                {tier === 'starter' ? 'Free' : tier === 'pro' ? 'Pro' : 'Business'}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {isAdminOrOwner && (
                        <>
                          {user.isVerified && (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                maxLength={24}
                                value={userLabelDrafts[user.id] ?? user.verifiedSinceLabel ?? ''}
                                onChange={(e) =>
                                  setUserLabelDrafts((prev) => ({ ...prev, [user.id]: e.target.value }))
                                }
                                placeholder="e.g. 330BC"
                                aria-label={`Verified date label for ${user.username}`}
                                className="h-8 w-24 rounded-lg border border-zinc-300 bg-white px-2 text-xs text-zinc-900 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
                              />
                              <button
                                type="button"
                                disabled={busyKey === `verify:${user.id}`}
                                onClick={() =>
                                  void handleSetVerification(
                                    user.id,
                                    true,
                                    user.username,
                                    userLabelDrafts[user.id] ?? ''
                                  )
                                }
                                className="inline-flex min-h-8 items-center rounded-lg border border-blue-500/30 bg-blue-500/10 px-2 text-[11px] font-semibold text-blue-700 hover:bg-blue-500/15 dark:text-blue-300 cursor-pointer disabled:opacity-50"
                              >
                                Save
                              </button>
                            </div>
                          )}
                          <button
                            type="button"
                            disabled={busyKey === `verify:${user.id}`}
                            onClick={() =>
                              void handleSetVerification(
                                user.id,
                                !user.isVerified,
                                user.username,
                                !user.isVerified ? userLabelDrafts[user.id] ?? '' : undefined
                              )
                            }
                            className={`inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                              user.isVerified
                                ? 'border-blue-500/30 bg-blue-500/10 text-blue-700 hover:bg-blue-500/15 dark:text-blue-300'
                                : 'border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-zinc-200'
                            }`}
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            {user.isVerified ? 'Unverify' : 'Verify'}
                          </button>
                        </>
                      )}
                      {canIssueRecovery &&
                        (!user.isPrimaryOwner || isPrimaryOwner) &&
                        (actorRole === 'owner' ||
                          (actorRole === 'admin' &&
                            (user.id === currentUserId ||
                              (resolveEffectiveRole(user) !== 'owner' &&
                                resolveEffectiveRole(user) !== 'admin'))) ||
                          (actorRole === 'support' && resolveEffectiveRole(user) === 'user')) && (
                          <button
                            type="button"
                            disabled={busyKey === `recover:${user.id}`}
                            onClick={() => void handleGenerateRecoveryLink(user)}
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-zinc-200 dark:hover:bg-[#18181B] cursor-pointer disabled:opacity-50"
                          >
                            {busyKey === `recover:${user.id}` ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <KeyRound className="h-3.5 w-3.5" />
                            )}
                            Recovery Link
                          </button>
                        )}
                      {!user.isPrimaryOwner && user.id !== currentUserId && canModerate && (
                        <>
                          {isPrimaryOwner && (
                            <AppSelect
                              value={resolveEffectiveRole(user)}
                              disabled={busyKey === `role:${user.id}`}
                              onChange={(event) =>
                                void handleSetUserRole(
                                  user.id,
                                  event.target.value as UserRole,
                                  user.username
                                )
                              }
                              aria-label={`Role for @${user.username}`}
                              menuTitle={`Role for @${user.username}`}
                              className="h-8 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs font-semibold text-zinc-800 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-zinc-200 disabled:opacity-50"
                            >
                              {ASSIGNABLE_STAFF_ROLES.map((r) => (
                                <option key={r} value={r}>
                                  {ROLE_META[r].label}
                                </option>
                              ))}
                            </AppSelect>
                          )}
                          {(isPrimaryOwner ||
                            (actorRole === 'admin' && resolveEffectiveRole(user) !== 'owner') ||
                            (actorRole === 'moderator' && resolveEffectiveRole(user) === 'user')) && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                setReportAdjustTarget({
                                  userId: user.id,
                                  username: user.username,
                                  currentCount: user.openReportCount,
                                  count: 1,
                                  reason: 'spam',
                                  details: '',
                                })
                              }
                              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-zinc-200 cursor-pointer disabled:opacity-50"
                            >
                              <Flag className="h-3.5 w-3.5" />
                              Reports{user.openReportCount > 0 ? ` (${user.openReportCount}/${threshold})` : ''}
                            </button>
                          )}
                      {(isPrimaryOwner ||
                        (actorRole === 'admin' && resolveEffectiveRole(user) !== 'admin') ||
                        (actorRole === 'moderator' && resolveEffectiveRole(user) === 'user')) &&
                      user.accountStatus === 'active' ? (
                        <>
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
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {section === 'teams' && (
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#121215] sm:p-5 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
              Team Badges &amp; Official Teams (@logtocard)
            </h3>
            <p className="mt-0.5 text-xs text-zinc-500">
              Launch official sub-teams under <span className="font-mono">@logtocard</span> for
              specialized roles (Changelogs auto-sync, Background Designer team access, or flagship
              Brand dispatches), or verify independent Business teams with the silver tick.
            </p>
          </div>

          <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
                <VerifiedBadge variant="official" size={15} interactive={false} />
                Create Official Team under @logtocard
              </span>
              <div className="flex flex-wrap gap-1.5">
                {[
                  {
                    label: '+ Log To Card',
                    name: 'Log To Card',
                    slug: 'log-to-card',
                    fn: 'platform' as OfficialTeamFunction,
                    bio: 'Official LogToCard platform team for flagship releases and announcements.',
                  },
                  {
                    label: '+ Changelogs Team',
                    name: 'Log To Card Changelogs',
                    slug: 'log-to-card-changelogs',
                    fn: 'changelogs' as OfficialTeamFunction,
                    bio: 'Official release notes and changelog cards published by @logtocard.',
                  },
                  {
                    label: '+ Background Designer',
                    name: 'Log To Card Background Designer',
                    slug: 'log-to-card-background-designer',
                    fn: 'background_designer' as OfficialTeamFunction,
                    bio: 'Official background library curation, photography, and backdrop studio team.',
                  },
                ].map((preset) => {
                  const exists = teams.some(
                    (t) =>
                      t.slug === preset.slug ||
                      t.name.toLowerCase() === preset.name.toLowerCase() ||
                      (preset.fn !== 'platform' && t.isOfficial && t.officialFunction === preset.fn)
                  );
                  return (
                    <button
                      key={preset.slug}
                      type="button"
                      disabled={exists || busyKey !== null}
                      onClick={() =>
                        void handleCreateOfficialTeam({
                          name: preset.name,
                          slug: preset.slug,
                          bio: preset.bio,
                          officialFunction: preset.fn,
                          officialBadge: 'gold',
                          assignToLogtocard: true,
                        })
                      }
                      className="inline-flex min-h-8 items-center rounded-lg border border-amber-500/40 bg-white px-2.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-500/10 disabled:opacity-45 dark:bg-[#09090B] dark:text-amber-200 cursor-pointer"
                    >
                      {exists ? `${preset.label.replace('+ ', '')} Ready` : preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                void handleCreateOfficialTeam({
                  name: newOfficialName,
                  officialFunction: newOfficialFunction,
                  officialBadge: newOfficialBadge,
                  assignToLogtocard: newOfficialAssignLogtocard,
                });
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <input
                type="text"
                minLength={2}
                maxLength={60}
                value={newOfficialName}
                onChange={(e) => setNewOfficialName(e.target.value)}
                placeholder="Custom official team name..."
                className="min-h-8 w-full min-w-0 sm:w-auto sm:flex-1 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs text-zinc-950 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
              />
              <AppSelect
                value={newOfficialFunction}
                onChange={(e) => setNewOfficialFunction(e.target.value as OfficialTeamFunction)}
                aria-label="Official team function"
                menuTitle="Official team function"
                className="h-8 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs text-zinc-900 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
              >
                <option value="platform">Platform HQ</option>
                <option value="changelogs">Changelogs</option>
                <option value="background_designer">Background Designer</option>
                <option value="brand">Official Brand</option>
              </AppSelect>
              <AppSelect
                value={newOfficialBadge}
                onChange={(e) =>
                  setNewOfficialBadge(e.target.value === 'silver' ? 'silver' : 'gold')
                }
                aria-label="Official seal tone"
                menuTitle="Official seal tone"
                className="h-8 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs text-zinc-900 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
              >
                <option value="gold">Gold seal</option>
                <option value="silver">Silver seal</option>
              </AppSelect>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-700 dark:text-zinc-300">
                <input
                  type="checkbox"
                  checked={newOfficialAssignLogtocard}
                  onChange={(e) => setNewOfficialAssignLogtocard(e.target.checked)}
                />
                Under @logtocard
              </label>
              <button
                type="submit"
                disabled={newOfficialName.trim().length < 2 || busyKey !== null}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-[#09090B] cursor-pointer"
              >
                Create Official Team
              </button>
            </form>
          </div>

          {teams.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-200 p-8 text-center text-xs text-zinc-500 dark:border-[#3F3F46]">
              No team workspaces created yet.
            </div>
          ) : (
            <div className="space-y-3">
              {teams.map((team) => {
                const isBusiness = team.ownerPlan === 'business';
                const busy =
                  busyKey === `team-verify:${team.id}` ||
                  busyKey === `team-official:${team.id}` ||
                  busyKey === `team-seats:${team.id}` ||
                  busyKey === `team-founded:${team.id}`;
                const badgeDraft = teamOfficialDrafts[team.id] ?? team.officialBadge ?? 'gold';
                const seatDraft =
                  teamSeatDrafts[team.id] ??
                  (team.isOfficial
                    ? String(team.officialSeatLimit ?? team.memberLimit)
                    : String(team.extraSeats ?? 0));
                const officialToneClass =
                  team.officialBadge === 'silver'
                    ? 'border-slate-400/50 bg-slate-500/10 text-slate-700 dark:text-slate-200'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300';
                const fnLabel =
                  team.officialFunction === 'changelogs'
                    ? 'Changelogs'
                    : team.officialFunction === 'background_designer'
                      ? 'Background Designer'
                      : team.officialFunction === 'brand'
                        ? 'Official Brand'
                        : team.officialFunction === 'platform'
                          ? 'Platform HQ'
                          : null;
                return (
                  <div
                    key={team.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 p-4 dark:border-[#27272A]"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-zinc-950 dark:text-white">
                          {team.name}
                        </span>
                        {team.isOfficial ? (
                          <VerifiedBadge
                            variant={officialSealVariant(team.officialBadge)}
                            size={18}
                            title="Official Team"
                          />
                        ) : (
                          team.isVerified && (
                            <VerifiedBadge
                              variant="business"
                              size={18}
                              sinceLabel={team.verifiedSinceLabel}
                            />
                          )
                        )}
                        <span className="font-mono text-xs text-zinc-500">/team/{team.slug}</span>
                        {team.ownedByLogtocard && (
                          <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                            @logtocard
                          </span>
                        )}
                        {fnLabel && (
                          <span className="rounded border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-700 dark:border-[#3F3F46] dark:bg-[#18181B] dark:text-zinc-300">
                            {fnLabel}
                          </span>
                        )}
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                            isBusiness
                              ? 'bg-slate-600 text-white'
                              : 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                          }`}
                        >
                          {team.ownerPlan}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-zinc-500 tabular-nums">
                        Owner: @{team.ownerUsername || 'unknown'} · {team.memberCount} /{' '}
                        {team.memberLimit} seat{team.memberLimit === 1 ? '' : 's'} (
                        {team.isOfficial
                          ? team.officialSeatLimit !== null && team.officialSeatLimit !== undefined
                            ? 'custom official cap'
                            : 'official default'
                          : (team.extraSeats ?? 0) > 0
                            ? `${team.baseMemberLimit ?? 5} base + ${team.extraSeats ?? 0} extra`
                            : `${team.ownerPlan} plan`}
                        ) · {team.cardCount} card{team.cardCount === 1 ? '' : 's'}
                        {team.verifiedSinceLabel ? ` · Label: ${team.verifiedSinceLabel}` : ''}
                        {` · Founded: ${team.foundedLabel || new Date(team.createdAtMs).toLocaleDateString()}`}
                      </div>
                    </div>

                    <div className="flex flex-col items-stretch gap-2 sm:items-end">
                      {team.isOfficial && isAdminOrOwner && (
                        <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                          <label
                            htmlFor={`official-seats-${team.id}`}
                            className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                          >
                            Official seats:
                          </label>
                          <input
                            id={`official-seats-${team.id}`}
                            type="number"
                            min={Math.max(1, team.memberCount)}
                            max={500}
                            disabled={busy}
                            value={seatDraft}
                            onChange={(e) =>
                              setTeamSeatDrafts((prev) => ({
                                ...prev,
                                [team.id]: e.target.value,
                              }))
                            }
                            className="h-8 w-20 rounded-lg border border-zinc-300 bg-white px-2 font-mono text-xs tabular-nums text-zinc-900 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleUpdateTeamSeats(team, {
                                officialSeatLimit: Number(seatDraft),
                              })
                            }
                            className="inline-flex min-h-8 items-center rounded-lg border border-zinc-300 bg-white px-2.5 text-[11px] font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-zinc-200 cursor-pointer disabled:opacity-50"
                          >
                            Save Seats
                          </button>
                          {team.officialSeatLimit !== null && team.officialSeatLimit !== undefined && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void handleUpdateTeamSeats(team, { officialSeatLimit: null })
                              }
                              className="inline-flex min-h-8 items-center rounded-lg border border-zinc-200 px-2 text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:border-[#27272A] dark:text-zinc-400 dark:hover:text-white cursor-pointer disabled:opacity-50"
                            >
                              Reset default
                            </button>
                          )}
                        </div>
                      )}
                      {!team.isOfficial && isPrimaryOwner && isBusiness && (
                        <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                          <label
                            htmlFor={`extra-seats-${team.id}`}
                            className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                          >
                            Extra seats (+base {team.baseMemberLimit}):
                          </label>
                          <input
                            id={`extra-seats-${team.id}`}
                            type="number"
                            min={0}
                            max={500}
                            disabled={busy}
                            value={seatDraft}
                            onChange={(e) =>
                              setTeamSeatDrafts((prev) => ({
                                ...prev,
                                [team.id]: e.target.value,
                              }))
                            }
                            className="h-8 w-20 rounded-lg border border-zinc-300 bg-white px-2 font-mono text-xs tabular-nums text-zinc-900 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleUpdateTeamSeats(team, {
                                extraSeats: Number(seatDraft),
                              })
                            }
                            className="inline-flex min-h-8 items-center rounded-lg border border-zinc-300 bg-white px-2.5 text-[11px] font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-zinc-200 cursor-pointer disabled:opacity-50"
                          >
                            Update Seats
                          </button>
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                        {team.isOfficial ? (
                          <>
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${officialToneClass}`}
                            >
                              <VerifiedBadge
                                variant={officialSealVariant(team.officialBadge)}
                                size={14}
                                interactive={false}
                              />
                              Official team
                              {team.ownedByLogtocard
                                ? ' · @logtocard'
                                : team.isAutoOfficial
                                  ? ' · primary owner'
                                  : ''}
                            </span>
                            <AppSelect
                              aria-label={`Official function for ${team.name}`}
                              menuTitle={`Official function for ${team.name}`}
                              value={team.officialFunction || ''}
                              disabled={busy}
                              onChange={(e) => {
                                const val = e.target.value as OfficialTeamFunction | '';
                                void handleSetTeamOfficialConfig(team, {
                                  officialFunction: val || null,
                                });
                              }}
                              className="h-8 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs text-zinc-900 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
                            >
                              <option value="">General Official</option>
                              <option value="platform">Platform HQ</option>
                              <option value="changelogs">Changelogs</option>
                              <option value="background_designer">Background Designer</option>
                              <option value="brand">Official Brand</option>
                            </AppSelect>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void handleSetTeamOfficialConfig(team, {
                                  assignToLogtocard: !team.ownedByLogtocard,
                                })
                              }
                              className="inline-flex min-h-8 items-center rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-500/20 dark:text-amber-300 cursor-pointer disabled:opacity-50"
                            >
                              {team.ownedByLogtocard ? 'Owned by @logtocard' : 'Move to @logtocard'}
                            </button>
                            <div
                              role="group"
                              aria-label={`Official seal color for ${team.name}`}
                              className="inline-flex overflow-hidden rounded-lg border border-zinc-300 dark:border-[#3F3F46]"
                            >
                              {(['gold', 'silver'] as const).map((tone) => (
                                <button
                                  key={tone}
                                  type="button"
                                  disabled={busy}
                                  aria-pressed={team.officialBadge === tone}
                                  onClick={() => void handleSetTeamOfficial(team, true, tone)}
                                  className={`inline-flex min-h-8 items-center px-2.5 text-[11px] font-semibold capitalize transition-colors cursor-pointer disabled:opacity-50 ${
                                    team.officialBadge === tone
                                      ? tone === 'gold'
                                        ? 'bg-amber-500/25 text-amber-900 dark:text-amber-200'
                                        : 'bg-slate-500/25 text-slate-800 dark:text-slate-100'
                                      : 'bg-white text-zinc-600 hover:bg-zinc-50 dark:bg-[#09090B] dark:text-zinc-300 dark:hover:bg-[#18181B]'
                                  }`}
                                >
                                  {tone}
                                </button>
                              ))}
                            </div>
                            {!team.isAutoOfficial && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleSetTeamOfficial(team, false)}
                                className="inline-flex min-h-8 items-center rounded-lg border border-zinc-300 bg-white px-2.5 text-[11px] font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-zinc-200 cursor-pointer disabled:opacity-50"
                              >
                                Remove official
                              </button>
                            )}
                          </>
                        ) : (
                          <>
                            <label className="sr-only" htmlFor={`official-seal-${team.id}`}>
                              Official seal color for {team.name}
                            </label>
                            <AppSelect
                              id={`official-seal-${team.id}`}
                              aria-label={`Official seal color for ${team.name}`}
                              menuTitle="Official seal color"
                              value={badgeDraft}
                              disabled={busy}
                              onChange={(e) =>
                                setTeamOfficialDrafts((prev) => ({
                                  ...prev,
                                  [team.id]: e.target.value === 'silver' ? 'silver' : 'gold',
                                }))
                              }
                              className="h-8 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs text-zinc-900 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
                            >
                              <option value="gold">Gold seal</option>
                              <option value="silver">Silver seal</option>
                            </AppSelect>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleSetTeamOfficial(team, true, badgeDraft)}
                              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 text-xs font-semibold text-amber-800 hover:bg-amber-500/20 dark:text-amber-300 cursor-pointer disabled:opacity-50"
                            >
                              <Shield className="h-3.5 w-3.5" />
                              Make Official
                            </button>
                          </>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                        {isBusiness ? (
                          <>
                            <input
                              type="text"
                              maxLength={24}
                              value={teamLabelDrafts[team.id] ?? team.verifiedSinceLabel ?? ''}
                              onChange={(e) =>
                                setTeamLabelDrafts((prev) => ({
                                  ...prev,
                                  [team.id]: e.target.value,
                                }))
                              }
                              placeholder="e.g. 330BC"
                              aria-label={`Verified date label for team ${team.name}`}
                              className="h-8 w-24 rounded-lg border border-zinc-300 bg-white px-2 text-xs text-zinc-900 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
                            />
                            {team.isVerified && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleSetTeamVerification(
                                    team.id,
                                    true,
                                    team.name,
                                    teamLabelDrafts[team.id] ?? ''
                                  )
                                }
                                className="inline-flex min-h-8 items-center rounded-lg border border-slate-500/30 bg-slate-500/10 px-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
                              >
                                Save
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void handleSetTeamVerification(
                                  team.id,
                                  !team.isVerified,
                                  team.name,
                                  !team.isVerified ? teamLabelDrafts[team.id] ?? '' : undefined
                                )
                              }
                              className={`inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                                team.isVerified
                                  ? 'border-slate-500/40 bg-slate-600/15 text-slate-800 dark:text-slate-200'
                                  : 'border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-zinc-200'
                              }`}
                            >
                              <UserCheck className="h-3.5 w-3.5" />
                              {team.isVerified ? 'Unverify' : 'Verify Business Team'}
                            </button>
                          </>
                        ) : (
                          <span className="text-[11px] font-medium text-zinc-500">
                            Business plan required for the silver business tick
                          </span>
                        )}
                      </div>
                      {isAdminOrOwner && (
                        <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                          <label
                            htmlFor={`team-founded-${team.id}`}
                            className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                          >
                            Founded label:
                          </label>
                          <input
                            id={`team-founded-${team.id}`}
                            type="text"
                            maxLength={32}
                            disabled={busy}
                            value={teamFoundedDrafts[team.id] ?? team.foundedLabel ?? ''}
                            onChange={(e) =>
                              setTeamFoundedDrafts((prev) => ({
                                ...prev,
                                [team.id]: e.target.value,
                              }))
                            }
                            placeholder={new Date(team.createdAtMs).toLocaleDateString()}
                            aria-label={`Founded date label for ${team.name}`}
                            className="h-8 w-36 rounded-lg border border-zinc-300 bg-white px-2 text-xs text-zinc-900 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSaveTeamFoundedLabel(team)}
                            className="inline-flex min-h-8 items-center rounded-lg border border-zinc-300 bg-white px-2.5 text-[11px] font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-zinc-200 dark:hover:bg-[#18181B] cursor-pointer disabled:opacity-50"
                          >
                            Save Founded
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {recoveryLinkModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="recovery-link-modal-title"
          onClick={() => setRecoveryLinkModal(null)}
          className="fixed inset-0 z-[220] flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="relative w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-[#27272A] dark:bg-[#121215] sm:p-6 space-y-4"
          >
            <button
              type="button"
              onClick={() => setRecoveryLinkModal(null)}
              aria-label="Close recovery link dialog"
              className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950 dark:hover:bg-[#1E1E22] dark:hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Single-use recovery link
              </p>
              <h3
                id="recovery-link-modal-title"
                className="mt-1 font-display text-lg font-bold text-zinc-950 dark:text-white"
              >
                Reset link for @{recoveryLinkModal.username}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                Share this link securely with {recoveryLinkModal.fullName}. It works once and expires{' '}
                <span className="font-medium text-zinc-900 dark:text-zinc-200">
                  {new Date(recoveryLinkModal.expiresAtMs).toLocaleString()}
                </span>
                .
              </p>
            </div>
            <div className="space-y-2">
              <label
                htmlFor="recovery-link-output"
                className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
              >
                One-time link
              </label>
              <input
                id="recovery-link-output"
                type="text"
                readOnly
                value={recoveryLinkModal.resetUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2.5 font-mono text-xs text-zinc-950 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-zinc-100"
              />
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRecoveryLinkModal(null)}
                className="inline-flex min-h-9 items-center rounded-lg border border-zinc-200 bg-white px-3.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(recoveryLinkModal.resetUrl).then(() => {
                    setRecoveryCopied(true);
                    window.setTimeout(() => setRecoveryCopied(false), 2000);
                  });
                }}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
                {recoveryCopied ? 'Copied' : 'Copy Link'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
