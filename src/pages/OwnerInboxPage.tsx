import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCheck,
  Gift,
  Inbox,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  Settings,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import { AppSelect } from '../components/AppSelect';
import { OwnerCreditsAdmin } from '../components/OwnerCreditsAdmin';
import {
  apiDeleteOwnerMessage,
  apiGetFeedback,
  apiGetOwnerMessages,
  apiMarkAllOwnerMessagesRead,
  apiPublishChangelog,
  apiReplyOwnerMessage,
  apiUpdateOwnerMessage,
} from '../services/cardRepository';
import {
  CARD_FONTS,
  CARD_THEMES,
  CardFontId,
  CardThemeId,
  FeedbackItem,
  FeedbackStatus,
  OwnerMessage,
} from '../types/card';

interface OwnerInboxPageProps {
  isSignedIn: boolean;
  isOwner: boolean;
  embedded?: boolean;
  getToken: () => Promise<string | null>;
  onEntitlementsUpdated: () => Promise<void>;
  onUnreadCountChange?: (count: number) => void;
  onOpenCreatorProfile: (username: string) => void;
  onNavigateFeedback: () => void;
  onNavigateStudio: () => void;
  onNavigateSignIn: () => void;
}

type InboxFilter = 'all' | 'unread' | 'direct' | 'feedback' | 'support';

export const OwnerInboxPage: React.FC<OwnerInboxPageProps> = ({
  isSignedIn,
  isOwner,
  embedded = false,
  getToken,
  onEntitlementsUpdated,
  onUnreadCountChange,
  onOpenCreatorProfile,
  onNavigateFeedback,
  onNavigateStudio,
  onNavigateSignIn,
}) => {
  const [adminTab, setAdminTab] = useState<'inbox' | 'codes' | 'config'>('inbox');
  const [messages, setMessages] = useState<OwnerMessage[]>([]);
  const [feedbackItems, setFeedbackItems] = useState<FeedbackItem[]>([]);
  const [recipientEmail, setRecipientEmail] = useState('oladoyeheritage445@gmail.com');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  // Publish Changelog -> Auto Public Explore Card
  const [showChangelogForm, setShowChangelogForm] = useState(false);
  const [clVersion, setClVersion] = useState('');
  const [clTitle, setClTitle] = useState('');
  const [clSummary, setClSummary] = useState('');
  const [clTheme, setClTheme] = useState<CardThemeId>('pro-obsidian-brass');
  const [clFont, setClFont] = useState<CardFontId>('fraunces');
  const [publishingChangelog, setPublishingChangelog] = useState(false);
  const [changelogNotice, setChangelogNotice] = useState<string | null>(null);

  const loadInbox = useCallback(
    async (silent = false) => {
      if (!isSignedIn || !isOwner) {
        setMessages([]);
        setLoading(false);
        return;
      }
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const token = await getToken();
        if (!token) {
          setMessages([]);
          return;
        }
        const [inboxRes, feedbackRes] = await Promise.all([
          apiGetOwnerMessages(token),
          apiGetFeedback().catch(() => [] as FeedbackItem[]),
        ]);
        setMessages(inboxRes.messages);
        if (inboxRes.recipientEmail) {
          setRecipientEmail(inboxRes.recipientEmail);
        }
        setFeedbackItems(feedbackRes);
        onUnreadCountChange?.(
          inboxRes.messages.filter((m) => m.status === 'unread').length
        );
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Unable to load Founder Inbox messages.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [getToken, isOwner, isSignedIn, onUnreadCountChange]
  );

  useEffect(() => {
    void loadInbox(false);
  }, [loadInbox]);

  const syncUnread = useCallback(
    (nextList: OwnerMessage[]) => {
      onUnreadCountChange?.(
        nextList.filter((m) => m.status === 'unread').length
      );
    },
    [onUnreadCountChange]
  );

  const stats = useMemo(() => {
    const unread = messages.filter((m) => m.status === 'unread').length;
    const directAndSupport = messages.filter(
      (m) => m.source === 'direct' || m.source === 'support'
    ).length;
    const replied = messages.filter((m) => m.status === 'replied').length;
    return {
      total: messages.length,
      unread,
      directAndSupport,
      replied,
    };
  }, [messages]);

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return messages.filter((msg) => {
      if (filter === 'unread' && msg.status !== 'unread') return false;
      if (filter === 'direct' && msg.source !== 'direct') return false;
      if (filter === 'feedback' && msg.source !== 'feedback') return false;
      if (filter === 'support' && msg.source !== 'support') return false;
      if (q) {
        const haystack = [
          msg.title,
          msg.body,
          msg.senderUsername,
          msg.senderEmail || '',
          msg.category,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [messages, filter, searchQuery]);

  const handleToggleRead = async (msg: OwnerMessage) => {
    const token = await getToken();
    if (!token) return;
    setBusyId(msg.id);
    setError(null);
    try {
      const updated = await apiUpdateOwnerMessage(token, msg.id, {
        status: msg.status === 'unread' ? 'read' : 'unread',
      });
      setMessages((prev) => {
        const next = prev.map((m) => (m.id === updated.id ? updated : m));
        syncUnread(next);
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update message.');
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateRoadmapStatus = async (
    msg: OwnerMessage,
    feedbackStatus: FeedbackStatus
  ) => {
    const token = await getToken();
    if (!token) return;
    setBusyId(msg.id);
    setError(null);
    try {
      const updated = await apiUpdateOwnerMessage(token, msg.id, {
        status: msg.status === 'unread' ? 'read' : msg.status,
        feedbackStatus,
      });
      setMessages((prev) => {
        const next = prev.map((m) => (m.id === updated.id ? updated : m));
        syncUnread(next);
        return next;
      });
      if (msg.feedbackId) {
        setFeedbackItems((prev) =>
          prev.map((it) =>
            it.id === msg.feedbackId ? { ...it, status: feedbackStatus } : it
          )
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update roadmap status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReply = async (e: React.FormEvent, msgId: string) => {
    e.preventDefault();
    const reply = (replyDrafts[msgId] || '').trim();
    if (!reply) return;
    const token = await getToken();
    if (!token) return;
    setBusyId(msgId);
    setError(null);
    try {
      const res = await apiReplyOwnerMessage(token, msgId, reply);
      setMessages((prev) => {
        const next = prev.map((m) => (m.id === res.message.id ? res.message : m));
        syncUnread(next);
        return next;
      });
      if (res.feedbackItem) {
        setFeedbackItems((prev) =>
          prev.map((it) => (it.id === res.feedbackItem!.id ? res.feedbackItem! : it))
        );
      }
      setReplyDrafts((prev) => ({ ...prev, [msgId]: '' }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save reply.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    const token = await getToken();
    if (!token) return;
    setBusyId(msgId);
    setError(null);
    try {
      await apiDeleteOwnerMessage(token, msgId);
      setMessages((prev) => {
        const next = prev.filter((m) => m.id !== msgId);
        syncUnread(next);
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete message.');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    const token = await getToken();
    if (!token) return;
    setMarkingAll(true);
    setError(null);
    try {
      const next = await apiMarkAllOwnerMessagesRead(token);
      setMessages(next);
      syncUnread(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not mark messages read.');
    } finally {
      setMarkingAll(false);
    }
  };

  const handlePublishChangelog = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = await getToken();
    if (!token) return;
    setPublishingChangelog(true);
    setError(null);
    setChangelogNotice(null);
    try {
      const res = await apiPublishChangelog(token, {
        version: clVersion.trim(),
        title: clTitle.trim(),
        summary: clSummary.trim(),
        theme: clTheme,
        font: clFont,
      });
      setChangelogNotice(
        `Published ${res.release.version} to Changelog and automatically posted its Announcement Card to public Explore.`
      );
      setClVersion('');
      setClTitle('');
      setClSummary('');
      setShowChangelogForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish changelog.');
    } finally {
      setPublishingChangelog(false);
    }
  };

  // Hard client-side gate: never show inbox UI or data to anyone other than oladoyeheritage445@gmail.com
  if (!isSignedIn || !isOwner) {
    return (
      <section className="mx-auto w-full max-w-xl px-4 py-12 sm:px-6 sm:py-20">
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 sm:p-10 text-center dark:border-[#27272A] dark:bg-[#121215]">
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
            Private Founder Page
          </h1>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            This in-app inbox is strictly restricted to the LogToCard owner account.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {!isSignedIn ? (
              <button
                type="button"
                onClick={onNavigateSignIn}
                className="min-h-[42px] rounded-lg bg-[#09090B] px-5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer"
              >
                Sign in
              </button>
            ) : (
              <button
                type="button"
                onClick={onNavigateStudio}
                className="min-h-[42px] rounded-lg bg-[#09090B] px-5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer"
              >
                Return to Studio
              </button>
            )}
            <button
              type="button"
              onClick={onNavigateFeedback}
              className="min-h-[42px] rounded-lg border border-zinc-200 bg-zinc-50 px-5 py-2 text-xs sm:text-sm font-medium text-zinc-800 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 cursor-pointer"
            >
              Public Feedback Board
            </button>
          </div>
        </div>
      </section>
    );
  }

  const WrapperTag = embedded ? 'div' : 'section';
  const wrapperClass = embedded
    ? 'space-y-5'
    : 'mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-12';

  return (
    <WrapperTag className={wrapperClass}>
      {!embedded ? (
        <>
          {/* Standalone Header */}
          <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-200 pb-5 dark:border-[#27272A]">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 mb-1">
                <Inbox className="h-3.5 w-3.5" />
                <span>Private In-App Inbox · {recipientEmail}</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                Founder Inbox
              </h1>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                All direct messages, community feedback submissions, and support requests routed straight into your workspace.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowChangelogForm((v) => !v)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Publish Changelog Card
              </button>
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void loadInbox(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                disabled={markingAll || stats.unread === 0}
                onClick={() => void handleMarkAllRead()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#09090B] px-3.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark All Read
              </button>
            </div>
          </div>

          {/* Standalone Sub-navigation Tabs */}
          <div className="mb-6 flex flex-wrap items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-[#27272A] dark:bg-[#121215]">
            {(
              [
                { id: 'inbox', label: 'Founder Inbox', Icon: Inbox },
                { id: 'codes', label: 'Redeem Codes & Credits', Icon: Gift },
                { id: 'config', label: 'Platform Config', Icon: Settings },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setAdminTab(id)}
                className={`inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  adminTab === id
                    ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <Inbox className="h-3.5 w-3.5 shrink-0" />
            <span>Routed to {recipientEmail}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowChangelogForm((v) => !v)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Publish Changelog Card
            </button>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void loadInbox(true)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              disabled={markingAll || stats.unread === 0}
              onClick={() => void handleMarkAllRead()}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#09090B] px-3.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark All Read
            </button>
          </div>
        </div>
      )}

      {!embedded && adminTab !== 'inbox' ? (
        <OwnerCreditsAdmin
          getToken={getToken}
          mode={adminTab === 'codes' ? 'codes' : 'config'}
          onEntitlementsUpdated={onEntitlementsUpdated}
        />
      ) : (
        <>
      {changelogNotice && (
        <div className="mb-5 flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-xs font-medium text-zinc-900 dark:border-[#27272A] dark:bg-[#121215] dark:text-white">
          <Check className="h-4 w-4 shrink-0" />
          <span>{changelogNotice}</span>
        </div>
      )}

      {showChangelogForm && (
        <form
          onSubmit={(e) => void handlePublishChangelog(e)}
          className="mb-6 rounded-2xl border border-zinc-200 bg-white p-5 space-y-4 dark:border-[#27272A] dark:bg-[#121215]"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                Publish Release to Changelog &amp; Public Explore
              </h2>
              <p className="text-xs text-zinc-500">
                Adds a new release to Documentation → Changelog and auto-generates a public Announcement Card under @logtocard.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              maxLength={20}
              value={clVersion}
              onChange={(e) => setClVersion(e.target.value)}
              placeholder="Version (e.g. v2.9)"
              className="min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm font-mono text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
            />
            <input
              type="text"
              maxLength={120}
              value={clTitle}
              onChange={(e) => setClTitle(e.target.value)}
              placeholder="Release title (e.g. Live Collaborator Cursors)"
              className="sm:col-span-2 min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
            />
          </div>

          <textarea
            rows={2}
            maxLength={500}
            value={clSummary}
            onChange={(e) => setClSummary(e.target.value)}
            placeholder="Summary of what shipped (shown on both Changelog and the generated public Explore card)..."
            className="w-full rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <AppSelect
              value={clTheme}
              onChange={(e) => setClTheme(e.target.value as CardThemeId)}
              aria-label="Changelog card theme"
              menuTitle="Changelog card theme"
              className="min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
            >
              {Object.values(CARD_THEMES).map((t) => (
                <option key={t.id} value={t.id}>
                  Theme: {t.name}
                </option>
              ))}
            </AppSelect>
            <AppSelect
              value={clFont}
              onChange={(e) => setClFont(e.target.value as CardFontId)}
              aria-label="Changelog card font"
              menuTitle="Changelog card font"
              className="min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
            >
              {CARD_FONTS.map((f) => (
                <option key={f.id} value={f.id}>
                  Font: {f.label}
                </option>
              ))}
            </AppSelect>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowChangelogForm(false)}
              className="min-h-[38px] rounded-lg border border-zinc-200 px-3.5 text-xs font-medium text-zinc-600 dark:border-[#27272A] dark:text-zinc-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={publishingChangelog}
              className="min-h-[38px] rounded-lg bg-[#09090B] px-4 text-xs font-semibold text-white dark:bg-white dark:text-[#09090B] cursor-pointer disabled:opacity-60"
            >
              {publishingChangelog ? 'Publishing...' : 'Publish to Changelog & Explore'}
            </button>
          </div>
        </form>
      )}

      {/* Summary Metrics */}
      <div className="mb-6 grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#121215]">
          <div className="text-[11px] font-medium text-zinc-500">Total Messages</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-zinc-950 dark:text-white">
            {stats.total}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#121215]">
          <div className="text-[11px] font-medium text-zinc-500">Unread</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-zinc-950 dark:text-white">
            {stats.unread}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#121215]">
          <div className="text-[11px] font-medium text-zinc-500">Direct &amp; Support</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-zinc-950 dark:text-white">
            {stats.directAndSupport}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#121215]">
          <div className="text-[11px] font-medium text-zinc-500">Replied</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-zinc-950 dark:text-white">
            {stats.replied}
          </div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-100 p-1 dark:border-[#27272A] dark:bg-[#121215]">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'unread', label: `Unread (${stats.unread})` },
              { id: 'direct', label: 'Direct' },
              { id: 'feedback', label: 'Feedback' },
              { id: 'support', label: 'Support' },
            ] as { id: InboxFilter; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[32px] rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                filter === tab.id
                  ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search sender, subject, text..."
            aria-label="Search inbox messages"
            className="w-full min-h-[36px] rounded-lg border border-zinc-200 bg-white pl-8 pr-3 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#121215] dark:text-white"
          />
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-zinc-300 bg-zinc-50 px-3.5 py-2 text-xs font-medium text-zinc-900 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200"
        >
          {error}
        </p>
      )}

      {/* Message Feed */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-20 text-sm text-zinc-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading your Founder Inbox...
        </div>
      ) : filteredMessages.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-200 bg-zinc-50/50 p-12 text-center dark:border-[#27272A] dark:bg-[#121215]/40">
          <Mail className="mx-auto mb-3 h-6 w-6 text-zinc-400" />
          <p className="text-sm font-medium text-zinc-950 dark:text-white">
            {messages.length === 0
              ? 'No messages in your Founder Inbox yet.'
              : 'No messages match the current filter.'}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Feedback posts, direct notes, and support inquiries sent by LogToCard users appear here instantly.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredMessages.map((msg) => {
            const linkedFeedback = msg.feedbackId
              ? feedbackItems.find((f) => f.id === msg.feedbackId)
              : undefined;
            const isBusy = busyId === msg.id;

            return (
              <article
                key={msg.id}
                className={`min-w-0 overflow-hidden rounded-2xl border p-4 sm:p-5 space-y-3 transition-colors ${
                  msg.status === 'unread'
                    ? 'border-zinc-950 bg-white shadow-sm dark:border-white/50 dark:bg-[#121215]'
                    : 'border-zinc-200 bg-white/80 dark:border-[#27272A] dark:bg-[#121215]/70'
                }`}
              >
                {/* Meta Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-zinc-500">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-zinc-100 px-2 py-0.5 uppercase font-semibold text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100">
                      {msg.source}
                    </span>
                    <span className="uppercase">{msg.category}</span>
                    <span>·</span>
                    {msg.senderUserId ? (
                      <button
                        type="button"
                        onClick={() => onOpenCreatorProfile(msg.senderUsername)}
                        className="inline-flex items-center gap-1 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                      >
                        <User className="h-3 w-3" />@{msg.senderUsername}
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <User className="h-3 w-3" />@{msg.senderUsername}
                      </span>
                    )}
                    {msg.senderEmail && (
                      <>
                        <span>·</span>
                        <span className="break-all">{msg.senderEmail}</span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`uppercase font-semibold ${
                        msg.status === 'unread'
                          ? 'text-zinc-950 dark:text-white'
                          : 'text-zinc-500'
                      }`}
                    >
                      {msg.status}
                    </span>
                    <span>·</span>
                    <span>{new Date(msg.createdAtMs).toLocaleString()}</span>
                  </div>
                </div>

                {/* Title & Body */}
                <div>
                  <h2 className="break-words text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                    {msg.title}
                  </h2>
                  <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                    {msg.body}
                  </p>
                </div>

                {/* Existing Founder Reply */}
                {msg.ownerReply && (
                  <div className="min-w-0 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-800 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-zinc-500 mb-1">
                      <span className="inline-flex items-center gap-1 text-zinc-900 dark:text-zinc-100">
                        <Check className="h-3 w-3 shrink-0" />
                        Your Reply
                      </span>
                      {msg.repliedAtMs && (
                        <span>{new Date(msg.repliedAtMs).toLocaleString()}</span>
                      )}
                    </div>
                    <p className="break-words">{msg.ownerReply}</p>
                  </div>
                )}

                {/* Actions & Reply */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-zinc-200 pt-3 dark:border-[#27272A]">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleRead(msg)}
                      className="min-h-[34px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                    >
                      {msg.status === 'unread' ? 'Mark Read' : 'Mark Unread'}
                    </button>

                    {linkedFeedback && (
                      <AppSelect
                        aria-label="Roadmap status"
                        menuTitle="Roadmap status"
                        disabled={isBusy}
                        value={linkedFeedback.status}
                        onChange={(e) =>
                          void handleUpdateRoadmapStatus(
                            msg,
                            e.target.value as FeedbackStatus
                          )
                        }
                        className="min-h-[34px] rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-medium text-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white cursor-pointer"
                      >
                        <option value="open">Roadmap: Open</option>
                        <option value="planned">Roadmap: Planned</option>
                        <option value="shipped">Roadmap: Shipped</option>
                      </AppSelect>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDeleteMessage(msg.id)}
                      aria-label={`Delete message "${msg.title}"`}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-medium text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-400 dark:hover:text-white cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </div>

                  <form
                    onSubmit={(e) => void handleReply(e, msg.id)}
                    className="flex w-full min-w-0 sm:w-auto sm:flex-1 max-w-md items-center gap-1.5"
                  >
                    <input
                      type="text"
                      maxLength={500}
                      value={replyDrafts[msg.id] || ''}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({
                          ...prev,
                          [msg.id]: e.target.value,
                        }))
                      }
                      placeholder={
                        linkedFeedback
                          ? 'Reply (posts to thread & notifies user)...'
                          : 'Reply (notifies user in-app)...'
                      }
                      className="flex-1 min-h-[34px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={isBusy}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#09090B] px-3 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer disabled:opacity-50"
                    >
                      <Send className="h-3 w-3" />
                      Reply
                    </button>
                  </form>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="mt-8 flex items-center justify-between border-t border-zinc-200 pt-5 text-xs text-zinc-500 dark:border-[#27272A]">
        <span className="inline-flex items-center gap-1.5">
          <MessageSquare className="h-3.5 w-3.5" />
          Visible strictly to {recipientEmail}
        </span>
        <button
          type="button"
          onClick={onNavigateFeedback}
          className="font-medium text-zinc-900 underline underline-offset-4 dark:text-zinc-200 cursor-pointer"
        >
          View Public Feedback Board
        </button>
      </div>
        </>
      )}
    </WrapperTag>
  );
};
