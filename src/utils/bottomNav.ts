export type BottomNavItemId =
  | 'studio'
  | 'dashboard'
  | 'explore'
  | 'credits'
  | 'account'
  | 'teams'
  | 'scratch'
  | 'close-friends'
  | 'marketplace'
  | 'brand-kit'
  | 'feedback'
  | 'changelog'
  | 'pricing'
  | 'admin';

export interface BottomNavItemOption {
  id: BottomNavItemId;
  label: string;
  description: string;
  ownerOnly?: boolean;
}

export const BOTTOM_NAV_STORAGE_KEY = 'logtocard_bottom_nav_items';
export const BOTTOM_NAV_UPDATED_EVENT = 'logtocard:bottom-nav-updated';
export const MIN_BOTTOM_NAV_ITEMS = 3;
export const MAX_BOTTOM_NAV_ITEMS = 5;

export const DEFAULT_BOTTOM_NAV_ITEMS: BottomNavItemId[] = [
  'studio',
  'dashboard',
  'explore',
  'credits',
  'account',
];

export const BOTTOM_NAV_OPTIONS: BottomNavItemOption[] = [
  { id: 'studio', label: 'Studio', description: 'Card designer & editor' },
  { id: 'dashboard', label: 'Dashboard', description: 'Saved cards & folders' },
  { id: 'explore', label: 'Explore', description: 'Public feed & creators' },
  { id: 'credits', label: 'Credits', description: 'Balance & redeem codes' },
  { id: 'account', label: 'Account', description: 'Profile, plan & password' },
  { id: 'teams', label: 'Teams', description: 'Team workspaces & directory' },
  { id: 'scratch', label: 'Scratch', description: 'Scratch-off reveal cards' },
  { id: 'close-friends', label: 'Friends', description: 'Close Friends feed & roster' },
  { id: 'marketplace', label: 'Templates', description: 'Template marketplace' },
  { id: 'brand-kit', label: 'Brand Kit', description: 'Colors, logo & watermark' },
  { id: 'feedback', label: 'Feedback', description: 'Ideas & feature votes' },
  { id: 'changelog', label: 'Updates', description: 'Release notes & changelog' },
  { id: 'pricing', label: 'Pricing', description: 'Plans & upgrades' },
  { id: 'admin', label: 'Admin', description: 'Moderation & platform tools', ownerOnly: true },
];

const VALID_IDS = new Set<BottomNavItemId>(BOTTOM_NAV_OPTIONS.map((o) => o.id));
const OWNER_ONLY_IDS = new Set<BottomNavItemId>(
  BOTTOM_NAV_OPTIONS.filter((o) => o.ownerOnly).map((o) => o.id)
);

export function normalizeBottomNavItems(
  raw: unknown,
  isOwner = false
): BottomNavItemId[] {
  if (!Array.isArray(raw)) return [...DEFAULT_BOTTOM_NAV_ITEMS];
  const seen = new Set<BottomNavItemId>();
  const result: BottomNavItemId[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const id = item as BottomNavItemId;
    if (!VALID_IDS.has(id)) continue;
    if (OWNER_ONLY_IDS.has(id) && !isOwner) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(id);
    if (result.length >= MAX_BOTTOM_NAV_ITEMS) break;
  }
  if (result.length < MIN_BOTTOM_NAV_ITEMS) {
    return [...DEFAULT_BOTTOM_NAV_ITEMS];
  }
  return result;
}

export function loadBottomNavItems(isOwner = false): BottomNavItemId[] {
  if (typeof window === 'undefined') return [...DEFAULT_BOTTOM_NAV_ITEMS];
  try {
    const raw = window.localStorage.getItem(BOTTOM_NAV_STORAGE_KEY);
    if (!raw) return [...DEFAULT_BOTTOM_NAV_ITEMS];
    return normalizeBottomNavItems(JSON.parse(raw), isOwner);
  } catch {
    return [...DEFAULT_BOTTOM_NAV_ITEMS];
  }
}

export function saveBottomNavItems(items: BottomNavItemId[], isOwner = false): BottomNavItemId[] {
  const normalized = normalizeBottomNavItems(items, isOwner);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BOTTOM_NAV_STORAGE_KEY, JSON.stringify(normalized));
      window.dispatchEvent(new CustomEvent(BOTTOM_NAV_UPDATED_EVENT, { detail: normalized }));
    } catch {
      // Ignore unavailable storage
    }
  }
  return normalized;
}
