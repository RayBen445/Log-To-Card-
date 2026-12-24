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
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { VerifiedBadge, officialSealVariant } from '../components/VerifiedBadge';
import {
  apiCheckTeamAvailability,
  apiCreateTeam,
  apiDeleteTeam,
  apiGetTeamJoinRequests,
  apiInviteTeamMember,
  apiRemoveTeamMember,
  apiReviewTeamJoinRequest,
  apiUpdateTeam,
  apiUpdateTeamMemberRole,
  apiUploadCardAsset,
} from '../services/cardRepository';
import { readImageAsResizedDataUrl } from '../utils/readImageAsDataUrl';
import { TeamJoinRequest, TeamWorkspace } from '../types/card';
import { WorkspacePlanTier } from '../types/credits';

interface TeamsPageProps {
  token: string;
  currentUserId: string;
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
  onBack: () => void;
}

export const TeamsPage: React.FC<TeamsPageProps> = ({
  token,
  currentUserId,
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
  onBack,
}) => {
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(
    activeTeamId || teams[0]?.id || null
  );
  const [tab, setTab] = useState<'profile' | 'members' | 'settings'>('profile');
  const [showCreate, setShowCreate] = useState(false);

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

  // Delete modal/panel state
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteCardAction, setDeleteCardAction] = useState<'move' | 'delete'>('move');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  const selectedTeam =
    teams.find((t) => t.id === selectedTeamId) || teams[0] || null;
  const isOwner = Boolean(selectedTeam && selectedTeam.ownerId === currentUserId);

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

  // Load pending join requests for team owner
  useEffect(() => {
    if (!selectedTeam || !isOwner) {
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

  const handleCreateTeam = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!newName.trim() || !availability.available) return;
    setCreating(true);
    setErrorMessage(null);
    try {
      const created = await apiCreateTeam(token, newName.trim(), {
        slug: newSlug.trim() || undefined,
        bio: newBio.trim() || undefined,
        isPublic: newIsPublic,
        allowJoinRequests: newIsPublic ? newAllowJoinRequests : false,
      });
      await onRefreshTeams();
      setSelectedTeamId(created.id);
      setNewName('');
      setNewSlug('');
      setNewBio('');
      setNewIsPublic(true);
      setNewAllowJoinRequests(true);
      setShowCreate(false);
      setTab('profile');
      showToast(`Created ${newIsPublic ? 'public' : 'private'} team "${created.name}".`);
    } catch (err) {
      showError(err, 'Could not create team.');
    } finally {
      setCreating(false);
    }
  };

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedTeam || !isOwner) return;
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
        isPublic,
        showMembersPublicly,
        allowJoinRequests,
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
    if (!file || !selectedTeam || !isOwner) return;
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
    if (!selectedTeam) return;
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
    if (!selectedTeam || !inviteIdentifier.trim()) return;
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

  const handleRoleChange = async (memberId: string, role: 'editor' | 'viewer') => {
    if (!selectedTeam) return;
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
    if (!selectedTeam) return;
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
    if (!selectedTeam || !isOwner) return;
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
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>
          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-3xl">
              Teams
            </h1>
            <span className="rounded-md border border-zinc-200 bg-zinc-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-zinc-700 dark:border-[#3F3F46] dark:bg-[#18181B] dark:text-zinc-300">
              {teams.length}
            </span>
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Manage team profiles, member roles, shared Brand Kits, and workspace deletion.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((prev) => !prev)}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          New Team
        </button>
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

      {showCreate && (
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
            <div className="sm:col-span-2 flex flex-wrap items-center gap-4 pt-1">
              <div className="inline-flex rounded-lg border border-zinc-300 p-0.5 dark:border-[#3F3F46]">
                <button
                  type="button"
                  onClick={() => setNewIsPublic(true)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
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
                  onClick={() => setNewIsPublic(false)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    !newIsPublic
                      ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                      : 'text-zinc-600 dark:text-zinc-400'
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

      {teams.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white/70 p-12 text-center dark:border-[#3F3F46] dark:bg-[#121215]/70">
          <Building2 className="mx-auto mb-3 h-10 w-10 text-zinc-400" />
          <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
            No teams yet
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-zinc-500 dark:text-zinc-400">
            Create a team workspace to collaborate on cards, share a Brand Kit, and publish a
            Team Profile page. Business-plan teams can earn the silver verified tick.
          </p>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="mt-5 inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Create Your First Team
          </button>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
          {/* Team list sidebar */}
          <aside className="space-y-2">
            {teams.map((team) => {
              const selected = selectedTeam?.id === team.id;
              const role =
                team.ownerId === currentUserId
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
                        />
                      ) : (
                        team.isVerified && (
                          <VerifiedBadge
                            variant="business"
                            size={16}
                            verifiedAtMs={team.verifiedAtMs}
                            sinceLabel={team.verifiedSinceLabel}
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
                      <span className="truncate">
                        {role} · {team.members.length} member{team.members.length === 1 ? '' : 's'}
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
                        <span>{selectedTeam.cardCount ?? 0} cards</span>
                        <span>·</span>
                        <span>{selectedTeam.folderCount ?? 0} folders</span>
                        <span>·</span>
                        <span className="uppercase">
                          {selectedTeam.isOfficial ? 'Official account' : selectedTeam.ownerPlan || 'free'}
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
                <div className="mt-5 flex gap-1 border-b border-zinc-200 dark:border-[#27272A]">
                  {(
                    [
                      { id: 'profile', label: 'Profile', Icon: Globe, badge: 0 },
                      {
                        id: 'members',
                        label: `Members (${selectedTeam.members.length})`,
                        Icon: Users,
                        badge: isOwner
                          ? joinRequests.filter((r) => r.status === 'pending').length
                          : selectedTeam.pendingJoinRequestsCount ?? 0,
                      },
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
                        <select
                          disabled={!isOwner}
                          value={coverPhotoPosition}
                          onChange={(e) =>
                            setCoverPhotoPosition(e.target.value as 'top' | 'center' | 'bottom')
                          }
                          aria-label="Cover image focus position"
                          className="min-h-9 rounded-lg border border-zinc-300 bg-white px-2 text-xs text-zinc-950 disabled:opacity-60 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
                        >
                          <option value="top">Top focus</option>
                          <option value="center">Center focus</option>
                          <option value="bottom">Bottom focus</option>
                        </select>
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

                  <div className="flex flex-wrap gap-5 pt-2">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      <input
                        type="checkbox"
                        disabled={!isOwner}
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
                        className="min-h-9 flex-1 min-w-[200px] rounded-lg border border-zinc-300 bg-white px-3 text-xs text-zinc-950 dark:border-[#3F3F46] dark:bg-[#121215] dark:text-white"
                      />
                      <select
                        value={inviteRole}
                        onChange={(e) => setInviteRole(e.target.value as 'editor' | 'viewer')}
                        className="min-h-9 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs text-zinc-950 dark:border-[#3F3F46] dark:bg-[#121215] dark:text-white"
                      >
                        <option value="editor">Editor</option>
                        <option value="viewer">Viewer</option>
                      </select>
                      <button
                        type="submit"
                        disabled={memberBusy === 'invite' || !inviteIdentifier.trim()}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-3.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-[#09090B] cursor-pointer"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        Invite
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
                          <select
                            value={approveRole}
                            onChange={(e) =>
                              setApproveRole(e.target.value as 'editor' | 'viewer')
                            }
                            className="rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-[11px] dark:border-[#3F3F46] dark:bg-[#09090B]"
                          >
                            <option value="editor">Editor</option>
                            <option value="viewer">Viewer</option>
                          </select>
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
                              <select
                                disabled={memberBusy === `role:${member.userId}`}
                                value={member.role}
                                onChange={(e) =>
                                  void handleRoleChange(
                                    member.userId,
                                    e.target.value as 'editor' | 'viewer'
                                  )
                                }
                                className="min-h-8 rounded-lg border border-zinc-300 bg-white px-2 text-xs text-zinc-950 dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white"
                              >
                                <option value="editor">Editor</option>
                                <option value="viewer">Viewer</option>
                              </select>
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
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-zinc-500">
                        {selectedTeam.name} is the official LogToCard team managed under the platform
                        owner account. It cannot be deleted; you can still edit its profile, members,
                        and Brand Kit from the tabs above.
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
                        onClick={() => void handleRemoveMember(currentUserId, 'you')}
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
