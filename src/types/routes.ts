export type AppPage =
  | 'home'
  | 'studio'
  | 'explore'
  | 'marketplace'
  | 'scratch'
  | 'feedback'
  | 'inbox'
  | 'admin'
  | 'profile'
  | 'signin'
  | 'signup'
  | 'recover'
  | 'dashboard'
  | 'account'
  | 'credits'
  | 'pricing'
  | 'close-friends'
  | 'teams'
  | 'team-profile'
  | 'brand-kit'
  | 'developers'
  | 'changelog'
  | 'background-admin'
  | 'shared-card'
  | 'embed'
  | 'docs';

export type DocPageId =
  | 'docs'
  | 'shortcuts'
  | 'changelog'
  | 'brand-kit'
  | 'terms'
  | 'privacy'
  | 'cookies'
  | 'about'
  | 'support';

export interface ClipQueryParams {
  quote?: string;
  author?: string;
  theme?: string;
  mode?: string;
  badge?: string;
  cta?: string;
  isClip?: boolean;
}

export type AdminTab =
  | 'inbox'
  | 'codes'
  | 'moderation'
  | 'backgrounds'
  | 'promo-studio'
  | 'official'
  | 'config'
  | 'announcements';

export interface ParsedRoute {
  page: AppPage;
  docSection: DocPageId;
  adminTab?: AdminTab;
  profileUsername?: string;
  teamSlug?: string;
  changelogVersion?: string;
  shareCardId?: string;
  scratchCardId?: string;
  scratchRedeemCode?: string;
  scratchRedeemReward?: number;
  creditsCode?: string;
  embedType?: 'card' | 'scratch';
  embedId?: string;
  embedTheme?: 'auto' | 'light' | 'dark';
  clipQuery?: ClipQueryParams;
  exploreFilter?: 'recent' | 'scratch' | 'releases' | 'liked' | 'remixed' | 'bookmarks';
  recoveryToken?: string;
  focusPassword?: boolean;
}

const DOC_SLUGS: Record<string, DocPageId> = {
  '/docs': 'docs',
  '/shortcuts': 'shortcuts',
  '/terms': 'terms',
  '/privacy': 'privacy',
  '/cookies': 'cookies',
  '/about': 'about',
  '/support': 'support',
};

function extractClipQuery(search: string): ClipQueryParams | undefined {
  if (!search) return undefined;
  const params = new URLSearchParams(search);
  const rawQuote =
    params.get('quote') || params.get('text') || params.get('q') || '';
  const rawAuthor =
    params.get('author') || params.get('source') || params.get('attribution') || '';
  const quote = rawQuote.trim().slice(0, 2400);
  const author = rawAuthor.trim().slice(0, 48);
  const theme = (params.get('theme') || '').trim();
  const mode = (params.get('mode') || '').trim();
  const badge = (params.get('badge') || '').trim().slice(0, 40);
  const cta = (params.get('cta') || '').trim().slice(0, 60);
  const isClip = params.get('clip') === '1' || params.get('clip') === 'true';

  if (!quote && !author && !theme && !mode && !isClip) {
    return undefined;
  }

  return {
    quote: quote || undefined,
    author: author || undefined,
    theme: theme || undefined,
    mode: mode || undefined,
    badge: badge || undefined,
    cta: cta || undefined,
    isClip,
  };
}

export function parsePathname(pathname: string, search = ''): ParsedRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const clipQuery = extractClipQuery(search);

  if (clean === '/studio') return { page: 'studio', docSection: 'docs', clipQuery };
  if (clean === '/explore') {
    const params = new URLSearchParams(search);
    const filter = (params.get('tab') || params.get('filter')) as any;
    const valid = ['recent', 'scratch', 'releases', 'liked', 'remixed', 'bookmarks'];
    const exploreFilter = filter && valid.includes(filter) ? filter : undefined;
    return { page: 'explore', docSection: 'docs', exploreFilter, clipQuery };
  }
  if (clean === '/marketplace') return { page: 'marketplace', docSection: 'docs', clipQuery };
  if (clean === '/scratch') {
    const params = new URLSearchParams(search);
    const rawCode = (params.get('redeemCode') || params.get('code') || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 40);
    const rawReward = Number(params.get('reward'));
    return {
      page: 'scratch',
      docSection: 'docs',
      scratchRedeemCode: rawCode.length >= 2 ? rawCode : undefined,
      scratchRedeemReward:
        Number.isFinite(rawReward) && rawReward > 0
          ? Math.round((rawReward + Number.EPSILON) * 100) / 100
          : undefined,
      clipQuery,
    };
  }
  if (clean.startsWith('/scratch/') && clean.length > '/scratch/'.length) {
    const scratchCardId = clean
      .slice('/scratch/'.length)
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 80);
    if (scratchCardId) {
      return { page: 'scratch', scratchCardId, docSection: 'docs', clipQuery };
    }
    return { page: 'scratch', docSection: 'docs', clipQuery };
  }
  if (clean === '/feedback') return { page: 'feedback', docSection: 'docs', clipQuery };
  if (clean === '/admin') {
    const tab = new URLSearchParams(search).get('tab');
    const validAdminTabs: AdminTab[] = [
      'inbox',
      'codes',
      'moderation',
      'backgrounds',
      'official',
      'promo-studio',
      'config',
      'announcements',
    ];
    const resolvedTab: AdminTab =
      tab && validAdminTabs.includes(tab as AdminTab) ? (tab as AdminTab) : 'inbox';
    return {
      page: 'admin',
      docSection: 'docs',
      adminTab: resolvedTab,
      clipQuery,
    };
  }
  if (clean === '/inbox') return { page: 'admin', docSection: 'docs', adminTab: 'inbox', clipQuery };
  if (clean === '/signin') return { page: 'signin', docSection: 'docs', clipQuery };
  if (clean === '/signup') return { page: 'signup', docSection: 'docs', clipQuery };
  if (clean === '/recover') {
    const rawToken = (new URLSearchParams(search).get('token') || '').trim().slice(0, 200);
    return {
      page: 'recover',
      docSection: 'docs',
      recoveryToken: rawToken || undefined,
      clipQuery,
    };
  }
  if (clean === '/dashboard') return { page: 'dashboard', docSection: 'docs', clipQuery };
  if (clean === '/account') {
    const focus = new URLSearchParams(search).get('focus');
    return {
      page: 'account',
      docSection: 'docs',
      focusPassword: focus === 'password',
      clipQuery,
    };
  }
  if (clean === '/credits') {
    const rawCode = (new URLSearchParams(search).get('code') || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 40);
    return {
      page: 'credits',
      docSection: 'docs',
      creditsCode: rawCode.length >= 2 ? rawCode : undefined,
      clipQuery,
    };
  }
  if (clean === '/pricing') return { page: 'pricing', docSection: 'docs', clipQuery };
  if (clean === '/close-friends') return { page: 'close-friends', docSection: 'docs', clipQuery };
  if (clean === '/teams') return { page: 'teams', docSection: 'docs', clipQuery };
  if (clean.startsWith('/team/') && clean.length > '/team/'.length) {
    const teamSlug = clean
      .slice('/team/'.length)
      .toLowerCase()
      .replace(/^@/, '')
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 48);
    if (teamSlug) {
      return { page: 'team-profile', docSection: 'docs', teamSlug, clipQuery };
    }
  }
  if (clean === '/brand-kit') return { page: 'brand-kit', docSection: 'docs', clipQuery };
  if (clean === '/developers') return { page: 'developers', docSection: 'docs', clipQuery };
  if (clean === '/changelog') return { page: 'changelog', docSection: 'docs', clipQuery };
  if (clean.startsWith('/changelog/')) {
    const version = decodeURIComponent(clean.slice('/changelog/'.length)).trim();
    if (/^[a-zA-Z0-9._-]{1,32}$/.test(version)) {
      return { page: 'changelog', docSection: 'docs', changelogVersion: version, clipQuery };
    }
  }
  if (clean.startsWith('/c/') && clean.length > 3) {
    const cardId = clean.slice(3).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
    if (cardId) return { page: 'shared-card', docSection: 'docs', shareCardId: cardId, clipQuery };
  }
  if (clean.startsWith('/embed/') && clean.length > '/embed/'.length) {
    const params = new URLSearchParams(search);
    const rawTheme = params.get('theme');
    const embedTheme: 'auto' | 'light' | 'dark' =
      rawTheme === 'light' || rawTheme === 'dark' ? rawTheme : 'auto';
    const rest = clean.slice('/embed/'.length);
    if (rest.startsWith('scratch/') && rest.length > 'scratch/'.length) {
      const embedId = rest.slice('scratch/'.length).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
      if (embedId) {
        return { page: 'embed', embedType: 'scratch', embedId, embedTheme, docSection: 'docs', clipQuery };
      }
    } else if (rest.startsWith('card/') && rest.length > 'card/'.length) {
      const embedId = rest.slice('card/'.length).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
      if (embedId) {
        return { page: 'embed', embedType: 'card', embedId, embedTheme, docSection: 'docs', clipQuery };
      }
    } else {
      const embedId = rest.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
      if (embedId) {
        return {
          page: 'embed',
          embedType: embedId.startsWith('scr_') ? 'scratch' : 'card',
          embedId,
          embedTheme,
          docSection: 'docs',
          clipQuery,
        };
      }
    }
  }
  if (clean === '/background-admin') return { page: 'admin', docSection: 'docs', adminTab: 'backgrounds', clipQuery };
  if (clean === '/promo-studio') return { page: 'admin', docSection: 'docs', adminTab: 'promo-studio', clipQuery };

  if (clean.startsWith('/@') && clean.length > 2) {
    const username = clean.slice(2).toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (username) {
      return { page: 'profile', docSection: 'docs', profileUsername: username, clipQuery };
    }
  }
  if (clean.startsWith('/u/') && clean.length > 3) {
    const username = clean.slice(3).toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (username) {
      return { page: 'profile', docSection: 'docs', profileUsername: username, clipQuery };
    }
  }

  const mappedDoc = DOC_SLUGS[clean];
  if (mappedDoc) {
    const params = new URLSearchParams(search);
    const section = params.get('section') as DocPageId | null;
    const validSections: DocPageId[] = [
      'docs',
      'shortcuts',
      'changelog',
      'brand-kit',
      'terms',
      'privacy',
      'cookies',
      'about',
      'support',
    ];
    return {
      page: 'docs',
      docSection:
        section && validSections.includes(section) ? section : mappedDoc,
      clipQuery,
    };
  }

  if (clean === '/' && clipQuery?.quote) {
    return { page: 'studio', docSection: 'docs', clipQuery };
  }

  return { page: 'home', docSection: 'docs', clipQuery };
}
