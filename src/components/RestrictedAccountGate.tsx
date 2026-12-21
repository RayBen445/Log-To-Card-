import React, { useEffect, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Loader2,
  LogOut,
  RefreshCw,
  Send,
  ShieldAlert,
} from 'lucide-react';
import {
  AppealRecord,
  apiGetMyAppeals,
  apiSubmitAppeal,
  ServerUser,
} from '../services/cardRepository';

interface RestrictedAccountGateProps {
  user: ServerUser;
  token: string;
  onRefreshAccount: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const RestrictedAccountGate: React.FC<RestrictedAccountGateProps> = ({
  user,
  token,
  onRefreshAccount,
  onSignOut,
}) => {
  const [appeals, setAppeals] = useState<AppealRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isBanned = user.accountStatus === 'banned';
  const hasPendingAppeal = appeals.some((a) => a.status === 'pending');

  useEffect(() => {
    let active = true;
    setLoading(true);
    void apiGetMyAppeals(token)
      .then((list) => {
        if (active) setAppeals(list);
      })
      .catch(() => {
        if (active) setAppeals([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = message.trim();
    if (trimmed.length < 10) {
      setError('Please write at least 10 characters explaining your appeal.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const created = await apiSubmitAppeal(token, trimmed);
      setAppeals((prev) => [created, ...prev]);
      setMessage('');
      setNotice('Your appeal has been sent to the administrator for review.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit your appeal.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshAccount();
      const list = await apiGetMyAppeals(token);
      setAppeals(list);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-zinc-50 px-4 py-12 text-zinc-950 dark:bg-[#09090B] dark:text-white flex items-center justify-center">
      <div className="w-full max-w-xl rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-[#27272A] dark:bg-[#121215] sm:p-8 space-y-6">
        <div className="flex items-start gap-4">
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
              isBanned
                ? 'bg-red-500/10 text-red-600 dark:text-red-400'
                : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
            }`}
          >
            {isBanned ? <Ban className="h-6 w-6" /> : <ShieldAlert className="h-6 w-6" />}
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
              {isBanned ? 'Account banned' : 'Account suspended'}
            </h1>
            <p className="mt-1 text-xs font-mono text-zinc-500">
              @{user.username} · {user.email}
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-700 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 space-y-2">
          <p className="font-medium text-zinc-950 dark:text-white">
            {user.moderationReason ||
              (isBanned
                ? 'Your account has been permanently banned by an administrator.'
                : 'Your account is currently suspended pending review.')}
          </p>
          {user.autoSuspended && (
            <p className="text-xs text-zinc-500">
              This suspension was triggered automatically after reaching 15 community reports. You can submit an appeal below so an administrator can review it.
            </p>
          )}
          {!isBanned && user.suspendedUntilMs && (
            <p className="text-xs text-zinc-500">
              Scheduled to end: {new Date(user.suspendedUntilMs).toLocaleString()}
            </p>
          )}
        </div>

        {error && (
          <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </p>
        )}

        {!hasPendingAppeal ? (
          <form onSubmit={(event) => void handleSubmit(event)} className="space-y-3">
            <label
              htmlFor="appeal-message"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Submit an appeal request
            </label>
            <textarea
              id="appeal-message"
              rows={4}
              minLength={10}
              maxLength={1200}
              required
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Explain why your account should be reviewed and reinstated..."
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-950 placeholder:text-zinc-400 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {submitting ? 'Submitting appeal...' : 'Submit appeal'}
            </button>
          </form>
        ) : (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-300">
            Your appeal is pending review by an administrator. Check back here for updates.
          </div>
        )}

        {!loading && appeals.length > 0 && (
          <div className="space-y-2 border-t border-zinc-200 pt-4 dark:border-[#27272A]">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
              Your appeals
            </h2>
            {appeals.map((appeal) => (
              <div
                key={appeal.id}
                className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs dark:border-[#27272A] dark:bg-[#09090B] space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono uppercase font-semibold text-zinc-700 dark:text-zinc-300">
                    {appeal.status}
                  </span>
                  <span className="text-[11px] text-zinc-500">
                    {new Date(appeal.createdAtMs).toLocaleDateString()}
                  </span>
                </div>
                <p className="text-zinc-600 dark:text-zinc-300">{appeal.message}</p>
                {appeal.adminNote && (
                  <p className="pt-1 text-zinc-500">Admin note: {appeal.adminNote}</p>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-4 dark:border-[#27272A]">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefresh()}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-[#27272A] dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Check status
          </button>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-[#27272A] dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
};
