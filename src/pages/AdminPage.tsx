import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  Bell,
  Clapperboard,
  Gift,
  Inbox,
  Layers,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { AppSelect } from '../components/AppSelect';
import { OwnerCreditsAdmin } from '../components/OwnerCreditsAdmin';
import { OwnerModerationPanel } from '../components/OwnerModerationPanel';
import { OwnerOfficialAccountPanel } from '../components/OwnerOfficialAccountPanel';
import { PromoStudioPanel } from '../components/PromoStudioPanel';
import { apiOwnerSendAnnouncement } from '../services/creditsApi';
import { AdminTab } from '../types/routes';
import {
  canAccessAdminTab,
  getDefaultAdminTabForRole,
  ROLE_META,
  type UserRole,
} from '../types/roles';
import { BackgroundLibraryAdminPage } from './BackgroundLibraryAdminPage';
import { OwnerInboxPage } from './OwnerInboxPage';

interface AdminPageProps {
  isSignedIn: boolean;
  isOwner: boolean;
  userRole?: UserRole;
  currentUserId?: string | null;
  getToken: () => Promise<string | null>;
  initialTab?: AdminTab;
  unreadOwnerCount: number;
  onUnreadCountChange: (count: number) => void;
  onChangeTab?: (tab: AdminTab) => void;
  onCreateScratchFromCode?: (params: {
    code: string;
    creditReward: number;
    note?: string;
  }) => void;
  onOpenCreatorProfile: (username: string) => void;
  onNavigateFeedback: () => void;
  onNavigateStudio: () => void;
  onNavigateSignIn: () => void;
  onEntitlementsUpdated: () => Promise<void>;
}

interface AdminNavGroup {
  group: string;
  items: {
    id: AdminTab;
    label: string;
    description: string;
    Icon: React.ComponentType<{ className?: string }>;
  }[];
}

const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    group: 'Operations',
    items: [
      {
        id: 'inbox',
        label: 'Founder Inbox',
        description: 'Direct feedback, support messages, and public changelog publishing.',
        Icon: Inbox,
      },
      {
        id: 'moderation',
        label: 'Reports & Moderation',
        description: 'Safety reports, user appeals, verified creators, and official teams.',
        Icon: ShieldAlert,
      },
    ],
  },
  {
    group: 'Economy & Assets',
    items: [
      {
        id: 'codes',
        label: 'Redeem Codes & Credits',
        description: 'Generate credit drops, send redeem codes as scratch cards, and audit ledger adjustments.',
        Icon: Gift,
      },
      {
        id: 'backgrounds',
        label: 'Background Library',
        description: 'Upload, categorize, and publish curated R2 studio backdrops.',
        Icon: Layers,
      },
      {
        id: 'promo-studio',
        label: 'Promo Studio',
        description: 'Create and export code-built ad images and motion-graphic videos for social campaigns.',
        Icon: Clapperboard,
      },
    ],
  },
  {
    group: 'Platform',
    items: [
      {
        id: 'official',
        label: 'Official Account',
        description: 'Manage the @logtocard logo, cover, bio, links, and team affiliations.',
        Icon: BadgeCheck,
      },
      {
        id: 'config',
        label: 'Platform Config',
        description: 'Retention rules, credit pricing, Pro trials, and owner access settings.',
        Icon: Settings,
      },
      {
        id: 'announcements',
        label: 'Announcements',
        description: 'Broadcast notifications to all creators or targeted user handles.',
        Icon: Bell,
      },
    ],
  },
];

export const AdminPage: React.FC<AdminPageProps> = ({
  isSignedIn,
  isOwner,
  userRole = 'owner',
  currentUserId,
  getToken,
  initialTab = 'inbox',
  unreadOwnerCount,
  onUnreadCountChange,
  onChangeTab,
  onCreateScratchFromCode,
  onOpenCreatorProfile,
  onNavigateFeedback,
  onNavigateStudio,
  onNavigateSignIn,
  onEntitlementsUpdated,
}) => {
  const effectiveRole: UserRole = isOwner ? userRole : 'user';
  const isPrimaryOwner = effectiveRole === 'owner';
  const visibleNavGroups = ADMIN_NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => canAccessAdminTab(effectiveRole, item.id)),
  })).filter((group) => group.items.length > 0);
  const safeInitialTab = canAccessAdminTab(effectiveRole, initialTab)
    ? initialTab
    : getDefaultAdminTabForRole(effectiveRole);
  const [activeTab, setActiveTab] = useState<AdminTab>(safeInitialTab);
  const [announcementTarget, setAnnouncementTarget] = useState<'all' | 'users'>(
    isPrimaryOwner ? 'all' : 'users'
  );
  const [announcementIdentifiers, setAnnouncementIdentifiers] = useState('');
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementMessage, setAnnouncementMessage] = useState('');
  const [sendingAnnouncement, setSendingAnnouncement] = useState(false);
  const [announcementError, setAnnouncementError] = useState<string | null>(null);
  const [announcementNotice, setAnnouncementNotice] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(
      canAccessAdminTab(effectiveRole, initialTab)
        ? initialTab
        : getDefaultAdminTabForRole(effectiveRole)
    );
  }, [initialTab, effectiveRole]);

  const handleSelectTab = (nextTab: AdminTab) => {
    setActiveTab(nextTab);
    onChangeTab?.(nextTab);
  };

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
        <div className="rounded-2xl border border-zinc-200 bg-white p-7 text-center dark:border-[#27272A] dark:bg-[#121215] sm:p-10">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <h1 className="mt-5 font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
            Administrator access required
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-zinc-600 dark:text-zinc-400">
            The Admin console is restricted to the designated owner account.
          </p>
          {!isSignedIn && (
            <button
              type="button"
              onClick={onNavigateSignIn}
              className="mt-6 min-h-11 rounded-xl bg-zinc-950 px-5 text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
            >
              Sign in
            </button>
          )}
        </div>
      </section>
    );
  }

  const activeMeta =
    ADMIN_NAV_GROUPS.flatMap((group) => group.items).find(
      (item) => item.id === activeTab
    ) || ADMIN_NAV_GROUPS[0].items[0];

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
      {/* Unified Console Workspace Header */}
      <header className="mb-6 flex flex-col gap-3 border-b border-zinc-200 pb-5 dark:border-[#27272A] sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Admin Console</span>
            <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">/</span>
            <span className="text-zinc-900 dark:text-zinc-200">{activeMeta.label}</span>
          </div>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-3xl">
            {activeMeta.label}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-zinc-600 dark:text-zinc-400">
            {activeMeta.description}
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400 shrink-0">
          <span className="font-mono tabular-nums">
            Unread inbox: <strong className="text-zinc-950 dark:text-white">{unreadOwnerCount}</strong>
          </span>
          <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">·</span>
          <span className="font-medium text-zinc-900 dark:text-zinc-200 whitespace-nowrap">
            {ROLE_META[effectiveRole].label} access
          </span>
        </div>
      </header>

      {/* Mobile Horizontal Navigation */}
      <nav
        aria-label="Admin sections"
        className="mb-5 -mx-4 px-4 flex items-center gap-1.5 overflow-x-auto pb-1 lg:hidden"
      >
        {visibleNavGroups.flatMap((group) => group.items).map(
          ({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => handleSelectTab(id)}
                className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                    : 'border-zinc-200 bg-white text-zinc-600 hover:text-zinc-950 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{label}</span>
                {id === 'inbox' && unreadOwnerCount > 0 && (
                  <span className="font-mono text-[11px] tabular-nums opacity-80">
                    ({unreadOwnerCount})
                  </span>
                )}
              </button>
            );
          }
        )}
      </nav>

      {/* Two-Column Console Shell: Sticky Rail + Active Workspace */}
      <div className="flex flex-col lg:flex-row gap-6 lg:gap-8 items-start">
        <aside className="hidden lg:block w-60 shrink-0 sticky top-24">
          <nav
            aria-label="Admin workspace navigation"
            className="rounded-2xl border border-zinc-200 bg-white p-3 space-y-5 dark:border-[#27272A] dark:bg-[#121215]"
          >
            {visibleNavGroups.map((group) => (
              <div key={group.group}>
                <div className="px-2.5 pb-1.5 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                  {group.group}
                </div>
                <div className="flex flex-col gap-0.5">
                  {group.items.map(({ id, label, Icon }) => {
                    const active = activeTab === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-current={active ? 'page' : undefined}
                        onClick={() => handleSelectTab(id)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                            : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800/70 dark:hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0 truncate">
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{label}</span>
                        </span>
                        {id === 'inbox' && unreadOwnerCount > 0 && (
                          <span
                            className={`font-mono text-[11px] tabular-nums shrink-0 ${
                              active
                                ? 'text-white/80 dark:text-[#09090B]/80'
                                : 'text-zinc-500 dark:text-zinc-400'
                            }`}
                          >
                            {unreadOwnerCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </aside>

        <div className="min-w-0 flex-1 w-full">
          {activeTab === 'inbox' && (
            <OwnerInboxPage
              embedded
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
          )}

          {activeTab === 'codes' && (
            <OwnerCreditsAdmin
              getToken={getToken}
              mode="codes"
              actorRole={effectiveRole}
              onEntitlementsUpdated={onEntitlementsUpdated}
              onCreateScratchFromCode={onCreateScratchFromCode}
            />
          )}

          {activeTab === 'moderation' && (
            <OwnerModerationPanel
              getToken={getToken}
              currentUserId={currentUserId}
              actorRole={effectiveRole}
              onOpenCreatorProfile={onOpenCreatorProfile}
            />
          )}

          {activeTab === 'backgrounds' && (
            <BackgroundLibraryAdminPage getToken={getToken} />
          )}

          {activeTab === 'promo-studio' && <PromoStudioPanel />}

          {activeTab === 'official' && isPrimaryOwner && (
            <OwnerOfficialAccountPanel
              getToken={getToken}
              onOpenCreatorProfile={onOpenCreatorProfile}
            />
          )}

          {activeTab === 'config' && isPrimaryOwner && (
            <OwnerCreditsAdmin
              getToken={getToken}
              mode="config"
              actorRole={effectiveRole}
              onEntitlementsUpdated={onEntitlementsUpdated}
            />
          )}

          {activeTab === 'announcements' && (
            <form
              onSubmit={(event) => void handleSendAnnouncement(event)}
              className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#121215] sm:p-6 space-y-5"
            >
              <div className="border-b border-zinc-200 pb-4 dark:border-[#27272A]">
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                  Broadcast Notification
                </h2>
                <p className="mt-1 text-xs text-zinc-500">
                  Delivered straight to users’ Credits wallet notification feed.
                </p>
              </div>

              {announcementError && (
                <p
                  role="alert"
                  className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs font-medium text-amber-800 dark:text-amber-200"
                >
                  {announcementError}
                </p>
              )}
              {announcementNotice && (
                <p
                  role="status"
                  className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-medium text-emerald-700 dark:text-emerald-300"
                >
                  {announcementNotice}
                </p>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="announcement-audience"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Audience
                  </label>
                  <AppSelect
                    id="announcement-audience"
                    menuTitle="Announcement audience"
                    value={announcementTarget}
                    onChange={(event) =>
                      setAnnouncementTarget(event.target.value as 'all' | 'users')
                    }
                    className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                  >
                    {isPrimaryOwner && <option value="all">All users</option>}
                    <option value="users">Selected users</option>
                  </AppSelect>
                </div>
                {announcementTarget === 'users' && (
                  <div>
                    <label
                      htmlFor="announcement-recipients"
                      className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Usernames or emails
                    </label>
                    <input
                      id="announcement-recipients"
                      required
                      value={announcementIdentifiers}
                      onChange={(event) => setAnnouncementIdentifiers(event.target.value)}
                      placeholder="@username, person@example.com"
                      className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                    />
                  </div>
                )}
                <div className="sm:col-span-2">
                  <label
                    htmlFor="announcement-title"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Title
                  </label>
                  <input
                    id="announcement-title"
                    required
                    minLength={2}
                    maxLength={120}
                    value={announcementTitle}
                    onChange={(event) => setAnnouncementTitle(event.target.value)}
                    placeholder="Release update or promo notice"
                    className="min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="announcement-message"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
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
                    placeholder="Write the message shown in users' notifications..."
                    className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={sendingAnnouncement}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-zinc-950 px-5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Send className="h-3.5 w-3.5" />
                  {sendingAnnouncement ? 'Sending…' : 'Send Announcement'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
};
