import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Building2,
  Check,
  Copy,
  ExternalLink,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Link2,
  Loader2,
  Lock,
  Palette,
  Plus,
  Save,
  Search,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { AppSelect } from '../components/AppSelect';
import { VerifiedBadge, officialSealVariant } from '../components/VerifiedBadge';
import {
  apiCheckTeamAvailability,
  apiCreateTeam,
  apiDeleteTeam,
  apiGetTeamJoinRequests,
  apiInviteTeamMember,
  apiListPublicTeams,
  apiRemoveTeamMember,
  apiRequestJoinTeam,
  apiReviewTeamJoinRequest,
  apiUpdateTeam,
  apiUpdateTeamMemberRole,
  apiUploadCardAsset,
  PublicTeamDirectoryItem,
} from '../services/cardRepository';
import { readImageAsResizedDataUrl } from '../utils/readImageAsDataUrl';
import { apiInitializePaystackSeatCheckout } from '../services/creditsApi';
import { OfficialTeamFunction, TeamJoinRequest, TeamWorkspace } from '../types/card';
import {
  BUSINESS_EXTRA_SEAT_PRICE_NGN,
  BUSINESS_EXTRA_SEAT_PRICE_USD,
  BUSINESS_TEAM_MEMBER_LIMIT,
  OFFICIAL_TEAM_MEMBER_LIMIT,
  PRO_TEAM_MEMBER_LIMIT,
  WorkspacePlanTier,
} from '../types/credits';
import { BackgroundLibraryAdminPage } from './BackgroundLibraryAdminPage';

const OFFICIAL_FUNCTION_LABEL: Record<OfficialTeamFunction, string> = {
  platform: 'Platform HQ',
  changelogs: 'Changelogs',
  background_designer: 'Background Designer',
  brand: 'Official Brand',
};

interface TeamsPageProps {
  isSignedIn: boolean;
  token: string | null;
  currentUserId: string | null;
  isPlatformOwner?: boolean;
  userPlan: WorkspacePlanTier;
  teams: TeamWorkspace[];
  activeTeamId: string | null;
  onRefreshTeams: () => Promise<void>;
  onSelectActiveTeam: (teamId: string | null) => void;
  onOpenTeamProfile: (slug: string) => void;
  onOpenCreatorProfile: (username: string) => void;
  onOpenBrandKit: (teamId: string) => void;
  onOpenPricing: () => void;
  onOpenStudio: () => void;
  onRequireSignIn: () => void;
  onBack: () => void;
}

export const TeamsPage: React.FC<TeamsPageProps> = ({
  isSignedIn,
  token,
  currentUserId,
  isPlatformOwner = false,
  userPlan,
  teams,
  activeTeamId,
  onRefreshTeams,
  onSelectActiveTeam,
  onOpenTeamProfile,
  onOpenCreatorProfile,
  onOpenBrandKit,
  onOpenPricing,
  onOpenStudio,
  onRequireSignIn,
  onBack,
}) => {
  const canCreatePrivateTeam =
    userPlan === 'pro' || userPlan === 'business' || Boolean(isPlatformOwner);
  const [viewMode, setViewMode] = useState<'mine' | 'discover'>(
    isSignedIn ? 'mine' : 'discover'
  );
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(
    activeTeamId || teams[0]?.id || null
  );
  const [tab, setTab] = useState<'profile' | 'members' | 'backgrounds' | 'settings'>('profile');
  const [showCreate, setShowCreate] = useState(false);

  // Public directory search & filter
  const [discoverQuery, setDiscoverQuery] = useState('');
  const [discoverFilter, setDiscoverFilter] = useState<'all' | 'official' | 'verified' | 'open'>(
    'all'
  );
  const [discoverTeams, setDiscoverTeams] = useState<PublicTeamDirectoryItem[]>([]);
  const [discoverTotal, setDiscoverTotal] = useState(0);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [joiningTeamSlug, setJoiningTeamSlug] = useState<string | null>(null);

  // Create team form
  const [newName, setNewName] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [newBio, setNewBio] = useState('');
  const [newIsPublic, setNewIsPublic] = useState(true);
  const [newAllowJoinRequests, setNewAllowJoinRequests] = useState(true);
  const [availability, setAvailability] = useState<{
    checking: boolean;
    available: boolean;
    normalizedSlug: string;
    error?: string;
  }>({ checking: false, available: true, normalizedSlug: '' });
  const [creating, setCreating] = useState(false);

  // Feedback
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  // Edit profile state
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [coverPhotoUrl, setCoverPhotoUrl] = useState('');
  const [coverPhotoPosition, setCoverPhotoPosition] = useState<'top' | 'center' | 'bottom'>(
    'center'
  );
  const [website, setWebsite] = useState('');
  const [xLink, setXLink] = useState('');
  const [linkedin, setLinkedin] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [showMembersPublicly, setShowMembersPublicly] = useState(true);
  const [allowJoinRequests, setAllowJoinRequests] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [teamMediaBusy, setTeamMediaBusy] = useState<'cover' | 'logo' | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  // Member invite & join requests state
  const [inviteIdentifier, setInviteIdentifier] = useState('');
  const [inviteRole, setInviteRole] = useState<'editor' | 'viewer'>('editor');
  const [memberBusy, setMemberBusy] = useState<string | null>(null);
  const [joinRequests, setJoinRequests] = useState<TeamJoinRequest[]>([]);
  const [approveRole, setApproveRole] = useState<'editor' | 'viewer'>('editor');
  const [expandSeatCount, setExpandSeatCount] = useState(1);
  const [seatCheckoutBusy, setSeatCheckoutBusy] = useState(false);

  // Delete modal/panel state
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteCardAction, setDeleteCardAction] = useState<'move' | 'delete'>('move');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  const selectedTeam =
    teams.find((t) => t.id === selectedTeamId) || teams[0] || null;
  const isOwner = Boolean(
    selectedTeam && (selectedTeam.ownerId === currentUserId || selectedTeam.canManage)
  );
  const selectedMemberRole = selectedTeam
    ? isOwner
      ? 'owner'
      : selectedTeam.members.find((m) => m.userId === currentUserId)?.role || 'viewer'
    : 'viewer';
  const canOpenBackgroundDesigner = Boolean(
    selectedTeam &&
      selectedTeam.isOfficial &&
      selectedTeam.officialFunction === 'background_designer' &&
      (selectedMemberRole === 'owner' || selectedMemberRole === 'editor')
  );
  const effectiveMemberLimit = selectedTeam
    ? selectedTeam.memberLimit ??
      (selectedTeam.isOfficial
        ? OFFICIAL_TEAM_MEMBER_LIMIT
        : selectedTeam.ownerPlan === 'business'
          ? BUSINESS_TEAM_MEMBER_LIMIT
          : selectedTeam.ownerPlan === 'pro'
            ? PRO_TEAM_MEMBER_LIMIT
            : 1)
    : BUSINESS_TEAM_MEMBER_LIMIT;
  const baseMemberLimit = selectedTeam
    ? selectedTeam.baseMemberLimit ??
      (selectedTeam.isOfficial
        ? effectiveMemberLimit
        : selectedTeam.ownerPlan === 'business'
          ? BUSINESS_TEAM_MEMBER_LIMIT
          : selectedTeam.ownerPlan === 'pro'
            ? PRO_TEAM_MEMBER_LIMIT
            : 1)
    : BUSINESS_TEAM_MEMBER_LIMIT;
  const extraSeatsCount = selectedTeam?.extraSeats ?? 0;
  const extraSeatPriceNgn = selectedTeam?.extraSeatPriceNgn ?? BUSINESS_EXTRA_SEAT_PRICE_NGN;
  const extraSeatPriceUsd = selectedTeam?.extraSeatPriceUsd ?? BUSINESS_EXTRA_SEAT_PRICE_USD;
  const seatsRemaining = Math.max(0, effectiveMemberLimit - (selectedTeam?.members.length ?? 0));
  const canExpandSelectedSeats = Boolean(
    selectedTeam &&
      isOwner &&
      !selectedTeam.isOfficial &&
      (selectedTeam.canExpandSeats || selectedTeam.ownerPlan === 'business' || userPlan === 'business')
  );

  useEffect(() => {
    if (!selectedTeam && teams.length > 0) {
      setSelectedTeamId(teams[0].id);
    } else if (selectedTeam && selectedTeamId !== selectedTeam.id) {
      setSelectedTeamId(selectedTeam.id);
    }
  }, [teams, selectedTeam, selectedTeamId]);

  useEffect(() => {
    if (!selectedTeam) return;
    setName(selectedTeam.name);
    setSlug(selectedTeam.slug || '');
    setBio(selectedTeam.bio || '');
    setAvatarUrl(selectedTeam.avatarUrl || '');
    setCoverPhotoUrl(selectedTeam.coverPhotoUrl || '');
    setCoverPhotoPosition(selectedTeam.coverPhotoPosition || 'center');
    setWebsite(selectedTeam.socialLinks?.website || '');
    setXLink(selectedTeam.socialLinks?.x || '');
    setLinkedin(selectedTeam.socialLinks?.linkedin || '');
    setIsPublic(selectedTeam.isPublic !== false);
    setShowMembersPublicly(selectedTeam.showMembersPublicly !== false);
    setAllowJoinRequests(selectedTeam.allowJoinRequests !== false);
    setDeleteOpen(false);
    setDeleteConfirmText('');
    setDeleteCardAction('move');
    setExpandSeatCount(1);
    if (
      tab === 'backgrounds' &&
      !(
        selectedTeam.isOfficial &&
        selectedTeam.officialFunction === 'background_designer' &&
        (selectedTeam.ownerId === currentUserId ||
          selectedTeam.canManage ||
          selectedTeam.members.some(
            (m) => m.userId === currentUserId && (m.role === 'owner' || m.role === 'editor')
          ))
      )
    ) {
      setTab('profile');
    }
  }, [selectedTeam]);

  // Live debounced team name/handle availability check (like username check)
  useEffect(() => {
    if (!showCreate) return;
    const trimmedName = newName.trim();
    const trimmedSlug = newSlug.trim();
    if (!trimmedName && !trimmedSlug) {
      setAvailability({ checking: false, available: true, normalizedSlug: '' });
      return;
    }
    let active = true;
    setAvailability((prev) => ({ ...prev, checking: true }));
    const timer = window.setTimeout(() => {
      apiCheckTeamAvailability({ name: trimmedName, slug: trimmedSlug })
        .then((res) => {
          if (active) {
            setAvailability({
              checking: false,
              available: res.available,
              normalizedSlug: res.normalizedSlug,
              error: res.error,
            });
          }
        })
        .catch(() => {
          if (active) setAvailability({ checking: false, available: true, normalizedSlug: '' });
        });
    }, 260);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [showCreate, newName, newSlug]);

  // Keep Free accounts on public teams when creating
  useEffect(() => {
    if (!canCreatePrivateTeam && !newIsPublic) {
      setNewIsPublic(true);
    }
  }, [canCreatePrivateTeam, newIsPublic]);

  useEffect(() => {
    if (!isSignedIn && viewMode !== 'discover') {
      setViewMode('discover');
      setShowCreate(false);
    }
  }, [isSignedIn, viewMode]);

  // Load public teams directory when in discover view
  useEffect(() => {
    if (viewMode !== 'discover') return;
    let active = true;
    setDiscoverLoading(true);
    setDiscoverError(null);
    const timer = window.setTimeout(() => {
      apiListPublicTeams({
        q: discoverQuery,
        filter: discoverFilter,
        token,
      })
        .then((res) => {
          if (!active) return;
          setDiscoverTeams(res.teams);
          setDiscoverTotal(res.total);
        })
        .catch((err) => {
          if (!active) return;
          setDiscoverError(err instanceof Error ? err.message : 'Could not load public teams.');
          setDiscoverTeams([]);
          setDiscoverTotal(0);
        })
        .finally(() => {
          if (active) setDiscoverLoading(false);
        });
    }, discoverQuery.trim() ? 220 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [viewMode, discoverQuery, discoverFilter, token]);

  // Load pending join requests for team owner
  useEffect(() => {
    if (!token || !selectedTeam || !isOwner) {
      setJoinRequests([]);
      return;
    }
    let active = true;
    apiGetTeamJoinRequests(token, selectedTeam.id)
      .then((list) => {
        if (active) setJoinRequests(list);
      })
      .catch(() => {
        if (active) setJoinRequests([]);
      });
    return () => {
      active = false;
    };
  }, [token, selectedTeam, isOwner]);

  const showToast = (msg: string) => {
    setErrorMessage(null);
    setStatusMessage(msg);
  };

  const showError = (err: unknown, fallback: string) => {
    setStatusMessage(null);
    setErrorMessage(err instanceof Error ? err.message : fallback);
  };

  const handleQuickJoinRequest = async (team: PublicTeamDirectoryItem) => {
    if (!isSignedIn || !token) {
      onRequireSignIn();
      return;
    }
    setJoiningTeamSlug(team.slug);
    setErrorMessage(null);
    try {
      await apiRequestJoinTeam(token, team.slug);
      setDiscoverTeams((prev) =>
        prev.map((item) =>
          item.id === team.id ? { ...item, viewerRequestStatus: 'pending' } : item
        )
      );
      showToast(`Join request sent to ${team.name}.`);
    } catch (err) {
      showError(err, 'Could not send join request.');
    } finally {
      setJoiningTeamSlug(null);
    }
  };

  const handleCreateTeam = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token || !newName.trim() || !availability.available) return;
    const effectiveIsPublic = canCreatePrivateTeam ? newIsPublic : true;
    setCreating(true);
    setErrorMessage(null);
    try {
      const created = await apiCreateTeam(token, newName.trim(), {
        slug: newSlug.trim() || undefined,
        bio: newBio.trim() || undefined,
        isPublic: effectiveIsPublic,
        allowJoinRequests: effectiveIsPublic ? newAllowJoinRequests : false,
      });
      await onRefreshTeams();
      setSelectedTeamId(created.id);
      setViewMode('mine');
      setNewName('');
      setNewSlug('');
      setNewBio('');
      setNewIsPublic(true);
      setNewAllowJoinRequests(true);
      setShowCreate(false);
      setTab('profile');
      showToast(`Created ${effectiveIsPublic ? 'public' : 'private'} team "${created.name}".`);
    } catch (err) {
      showError(err, 'Could not create team.');
    } finally {
      setCreating(false);
    }
  };

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token || !selectedTeam || !isOwner) return;
    const cannotMakePrivate = !canCreatePrivateTeam && selectedTeam.isPublic !== false;
    const effectiveIsPublic = cannotMakePrivate ? true : isPublic;
    setSavingProfile(true);
    setErrorMessage(null);
    try {
      await apiUpdateTeam(token, selectedTeam.id, {
        name: name.trim(),
        slug: slug.trim(),
        bio: bio.trim(),
        avatarUrl: avatarUrl.trim(),
        coverPhotoUrl: coverPhotoUrl.trim(),
        coverPhotoPosition,
        socialLinks: {
          website: website.trim(),
          x: xLink.trim(),
          linkedin: linkedin.trim(),
        },
        isPublic: effectiveIsPublic,
        showMembersPublicly,
        allowJoinRequests: effectiveIsPublic ? allowJoinRequests : false,
      });
      await onRefreshTeams();
      showToast('Team profile saved.');
    } catch (err) {
      showError(err, 'Could not save team profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleTeamMediaUpload = async (kind: 'logo' | 'cover', file: File | undefined) => {
    if (!token || !file || !selectedTeam || !isOwner) return;
    setTeamMediaBusy(kind);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const dataUrl = await readImageAsResizedDataUrl(
        file,
        kind === 'logo' ? 512 : 1600,
        kind === 'logo' ? 'png' : 'auto'
      );
      const uploaded = await apiUploadCardAsset(token, dataUrl);
      if (kind === 'logo') setAvatarUrl(uploaded.assetUrl);
      else setCoverPhotoUrl(uploaded.assetUrl);
      await apiUpdateTeam(
        token,
        selectedTeam.id,
        kind === 'logo'
          ? { avatarUrl: uploaded.assetUrl }
          : { coverPhotoUrl: uploaded.assetUrl }
      );
      await onRefreshTeams();
      showToast(
        kind === 'logo'
          ? 'Team logo uploaded and saved.'
          : 'Team cover banner uploaded and saved.'
      );
    } catch (err) {
      showError(err, kind === 'logo' ? 'Logo upload failed.' : 'Cover upload failed.');
    } finally {
      setTeamMediaBusy(null);
      if (logoInputRef.current) logoInputRef.current.value = '';
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  const handleReviewJoinRequest = async (
    requestId: string,
    action: 'approve' | 'decline',
    username: string
  ) => {
    if (!token || !selectedTeam) return;
    setMemberBusy(`jr:${requestId}`);
    setErrorMessage(null);
    try {
      await apiReviewTeamJoinRequest(token, selectedTeam.id, requestId, action, approveRole);
      setJoinRequests((prev) =>
        prev.map((r) =>
          r.id === requestId
            ? { ...r, status: action === 'approve' ? 'approved' : 'declined' }
            : r
        )
      );
      await onRefreshTeams();
      showToast(
        action === 'approve'
          ? `Approved @${username} as ${approveRole}.`
          : `Declined join request from @${username}.`
      );
    } catch (err) {
      showError(err, 'Could not review join request.');
    } finally {
      setMemberBusy(null);
    }
  };

  const handleInviteMember = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token || !selectedTeam || !inviteIdentifier.trim()) return;
    setMemberBusy('invite');
    setErrorMessage(null);
    try {
      await apiInviteTeamMember(token, selectedTeam.id, inviteIdentifier.trim(), inviteRole);
      setInviteIdentifier('');
      await onRefreshTeams();
      showToast('Member added to team.');
    } catch (err) {
      showError(err, 'Could not add team member.');
    } finally {
      setMemberBusy(null);
    }
  };

  const handleExpandSeats = async () => {
    if (!token || !selectedTeam || !canExpandSelectedSeats) return;
    const count = Math.max(1, Math.min(25, Math.floor(expandSeatCount) || 1));
    setSeatCheckoutBusy(true);
    setErrorMessage(null);
    try {
      const res = await apiInitializePaystackSeatCheckout(token, selectedTeam.id, count);
      window.location.assign(res.authorizationUrl);
    } catch (err) {
      showError(err, 'Could not start Paystack seat checkout.');
      setSeatCheckoutBusy(false);
    }
  };

  const handleRoleChange = async (memberId: string, role: 'editor' | 'viewer') => {
    if (!token || !selectedTeam) return;
    setMemberBusy(`role:${memberId}`);
    setErrorMessage(null);
    try {
      await apiUpdateTeamMemberRole(token, selectedTeam.id, memberId, role);
      await onRefreshTeams();
      showToast(`Updated member role to ${role}.`);
    } catch (err) {
      showError(err, 'Could not update role.');
    } finally {
      setMemberBusy(null);
    }
  };

  const handleRemoveMember = async (memberId: string, memberName: string) => {
    if (!token || !selectedTeam) return;
    setMemberBusy(`remove:${memberId}`);
    setErrorMessage(null);
    try {
      await apiRemoveTeamMember(token, selectedTeam.id, memberId);
      await onRefreshTeams();
      if (memberId === currentUserId) {
        if (activeTeamId === selectedTeam.id) onSelectActiveTeam(null);
        setSelectedTeamId(null);
        showToast(`You left ${selectedTeam.name}.`);
      } else {
        showToast(`Removed ${memberName} from ${selectedTeam.name}.`);
      }
    } catch (err) {
      showError(err, 'Could not remove member.');
    } finally {
      setMemberBusy(null);
    }
  };

  const handleDeleteTeam = async () => {
    if (!token || !selectedTeam || !isOwner) return;
    setDeleting(true);
    setErrorMessage(null);
    try {
      const res = await apiDeleteTeam(token, selectedTeam.id, deleteCardAction);
      if (activeTeamId === selectedTeam.id) {
        onSelectActiveTeam(null);
      }
      setSelectedTeamId(null);
      setDeleteOpen(false);
      await onRefreshTeams();
      showToast(
        res.cardAction === 'delete'
          ? `Deleted "${selectedTeam.name}" and ${res.affectedCards} card${res.affectedCards === 1 ? '' : 's'}.`
          : `Deleted "${selectedTeam.name}". Moved ${res.affectedCards} card${res.affectedCards === 1 ? '' : 's'} to your personal workspace.`
      );
    } catch (err) {
      showError(err, 'Could not delete team.');
    } finally {
      setDeleting(false);
    }
  };

  const handleCopyTeamLink = async (teamSlug: string) => {
    const url = `${window.location.origin}/team/${teamSlug}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedSlug(teamSlug);
      window.setTimeout(() => setCopiedSlug(null), 2000);
    } catch {
      showError(new Error('Could not copy link.'), 'Could not copy link.');
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>
          <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-3xl">
            Teams
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Manage your team workspaces or discover public teams across LogToCard.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isSignedIn ? (
            <>
              <div
                role="tablist"
                aria-label="Teams views"
                className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-[#27272A] dark:bg-[#121215]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'mine'}
                  onClick={() => setViewMode('mine')}
                  className={`inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 text-xs font-semibold transition-colors cursor-pointer ${
                    viewMode === 'mine'
                      ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                      : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
                  }`}
                >
                  My Teams
                  <span className="font-mono text-[11px] tabular-nums opacity-75">
                    {teams.length}
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'discover'}
                  onClick={() => {
                    setViewMode('discover');
                    setShowCreate(false);
                  }}
                  className={`inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 text-xs font-semibold transition-colors cursor-pointer ${
                    viewMode === 'discover'
                      ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                      : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
                  }`}
                >
                  <Search className="h-3.5 w-3.5" />
                  Find Public Teams
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setViewMode('mine');
                  setShowCreate((prev) => !prev);
                }}
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                New Team
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onRequireSignIn}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
            >
              Sign in to Manage Teams
            </button>
          )}
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="mb-5 flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-800 dark:text-emerald-200"
        >
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-emerald-700 hover:underline dark:text-emerald-300 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="mb-5 flex items-center justify-between rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-300"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-red-700 hover:underline dark:text-red-300 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {isSignedIn && showCreate && (
        <form
          onSubmit={(event) => void handleCreateTeam(event)}
          className="mb-6 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs dark:border-[#27272A] dark:bg-[#121215]"
        >
          <h2 className="mb-3 text-sm font-semibold text-zinc-950 dark:text-white">
            Create a Team Workspace
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Team name
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={60}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Kontyra Studio"
                className="min-h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-950 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Public handle (optional)
              </label>
              <input
                type="text"
                maxLength={40}
                value={newSlug}
                onChange={(e) => setNewSlug(e.target.value)}
                placeholder="kontyra-studio"
                className="min-h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 font-mono text-sm text-zinc-950 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
              />
            </div>
            <div className="sm:col-span-2">
              {newName.trim().length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {availability.checking ? (
                    <span className="inline-flex items-center gap-1 text-zinc-500">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Checking availability…
                    </span>
                  ) : availability.available ? (
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                      <Check className="h-3.5 w-3.5" />
                      Available as <span className="font-mono">/team/{availability.normalizedSlug}</span>
                    </span>
                  ) : (
                    <span className="font-medium text-red-600 dark:text-red-400">
                      {availability.error || 'Team name or handle is unavailable.'}
                    </span>
                  )}
                </div>
              )}
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Short bio (optional)
              </label>
              <input
                type="text"
                maxLength={280}
                value={newBio}
                onChange={(e) => setNewBio(e.target.value)}
                placeholder="Design systems, product updates, and social cards from our team."
                className="min-h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-950 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
              />
            </div>
            <div className="sm:col-span-2 space-y-2 pt-1">
              <div className="flex flex-wrap items-center gap-4">
                <div className="inline-flex rounded-lg border border-zinc-300 p-0.5 dark:border-[#3F3F46]">
                  <button
                    type="button"
                    onClick={() => setNewIsPublic(true)}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                      newIsPublic
                        ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                        : 'text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5" />
                    Public Team
                  </button>
                  <button
                    type="button"
                    disabled={!canCreatePrivateTeam}
                    onClick={() => {
                      if (canCreatePrivateTeam) setNewIsPublic(false);
                    }}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold ${
                      !canCreatePrivateTeam
                        ? 'cursor-not-allowed text-zinc-400 dark:text-zinc-600'
                        : !newIsPublic
                          ? 'cursor-pointer bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                          : 'cursor-pointer text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    <Lock className="h-3.5 w-3.5" />
                    Private Team
                  </button>
                </div>
                {newIsPublic && (
                  <label className="inline-flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={newAllowJoinRequests}
                      onChange={(e) => setNewAllowJoinRequests(e.target.checked)}
                    />
                    Allow users to request to join
                  </label>
                )}
              </div>
              {!canCreatePrivateTeam ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Private teams are members-only and hidden from public search. Available on Pro or
                  Business plans.{' '}
                  <button
                    type="button"
                    onClick={onOpenPricing}
                    className="font-semibold text-zinc-950 underline hover:opacity-80 dark:text-white cursor-pointer"
                  >
                    Upgrade
                  </button>
                </p>
              ) : !newIsPublic ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Private teams are visible strictly to invited members and never appear in public
                  search or on team profile pages.
                </p>
              ) : null}
            </div>
          </div>
          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="min-h-9 rounded-lg border border-zinc-300 px-3.5 text-xs font-medium text-zinc-700 dark:border-[#3F3F46] dark:text-zinc-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                creating ||
                newName.trim().length < 2 ||
                availability.checking ||
                !availability.available
              }
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-[#09090B] cursor-pointer"
            >
              {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Create Team
            </button>
          </div>
        </form>
      )}

      {viewMode === 'discover' ? (
        <section className="space-y-5">
          <div className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#121215] sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                type="search"
                value={discoverQuery}
                onChange={(e) => setDiscoverQuery(e.target.value)}
                placeholder="Search public teams by name, @handle, bio, or owner…"
                aria-label="Search public teams"
                className="min-h-10 w-full rounded-lg border border-zinc-300 bg-white pl-9 pr-9 text-sm text-zinc-950 placeholder:text-zinc-400 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
              />
              {discoverQuery && (
                <button
                  type="button"
                  onClick={() => setDiscoverQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'official', label: 'Official' },
                    { id: 'verified', label: 'Verified' },
                    { id: 'open', label: 'Open to Join' },
                  ] as const
                ).map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setDiscoverFilter(id)}
                    className={`min-h-8 whitespace-nowrap shrink-0 rounded-md px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                      discoverFilter === id
                        ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                        : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="ml-auto font-mono text-xs text-zinc-500 tabular-nums sm:ml-2">
                {discoverTotal} public team{discoverTotal === 1 ? '' : 's'}
              </span>
            </div>
          </div>

          {discoverError ? (
            <div
              role="alert"
              className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-center text-xs font-medium text-red-700 dark:text-red-300"
            >
              {discoverError}
            </div>
          ) : discoverLoading && discoverTeams.length === 0 ? (
            <div className="flex min-h-48 items-center justify-center rounded-2xl border border-zinc-200 bg-white dark:border-[#27272A] dark:bg-[#121215]">
              <Loader2 className="h-5 w-5 animate-spin text-zinc-500" />
            </div>
          ) : discoverTeams.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-300 bg-white/70 p-12 text-center dark:border-[#3F3F46] dark:bg-[#121215]/70">
              <Globe className="mx-auto mb-3 h-9 w-9 text-zinc-400" />
              <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
                No public teams match your search
              </h2>
              <p className="mx-auto mt-1 max-w-md text-xs text-zinc-500 dark:text-zinc-400">
                Try another keyword or clear your filters. Private teams stay hidden and are
                visible only to their members.
              </p>
              {(discoverQuery || discoverFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setDiscoverQuery('');
                    setDiscoverFilter('all');
                  }}
                  className="mt-4 inline-flex min-h-9 items-center rounded-lg border border-zinc-300 px-3.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-[#3F3F46] dark:text-zinc-200 dark:hover:bg-[#18181B] cursor-pointer"
                >
                  Reset filters
                </button>
              )}
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {discoverTeams.map((team) => {
                const isMember =
                  Boolean(team.viewerIsMember) || teams.some((mine) => mine.id === team.id);
                const isPending = team.viewerRequestStatus === 'pending';
                const coverPosClass =
                  team.coverPhotoPosition === 'top'
                    ? 'object-top'
                    : team.coverPhotoPosition === 'bottom'
                      ? 'object-bottom'
                      : 'object-center';
                return (
                  <article
                    key={team.id}
                    className="flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white transition-colors hover:border-zinc-300 dark:border-[#27272A] dark:bg-[#121215] dark:hover:border-[#3F3F46]"
                  >
                    <div className="h-16 w-full overflow-hidden bg-gradient-to-r from-zinc-100 via-zinc-50 to-zinc-100 dark:from-[#18181B] dark:via-[#141418] dark:to-[#18181B]">
                      {team.coverPhotoUrl && (
                        <img
                          src={team.coverPhotoUrl}
                          alt=""
                          className={`h-full w-full object-cover ${coverPosClass}`}
                        />
                      )}
                    </div>
                    <div className="flex flex-1 flex-col p-4">
                      <div className="flex items-start gap-3">
                        <div className="-mt-9 flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 border-white bg-zinc-100 text-base font-bold text-zinc-800 shadow-xs dark:border-[#121215] dark:bg-[#18181B] dark:text-white">
                          {team.avatarUrl ? (
                            <img
                              src={team.avatarUrl}
                              alt={team.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            team.name.charAt(0).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenTeamProfile(team.slug)}
                              className="truncate font-display text-base font-bold text-zinc-950 hover:underline dark:text-white cursor-pointer"
                            >
                              {team.name}
                            </button>
                            {team.isOfficial ? (
                              <VerifiedBadge
                                variant={officialSealVariant(team.officialBadge)}
                                size={17}
                                title="Official Team"
                              />
                            ) : (
                              team.isVerified && (
                                <VerifiedBadge
                                  variant="business"
                                  size={17}
                                  sinceLabel={team.verifiedSinceLabel}
                                />
                              )
                            )}
                          </div>
                          <div className="truncate font-mono text-xs text-zinc-500">
                            /team/{team.slug}
                            {team.officialFunction
                              ? ` · ${OFFICIAL_FUNCTION_LABEL[team.officialFunction]}`
                              : ''}
                          </div>
                        </div>
                      </div>

                      <p className="mt-3 line-clamp-2 min-h-[2.25rem] text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                        {team.bio || 'Public LogToCard team workspace publishing shared cards and templates.'}
                      </p>

                      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500 tabular-nums">
                        <span>
                          {team.memberCount} member{team.memberCount === 1 ? '' : 's'}
                        </span>
                        <span>·</span>
                        <span>
                          {team.publicCount} public card{team.publicCount === 1 ? '' : 's'}
                        </span>
                        {team.ownerUsername && (
                          <>
                            <span>·</span>
                            <button
                              type="button"
                              onClick={() => onOpenCreatorProfile(team.ownerUsername)}
                              className="font-mono hover:text-zinc-900 hover:underline dark:hover:text-white cursor-pointer"
                            >
                              @{team.ownerUsername}
                            </button>
                          </>
                        )}
                      </div>

                      <div className="mt-4 flex items-center justify-between gap-2 border-t border-zinc-100 pt-3 dark:border-[#27272A]">
                        <button
                          type="button"
                          onClick={() => onOpenTeamProfile(team.slug)}
                          className="inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-zinc-300 px-3 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-[#3F3F46] dark:text-zinc-200 dark:hover:bg-[#18181B] cursor-pointer"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          View Profile
                        </button>

                        {isMember ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTeamId(team.id);
                              setViewMode('mine');
                            }}
                            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300 cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Manage Team
                          </button>
                        ) : isPending ? (
                          <span className="inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold text-zinc-600 dark:border-[#3F3F46] dark:bg-[#18181B] dark:text-zinc-300">
                            <Check className="h-3.5 w-3.5" />
                            Request Sent
                          </span>
                        ) : team.allowJoinRequests ? (
                          <button
                            type="button"
                            disabled={joiningTeamSlug === team.slug}
                            onClick={() => void handleQuickJoinRequest(team)}
                            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-zinc-950 px-3.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
                          >
                            {joiningTeamSlug === team.slug ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <UserPlus className="h-3.5 w-3.5" />
                            )}
                            Request to Join
                          </button>
                        ) : (
                          <span className="text-xs font-medium text-zinc-500">
                            {team.isOfficial ? 'Official Workspace' : 'Invite Only'}
                          </span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : teams.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white/70 p-12 text-center dark:border-[#3F3F46] dark:bg-[#121215]/70">
          <Building2 className="mx-auto mb-3 h-10 w-10 text-zinc-400" />
          <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
            No teams yet
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-zinc-500 dark:text-zinc-400">
            Create a public team workspace to collaborate on cards and share a Brand Kit, or browse
            existing public teams to join.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Create Your First Team
            </button>
            <button
              type="button"
              onClick={() => setViewMode('discover')}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-zinc-300 px-4 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-[#3F3F46] dark:text-zinc-200 dark:hover:bg-[#18181B] cursor-pointer"
            >
              <Search className="h-4 w-4" />
              Find Public Teams
            </button>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
          {/* Team list sidebar */}
          <aside className="min-w-0 space-y-2">
            {teams.map((team) => {
              const selected = selectedTeam?.id === team.id;
              const role =
                team.ownerId === currentUserId || team.canManage
                  ? 'owner'
                  : team.members.find((m) => m.userId === currentUserId)?.role || 'viewer';
              return (
                <button
                  key={team.id}
                  type="button"
                  onClick={() => setSelectedTeamId(team.id)}
                  className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                    selected
                      ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                      : 'border-zinc-200 bg-white text-zinc-900 hover:border-zinc-300 dark:border-[#27272A] dark:bg-[#121215] dark:text-white dark:hover:border-[#3F3F46]'
                  }`}
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg text-sm font-bold ${
                      selected
                        ? 'bg-white/15 text-white dark:bg-zinc-950/10 dark:text-[#09090B]'
                        : 'bg-zinc-100 text-zinc-700 dark:bg-[#18181B] dark:text-zinc-200'
                    }`}
                  >
                    {team.avatarUrl ? (
                      <img src={team.avatarUrl} alt={team.name} className="h-full w-full object-cover" />
                    ) : (
                      team.name.charAt(0).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-semibold">{team.name}</span>
                      {team.isOfficial ? (
                        <VerifiedBadge
                          variant={officialSealVariant(team.officialBadge)}
                          size={16}
                          title="Official Team"
                          interactive={false}
                        />
                      ) : (
                        team.isVerified && (
                          <VerifiedBadge
                            variant="business"
                            size={16}
                            verifiedAtMs={team.verifiedAtMs}
                            sinceLabel={team.verifiedSinceLabel}
                            interactive={false}
                          />
                        )
                      )}
                    </div>
                    <div
                      className={`mt-0.5 flex items-center gap-1.5 truncate font-mono text-[11px] ${
                        selected ? 'text-white/75 dark:text-zinc-600' : 'text-zinc-500'
                      }`}
                    >
                      <span className="inline-flex shrink-0 items-center gap-0.5">
                        {team.isPublic === false ? (
                          <Lock className="h-2.5 w-2.5" />
                        ) : (
                          <Globe className="h-2.5 w-2.5" />
                        )}
                        {team.isPublic === false ? 'Private' : 'Public'}
                      </span>
                      <span>·</span>
                      <span className="truncate tabular-nums">
                        {role} · {team.members.length}/
                        {team.memberLimit ??
                          (team.isOfficial
                            ? OFFICIAL_TEAM_MEMBER_LIMIT
                            : team.ownerPlan === 'business'
                              ? BUSINESS_TEAM_MEMBER_LIMIT
                              : team.ownerPlan === 'pro'
                                ? PRO_TEAM_MEMBER_LIMIT
                                : 1)}{' '}
                        seats
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </aside>

          {/* Selected team workspace manager */}
          {selectedTeam && (
            <section className="min-w-0 space-y-5">
              {/* Top summary card */}
              <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#121215]">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-zinc-200 bg-zinc-100 text-xl font-bold text-zinc-800 dark:border-[#3F3F46] dark:bg-[#18181B] dark:text-white">
                      {selectedTeam.avatarUrl ? (
                        <img
                          src={selectedTeam.avatarUrl}
                          alt={selectedTeam.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        selectedTeam.name.charAt(0).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate font-display text-xl font-bold text-zinc-950 dark:text-white">
                          {selectedTeam.name}
                        </h2>
                        {selectedTeam.isOfficial ? (
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-semibold ${
                              selectedTeam.officialBadge === 'silver'
                                ? 'text-slate-600 dark:text-slate-300'
                                : 'text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            <VerifiedBadge
                              variant={officialSealVariant(selectedTeam.officialBadge)}
                              size={19}
                              title="Official Team"
                            />
                            Official Team
                            {selectedTeam.officialFunction
                              ? ` · ${OFFICIAL_FUNCTION_LABEL[selectedTeam.officialFunction]}`
                              : ''}
                          </span>
                        ) : (
                          selectedTeam.isVerified && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                              <VerifiedBadge
                                variant="business"
                                size={19}
                                verifiedAtMs={selectedTeam.verifiedAtMs}
                                sinceLabel={selectedTeam.verifiedSinceLabel}
                              />
                              Verified Team
                              {selectedTeam.verifiedSinceLabel
                                ? ` · ${selectedTeam.verifiedSinceLabel}`
                                : ''}
                            </span>
                          )
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs text-zinc-500">
                        <span className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-700 dark:border-[#3F3F46] dark:bg-[#18181B] dark:text-zinc-300">
                          {selectedTeam.isPublic === false ? (
                            <>
                              <Lock className="h-2.5 w-2.5" />
                              Private Team
                            </>
                          ) : (
                            <>
                              <Globe className="h-2.5 w-2.5" />
                              Public Team
                            </>
                          )}
                        </span>
                        <span>·</span>
                        <span>/team/{selectedTeam.slug || selectedTeam.id}</span>
                        <span>·</span>
                        <span className="tabular-nums">
                          {selectedTeam.members.length}/{effectiveMemberLimit} seats
                        </span>
                        <span>·</span>
                        <span>{selectedTeam.cardCount ?? 0} cards</span>
                        <span>·</span>
                        <span>{selectedTeam.folderCount ?? 0} folders</span>
                        <span>·</span>
                        <span className="uppercase">
                          {selectedTeam.ownedByLogtocard
                            ? 'Under @logtocard'
                            : selectedTeam.isOfficial
                              ? 'Official account'
                              : selectedTeam.ownerPlan || 'free'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {selectedTeam.isPublic !== false && selectedTeam.slug && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleCopyTeamLink(selectedTeam.slug!)}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-300 px-3 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-[#3F3F46] dark:text-zinc-200 dark:hover:bg-[#18181B] cursor-pointer"
                        >
                          {copiedSlug === selectedTeam.slug ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Copy Link
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenTeamProfile(selectedTeam.slug!)}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-300 px-3 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-[#3F3F46] dark:text-zinc-200 dark:hover:bg-[#18181B] cursor-pointer"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          View Profile
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onSelectActiveTeam(selectedTeam.id);
                        onOpenStudio();
                      }}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-3.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer"
                    >
                      Open in Studio
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Business verification callout when not yet verified */}
                {!selectedTeam.isVerified && !selectedTeam.isOfficial && isOwner && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-300/80 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700 dark:border-slate-700/70 dark:bg-slate-900/50 dark:text-slate-300">
                    <span className="inline-flex items-center gap-2">
                      <VerifiedBadge variant="business" size={18} />
                      {selectedTeam.ownerPlan === 'business'
                        ? 'Your team is eligible for the silver Verified Business Team tick — contact an admin to enable it.'
                        : 'Upgrade to the Business plan to unlock the silver Verified Business Team tick and multi-member invitations.'}
                    </span>
                    {selectedTeam.ownerPlan !== 'business' && userPlan !== 'business' && (
                      <button
                        type="button"
                        onClick={onOpenPricing}
                        className="font-semibold text-zinc-950 underline hover:opacity-80 dark:text-white cursor-pointer"
                      >
                        View Business Plan
                      </button>
                    )}
                  </div>
                )}

                {/* Tabs */}
                <div className="mt-5 flex flex-wrap gap-1 border-b border-zinc-200 dark:border-[#27272A]">
                  {(
                    [
                      { id: 'profile', label: 'Profile', Icon: Globe, badge: 0 },
                      {
                        id: 'members',
                        label: `Members (${selectedTeam.members.length}/${effectiveMemberLimit})`,
                        Icon: Users,
                        badge: isOwner
                          ? joinRequests.filter((r) => r.status === 'pending').length
                          : selectedTeam.pendingJoinRequestsCount ?? 0,
                      },
                      ...(canOpenBackgroundDesigner
                        ? [
                            {
                              id: 'backgrounds' as const,
                              label: 'Background Designer',
                              Icon: ImageIcon,
                              badge: 0,
                            },
                          ]
                        : []),
                      { id: 'settings', label: 'Settings & Danger', Icon: FolderOpen, badge: 0 },
                    ] as const
                  ).map(({ id, label, Icon, badge }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTab(id)}
                      className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                        tab === id
                          ? 'border-zinc-950 text-zinc-950 dark:border-white dark:text-white'
                          : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                      {badge > 0 && (
                        <span className="rounded-full bg-amber-500 px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none text-white">
                          {badge}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* PROFILE TAB */}
              {tab === 'profile' && (
                <form
                  onSubmit={(event) => void handleSaveProfile(event)}
                  className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-4 dark:border-[#27272A] dark:bg-[#121215]"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                      Team Profile Details
                    </h3>
                    {!isOwner && (
                      <span className="text-xs text-zinc-500">Only the owner can edit profile details.</span>
                    )}
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Team name
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={60}
                        disabled={!isOwner}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="min-h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-950 disabled:opacity-60 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Public handle (/team/…)
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={40}
                        disabled={!isOwner}
                        value={slug}
                        onChange={(e) => setSlug(e.target.value)}
                        className="min-h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 font-mono text-sm text-zinc-950 disabled:opacity-60 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Bio
                      </label>
                      <textarea
                        rows={3}
                        maxLength={280}
                        disabled={!isOwner}
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder="Describe what your team creates and shares."
                        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 disabled:opacity-60 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
                      />
                    </div>
                    <div>
                      <span className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Team Logo
                      </span>
                      <div className="flex items-center gap-3">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-zinc-200 bg-zinc-100 text-base font-bold text-zinc-700 dark:border-[#3F3F46] dark:bg-[#18181B] dark:text-zinc-200">
                          {avatarUrl ? (
                            <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
                          ) : (
                            (selectedTeam?.name || 'T').charAt(0).toUpperCase()
                          )}
                        </div>
                        <input
                          ref={logoInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          className="sr-only"
                          tabIndex={-1}
                          aria-hidden="true"
                          disabled={!isOwner || teamMediaBusy !== null}
                          onChange={(e) => void handleTeamMediaUpload('logo', e.target.files?.[0])}
                        />
                        <button
                          type="button"
                          disabled={!isOwner || teamMediaBusy !== null}
                          onClick={() => logoInputRef.current?.click()}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 disabled:opacity-60 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-zinc-200 dark:hover:bg-[#18181B] cursor-pointer"
                        >
                          {teamMediaBusy === 'logo' ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Uploading…
                            </>
                          ) : (
                            <>{avatarUrl ? 'Replace Logo' : 'Upload Logo'}</>
                          )}
                        </button>
                      </div>
                      <p className="mt-1 text-[11px] text-zinc-500">
                        PNG, JPG, WebP or SVG · square works best
                      </p>
                    </div>
                    <div>
                      <span className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Cover Banner
                      </span>
                      <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-[#3F3F46]">
                        <div className="flex h-24 items-center justify-center bg-zinc-100 dark:bg-[#18181B]">
                          {coverPhotoUrl ? (
                            <img
                              src={coverPhotoUrl}
                              alt=""
                              className={`h-full w-full object-cover ${
                                coverPhotoPosition === 'top'
                                  ? 'object-top'
                                  : coverPhotoPosition === 'bottom'
                                    ? 'object-bottom'
                                    : 'object-center'
                              }`}
                            />
                          ) : (
                            <span className="text-[11px] text-zinc-500">No cover uploaded yet</span>
                          )}
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <input
                          ref={coverInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          className="sr-only"
                          tabIndex={-1}
                          aria-hidden="true"
                          disabled={!isOwner || teamMediaBusy !== null}
                          onChange={(e) => void handleTeamMediaUpload('cover', e.target.files?.[0])}
                        />
                        <button
                          type="button"
                          disabled={!isOwner || teamMediaBusy !== null}
                          onClick={() => coverInputRef.current?.click()}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 disabled:opacity-60 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-zinc-200 dark:hover:bg-[#18181B] cursor-pointer"
                        >
                          {teamMediaBusy === 'cover' ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Uploading…
                            </>
                          ) : (
                            <>{coverPhotoUrl ? 'Replace Cover' : 'Upload Cover'}</>
                          )}
                        </button>
                        <AppSelect
                          disabled={!isOwner}
                          value={coverPhotoPosition}
                          onChange={(e) =>
                            setCoverPhotoPosition(e.target.value as 'top' | 'center' | 'bottom')
                          }
                          aria-label="Cover image focus position"
                          menuTitle="Cover focus position"
                          className="min-h-9 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs text-zinc-950 disabled:opacity-60 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
                        >
                          <option value="top">Top focus</option>
                          <option value="center">Center focus</option>
                          <option value="bottom">Bottom focus</option>
                        </AppSelect>
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 inline-flex items-center gap-1 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        <Link2 className="h-3 w-3" />
                        Website
                      </label>
                      <input
                        type="url"
                        disabled={!isOwner}
                        value={website}
                        onChange={(e) => setWebsite(e.target.value)}
                        placeholder="https://yourteam.com"
                        className="min-h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-950 disabled:opacity-60 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                          X / Twitter
                        </label>
                        <input
                          type="url"
                          disabled={!isOwner}
                          value={xLink}
                          onChange={(e) => setXLink(e.target.value)}
                          placeholder="https://x.com/…"
                          className="min-h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-xs text-zinc-950 disabled:opacity-60 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                          LinkedIn
                        </label>
                        <input
                          type="url"
                          disabled={!isOwner}
                          value={linkedin}
                          onChange={(e) => setLinkedin(e.target.value)}
                          placeholder="https://linkedin.com/…"
                          className="min-h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-xs text-zinc-950 disabled:opacity-60 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 pt-2">
                    <div className="flex flex-wrap gap-5">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        <input
                          type="checkbox"
                          disabled={
                            !isOwner || (!canCreatePrivateTeam && selectedTeam.isPublic !== false)
                          }
                          checked={isPublic}
                          onChange={(e) => setIsPublic(e.target.checked)}
                        />
                        Public Team Profile page
                      </label>
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        <input
                          type="checkbox"
                          disabled={!isOwner}
                          checked={showMembersPublicly}
                          onChange={(e) => setShowMembersPublicly(e.target.checked)}
                        />
                        Show members on public profile
                      </label>
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        <input
                          type="checkbox"
                          disabled={!isOwner || !isPublic || selectedTeam.isOfficial}
                          checked={selectedTeam.isOfficial ? false : allowJoinRequests}
                          onChange={(e) => setAllowJoinRequests(e.target.checked)}
                        />
                        {selectedTeam.isOfficial
                          ? 'Join requests are off for the official team'
                          : 'Allow join requests on public profile'}
                      </label>
                    </div>
                    {isOwner && !canCreatePrivateTeam && selectedTeam.isPublic !== false && (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Making a team private (members-only) requires Pro or Business.{' '}
                        <button
                          type="button"
                          onClick={onOpenPricing}
                          className="font-semibold text-zinc-950 underline hover:opacity-80 dark:text-white cursor-pointer"
                        >
                          Upgrade
                        </button>
                      </p>
                    )}
                  </div>

                  {isOwner && (
                    <div className="flex justify-end pt-2">
                      <button
                        type="submit"
                        disabled={savingProfile}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-[#09090B] cursor-pointer"
                      >
                        {savingProfile ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Save className="h-3.5 w-3.5" />
                        )}
                        Save Team Profile
                      </button>
                    </div>
                  )}
                </form>
              )}

              {/* MEMBERS TAB */}
              {tab === 'members' && (
                <div className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-4 dark:border-[#27272A] dark:bg-[#121215]">
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 space-y-3 dark:border-[#27272A] dark:bg-[#09090B]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-zinc-950 dark:text-white tabular-nums">
                          Seat capacity: {selectedTeam.members.length} / {effectiveMemberLimit} used ·{' '}
                          {seatsRemaining} open
                        </div>
                        <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                          {selectedTeam.isOfficial
                            ? `Official team seat capacity is managed by platform admins (${
                                selectedTeam.officialSeatLimit !== null &&
                                selectedTeam.officialSeatLimit !== undefined
                                  ? `custom limit: ${effectiveMemberLimit}`
                                  : `default limit: ${effectiveMemberLimit}`
                              }).`
                            : canExpandSelectedSeats
                              ? `Business includes ${baseMemberLimit} base seats${
                                  extraSeatsCount > 0
                                    ? ` + ${extraSeatsCount} paid extra seat${extraSeatsCount === 1 ? '' : 's'}`
                                    : ''
                                }. Add more seats anytime for ₦${extraSeatPriceNgn.toLocaleString()} ($${extraSeatPriceUsd}) per seat.`
                              : `${selectedTeam.ownerPlan === 'pro' ? 'Pro' : 'Free'} plan supports up to ${effectiveMemberLimit} team seat${
                                  effectiveMemberLimit === 1 ? '' : 's'
                                }. Upgrade to Business to unlock ${BUSINESS_TEAM_MEMBER_LIMIT} base seats and paid seat expansion.`}
                        </p>
                      </div>
                      {!selectedTeam.isOfficial && !canExpandSelectedSeats && isOwner && (
                        <button
                          type="button"
                          onClick={onOpenPricing}
                          className="inline-flex min-h-8 shrink-0 items-center rounded-lg bg-zinc-950 px-3 text-[11px] font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer"
                        >
                          Upgrade to Business
                        </button>
                      )}
                    </div>

                    {canExpandSelectedSeats && token && (
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200/80 pt-3 dark:border-[#27272A]">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <label
                            htmlFor="expand-seat-count"
                            className="font-medium text-zinc-700 dark:text-zinc-300"
                          >
                            Add extra seats:
                          </label>
                          <input
                            id="expand-seat-count"
                            type="number"
                            min={1}
                            max={25}
                            value={expandSeatCount}
                            onChange={(e) =>
                              setExpandSeatCount(
                                Math.max(1, Math.min(25, Math.floor(Number(e.target.value)) || 1))
                              )
                            }
                            className="h-8 w-16 rounded-lg border border-zinc-300 bg-white px-2 font-mono text-xs tabular-nums text-zinc-950 dark:border-[#3F3F46] dark:bg-[#121215] dark:text-white"
                          />
                          <span className="font-mono text-xs font-semibold text-zinc-800 tabular-nums dark:text-zinc-200">
                            ₦{(expandSeatCount * extraSeatPriceNgn).toLocaleString()}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={seatCheckoutBusy}
                          onClick={() => void handleExpandSeats()}
                          className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-zinc-950 px-3.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-[#09090B] cursor-pointer"
                        >
                          {seatCheckoutBusy ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Opening Paystack…
                            </>
                          ) : (
                            <>
                              <Plus className="h-3.5 w-3.5" />
                              Add {expandSeatCount} Seat{expandSeatCount === 1 ? '' : 's'} via Paystack
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>

                  {isOwner && (
                    <form
                      onSubmit={(event) => void handleInviteMember(event)}
                      className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-[#27272A] dark:bg-[#09090B]"
                    >
                      <input
                        type="text"
                        required
                        value={inviteIdentifier}
                        onChange={(e) => setInviteIdentifier(e.target.value)}
                        placeholder="Invite by @username or email"
                        className="min-h-9 w-full min-w-0 sm:w-auto sm:flex-1 rounded-lg border border-zinc-300 bg-white px-3 text-xs text-zinc-950 dark:border-[#3F3F46] dark:bg-[#121215] dark:text-white"
                      />
                      <AppSelect
                        aria-label="Member role"
                        menuTitle="Member role"
                        value={inviteRole}
                        onChange={(e) => setInviteRole(e.target.value as 'editor' | 'viewer')}
                        className="min-h-9 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs text-zinc-950 dark:border-[#3F3F46] dark:bg-[#121215] dark:text-white"
                      >
                        <option value="editor">Editor</option>
                        <option value="viewer">Viewer</option>
                      </AppSelect>
                      <button
                        type="submit"
                        disabled={
                          memberBusy === 'invite' ||
                          !inviteIdentifier.trim() ||
                          seatsRemaining <= 0
                        }
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-3.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-[#09090B] cursor-pointer"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        {seatsRemaining <= 0 ? 'Seat Limit Reached' : 'Invite'}
                      </button>
                    </form>
                  )}

                  {isOwner && joinRequests.filter((r) => r.status === 'pending').length > 0 && (
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-xs font-semibold text-amber-800 dark:text-amber-200">
                          Pending Join Requests (
                          {joinRequests.filter((r) => r.status === 'pending').length})
                        </h4>
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-300">
                          Approve as
                          <AppSelect
                            aria-label="Approve join request as"
                            menuTitle="Approve as"
                            value={approveRole}
                            onChange={(e) =>
                              setApproveRole(e.target.value as 'editor' | 'viewer')
                            }
                            className="rounded border border-zinc-300 bg-white px-2 py-1 text-[11px] dark:border-[#3F3F46] dark:bg-[#09090B]"
                          >
                            <option value="editor">Editor</option>
                            <option value="viewer">Viewer</option>
                          </AppSelect>
                        </label>
                      </div>
                      <div className="space-y-2">
                        {joinRequests
                          .filter((r) => r.status === 'pending')
                          .map((req) => (
                            <div
                              key={req.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-white p-2.5 dark:border-[#27272A] dark:bg-[#09090B]"
                            >
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => onOpenCreatorProfile(req.username)}
                                  className="text-xs font-semibold text-zinc-950 hover:underline dark:text-white cursor-pointer"
                                >
                                  {req.fullName}{' '}
                                  <span className="font-mono font-normal text-zinc-500">
                                    @{req.username}
                                  </span>
                                </button>
                                {req.message && (
                                  <p className="mt-0.5 text-[11px] text-zinc-600 dark:text-zinc-400">
                                    “{req.message}”
                                  </p>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={memberBusy === `jr:${req.id}`}
                                  onClick={() =>
                                    void handleReviewJoinRequest(
                                      req.id,
                                      'approve',
                                      req.username
                                    )
                                  }
                                  className="min-h-7 rounded-md bg-emerald-600 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={memberBusy === `jr:${req.id}`}
                                  onClick={() =>
                                    void handleReviewJoinRequest(
                                      req.id,
                                      'decline',
                                      req.username
                                    )
                                  }
                                  className="min-h-7 rounded-md border border-zinc-300 px-2.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-[#3F3F46] dark:text-zinc-300 cursor-pointer"
                                >
                                  Decline
                                </button>
                              </div>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}

                  <div className="divide-y divide-zinc-100 dark:divide-[#27272A]">
                    {selectedTeam.members.map((member) => {
                      const isRowOwner = member.userId === selectedTeam.ownerId;
                      const isSelf = member.userId === currentUserId;
                      return (
                        <div
                          key={member.userId}
                          className="flex flex-wrap items-center justify-between gap-3 py-3"
                        >
                          <button
                            type="button"
                            onClick={() => onOpenCreatorProfile(member.username)}
                            className="text-left hover:underline cursor-pointer"
                          >
                            <div className="text-sm font-semibold text-zinc-950 dark:text-white">
                              {member.fullName}
                            </div>
                            <div className="font-mono text-xs text-zinc-500">
                              @{member.username}
                            </div>
                          </button>

                          <div className="flex items-center gap-2">
                            {isRowOwner ? (
                              <span className="rounded bg-zinc-950 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-white dark:bg-white dark:text-[#09090B]">
                                Owner
                              </span>
                            ) : isOwner ? (
                              <AppSelect
                                aria-label={`Role for ${member.fullName}`}
                                menuTitle={`Role for ${member.fullName}`}
                                disabled={memberBusy === `role:${member.userId}`}
                                value={member.role}
                                onChange={(e) =>
                                  void handleRoleChange(
                                    member.userId,
                                    e.target.value as 'editor' | 'viewer'
                                  )
                                }
                                className="min-h-8 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs text-zinc-950 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
                              >
                                <option value="editor">Editor</option>
                                <option value="viewer">Viewer</option>
                              </AppSelect>
                            ) : (
                              <span className="rounded border border-zinc-200 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-zinc-600 dark:border-[#3F3F46] dark:text-zinc-300">
                                {member.role}
                              </span>
                            )}

                            {!isRowOwner && (isOwner || isSelf) && (
                              <button
                                type="button"
                                disabled={memberBusy === `remove:${member.userId}`}
                                onClick={() =>
                                  void handleRemoveMember(member.userId, member.fullName)
                                }
                                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 text-xs font-semibold text-red-700 hover:bg-red-500/15 disabled:opacity-50 dark:text-red-300 cursor-pointer"
                              >
                                <UserMinus className="h-3.5 w-3.5" />
                                {isSelf ? 'Leave' : 'Remove'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* BACKGROUND DESIGNER TAB */}
              {tab === 'backgrounds' && canOpenBackgroundDesigner && token && (
                <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#121215]">
                  <BackgroundLibraryAdminPage getToken={async () => token} />
                </div>
              )}

              {/* SETTINGS & DANGER ZONE TAB */}
              {tab === 'settings' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#121215]">
                    <div>
                      <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                        Shared Brand Kit
                      </h3>
                      <p className="mt-0.5 text-xs text-zinc-500">
                        Customize colors, watermark, default theme, and fonts for all cards created
                        in {selectedTeam.name}.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenBrandKit(selectedTeam.id)}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-300 px-3.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-[#3F3F46] dark:text-zinc-200 dark:hover:bg-[#18181B] cursor-pointer"
                    >
                      <Palette className="h-3.5 w-3.5" />
                      Edit Brand Kit
                    </button>
                  </div>

                  {isOwner && selectedTeam.isOfficial ? (
                    <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#121215]">
                      <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                        Official Team Workspace
                        {selectedTeam.officialFunction
                          ? ` · ${OFFICIAL_FUNCTION_LABEL[selectedTeam.officialFunction]}`
                          : ''}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-zinc-500">
                        {selectedTeam.name} is an official LogToCard team managed{' '}
                        {selectedTeam.ownedByLogtocard
                          ? 'under @logtocard by the primary owner'
                          : 'under the platform owner account'}
                        .{' '}
                        {selectedTeam.officialFunction === 'changelogs'
                          ? 'Official release announcements and changelog cards sync directly into this workspace and appear on its public profile.'
                          : selectedTeam.officialFunction === 'background_designer'
                            ? 'Editors on this team can publish and curate Stock Background Library assets directly from the Background Designer tab.'
                            : 'It cannot be deleted; you can still edit its profile, members, and Brand Kit from the tabs above.'}
                      </p>
                    </div>
                  ) : isOwner ? (
                    <div className="rounded-2xl border border-red-500/30 bg-red-500/5 p-5 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-semibold text-red-700 dark:text-red-300">
                            Delete Team Workspace
                          </h3>
                          <p className="mt-0.5 text-xs text-red-700/80 dark:text-red-300/80">
                            Deleting removes the team profile and notifies all members. Choose what
                            happens to the {selectedTeam.cardCount ?? 0} card
                            {(selectedTeam.cardCount ?? 0) === 1 ? '' : 's'} and{' '}
                            {selectedTeam.folderCount ?? 0} folder
                            {(selectedTeam.folderCount ?? 0) === 1 ? '' : 's'} inside this team.
                          </p>
                        </div>
                        {!deleteOpen && (
                          <button
                            type="button"
                            onClick={() => setDeleteOpen(true)}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-600 px-3.5 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete Team
                          </button>
                        )}
                      </div>

                      {deleteOpen && (
                        <div className="space-y-4 rounded-xl border border-red-500/30 bg-white p-4 dark:bg-[#09090B]">
                          <div className="space-y-2">
                            <label className="flex items-start gap-2.5 rounded-lg border border-zinc-200 p-3 cursor-pointer dark:border-[#27272A]">
                              <input
                                type="radio"
                                name="delete-team-cards"
                                checked={deleteCardAction === 'move'}
                                onChange={() => setDeleteCardAction('move')}
                                className="mt-0.5"
                              />
                              <span>
                                <span className="block text-xs font-semibold text-zinc-950 dark:text-white">
                                  Move cards &amp; folders to my personal workspace
                                </span>
                                <span className="block text-[11px] text-zinc-500">
                                  Recommended — keeps all saved cards and folders under your personal account.
                                </span>
                              </span>
                            </label>
                            <label className="flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-red-500/5 p-3 cursor-pointer">
                              <input
                                type="radio"
                                name="delete-team-cards"
                                checked={deleteCardAction === 'delete'}
                                onChange={() => setDeleteCardAction('delete')}
                                className="mt-0.5"
                              />
                              <span>
                                <span className="block text-xs font-semibold text-red-700 dark:text-red-300">
                                  Delete all team cards &amp; folders permanently
                                </span>
                                <span className="block text-[11px] text-red-700/80 dark:text-red-300/80">
                                  Cannot be undone. Permanently removes {selectedTeam.cardCount ?? 0} card
                                  {(selectedTeam.cardCount ?? 0) === 1 ? '' : 's'} and{' '}
                                  {selectedTeam.folderCount ?? 0} folder
                                  {(selectedTeam.folderCount ?? 0) === 1 ? '' : 's'}.
                                </span>
                              </span>
                            </label>
                          </div>

                          <div>
                            <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                              Type <span className="font-mono font-bold">{selectedTeam.name}</span>{' '}
                              to confirm
                            </label>
                            <input
                              type="text"
                              value={deleteConfirmText}
                              onChange={(e) => setDeleteConfirmText(e.target.value)}
                              placeholder={selectedTeam.name}
                              className="min-h-9 w-full rounded-lg border border-zinc-300 bg-white px-3 text-xs text-zinc-950 dark:border-[#3F3F46] dark:bg-[#121215] dark:text-white"
                            />
                          </div>

                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteOpen(false);
                                setDeleteConfirmText('');
                              }}
                              className="min-h-9 rounded-lg border border-zinc-300 px-3.5 text-xs font-medium text-zinc-700 dark:border-[#3F3F46] dark:text-zinc-300 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={deleting || deleteConfirmText.trim() !== selectedTeam.name}
                              onClick={() => void handleDeleteTeam()}
                              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                            >
                              {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                              {deleteCardAction === 'delete'
                                ? 'Delete Team & Cards'
                                : 'Delete Team & Keep Cards'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#121215]">
                      <div>
                        <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                          Leave Team
                        </h3>
                        <p className="mt-0.5 text-xs text-zinc-500">
                          You can leave {selectedTeam.name} at any time. Cards you created in the
                          team stay with the team.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (currentUserId) void handleRemoveMember(currentUserId, 'you');
                        }}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 text-xs font-semibold text-red-700 hover:bg-red-500/15 dark:text-red-300 cursor-pointer"
                      >
                        <UserMinus className="h-3.5 w-3.5" />
                        Leave Team
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
};
