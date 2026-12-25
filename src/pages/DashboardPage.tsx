import React, { useEffect, useMemo, useState } from 'react';
import { VerifiedBadge } from '../components/VerifiedBadge';
import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  BarChart3,
  Bookmark,
  Check,
  ChevronDown,
  Clock,
  CloudUpload,
  Code2,
  Copy,
  Download,
  Folder,
  FolderPlus,
  Heart,
  History,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Maximize2,
  Plus,
  Repeat2,
  RotateCcw,
  Search,
  Settings,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { AppSelect } from '../components/AppSelect';
import { CardFullScreenModal } from '../components/CardFullScreenModal';
import { CardSnapshotImage } from '../components/CardSnapshotImage';
import { EmbedCodeModal } from '../components/EmbedCodeModal';
import { SavedCardRecord, StorageStatus } from '../services/cardRepository';
import {
  BrandKitConfig,
  CARD_THEME_LIST,
  CARD_THEMES,
  CardOwnerBadge,
  CardThemeId,
  CardVisibility,
  FolderRecord,
  TeamMemberRole,
  TeamWorkspace,
} from '../types/card';
import {
  CreditSummary,
  WorkspacePlanTier,
} from '../types/credits';
import { apiUpdateDowngradeKeepSelection } from '../services/creditsApi';
import { exportCardToPng, renderCardToDataUrl } from '../utils/exportCardPng';
import { buildZipBlob, dataUrlToUint8Array } from '../utils/zipExport';

interface DashboardPageProps {
  isSignedIn: boolean;
  userLabel: string | null;
  ownerBadge?: CardOwnerBadge;
  providerLabel: string | null;
  plan: WorkspacePlanTier;
  customWatermark: string;
  brandKit?: BrandKitConfig;
  storageLimit: number;
  cards: SavedCardRecord[];
  storageStatus: StorageStatus;
  teams: TeamWorkspace[];
  activeTeamId: string | null;
  activeTeamRole?: TeamMemberRole | null;
  onChangeActiveTeam: (teamId: string | null) => void;
  folders: FolderRecord[];
  onCreateFolder: (name: string) => Promise<void>;
  onDeleteFolder: (folderId: string) => Promise<void>;
  onAssignFolder: (cardId: string, folderId: string | null) => Promise<void>;
  onDuplicateCard: (cardId: string) => Promise<void>;
  onRestoreVersion: (cardId: string, versionId: string) => Promise<void>;
  onRenewCard?: (cardId: string) => Promise<void>;
  renewCardCost?: number;
  getMediaToken: () => Promise<string | null>;
  onNavigateStudio: () => void;
  onNavigateAccount: () => void;
  onNavigateSignIn: () => void;
  onNavigateSignUp: () => void;
  onEditCard: (card: SavedCardRecord) => void;
  onToggleArchive: (cardId: string, nextArchived: boolean) => Promise<void>;
  onSetVisibility: (cardId: string, visibility: CardVisibility) => Promise<void>;
  onUploadCardImage: (card: SavedCardRecord) => Promise<void>;
  onDeleteCard: (card: SavedCardRecord) => Promise<void>;
  onTrackExport: (cardId: string) => void;
  onPromptFeedback?: () => void;
  onNavigateExplore?: (filter?: 'bookmarks') => void;
  onRefreshCreditSummary?: () => Promise<void>;
  onUpgradePlan?: (plan?: 'pro' | 'business') => void;
  serverToken: string | null;
  creditSummary: CreditSummary | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function formatCardRetention(expiresAtMs?: number | null): {
  label: string;
  urgent: boolean;
  critical: boolean;
  expiringSoon: boolean;
  canRenew: boolean;
} {
  if (expiresAtMs === null) {
    return {
      label: 'Permanent retention',
      urgent: false,
      critical: false,
      expiringSoon: false,
      canRenew: false,
    };
  }
  if (typeof expiresAtMs !== 'number' || !Number.isFinite(expiresAtMs)) {
    return {
      label: '',
      urgent: false,
      critical: false,
      expiringSoon: false,
      canRenew: false,
    };
  }
  const remainingMs = Math.max(0, expiresAtMs - Date.now());
  const daysLeft = Math.ceil(remainingMs / DAY_MS);
  const dateLabel = new Date(expiresAtMs).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
  return {
    label:
      daysLeft <= 1
        ? `Expires ${dateLabel} · <=24h left`
        : `Expires ${dateLabel} · ${daysLeft}d left`,
    urgent: daysLeft <= 7,
    critical: daysLeft <= 1,
    expiringSoon: daysLeft <= 7,
    canRenew: true,
  };
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  isSignedIn,
  userLabel,
  ownerBadge,
  providerLabel,
  plan,
  customWatermark,
  brandKit,
  storageLimit,
  cards,
  storageStatus,
  teams,
  activeTeamId,
  activeTeamRole = null,
  onChangeActiveTeam,
  folders,
  onCreateFolder,
  onDeleteFolder,
  onAssignFolder,
  onDuplicateCard,
  onRestoreVersion,
  onRenewCard,
  renewCardCost = 2,
  getMediaToken,
  onNavigateStudio,
  onNavigateAccount,
  onNavigateSignIn,
  onNavigateSignUp,
  onEditCard,
  onToggleArchive,
  onSetVisibility,
  onUploadCardImage,
  onDeleteCard,
  onTrackExport,
  onPromptFeedback,
  onNavigateExplore,
  onRefreshCreditSummary,
  onUpgradePlan,
  serverToken,
  creditSummary,
}) => {
  const [filterTab, setFilterTab] = useState<'active' | 'archived' | 'all'>('active');
  const [activeFolderId, setActiveFolderId] = useState<'all' | 'unfiled' | string>('all');
  const [themeFilter, setThemeFilter] = useState<CardThemeId | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyCardId, setBusyCardId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState<string | null>(null);

  // Folder Creation UI
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);

  // Bulk Export Selection
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkExporting, setBulkExporting] = useState(false);
  const [bulkManaging, setBulkManaging] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [bulkFolderId, setBulkFolderId] = useState('__choose__');

  // Version History Modal
  const [historyCard, setHistoryCard] = useState<SavedCardRecord | null>(null);
  const [restoringVersionId, setRestoringVersionId] = useState<string | null>(null);
  const [fullScreenCard, setFullScreenCard] = useState<SavedCardRecord | null>(null);
  const [embedCard, setEmbedCard] = useState<SavedCardRecord | null>(null);

  // 30-Day Downgrade Grace Policy selection state
  const [keepDraftIds, setKeepDraftIds] = useState<string[]>([]);
  const [savingKeepSelection, setSavingKeepSelection] = useState(false);
  const [exportingExcess, setExportingExcess] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);

  const isPaid = plan === 'pro' || plan === 'business';
  const activeTeam = useMemo(
    () => teams.find((t) => t.id === activeTeamId) || null,
    [teams, activeTeamId]
  );

  const isViewer = Boolean(activeTeam && activeTeamRole === 'viewer');
  const isCreateCreditBlocked = Boolean(
    creditSummary &&
      !creditSummary.unlimitedCreditsEnabled &&
      creditSummary.balance < creditSummary.costs.createCard
  );
  const isRenewCreditBlocked = Boolean(
    creditSummary &&
      !creditSummary.unlimitedCreditsEnabled &&
      creditSummary.balance < renewCardCost
  );

  const personalCards = useMemo(
    () => cards.filter((c) => !c.teamId),
    [cards]
  );
  const excessCount = Math.max(0, personalCards.length - storageLimit);
  const downgradeGraceActive = Boolean(
    !activeTeam && excessCount > 0 && creditSummary?.downgradeGraceExpiresAtMs
  );

  useEffect(() => {
    const validIds = new Set(personalCards.map((c) => c.id));
    const serverKeep = (creditSummary?.downgradeKeepCardIds || []).filter((id) =>
      validIds.has(id)
    );
    if (serverKeep.length > 0) {
      setKeepDraftIds(serverKeep.slice(0, storageLimit));
      return;
    }
    const recentDefaults = [...personalCards]
      .sort((a, b) => (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0))
      .slice(0, storageLimit)
      .map((c) => c.id);
    setKeepDraftIds(recentDefaults);
  }, [personalCards, creditSummary?.downgradeKeepCardIds, storageLimit]);

  const expiringCards = useMemo(() => {
    return cards
      .filter((c) => typeof c.expiresAtMs === 'number' && formatCardRetention(c.expiresAtMs).expiringSoon)
      .sort((a, b) => (a.expiresAtMs || 0) - (b.expiresAtMs || 0));
  }, [cards]);

  const effectiveBrandKit = activeTeam ? activeTeam.brandKit : brandKit;

  const counts = useMemo(() => {
    let active = 0;
    let archived = 0;
    let withPng = 0;
    let totalExports = 0;
    let totalViews = 0;
    let totalLikes = 0;
    let totalRemixes = 0;
    let publicCards = 0;
    const themeTotals = new Map<string, number>();

    for (const c of cards) {
      if (c.archived) archived += 1;
      else active += 1;
      if (c.imageUrl) withPng += 1;
      if (c.visibility === 'public' && !c.archived) publicCards += 1;
      totalExports += c.exportCount || 0;
      totalViews += c.viewCount || 0;
      totalLikes += c.likedBy?.length || 0;
      totalRemixes += c.remixCount || 0;
      themeTotals.set(c.theme, (themeTotals.get(c.theme) || 0) + 1);
    }

    const themeDistribution = [...themeTotals.entries()]
      .map(([themeId, count]) => ({
        themeId,
        label: CARD_THEMES[themeId as CardThemeId]?.shortName || themeId,
        count,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const topThemeName = themeDistribution[0]?.label || '—';

    return {
      active,
      archived,
      all: cards.length,
      withPng,
      totalExports,
      totalViews,
      totalLikes,
      totalRemixes,
      publicCards,
      topThemeName,
      themeDistribution,
    };
  }, [cards]);

  const topPerformingCards = useMemo(() => {
    return [...cards]
      .sort(
        (a, b) =>
          (b.exportCount || 0) +
          (b.viewCount || 0) +
          (b.likedBy?.length || 0) * 2 -
          ((a.exportCount || 0) + (a.viewCount || 0) + (a.likedBy?.length || 0) * 2)
      )
      .slice(0, 5);
  }, [cards]);

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cards.filter((c) => {
      if (filterTab === 'active' && c.archived) return false;
      if (filterTab === 'archived' && !c.archived) return false;
      if (activeFolderId === 'unfiled' && c.folderId) return false;
      if (
        activeFolderId !== 'all' &&
        activeFolderId !== 'unfiled' &&
        c.folderId !== activeFolderId
      ) {
        return false;
      }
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
  }, [cards, filterTab, activeFolderId, themeFilter, searchQuery]);

  const selectedCards = cards.filter((card) => selectedIds.has(card.id));
  const visibleCardsSelected =
    filteredCards.length > 0 && filteredCards.every((card) => selectedIds.has(card.id));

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
            Organize saved cards in folders, inspect version history, run bulk ZIP exports, and review export analytics.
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

  const handleCreateFolderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    setCreatingFolder(true);
    setStatusNote(null);
    try {
      await onCreateFolder(trimmed);
      setNewFolderName('');
      setShowNewFolderInput(false);
      setStatusNote(`Folder "${trimmed}" created.`);
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : 'Could not create folder.');
    } finally {
      setCreatingFolder(false);
    }
  };

  const toggleSelectCard = (cardId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) next.delete(cardId);
      else next.add(cardId);
      return next;
    });
  };

  const handleBulkExportZip = async () => {
    const targets = selectedCards;
    if (targets.length === 0) return;

    setBulkExporting(true);
    setStatusNote(null);
    try {
      const entries: { filename: string; data: Uint8Array }[] = [];
      for (let i = 0; i < targets.length; i += 1) {
        const item = targets[i];
        const dataUrl = await renderCardToDataUrl(item, {
          ownerBadge,
          customWatermark: isPaid
            ? effectiveBrandKit?.watermarkText || customWatermark
            : undefined,
          brandName: isPaid ? effectiveBrandKit?.brandName : undefined,
          brandAccentColor: isPaid ? effectiveBrandKit?.accentColor : undefined,
          brandLogoUrl: isPaid ? effectiveBrandKit?.logoUrl : undefined,
          scale: isPaid ? 2 : 1,
        });
        const slug = item.quote
          .slice(0, 28)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'card';
        entries.push({
          filename: `${String(i + 1).padStart(2, '0')}-${slug}.png`,
          data: dataUrlToUint8Array(dataUrl),
        });
        onTrackExport(item.id);
      }

      const zipBlob = buildZipBlob(entries);
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `logtocard-bulk-${entries.length}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setStatusNote(`Exported ${entries.length} cards to ZIP archive.`);
      onPromptFeedback?.();
      setSelectedIds(new Set());
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : 'Bulk export failed.');
    } finally {
      setBulkExporting(false);
    }
  };

  const handleBulkDelete = async () => {
    const targets = selectedCards;
    if (targets.length === 0) {
      setConfirmBulkDelete(false);
      return;
    }

    setBulkManaging(true);
    setConfirmBulkDelete(false);
    setStatusNote(null);
    const deletedIds = new Set<string>();
    const failures: string[] = [];
    for (let index = 0; index < targets.length; index += 1) {
      const card = targets[index];
      setStatusNote(`Deleting cards… ${index + 1} of ${targets.length}`);
      try {
        await onDeleteCard(card);
        deletedIds.add(card.id);
      } catch (error) {
        const reason = error instanceof Error ? ` (${error.message})` : '';
        failures.push(`${card.quote.slice(0, 40) || 'Untitled card'}${reason}`);
      }
    }
    setSelectedIds((previous) => new Set([...previous].filter((id) => !deletedIds.has(id))));
    setBulkManaging(false);
    setStatusNote(
      failures.length
        ? `Deleted ${deletedIds.size} of ${targets.length} cards. Could not delete: ${failures.join(', ')}.`
        : `Deleted ${deletedIds.size} ${deletedIds.size === 1 ? 'card' : 'cards'}.`
    );
  };

  const handleBulkMove = async () => {
    if (bulkFolderId === '__choose__' || selectedCards.length === 0) return;
    const targets = selectedCards;
    const folderId = bulkFolderId || null;
    const folderName = folders.find((folder) => folder.id === bulkFolderId)?.name || 'Unfiled';
    setBulkManaging(true);
    setStatusNote(null);
    const movedIds = new Set<string>();
    const failures: string[] = [];
    for (let index = 0; index < targets.length; index += 1) {
      const card = targets[index];
      setStatusNote(`Moving cards… ${index + 1} of ${targets.length}`);
      try {
        await onAssignFolder(card.id, folderId);
        movedIds.add(card.id);
      } catch (error) {
        const reason = error instanceof Error ? ` (${error.message})` : '';
        failures.push(`${card.quote.slice(0, 40) || 'Untitled card'}${reason}`);
      }
    }
    setSelectedIds((previous) => new Set([...previous].filter((id) => !movedIds.has(id))));
    setBulkManaging(false);
    setBulkFolderId('__choose__');
    setStatusNote(
      failures.length
        ? `Moved ${movedIds.size} of ${targets.length} cards to ${folderName}. Could not move: ${failures.join(', ')}.`
        : `Moved ${movedIds.size} ${movedIds.size === 1 ? 'card' : 'cards'} to ${folderName}.`
    );
  };

  const toggleKeepCard = (cardId: string) => {
    setKeepDraftIds((prev) => {
      if (prev.includes(cardId)) {
        return prev.filter((id) => id !== cardId);
      }
      if (prev.length >= storageLimit) {
        setStatusNote(
          `Your current plan allows keeping up to ${storageLimit} personal cards. Deselect a kept card first to swap.`
        );
        return prev;
      }
      return [...prev, cardId];
    });
  };

  const handleAutoSelectMostRecent = () => {
    const recentIds = [...personalCards]
      .sort((a, b) => (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0))
      .slice(0, storageLimit)
      .map((c) => c.id);
    setKeepDraftIds(recentIds);
    setStatusNote(`Selected the ${recentIds.length} most recently updated cards to keep.`);
  };

  const handleSaveKeepSelection = async () => {
    if (!serverToken) return;
    setSavingKeepSelection(true);
    setStatusNote(null);
    try {
      await apiUpdateDowngradeKeepSelection(serverToken, keepDraftIds);
      await onRefreshCreditSummary?.();
      setStatusNote(
        `Saved downgrade keep list (${keepDraftIds.length} of ${storageLimit} slots selected).`
      );
    } catch (err) {
      setStatusNote(
        err instanceof Error ? err.message : 'Could not save keep selection.'
      );
    } finally {
      setSavingKeepSelection(false);
    }
  };

  const handleExportExcessZip = async () => {
    const keepSet = new Set(keepDraftIds);
    const excessTargets = personalCards.filter((c) => !keepSet.has(c.id));
    if (excessTargets.length === 0) return;
    setExportingExcess(true);
    setStatusNote(null);
    try {
      const entries: { filename: string; data: Uint8Array }[] = [];
      for (let i = 0; i < excessTargets.length; i += 1) {
        const item = excessTargets[i];
        const dataUrl = await renderCardToDataUrl(item, { ownerBadge, scale: 1 });
        const slug =
          item.quote
            .slice(0, 28)
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || 'card';
        entries.push({
          filename: `${String(i + 1).padStart(2, '0')}-${slug}.png`,
          data: dataUrlToUint8Array(dataUrl),
        });
      }
      const zipBlob = buildZipBlob(entries);
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `logtocard-excess-backup-${entries.length}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setStatusNote(`Downloaded ${entries.length} excess cards as ZIP backup.`);
    } catch (err) {
      setStatusNote(
        err instanceof Error ? err.message : 'Could not download excess cards ZIP.'
      );
    } finally {
      setExportingExcess(false);
    }
  };

  const storagePercent = Math.min(
    100,
    Math.round((counts.all / Math.max(1, storageLimit)) * 100)
  );
  const maxThemeBar = Math.max(1, counts.themeDistribution[0]?.count || 1);

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-12">
      {/* Header + Workspace Switcher */}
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
            {activeTeam && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-medium text-zinc-900 dark:text-zinc-100">
                  <Users className="h-3 w-3" />
                  {activeTeam.name}
                  {activeTeam.isVerified && (
                    <VerifiedBadge
                      variant="business"
                      size={16}
                      verifiedAtMs={activeTeam.verifiedAtMs}
                      sinceLabel={activeTeam.verifiedSinceLabel}
                    />
                  )}
                  {isViewer && (
                    <span className="text-zinc-500 dark:text-zinc-400">
                      (Read-only)
                    </span>
                  )}
                </span>
              </>
            )}
          </div>
          <h1 className="mt-1 font-display text-xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
            Card Dashboard
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {teams.length > 0 && (
            <AppSelect
              aria-label="Active workspace"
              menuTitle="Active workspace"
              value={activeTeamId || ''}
              onChange={(e) => {
                setActiveFolderId('all');
                setSelectedIds(new Set());
                onChangeActiveTeam(e.target.value || null);
              }}
              className="min-h-[40px] rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-900 dark:border-[#27272A] dark:bg-[#121215] dark:text-[#FAFAFA] cursor-pointer"
            >
              <option value="">Personal Workspace</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  Team: {t.name}
                </option>
              ))}
            </AppSelect>
          )}
          <button
            type="button"
            onClick={onNavigateAccount}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs sm:text-sm font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#121215] dark:text-[#FAFAFA] dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
          >
            <Settings className="h-4 w-4" />
            Account
          </button>
          <button
            type="button"
            onClick={onNavigateStudio}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[#09090B] px-3.5 py-2 text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            New Card
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-2 rounded-xl border liquid-glass-subtle px-4 py-3 sm:flex-row sm:items-center sm:justify-between border-zinc-200/80 dark:border-white/10">
        <div className="flex items-start gap-2.5">
          <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" />
          <div>
            <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Need a direct image link?
            </p>
            <p className="mt-0.5 text-xs text-zinc-500">
              On a card, choose <span className="font-semibold">Copy image link</span>. The card must be public, active, and have a saved PNG snapshot.
            </p>
          </div>
        </div>
        <span className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          Public · PNG Snapshot
        </span>
      </div>

      {/* Unified Architectural 4-Column Workspace Metrics Strip */}
      <div className="mt-5 sm:mt-6 grid grid-cols-2 lg:grid-cols-4 overflow-hidden rounded-2xl border liquid-glass divide-y lg:divide-y-0 lg:divide-x divide-zinc-200/80 dark:divide-white/10">
        <div className="p-4 sm:p-5 min-w-0">
          <div className="text-[11px] sm:text-xs text-zinc-500 truncate">Active Cards</div>
          <div className="mt-1 font-display text-xl sm:text-2xl font-bold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
            {counts.active}
          </div>
        </div>
        <div className="p-4 sm:p-5 min-w-0 border-l border-zinc-200/80 lg:border-l-0 dark:border-white/10">
          <div className="text-[11px] sm:text-xs text-zinc-500 truncate">Archived Cards</div>
          <div className="mt-1 font-display text-xl sm:text-2xl font-bold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
            {counts.archived}
          </div>
        </div>
        <div className="p-4 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-zinc-500">
            <span className="truncate">Saved PNGs</span>
            <span className="hidden sm:inline font-mono text-[10px] shrink-0">
              {storageStatus.r2Configured ? 'R2 Cloud' : 'Local Cache'}
            </span>
          </div>
          <div className="mt-1 font-display text-xl sm:text-2xl font-bold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
            {counts.withPng}
          </div>
        </div>
        <div className="p-4 sm:p-5 min-w-0 border-l border-zinc-200/80 lg:border-l-0 dark:border-white/10">
          <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-zinc-500">
            <span className="truncate">Storage Used</span>
            <span className="font-mono text-[10px] tabular-nums shrink-0">
              {storagePercent}%
            </span>
          </div>
          <div className="mt-1 flex items-baseline gap-1 font-display text-xl sm:text-2xl font-bold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
            <span>{counts.all}</span>
            <span className="text-xs font-sans font-normal text-zinc-500">/ {storageLimit}</span>
          </div>
          <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-zinc-200/80 dark:bg-white/10">
            <div
              className="h-full bg-zinc-900 dark:bg-white transition-all"
              style={{ width: `${storagePercent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Collapsible Card Analytics & Engagement */}
      <div className="mt-5 rounded-2xl border liquid-glass p-4 sm:p-5">
        <button
          type="button"
          onClick={() => setAnalyticsOpen((prev) => !prev)}
          className="w-full flex items-center justify-between text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-white rounded-lg"
          aria-expanded={analyticsOpen}
        >
          <div className="flex items-center gap-2.5">
            <BarChart3 className="h-4 w-4 text-zinc-500" />
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
              Card Analytics &amp; Engagement
            </h2>
            {!analyticsOpen && (
              <span className="text-xs text-zinc-500 dark:text-zinc-400 hidden sm:inline">
                · {counts.totalExports} exports · {counts.totalViews} views · Top: {counts.topThemeName}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              {analyticsOpen ? 'Hide details' : 'View analytics'}
            </span>
            <ChevronDown className={`h-4 w-4 text-zinc-500 transition-transform duration-200 ${analyticsOpen ? 'rotate-180' : ''}`} />
          </div>
        </button>

        {analyticsOpen && (
          <div className="mt-4 pt-4 border-t border-zinc-200/80 dark:border-white/10">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              <div>
                <div className="text-[11px] text-zinc-500">Total Exports</div>
                <div className="mt-1 text-lg font-bold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                  {counts.totalExports}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-500">Explore Views</div>
                <div className="mt-1 text-lg font-bold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                  {counts.totalViews}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-500">Likes Received</div>
                <div className="mt-1 text-lg font-bold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                  {counts.totalLikes}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-500">Total Remixes</div>
                <div className="mt-1 text-lg font-bold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                  {counts.totalRemixes}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-500">Public Cards</div>
                <div className="mt-1 text-lg font-bold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                  {counts.publicCards}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-500">Top Theme</div>
                <div className="mt-1 text-lg font-bold truncate text-zinc-950 dark:text-[#FAFAFA]">
                  {counts.topThemeName}
                </div>
              </div>
            </div>

        {/* Theme Distribution CSS Horizontal Bars */}
        {counts.themeDistribution.length > 0 && (
          <div className="mt-5 border-t border-zinc-200 pt-4 dark:border-[#27272A]">
            <div className="mb-2.5 text-[11px] font-medium text-zinc-500">
              Library Theme Distribution
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
              {counts.themeDistribution.map((row) => (
                <div key={row.themeId} className="flex items-center gap-3 text-xs">
                  <span className="w-28 truncate text-zinc-700 dark:text-zinc-300">
                    {row.label}
                  </span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                    <div
                      className="h-full rounded-full bg-zinc-950 dark:bg-white"
                      style={{ width: `${Math.round((row.count / maxThemeBar) * 100)}%` }}
                    />
                  </div>
                  <span className="w-6 text-right font-mono tabular-nums text-zinc-500">
                    {row.count}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {isPaid && topPerformingCards.length > 0 && (
          <div className="mt-5 overflow-x-auto border-t border-zinc-200 pt-4 dark:border-[#27272A]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-zinc-500 border-b border-zinc-100 dark:border-[#27272A]">
                  <th className="pb-2 font-medium">Card</th>
                  <th className="pb-2 font-medium">Theme</th>
                  <th className="pb-2 font-medium text-right">Views</th>
                  <th className="pb-2 font-medium text-right">Likes</th>
                  <th className="pb-2 font-medium text-right">Remixes</th>
                  <th className="pb-2 font-medium text-right">Exports</th>
                  <th className="pb-2 font-medium text-right">Last Exported</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-[#27272A]/60">
                {topPerformingCards.map((item) => {
                  const t = CARD_THEMES[item.theme] || CARD_THEMES['midnight-dark'];
                  return (
                    <tr key={item.id}>
                      <td className="py-2.5 pr-3 max-w-[200px] truncate font-medium text-zinc-900 dark:text-zinc-200">
                        {item.quote}
                      </td>
                      <td className="py-2.5 pr-3 text-zinc-500 whitespace-nowrap">
                        {t.shortName}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                        {item.viewCount || 0}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                        {item.likedBy?.length || 0}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                        {item.remixCount || 0}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-zinc-950 dark:text-white font-semibold">
                        {item.exportCount || 0}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-zinc-500 whitespace-nowrap">
                        {item.lastExportedAtMs
                          ? new Date(item.lastExportedAtMs).toLocaleDateString()
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
          </div>
        )}
      </div>

      {/* Team Viewer Read-Only Notice */}
      {activeTeam && isViewer && (
        <div
          role="status"
          className="mt-5 rounded-xl border border-zinc-300 bg-zinc-50 px-4 py-3 text-xs text-zinc-700 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-300"
        >
          You have <strong className="font-semibold text-zinc-950 dark:text-white">Viewer</strong> access in{' '}
          {activeTeam.name}. You can preview and export cards, while editing, archiving, folder management, renewals, and deletion are restricted to Owners and Editors.
        </div>
      )}

      {/* Expiring Cards Alert Strip */}
      {expiringCards.length > 0 && (
        <div
          role="status"
          className="mt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-300/70 bg-amber-50/70 px-4 py-3 text-xs text-zinc-900 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-100"
        >
          <div className="flex items-start sm:items-center gap-2">
            <Clock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5 sm:mt-0" />
            <span>
              <strong className="font-semibold tabular-nums">
                {expiringCards.length} {expiringCards.length === 1 ? 'card expires' : 'cards expire'} within 7 days.
              </strong>{' '}
              Renew retention (+30 days) to prevent automatic removal.
            </span>
          </div>
          {onRenewCard && !isViewer && serverToken && (
            <button
              type="button"
              disabled={busyCardId === expiringCards[0].id}
              onClick={() =>
                void handleAction(
                  expiringCards[0].id,
                  'Card retention renewed for +30 days.',
                  () => onRenewCard(expiringCards[0].id)
                )
              }
              className="inline-flex min-h-[34px] shrink-0 items-center justify-center rounded-lg bg-zinc-950 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 disabled:opacity-50 cursor-pointer whitespace-nowrap self-start sm:self-auto"
            >
              Renew next (+30d)
            </button>
          )}
        </div>
      )}

      {/* 30-Day Downgrade Grace Policy Controls */}
      {downgradeGraceActive && serverToken && !activeTeam && (
        <div
          role="status"
          className="mt-5 rounded-2xl border border-amber-300/80 bg-amber-50/80 p-4 text-xs text-zinc-900 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-100"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="font-semibold">
                30-Day Downgrade Grace Period · {excessCount > 0 ? `${excessCount} excess personal cards scheduled for deletion` : 'Personal card retention selection active'}
              </div>
              <p className="text-zinc-700 dark:text-amber-200/80">
                {creditSummary?.downgradeGraceExpiresAtMs
                  ? `Automatic cleanup date: ${new Date(creditSummary.downgradeGraceExpiresAtMs).toLocaleDateString()}. `
                  : ''}
                Pick up to <span className="font-mono font-semibold">{storageLimit}</span> personal cards below to keep (selected: <span className="font-mono font-semibold">{keepDraftIds.length}/{storageLimit}</span>). Shared team cards remain protected.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleAutoSelectMostRecent}
                className="min-h-[34px] rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-zinc-900 hover:bg-zinc-100 dark:border-white/15 dark:bg-[#121215] dark:text-zinc-100 cursor-pointer"
              >
                Auto-select recent
              </button>
              {excessCount > 0 && (
                <button
                  type="button"
                  disabled={exportingExcess}
                  onClick={() => void handleExportExcessZip()}
                  className="min-h-[34px] rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-zinc-900 hover:bg-zinc-100 dark:border-white/15 dark:bg-[#121215] dark:text-zinc-100 disabled:opacity-50 cursor-pointer"
                >
                  {exportingExcess ? 'Packaging ZIP…' : `Download ${Math.max(0, personalCards.length - keepDraftIds.length)} excess ZIP`}
                </button>
              )}
              <button
                type="button"
                disabled={savingKeepSelection}
                onClick={() => void handleSaveKeepSelection()}
                className="min-h-[34px] rounded-lg bg-[#09090B] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] disabled:opacity-50 cursor-pointer"
              >
                {savingKeepSelection ? 'Saving…' : 'Save keep selection'}
              </button>
              {onUpgradePlan && (
                <button
                  type="button"
                  onClick={() =>
                    onUpgradePlan(
                      creditSummary?.downgradedFromPlan === 'business'
                        ? 'business'
                        : 'pro'
                    )
                  }
                  className="min-h-[34px] rounded-lg border border-zinc-950 px-3 py-1.5 text-[11px] font-semibold text-zinc-950 hover:bg-zinc-950 hover:text-white dark:border-white dark:text-white dark:hover:bg-white dark:hover:text-[#09090B] cursor-pointer"
                >
                  Restore paid plan
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Collections / Folders Strip */}
      <div className="mt-5 flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200/80 liquid-glass-bar p-3 dark:border-white/10">
        <div className="flex items-center gap-1.5 px-1 text-xs font-medium text-zinc-500">
          <Folder className="h-3.5 w-3.5" />
          <span>Folders:</span>
        </div>

        <button
          type="button"
          onClick={() => setActiveFolderId('all')}
          className={`min-h-[32px] rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
            activeFolderId === 'all'
              ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
              : 'bg-white text-zinc-700 border border-zinc-200 hover:bg-zinc-100 dark:bg-[#09090B] dark:border-[#27272A] dark:text-zinc-300'
          }`}
        >
          All ({cards.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveFolderId('unfiled')}
          className={`min-h-[32px] rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
            activeFolderId === 'unfiled'
              ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
              : 'bg-white text-zinc-700 border border-zinc-200 hover:bg-zinc-100 dark:bg-[#09090B] dark:border-[#27272A] dark:text-zinc-300'
          }`}
        >
          Unfiled ({cards.filter((c) => !c.folderId).length})
        </button>

        {folders.map((folder) => {
          const isActive = activeFolderId === folder.id;
          const folderCount = cards.filter((c) => c.folderId === folder.id).length;
          return (
            <div key={folder.id} className="inline-flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => setActiveFolderId(folder.id)}
                className={`min-h-[32px] rounded-l-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer tabular-nums ${
                  isActive
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                    : 'bg-white text-zinc-700 border border-zinc-200 hover:bg-zinc-100 dark:bg-[#09090B] dark:border-[#27272A] dark:text-zinc-300'
                }`}
              >
                {folder.name} ({folderCount})
              </button>
              {!isViewer && (
                <button
                  type="button"
                  aria-label={`Delete folder ${folder.name}`}
                  onClick={() => {
                    if (activeFolderId === folder.id) setActiveFolderId('all');
                    void onDeleteFolder(folder.id);
                  }}
                  className="inline-flex h-[32px] w-7 items-center justify-center rounded-r-md border border-l-0 border-zinc-200 bg-white text-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:hover:text-white cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}

        {!isViewer && (showNewFolderInput ? (
          <form onSubmit={(e) => void handleCreateFolderSubmit(e)} className="inline-flex items-center gap-1.5">
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Folder name..."
              maxLength={40}
              autoFocus
              className="h-8 w-36 rounded-md border border-zinc-300 bg-white px-2.5 text-xs text-zinc-950 focus:border-zinc-950 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-white dark:focus:border-white"
            />
            <button
              type="submit"
              disabled={creatingFolder || !newFolderName.trim()}
              className="h-8 rounded-md bg-zinc-950 px-2.5 text-xs font-medium text-white dark:bg-white dark:text-[#09090B] cursor-pointer disabled:opacity-50"
            >
              {creatingFolder ? '...' : 'Add'}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowNewFolderInput(false);
                setNewFolderName('');
              }}
              className="h-8 px-1.5 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setShowNewFolderInput(true)}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-dashed border-zinc-300 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:border-zinc-500 hover:text-zinc-950 dark:border-zinc-700 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            New Folder
          </button>
        ))}
      </div>

      {/* Filters & Bulk Export Toolbar */}
      <div className="mt-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-zinc-200/80 liquid-glass-bar p-1 dark:border-white/10 overflow-x-auto">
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
                className={`min-h-[34px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer tabular-nums ${
                  filterTab === tab.id
                    ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272A] dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {onNavigateExplore && (
            <button
              type="button"
              onClick={() => onNavigateExplore('bookmarks')}
              title="View public cards you bookmarked"
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-200/80 liquid-glass-subtle px-3 py-1.5 text-xs font-medium text-zinc-700 hover:opacity-90 dark:border-white/10 dark:text-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Bookmark className="h-3.5 w-3.5" />
              <span>Bookmarked Cards</span>
            </button>
          )}

          {(filteredCards.length > 0 || selectedIds.size > 0) && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (visibleCardsSelected) {
                    setSelectedIds((previous) => {
                      const next = new Set(previous);
                      filteredCards.forEach((card) => next.delete(card.id));
                      return next;
                    });
                  } else {
                    setSelectedIds((previous) => {
                      const next = new Set(previous);
                      filteredCards.forEach((card) => next.add(card.id));
                      return next;
                    });
                  }
                }}
                disabled={filteredCards.length === 0 || bulkManaging || bulkExporting}
                className="min-h-[36px] rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-300 cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                {visibleCardsSelected ? 'Deselect visible' : 'Select visible'}
              </button>
              {selectedIds.size > 0 && (
                <button
                  type="button"
                  disabled={bulkManaging || bulkExporting}
                  onClick={() => setSelectedIds(new Set())}
                  className="min-h-[36px] rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-300 cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  Clear selection ({selectedIds.size})
                </button>
              )}
              {selectedIds.size > 0 && (
                <>
                  <button
                    type="button"
                    disabled={bulkExporting || bulkManaging}
                    onClick={() => void handleBulkExportZip()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#09090B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    {bulkExporting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Layers className="h-3.5 w-3.5" />
                    )}
                    {bulkExporting ? 'Packaging ZIP...' : `Export ZIP (${selectedIds.size})`}
                  </button>
                  {!isViewer && (
                    <>
                      {folders.length > 0 && (
                        <div className="flex min-w-0 items-center gap-1.5">
                          <AppSelect
                            aria-label="Move selected cards to folder"
                            menuTitle="Move selected cards to folder"
                            value={bulkFolderId}
                            disabled={bulkManaging || bulkExporting}
                            onChange={(event) => setBulkFolderId(event.target.value)}
                            className="min-h-[36px] min-w-0 max-w-40 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200"
                          >
                            <option value="__choose__">Move to…</option>
                            <option value="">Unfiled</option>
                            {folders.map((folder) => (
                              <option key={folder.id} value={folder.id}>{folder.name}</option>
                            ))}
                          </AppSelect>
                          <button
                            type="button"
                            disabled={bulkFolderId === '__choose__' || bulkManaging || bulkExporting}
                            onClick={() => void handleBulkMove()}
                            className="min-h-[36px] rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-300 cursor-pointer whitespace-nowrap disabled:opacity-50"
                          >
                            Move
                          </button>
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={bulkManaging || bulkExporting}
                        onClick={() => setConfirmBulkDelete(true)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-red-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-900 dark:bg-[#121215] dark:text-red-300 dark:hover:bg-red-950/30 cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete ({selectedIds.size})
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1 sm:w-60">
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

          <AppSelect
            value={themeFilter}
            onChange={(e) => setThemeFilter(e.target.value as CardThemeId | 'all')}
            aria-label="Filter by theme"
            menuTitle="Filter by theme"
            className="min-h-[40px] rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-900 focus:border-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#121215] dark:text-[#FAFAFA] dark:focus:border-white cursor-pointer"
          >
            <option value="all">All themes (16)</option>
            {CARD_THEME_LIST.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </AppSelect>
        </div>
      </div>

      {statusNote && (
        <div role="status" aria-live="polite" className="mt-4 flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-medium text-zinc-800 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200">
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
              : 'Create a card in the Studio and click Save to Account.'}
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
            const isSelected = selectedIds.has(item.id);
            const versionCount = item.versions?.length || 0;
            const retention = formatCardRetention(item.expiresAtMs);

            return (
              <article
                key={item.id}
                className={`motion-interactive-card flex min-w-0 flex-col justify-between rounded-2xl border p-4 transition-colors ${
                  isSelected
                    ? 'border-zinc-950 liquid-glass ring-1 ring-zinc-950/20 dark:border-white dark:ring-white/25'
                    : 'liquid-glass'
                }`}
              >
                <div className="space-y-3 min-w-0">
                  <div className="relative">
                    <label
                      className="absolute top-2.5 left-2.5 z-10 inline-flex items-center justify-center rounded-md bg-white/90 p-1 shadow-sm border border-zinc-200 dark:bg-[#09090B]/90 dark:border-[#27272A] cursor-pointer"
                      title="Select card for bulk actions"
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        disabled={bulkManaging || bulkExporting}
                        onChange={() => toggleSelectCard(item.id)}
                        aria-label={`Select card "${item.quote.slice(0, 24)}"`}
                        className="h-3.5 w-3.5 accent-zinc-950 dark:accent-white cursor-pointer"
                      />
                    </label>

                    <CardSnapshotImage
                      imageUrl={item.imageUrl}
                      card={item}
                      getAuthToken={getMediaToken}
                    />
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
                      <span className="truncate font-medium">
                        {theme.shortName} · {item.aspectRatio}
                        {item.mode && item.mode !== 'quote' ? ` · ${item.mode.toUpperCase()}` : ''}
                      </span>
                      <span className="inline-flex items-center gap-2 font-mono shrink-0 tabular-nums">
                        <span className="inline-flex items-center gap-0.5">
                          <Heart className="h-3 w-3" />
                          {item.likedBy?.length || 0}
                        </span>
                        <span className="inline-flex items-center gap-0.5">
                          <Repeat2 className="h-3 w-3" />
                          {item.remixCount || 0}
                        </span>
                        <span className="inline-flex items-center gap-0.5">
                          <ImageIcon className="h-3 w-3" />
                          {item.exportCount || 0}
                        </span>
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-medium text-zinc-950 dark:text-[#FAFAFA] line-clamp-2">
                      {item.quote}
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500 truncate">
                      {item.author || 'Captured note'}
                    </p>
                    {retention.label && (
                      <p
                        className={`mt-1.5 flex items-center gap-1 font-mono text-[11px] tabular-nums ${
                          retention.critical
                            ? 'font-semibold text-[#DC2626] dark:text-red-400'
                            : retention.urgent
                              ? 'font-semibold text-[#D97706] dark:text-amber-400'
                              : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        <Clock className="h-3 w-3 shrink-0" />
                        <span>{retention.label}</span>
                      </p>
                    )}
                    {item.teamId ? (
                      <p className="mt-1 font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                        Shared team card · Protected from personal downgrade cleanup
                      </p>
                    ) : downgradeGraceActive && serverToken && !activeTeam ? (
                      <button
                        type="button"
                        onClick={() => toggleKeepCard(item.id)}
                        className={`mt-1.5 inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium cursor-pointer ${
                          keepDraftIds.includes(item.id)
                            ? 'border-emerald-600/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                            : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {keepDraftIds.includes(item.id)
                          ? 'Selected to keep after grace period'
                          : 'Scheduled for deletion · Click to keep'}
                      </button>
                    ) : null}
                  </div>
                </div>

                {/* Folder & Visibility Row */}
                <div className="mt-3 space-y-2">
                  {folders.length > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor={`card-folder-${item.id}`}
                        className="text-xs font-medium text-zinc-600 dark:text-zinc-400"
                      >
                        Folder
                      </label>
                      <AppSelect
                        id={`card-folder-${item.id}`}
                        menuTitle="Move card to folder"
                        value={item.folderId || ''}
                        disabled={isBusy || isViewer}
                        onChange={(e) => {
                          const folderId = e.target.value || null;
                          void handleAction(
                            item.id,
                            folderId ? 'Moved card into folder.' : 'Removed from folder.',
                            () => onAssignFolder(item.id, folderId)
                          );
                        }}
                        className="min-h-[34px] max-w-[170px] rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-900 disabled:opacity-50 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] cursor-pointer disabled:cursor-not-allowed"
                      >
                        <option value="">Unfiled</option>
                        {folders.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </AppSelect>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3">
                    <label
                      htmlFor={`card-visibility-${item.id}`}
                      className="text-xs font-medium text-zinc-600 dark:text-zinc-400"
                    >
                      Visibility
                    </label>
                    <AppSelect
                      id={`card-visibility-${item.id}`}
                      menuTitle="Card visibility"
                      value={item.visibility || 'private'}
                      disabled={isBusy || isViewer}
                      onChange={(event) => {
                        const visibility = event.target.value as CardVisibility;
                        void handleAction(
                          item.id,
                          visibility === 'public'
                            ? 'Card is now visible in Explore.'
                            : visibility === 'close_friends'
                              ? 'Card is shared with your Close Friends.'
                              : visibility === 'early_access'
                                ? 'Card is shared with your Close Friends as early access.'
                                : 'Card is now private and hidden from Explore.',
                          () => onSetVisibility(item.id, visibility)
                        );
                      }}
                      className="min-h-[34px] rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-900 focus:border-zinc-900 focus:outline-none disabled:opacity-50 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:focus:border-white cursor-pointer disabled:cursor-not-allowed"
                    >
                      <option value="private">Private</option>
                      <option value="public">Public</option>
                      {serverToken && (
                        <>
                          <option value="close_friends">Close Friends</option>
                          <option value="early_access">Early Access</option>
                        </>
                      )}
                    </AppSelect>
                  </div>
                </div>

                {/* Action Bar */}
                <div className="mt-4 pt-3 border-t border-zinc-100 dark:border-[#27272A] flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isBusy || isViewer}
                    title={isViewer ? 'Viewer access is read-only' : 'Edit in Studio'}
                    onClick={() => onEditCard(item)}
                    className="inline-flex flex-1 min-h-[36px] items-center justify-center gap-1 rounded-lg bg-[#09090B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                  >
                    Edit
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>

                  {retention.canRenew && onRenewCard && serverToken && (
                    <button
                      type="button"
                      disabled={isBusy || isViewer || isRenewCreditBlocked}
                      title={
                        isViewer
                          ? 'Viewer access is read-only'
                          : isRenewCreditBlocked
                            ? 'Insufficient balance to renew retention'
                            : 'Renew card retention for +30 days'
                      }
                      onClick={() =>
                        void handleAction(
                          item.id,
                          'Card retention renewed for +30 days.',
                          () => onRenewCard(item.id)
                        )
                      }
                      className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-[11px] font-medium tabular-nums text-zinc-800 transition-colors hover:border-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 dark:hover:border-zinc-600 dark:hover:text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                    >
                      <Clock className="h-3 w-3" />
                      Renew +30d ({renewCardCost === 0 ? `0 cr · ${plan === 'business' ? 'Business' : 'Pro'}` : `${renewCardCost} cr`})
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isBusy || isViewer || isCreateCreditBlocked}
                    title={
                      isViewer
                        ? 'Viewer access is read-only'
                        : isCreateCreditBlocked
                          ? 'Insufficient balance to create a duplicate'
                          : 'Duplicate card'
                    }
                    aria-label="Duplicate card"
                    onClick={() =>
                      void handleAction(item.id, 'Card duplicated.', () =>
                        onDuplicateCard(item.id)
                      )
                    }
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 transition-colors hover:border-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>

                  {versionCount > 0 && (
                    <button
                      type="button"
                      disabled={isBusy || isViewer}
                      title={isViewer ? 'Viewer access is read-only' : 'Version history'}
                      aria-label={`Version history (${versionCount})`}
                      onClick={() => setHistoryCard(item)}
                      className="inline-flex h-9 px-2 items-center justify-center gap-1 rounded-lg border border-zinc-200 text-[11px] font-mono tabular-nums text-zinc-600 transition-colors hover:border-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <History className="h-3.5 w-3.5" />
                      {versionCount}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setFullScreenCard(item)}
                    title="Open card in full screen"
                    aria-label="Open card in full screen"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 transition-colors hover:border-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-white cursor-pointer"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>

                  {item.visibility === 'public' && !item.archived && (
                    <button
                      type="button"
                      onClick={() => setEmbedCard(item)}
                      title="Embed card on website"
                      aria-label="Embed card"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 transition-colors hover:border-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-white cursor-pointer"
                    >
                      <Code2 className="h-3.5 w-3.5" />
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isBusy}
                    title="Export PNG"
                    onClick={() => {
                      void exportCardToPng(item, {
                        ownerBadge,
                        customWatermark: isPaid
                          ? effectiveBrandKit?.watermarkText || customWatermark
                          : undefined,
                        brandName: isPaid ? effectiveBrandKit?.brandName : undefined,
                        brandAccentColor: isPaid
                          ? effectiveBrandKit?.accentColor
                          : undefined,
                        brandLogoUrl: isPaid ? effectiveBrandKit?.logoUrl : undefined,
                        scale: isPaid ? 2 : 1,
                      })
                        .then(() => {
                          onTrackExport(item.id);
                          onPromptFeedback?.();
                        })
                        .catch(() => {
                          setStatusNote('Unable to export this card in your browser.');
                          onPromptFeedback?.();
                        });
                    }}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 transition-colors hover:border-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-white disabled:opacity-50 cursor-pointer"
                    aria-label="Download PNG"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    disabled={isBusy || isViewer}
                    title={
                      isViewer
                        ? 'Viewer access is read-only'
                        : item.imageUrl
                          ? 'Re-upload PNG to R2'
                          : 'Save PNG to R2'
                    }
                    onClick={() =>
                      void handleAction(
                        item.id,
                        'PNG snapshot uploaded and linked to your card.',
                        () => onUploadCardImage(item)
                      )
                    }
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 transition-colors hover:border-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    aria-label="Save PNG snapshot to R2"
                  >
                    <CloudUpload className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    disabled={isBusy || item.visibility !== 'public' || item.archived || !item.imageKey}
                    title={
                      item.archived
                        ? 'Restore this card before sharing'
                        : item.visibility !== 'public'
                          ? 'Make this card public to share its image'
                          : !item.imageKey
                            ? 'Save a PNG snapshot first'
                            : 'Copy image link'
                    }
                    onClick={async () => {
                      const imageLink = `${window.location.origin}/image/${encodeURIComponent(item.id)}`;
                      const copiedId = `${item.id}:image`;
                      try {
                        await navigator.clipboard.writeText(imageLink);
                        setCopiedLink(copiedId);
                        window.setTimeout(
                          () =>
                            setCopiedLink((current) =>
                              current === copiedId ? null : current
                            ),
                          2200
                        );
                        setStatusNote('Image link copied to clipboard.');
                        onPromptFeedback?.();
                      } catch {
                        setCopiedLink(null);
                        setStatusNote('Could not copy the image link. Check clipboard permissions.');
                      }
                    }}
                    className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-800 transition-colors hover:border-zinc-500 hover:bg-zinc-50 hover:text-zinc-950 dark:border-[#3F3F46] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:border-zinc-500 dark:hover:bg-[#27272A] dark:hover:text-white disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    aria-label="Copy image link"
                  >
                    {copiedLink === `${item.id}:image` ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5" />
                    )}
                    <span aria-live="polite">
                      {copiedLink === `${item.id}:image` ? 'Image link copied' : 'Copy image link'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy || item.visibility !== 'public' || item.archived}
                    title={item.archived ? 'Restore this card before sharing' : item.visibility !== 'public' ? 'Make this card public to share it' : 'Copy card page link'}
                    onClick={async () => {
                      const cardLink = `${window.location.origin}/c/${encodeURIComponent(item.id)}`;
                      const copiedId = `${item.id}:card`;
                      try {
                        await navigator.clipboard.writeText(cardLink);
                        setCopiedLink(copiedId);
                        window.setTimeout(
                          () =>
                            setCopiedLink((current) =>
                              current === copiedId ? null : current
                            ),
                          2200
                        );
                        setStatusNote('Card page link copied to clipboard.');
                        onPromptFeedback?.();
                      } catch {
                        setCopiedLink(null);
                        setStatusNote('Could not copy the card link. Check clipboard permissions.');
                      }
                    }}
                    className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 text-[11px] font-medium text-zinc-600 transition-colors hover:border-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-white disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    aria-label="Copy card page link"
                  >
                    {copiedLink === `${item.id}:card` ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5" />
                    )}
                    <span aria-live="polite">
                      {copiedLink === `${item.id}:card` ? 'Card link copied' : 'Copy card link'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy || isViewer}
                    title={
                      isViewer
                        ? 'Viewer access is read-only'
                        : item.archived
                          ? 'Restore card'
                          : 'Archive card'
                    }
                    onClick={() =>
                      void handleAction(
                        item.id,
                        item.archived ? 'Card restored to Active.' : 'Card archived.',
                        () => onToggleArchive(item.id, !item.archived)
                      )
                    }
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 transition-colors hover:border-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    aria-label={item.archived ? 'Unarchive card' : 'Archive card'}
                  >
                    {item.archived ? (
                      <ArchiveRestore className="h-3.5 w-3.5" />
                    ) : (
                      <Archive className="h-3.5 w-3.5" />
                    )}
                  </button>

                  {confirmingDelete ? (
                    <button
                      type="button"
                      disabled={isBusy || isViewer}
                      onClick={() => {
                        setConfirmDeleteId(null);
                        void handleAction(item.id, 'Card deleted.', () =>
                          onDeleteCard(item)
                        );
                      }}
                      className="min-h-[36px] rounded-lg bg-zinc-950 px-2.5 py-1.5 text-[11px] font-semibold text-white dark:bg-white dark:text-[#09090B] cursor-pointer whitespace-nowrap"
                    >
                      Confirm
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy || isViewer}
                      onClick={() => setConfirmDeleteId(item.id)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 text-zinc-500 transition-colors hover:border-zinc-400 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                      aria-label="Delete card"
                      title={isViewer ? 'Viewer access is read-only' : 'Delete card'}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {confirmBulkDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="bulk-delete-title"
            className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-5 shadow-xl dark:border-[#27272A] dark:bg-[#121215]"
          >
            <h2 id="bulk-delete-title" className="text-base font-semibold text-zinc-950 dark:text-white">
              Delete {selectedCards.length} selected {selectedCards.length === 1 ? 'card' : 'cards'}?
            </h2>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              This permanently deletes the selected saved cards. This action cannot be undone.
            </p>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setConfirmBulkDelete(false)}
                className="min-h-[40px] rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-[#27272A] dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={bulkManaging || selectedCards.length === 0}
                onClick={() => void handleBulkDelete()}
                className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
              >
                {bulkManaging && <Loader2 className="h-4 w-4 animate-spin" />}
                Delete {selectedCards.length} {selectedCards.length === 1 ? 'card' : 'cards'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Version History Modal */}
      {historyCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Card version history"
            className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 shadow-xl dark:border-[#27272A] dark:bg-[#121215]"
          >
            <div className="flex items-center justify-between gap-3 border-b border-zinc-200 pb-3 dark:border-[#27272A]">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-zinc-500" />
                <h3 className="text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                  Version History ({historyCard.versions?.length || 0})
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close version history"
                onClick={() => setHistoryCard(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 text-zinc-500 hover:text-zinc-950 dark:border-[#27272A] dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 max-h-[60vh] space-y-2.5 overflow-y-auto pr-1">
              {(historyCard.versions || []).length === 0 ? (
                <p className="py-6 text-center text-xs text-zinc-500">
                  No previous revisions recorded yet. Edit and update this card in Studio to save snapshots.
                </p>
              ) : (
                (historyCard.versions || []).map((v) => {
                  const t = CARD_THEMES[v.theme] || CARD_THEMES['midnight-dark'];
                  const isRestoring = restoringVersionId === v.versionId;
                  return (
                    <div
                      key={v.versionId}
                      className="flex items-start justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-[#27272A] dark:bg-[#09090B]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-500">
                          <span>{new Date(v.savedAtMs).toLocaleString()}</span>
                          <span>·</span>
                          <span>{t.shortName}</span>
                          <span>·</span>
                          <span>{v.aspectRatio}</span>
                        </div>
                        <p className="mt-1 text-xs font-medium text-zinc-900 dark:text-zinc-200 line-clamp-2">
                          {v.quote}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isRestoring}
                        onClick={() => {
                          setRestoringVersionId(v.versionId);
                          void onRestoreVersion(historyCard.id, v.versionId)
                            .then(() => {
                              setStatusNote('Restored card revision.');
                              setHistoryCard(null);
                            })
                            .catch((err) =>
                              setStatusNote(
                                err instanceof Error ? err.message : 'Restore failed.'
                              )
                            )
                            .finally(() => setRestoringVersionId(null));
                        }}
                        className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-900 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#121215] dark:text-white dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="h-3 w-3" />
                        {isRestoring ? '...' : 'Restore'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
      <CardFullScreenModal
        open={Boolean(fullScreenCard)}
        onClose={() => setFullScreenCard(null)}
        card={fullScreenCard}
        ownerBadge={ownerBadge}
        title={fullScreenCard?.author || 'Saved Card'}
        permalinkPath={
          fullScreenCard && fullScreenCard.visibility === 'public' && !fullScreenCard.archived
            ? `/c/${encodeURIComponent(fullScreenCard.id)}`
            : undefined
        }
      />

      <EmbedCodeModal
        open={Boolean(embedCard)}
        onClose={() => setEmbedCard(null)}
        embedType="card"
        cardId={embedCard?.id || ''}
        title={embedCard?.quote.slice(0, 80)}
      />
    </section>
  );
};
