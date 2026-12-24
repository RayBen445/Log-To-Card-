import type { AdminTab } from './routes';

export type UserRole = 'owner' | 'admin' | 'moderator' | 'support' | 'user';

export const STAFF_ROLES: readonly UserRole[] = [
  'owner',
  'admin',
  'moderator',
  'support',
];

export const ASSIGNABLE_STAFF_ROLES: readonly UserRole[] = [
  'admin',
  'moderator',
  'support',
  'user',
];

export interface RoleMeta {
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
}

export const ROLE_META: Record<UserRole, RoleMeta> = {
  owner: {
    label: 'Owner',
    shortLabel: 'Owner',
    description:
      'Full control: roles, platform config, official teams, all-user drops, and changelogs.',
    badgeClass:
      'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]',
  },
  admin: {
    label: 'Admin',
    shortLabel: 'Admin',
    description:
      'Operations: manage user plans, verification, redeem codes, targeted drops, moderation, and inbox.',
    badgeClass:
      'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
  },
  moderator: {
    label: 'Moderator',
    shortLabel: 'Moderator',
    description:
      'Trust & safety: review reports, suspend/reinstate non-staff users, and handle appeals.',
    badgeClass:
      'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
  support: {
    label: 'Support',
    shortLabel: 'Support',
    description:
      'Customer care: view and reply to inbox messages and inspect users, reports, and appeals.',
    badgeClass:
      'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  user: {
    label: 'Member',
    shortLabel: 'Member',
    description: 'Standard creator account without staff console access.',
    badgeClass:
      'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300',
  },
};

export function normalizeUserRole(raw: unknown): UserRole | null {
  if (raw === 'owner' || raw === 'admin' || raw === 'moderator' || raw === 'support' || raw === 'user') {
    return raw;
  }
  return null;
}

export function resolveEffectiveRole(user?: {
  role?: string | null;
  isPrimaryOwner?: boolean;
  isAdmin?: boolean;
} | null): UserRole {
  if (!user) return 'user';
  if (user.isPrimaryOwner || user.role === 'owner') return 'owner';
  if (user.role === 'admin' || user.role === 'moderator' || user.role === 'support') {
    return user.role;
  }
  if (user.isAdmin) return 'admin';
  return 'user';
}

export function hasStaffAccess(role: UserRole): boolean {
  return role !== 'user';
}

export function canAccessAdminTab(role: UserRole, tab: AdminTab): boolean {
  if (role === 'owner') return true;
  if (role === 'admin') return tab !== 'config' && tab !== 'official';
  if (role === 'moderator') return tab === 'moderation';
  if (role === 'support') return tab === 'inbox' || tab === 'moderation';
  return false;
}

export function getDefaultAdminTabForRole(role: UserRole): AdminTab {
  if (role === 'moderator') return 'moderation';
  return 'inbox';
}
