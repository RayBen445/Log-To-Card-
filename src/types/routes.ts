export type AppPage =
  | 'home'
  | 'studio'
  | 'explore'
  | 'marketplace'
  | 'feedback'
  | 'inbox'
  | 'profile'
  | 'signin'
  | 'signup'
  | 'dashboard'
  | 'account'
  | 'background-admin'
  | 'shared-card'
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

export interface ParsedRoute {
  page: AppPage;
  docSection: DocPageId;
  profileUsername?: string;
  shareCardId?: string;
  clipQuery?: ClipQueryParams;
}

const DOC_SLUGS: Record<string, DocPageId> = {
  '/docs': 'docs',
  '/shortcuts': 'shortcuts',
  '/changelog': 'changelog',
  '/brand-kit': 'brand-kit',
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
  if (clean === '/explore') return { page: 'explore', docSection: 'docs', clipQuery };
  if (clean === '/marketplace') return { page: 'marketplace', docSection: 'docs', clipQuery };
  if (clean === '/feedback') return { page: 'feedback', docSection: 'docs', clipQuery };
  if (clean === '/inbox') return { page: 'inbox', docSection: 'docs', clipQuery };
  if (clean === '/signin') return { page: 'signin', docSection: 'docs', clipQuery };
  if (clean === '/signup') return { page: 'signup', docSection: 'docs', clipQuery };
  if (clean === '/dashboard') return { page: 'dashboard', docSection: 'docs', clipQuery };
  if (clean === '/account') return { page: 'account', docSection: 'docs', clipQuery };
  if (clean.startsWith('/c/') && clean.length > 3) {
    const cardId = clean.slice(3).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
    if (cardId) return { page: 'shared-card', docSection: 'docs', shareCardId: cardId, clipQuery };
  }
  if (clean === '/background-admin') return { page: 'background-admin', docSection: 'docs', clipQuery };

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
