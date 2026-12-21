import React, { useEffect, useState } from 'react';
import { Bell, Inbox, Layers, Send, ShieldAlert, ShieldCheck } from 'lucide-react';
import { OwnerModerationPanel } from '../components/OwnerModerationPanel';
import { apiOwnerSendAnnouncement } from '../services/creditsApi';
import { BackgroundLibraryAdminPage } from './BackgroundLibraryAdminPage';
import { OwnerInboxPage } from './OwnerInboxPage';

type AdminTab = 'inbox' | 'moderation' | 'backgrounds' | 'announcements';

interface AdminPageProps {
  isSignedIn: boolean;
  isOwner: boolean;
  currentUserId?: string | null;
  getToken: () => Promise<string | null>;
  initialTab?: AdminTab;
  unreadOwnerCount: number;
  onUnreadCountChange: (count: number) => void;
  onOpenCreatorProfile: (username: string) => void;
  onNavigateFeedback: () => void;
  onNavigateStudio: () => void;
  onNavigateSignIn: () => void;
  onEntitlementsUpdated: () => Promise<void>;
}

export const AdminPage: React.FC<AdminPageProps> = ({
  isSignedIn,
  isOwner,
  currentUserId,
  getToken,
  initialTab = 'inbox',
  unreadOwnerCount,
  onUnreadCountChange,
  onOpenCreatorProfile,
  onNavigateFeedback,
  onNavigateStudio,
  onNavigateSignIn,
  onEntitlementsUpdated,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab);
  const [announcementTarget, setAnnouncementTarget] = useState<'all' | 'users'>('all');
  const [announcementIdentifiers, setAnnouncementIdentifiers] = useState('');
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementMessage, setAnnouncementMessage] = useState('');
  const [sendingAnnouncement, setSendingAnnouncement] = useState(false);
  const [announcementError, setAnnouncementError] = useState<string | null>(null);
  const [announcementNotice, setAnnouncementNotice] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const handleSendAnnouncement = async (event: React.FormEvent) => {
    event.preventDefault();
    const token = await getToken();
    if (!token) {
      setAnnouncementError('Admin session token unavailable.');
      return;
    }
    const identifiers = announcementIdentifiers
      .split(/[,\n]/)
      .map((identifier) => identifier.trim())
      .filter(Boolean);
    setSendingAnnouncement(true);
    setAnnouncementError(null);
    setAnnouncementNotice(null);
    try {
      const result = await apiOwnerSendAnnouncement(token, {
        target: announcementTarget,
        title: announcementTitle.trim(),
        message: announcementMessage.trim(),
        identifiers: announcementTarget === 'users' ? identifiers : undefined,
      });
      setAnnouncementNotice(
        `Announcement sent to ${result.recipientCount} user${result.recipientCount === 1 ? '' : 's'}.`
      );
      setAnnouncementTitle('');
      setAnnouncementMessage('');
      setAnnouncementIdentifiers('');
    } catch (error) {
      setAnnouncementError(
        error instanceof Error ? error.message : 'Could not send announcement.'
      );
    } finally {
      setSendingAnnouncement(false);
    }
  };

  if (!isSignedIn || !isOwner) {
    return (
      <section className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6 sm:py-16">
        <div className="rounded-3xl border border-zinc-200 bg-white p-7 text-center dark:border-[#27272A] dark:bg-[#121215] sm:p-10">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-700 dark:bg-[#09090B] dark:text-zinc-200">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <h1 className="mt-5 text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
            Administrator access required
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-zinc-600 dark:text-zinc-400">
            The Admin workspace is restricted to the designated owner account.
          </p>
          {!isSignedIn && (
            <button
              type="button"
              onClick={onNavigateSignIn}
              className="mt-6 min-h-11 rounded-xl bg-zinc-950 px-5 text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200"
            >
              Sign in
            </button>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-7 sm:px-6 sm:py-10">
      <header className="mb-6 flex flex-col gap-5 rounded-3xl border border-zinc-200 bg-zinc-50 p-5 dark:border-[#27272A] dark:bg-[#121215] sm:flex-row sm:items-end sm:justify-between sm:p-8">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500">
            <ShieldCheck className="h-4 w-4" />
            Private workspace
          </div>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-4xl">
            Admin
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-600 dark:text-zinc-400">
            Manage safety reports, bans, appeals, the founder inbox, redeem codes, and background library in one place.
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-white px-4 py-3 dark:border-[#27272A] dark:bg-[#09090B]">
          <div className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
            Access
          </div>
          <div className="mt-1 text-sm font-semibold text-zinc-950 dark:text-white">
            Owner verified
          </div>
        </div>
      </header>

      <nav
        aria-label="Admin sections"
        className="mb-6 flex flex-wrap gap-1 rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-[#27272A] dark:bg-[#09090B]"
      >
        {(
          [
            { id: 'inbox', label: 'Inbox & Management', Icon: Inbox },
            { id: 'moderation', label: 'Reports & Moderation', Icon: ShieldAlert },
            { id: 'backgrounds', label: 'Background Library', Icon: Layers },
            { id: 'announcements', label: 'Announcements', Icon: Bell },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={activeTab === id ? 'page' : undefined}
            onClick={() => setActiveTab(id)}
            className={`inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg px-4 text-xs font-semibold transition-colors ${
              activeTab === id
                ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
            {id === 'inbox' && unreadOwnerCount > 0 && (
              <span className="rounded-full bg-zinc-950 px-2 py-0.5 font-mono text-[10px] text-white dark:bg-white dark:text-[#09090B]">
                {unreadOwnerCount}
              </span>
            )}
          </button>
        ))}
      </nav>

      {activeTab === 'inbox' ? (
        <OwnerInboxPage
          isSignedIn={isSignedIn}
          isOwner={isOwner}
          getToken={getToken}
          onEntitlementsUpdated={onEntitlementsUpdated}
          onUnreadCountChange={onUnreadCountChange}
          onOpenCreatorProfile={onOpenCreatorProfile}
          onNavigateFeedback={onNavigateFeedback}
          onNavigateStudio={onNavigateStudio}
          onNavigateSignIn={onNavigateSignIn}
        />
      ) : activeTab === 'moderation' ? (
        <OwnerModerationPanel
          getToken={getToken}
          currentUserId={currentUserId}
          onOpenCreatorProfile={onOpenCreatorProfile}
        />
      ) : activeTab === 'backgrounds' ? (
        <BackgroundLibraryAdminPage getToken={getToken} />
      ) : (
        <form
          onSubmit={(event) => void handleSendAnnouncement(event)}
          className="rounded-3xl border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#121215] sm:p-7"
        >
          <div className="mb-5 flex items-start gap-3 border-b border-zinc-200 pb-4 dark:border-[#27272A]">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-700 dark:bg-[#09090B] dark:text-zinc-200">
              <Bell className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
                Send an announcement
              </h2>
              <p className="mt-1 text-xs leading-5 text-zinc-500">
                Announcements appear as notifications in users’ Credits wallet.
              </p>
            </div>
          </div>
          {announcementError && (
            <p role="alert" className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-800 dark:text-amber-200">
              {announcementError}
            </p>
          )}
          {announcementNotice && (
            <p role="status" className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs text-emerald-700 dark:text-emerald-300">
              {announcementNotice}
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="announcement-audience" className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Audience
              </label>
              <select
                id="announcement-audience"
                value={announcementTarget}
                onChange={(event) =>
                  setAnnouncementTarget(event.target.value as 'all' | 'users')
                }
                className="min-h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              >
                <option value="all">All users</option>
                <option value="users">Selected users</option>
              </select>
            </div>
            {announcementTarget === 'users' && (
              <div>
                <label htmlFor="announcement-recipients" className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Usernames or emails
                </label>
                <input
                  id="announcement-recipients"
                  required
                  value={announcementIdentifiers}
                  onChange={(event) => setAnnouncementIdentifiers(event.target.value)}
                  placeholder="@username, person@example.com"
                  className="min-h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                />
              </div>
            )}
            <div className="sm:col-span-2">
              <label htmlFor="announcement-title" className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Title
              </label>
              <input
                id="announcement-title"
                required
                minLength={2}
                maxLength={120}
                value={announcementTitle}
                onChange={(event) => setAnnouncementTitle(event.target.value)}
                className="min-h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="announcement-message" className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Message
              </label>
              <textarea
                id="announcement-message"
                required
                minLength={2}
                maxLength={400}
                rows={5}
                value={announcementMessage}
                onChange={(event) => setAnnouncementMessage(event.target.value)}
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
              />
            </div>
          </div>
          <div className="mt-5 flex justify-end">
            <button
              type="submit"
              disabled={sendingAnnouncement}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-zinc-950 px-5 text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              {sendingAnnouncement ? 'Sending...' : 'Send announcement'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
};
