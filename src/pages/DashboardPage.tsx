import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  Bookmark,
  Check,
  CloudUpload,
  Download,
  Image as ImageIcon,
  Plus,
  Search,
  Settings,
  Trash2,
} from 'lucide-react';
import { CardSnapshotImage } from '../components/CardSnapshotImage';
import { SavedCardRecord, StorageStatus } from '../services/cardRepository';
import { CARD_THEMES, CardState, CardThemeId, CardVisibility } from '../types/card';
import { exportCardToPng } from '../utils/exportCardPng';

interface DashboardPageProps {
  isSignedIn: boolean;
  userLabel: string | null;
  providerLabel: string | null;
  plan: 'starter' | 'pro';
  customWatermark: string;
  cards: SavedCardRecord[];
  storageStatus: StorageStatus;
  getMediaToken: () => Promise<string | null>;
  onNavigateStudio: () => void;
  onNavigateAccount: () => void;
  onNavigateSignIn: () => void;
  onNavigateSignUp: () => void;
  onLoadCard: (card: Partial<CardState>) => void;
  onToggleArchive: (cardId: string, nextArchived: boolean) => Promise<void>;
  onSetVisibility: (cardId: string, visibility: CardVisibility) => Promise<void>;
  onUploadCardImage: (card: SavedCardRecord) => Promise<void>;
  onDeleteCard: (card: SavedCardRecord) => Promise<void>;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  isSignedIn,
  userLabel,
  providerLabel,
  plan,
  customWatermark,
  cards,
  storageStatus,
  getMediaToken,
  onNavigateStudio,
  onNavigateAccount,
  onNavigateSignIn,
  onNavigateSignUp,
  onLoadCard,
  onToggleArchive,
  onSetVisibility,
  onUploadCardImage,
  onDeleteCard,
}) => {
  const [filterTab, setFilterTab] = useState<'active' | 'archived' | 'all'>('active');
  const [themeFilter, setThemeFilter] = useState<CardThemeId | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyCardId, setBusyCardId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const counts = useMemo(() => {
    let active = 0;
    let archived = 0;
    let withPng = 0;
    for (const c of cards) {
      if (c.archived) archived += 1;
      else active += 1;
      if (c.imageUrl) withPng += 1;
    }
    return { active, archived, all: cards.length, withPng };
  }, [cards]);

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cards.filter((c) => {
      if (filterTab === 'active' && c.archived) return false;
      if (filterTab === 'archived' && !c.archived) return false;
      if (themeFilter !== 'all' && c.theme !== themeFilter) return false;
      if (
        q &&
        !c.quote.toLowerCase().includes(q) &&
        !c.author.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [cards, filterTab, themeFilter, searchQuery]);

  if (!isSignedIn) {
    return (
      <section className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6 sm:py-16">
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 sm:p-10 text-center dark:border-[#27272A] dark:bg-[#121215]">
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white">
            <Bookmark className="h-5 w-5" />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
            Sign in to open your Dashboard
          </h1>
          <p className="mt-2.5 text-sm text-zinc-600 dark:text-zinc-400">
            View saved cards, archive past quotes, and sync PNG exports stored in Cloudflare R2.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={onNavigateSignIn}
              className="w-full sm:w-auto min-h-[44px] rounded-lg bg-[#09090B] px-5 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={onNavigateSignUp}
              className="w-full sm:w-auto min-h-[44px] rounded-lg border border-zinc-300 bg-zinc-50 px-5 py-2.5 text-sm font-medium text-zinc-950 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:hover:bg-zinc-800 cursor-pointer"
            >
              Create Account
            </button>
          </div>
        </div>
      </section>
    );
  }

  const handleAction = async (
    cardId: string,
    message: string,
    fn: () => Promise<void>
  ) => {
    setBusyCardId(cardId);
    setStatusNote(null);
    try {
      await fn();
      setStatusNote(message);
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyCardId(null);
    }
  };

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-zinc-200 pb-5 sm:pb-6 dark:border-[#27272A]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <span className="truncate font-medium text-zinc-800 dark:text-zinc-200">
              {userLabel}
            </span>
            {providerLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span>{providerLabel}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="font-mono uppercase">{plan}</span>
          </div>
          <h1 className="mt-1 text-xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
            Card Dashboard
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onNavigateAccount}
            className="inline-flex flex-1 sm:flex-initial min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs sm:text-sm font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#121215] dark:text-[#FAFAFA] dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
          >
            <Settings className="h-4 w-4" />
            Account
          </button>
          <button
            type="button"
            onClick={onNavigateStudio}
            className="inline-flex flex-1 sm:flex-initial min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[#09090B] px-3.5 py-2 text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            New Card
          </button>
        </div>
      </div>

      {/* Stats Strip (3 compact columns on mobile too) */}
      <div className="mt-5 sm:mt-6 grid grid-cols-3 gap-2 sm:gap-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-3 sm:p-4 dark:border-[#27272A] dark:bg-[#121215] min-w-0">
          <div className="text-[11px] sm:text-xs text-zinc-500 truncate">
            Active<span className="hidden sm:inline"> Cards</span>
          </div>
          <div className="mt-1 text-xl sm:text-2xl font-bold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
            {counts.active}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-3 sm:p-4 dark:border-[#27272A] dark:bg-[#121215] min-w-0">
          <div className="text-[11px] sm:text-xs text-zinc-500 truncate">
            Archived<span className="hidden sm:inline"> Cards</span>
          </div>
          <div className="mt-1 text-xl sm:text-2xl font-bold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
            {counts.archived}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-3 sm:p-4 dark:border-[#27272A] dark:bg-[#121215] min-w-0">
          <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-zinc-500">
            <span className="truncate">
              <span className="sm:hidden">PNGs</span>
              <span className="hidden sm:inline">Saved PNG Snapshots</span>
            </span>
            <span className="hidden sm:inline font-mono text-[11px] shrink-0">
              {storageStatus.r2Configured ? 'Cloudflare R2' : 'Local R2 Cache'}
            </span>
          </div>
          <div className="mt-1 text-xl sm:text-2xl font-bold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
            {counts.withPng}
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="mt-5 sm:mt-6 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex w-full sm:w-auto rounded-lg border border-zinc-200 bg-zinc-100 p-1 dark:border-[#27272A] dark:bg-[#121215] overflow-x-auto">
          {(
            [
              { id: 'active', label: `Active (${counts.active})` },
              { id: 'archived', label: `Archived (${counts.archived})` },
              { id: 'all', label: `All (${counts.all})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterTab(tab.id)}
              className={`flex-1 sm:flex-initial min-h-[34px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer tabular-nums ${
                filterTab === tab.id
                  ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1 sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter quotes or authors..."
              aria-label="Filter saved cards"
              className="w-full min-h-[40px] rounded-lg border border-zinc-200 bg-white pl-9 pr-3 py-2 text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#121215] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-white"
            />
          </div>

          <select
            value={themeFilter}
            onChange={(e) => setThemeFilter(e.target.value as CardThemeId | 'all')}
            aria-label="Filter by theme"
            className="min-h-[40px] rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-900 focus:border-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#121215] dark:text-[#FAFAFA] dark:focus:border-white cursor-pointer"
          >
            <option value="all">All themes</option>
            <option value="midnight-dark">Midnight Dark</option>
            <option value="warm-paper">Warm Editorial Paper</option>
            <option value="glass-gradient">Sleek Glass Gradient</option>
            <option value="bold-monochrome">Bold Monochrome</option>
          </select>
        </div>
      </div>

      {statusNote && (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-medium text-zinc-800 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200">
          <Check className="h-3.5 w-3.5 shrink-0" />
          <span>{statusNote}</span>
        </div>
      )}

      {/* Cards Grid */}
      {filteredCards.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-zinc-300 bg-zinc-50/50 p-12 text-center dark:border-[#27272A] dark:bg-[#121215]/40">
          <p className="text-sm font-medium text-zinc-950 dark:text-[#FAFAFA]">
            {filterTab === 'archived'
              ? 'No archived cards yet'
              : cards.length === 0
                ? 'Your card library is empty'
                : 'No cards match your current filter'}
          </p>
          <p className="mt-1.5 text-xs text-zinc-500">
            {filterTab === 'archived'
              ? 'Archive older cards from the Active tab to keep your workspace clean.'
              : 'Create a card in the Studio and click Save Card & PNG.'}
          </p>
          {cards.length === 0 && (
            <button
              type="button"
              onClick={onNavigateStudio}
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[#09090B] px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Open Card Studio
            </button>
          )}
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredCards.map((item) => {
            const theme = CARD_THEMES[item.theme] || CARD_THEMES['midnight-dark'];
            const isBusy = busyCardId === item.id;
            const confirmingDelete = confirmDeleteId === item.id;

            return (
              <article
                key={item.id}
                className="flex min-w-0 flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#121215]"
              >
                <div className="space-y-3 min-w-0">
                  <CardSnapshotImage
                    imageUrl={item.imageUrl}
                    card={item}
                    getAuthToken={getMediaToken}
                  />

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
                      <span className="truncate font-medium">
                        {theme.shortName} · {item.aspectRatio}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono shrink-0">
                        <ImageIcon className="h-3 w-3" />
                        {item.imageUrl ? 'PNG Saved' : 'Draft Only'}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-medium text-zinc-950 dark:text-[#FAFAFA] line-clamp-2">
                      {item.quote}
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500 truncate">
                      {item.author || 'Captured note'}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between gap-3">
                  <label
                    htmlFor={`card-visibility-${item.id}`}
                    className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Visibility
                  </label>
                  <select
                    id={`card-visibility-${item.id}`}
                    value={item.visibility || 'private'}
                    disabled={isBusy}
                    onChange={(event) => {
                      const visibility = event.target.value as CardVisibility;
                      void handleAction(
                        item.id,
                        visibility === 'public'
                          ? 'Card is now visible in Explore.'
                          : 'Card is now private and hidden from Explore.',
                        () => onSetVisibility(item.id, visibility)
                      );
                    }}
                    className="min-h-[38px] rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-900 focus:border-zinc-900 focus:outline-none disabled:opacity-50 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:focus:border-white"
                  >
                    <option value="private">Private</option>
                    <option value="public">Public</option>
                  </select>
                </div>

                {/* Action Bar */}
                <div className="mt-4 pt-3 border-t border-zinc-100 dark:border-[#27272A] flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      onLoadCard({
                        quote: item.quote,
                        author: item.author,
                        theme: item.theme,
                        font: item.font,
                        aspectRatio: item.aspectRatio,
                        showWatermark: item.showWatermark,
                        visibility: item.visibility || 'private',
                      });
                      onNavigateStudio();
                    }}
                    className="inline-flex flex-1 min-h-[40px] sm:min-h-[34px] items-center justify-center gap-1 rounded-lg bg-[#09090B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    Edit
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    title="Export PNG"
                    onClick={() =>
                      void exportCardToPng(
                        item,
                        plan === 'pro' ? customWatermark : undefined
                      )
                    }
                    className="inline-flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 transition-colors hover:border-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-white disabled:opacity-50 cursor-pointer"
                    aria-label="Download PNG"
                  >
                    <Download className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    title={item.imageUrl ? 'Re-upload PNG to R2' : 'Save PNG to R2'}
                    onClick={() =>
                      void handleAction(
                        item.id,
                        'PNG snapshot uploaded and linked to your card.',
                        () => onUploadCardImage(item)
                      )
                    }
                    className="inline-flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 transition-colors hover:border-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-white disabled:opacity-50 cursor-pointer"
                    aria-label="Save PNG snapshot to R2"
                  >
                    <CloudUpload className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    title={item.archived ? 'Restore card' : 'Archive card'}
                    onClick={() =>
                      void handleAction(
                        item.id,
                        item.archived ? 'Card restored to Active.' : 'Card archived.',
                        () => onToggleArchive(item.id, !item.archived)
                      )
                    }
                    className="inline-flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 transition-colors hover:border-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-white disabled:opacity-50 cursor-pointer"
                    aria-label={item.archived ? 'Unarchive card' : 'Archive card'}
                  >
                    {item.archived ? (
                      <ArchiveRestore className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                    ) : (
                      <Archive className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                    )}
                  </button>

                  {confirmingDelete ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setConfirmDeleteId(null);
                        void handleAction(item.id, 'Card deleted.', () =>
                          onDeleteCard(item)
                        );
                      }}
                      className="min-h-[40px] sm:min-h-[32px] rounded-lg bg-zinc-950 px-2.5 py-1.5 text-[11px] font-semibold text-white dark:bg-white dark:text-[#09090B] cursor-pointer whitespace-nowrap"
                    >
                      Confirm
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmDeleteId(item.id)}
                      className="inline-flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-lg border border-zinc-200 text-zinc-500 transition-colors hover:border-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-white disabled:opacity-50 cursor-pointer"
                      aria-label="Delete card"
                      title="Delete card"
                    >
                      <Trash2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
