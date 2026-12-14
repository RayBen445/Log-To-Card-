export type AppPage = 'home' | 'explore' | 'signin' | 'signup' | 'dashboard' | 'account' | 'docs';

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
  if (clean === '/explore') return { page: 'explore', docSection: 'docs' };
  if (clean === '/signin') return { page: 'signin', docSection: 'docs' };
  if (clean === '/signup') return { page: 'signup', docSection: 'docs' };
  if (clean === '/dashboard') return { page: 'dashboard', docSection: 'docs' };
  if (clean === '/account') return { page: 'account', docSection: 'docs' };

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
