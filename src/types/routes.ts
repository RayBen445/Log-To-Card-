export type AppPage =
  | 'home'
  | 'studio'
  | 'explore'
  | 'marketplace'
  | 'feedback'
  | 'profile'
  | 'signin'
  | 'signup'
  | 'dashboard'
  | 'account'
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

export interface ParsedRoute {
  page: AppPage;
  docSection: DocPageId;
  profileUsername?: string;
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

export function parsePathname(pathname: string, search = ''): ParsedRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/studio') return { page: 'studio', docSection: 'docs' };
  if (clean === '/explore') return { page: 'explore', docSection: 'docs' };
  if (clean === '/marketplace') return { page: 'marketplace', docSection: 'docs' };
  if (clean === '/feedback') return { page: 'feedback', docSection: 'docs' };
  if (clean === '/signin') return { page: 'signin', docSection: 'docs' };
  if (clean === '/signup') return { page: 'signup', docSection: 'docs' };
  if (clean === '/dashboard') return { page: 'dashboard', docSection: 'docs' };
  if (clean === '/account') return { page: 'account', docSection: 'docs' };

  if (clean.startsWith('/@') && clean.length > 2) {
    const username = clean.slice(2).toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (username) {
      return { page: 'profile', docSection: 'docs', profileUsername: username };
    }
  }
  if (clean.startsWith('/u/') && clean.length > 3) {
    const username = clean.slice(3).toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (username) {
      return { page: 'profile', docSection: 'docs', profileUsername: username };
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
    };
  }

  return { page: 'home', docSection: 'docs' };
}
