import React from 'react';
import useSWR from 'swr';
import { DocPageId } from '../types/routes';
import { apiGetOfficialIdentity } from '../services/cardRepository';
import { BrandLogo } from './BrandLogo';
import { VerifiedBadge, officialSealVariant } from './VerifiedBadge';

interface FooterProps {
  onOpenDoc: (page: DocPageId) => void;
  onOpenScratch?: () => void;
  onOpenCreatorProfile?: (username: string) => void;
  onOpenTeamProfile?: (teamSlug: string) => void;
}

const FALLBACK_OFFICIAL_ACCOUNT = 'logtocard';

export const Footer: React.FC<FooterProps> = ({
  onOpenDoc,
  onOpenScratch,
  onOpenCreatorProfile,
  onOpenTeamProfile,
}) => {
  const { data: officialIdentity } = useSWR('official-identity', apiGetOfficialIdentity);
  const officialAccountUsername =
    officialIdentity?.account?.username || FALLBACK_OFFICIAL_ACCOUNT;
  const officialTeam = officialIdentity?.team || null;

  return (
    <footer className="border-t border-zinc-200/80 bg-white dark:border-[#27272A] dark:bg-[#09090B] py-10 sm:py-14 lg:py-16">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        {/* 4-Column SaaS Footer Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 sm:gap-8 pb-8 sm:pb-12 border-b border-zinc-200/80 dark:border-[#27272A]">
          {/* Column 1: Product */}
          <div>
            <h3 className="text-xs font-semibold tracking-wide text-zinc-950 dark:text-[#FAFAFA] mb-3 sm:mb-4">
              Product
            </h3>
            <ul className="space-y-2 sm:space-y-2.5 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
              <li>
                <a
                  href="#top"
                  className="inline-block py-0.5 transition-colors hover:text-zinc-950 dark:hover:text-white"
                >
                  Live Generator
                </a>
              </li>
              <li>
                <a
                  href="#styles"
                  className="inline-block py-0.5 transition-colors hover:text-zinc-950 dark:hover:text-white"
                >
                  Card Styles
                </a>
              </li>
              <li>
                <a
                  href="#pricing"
                  className="inline-block py-0.5 transition-colors hover:text-zinc-950 dark:hover:text-white"
                >
                  Pricing
                </a>
              </li>
              {onOpenScratch && (
                <li>
                  <button
                    type="button"
                    onClick={onOpenScratch}
                    className="inline-block py-0.5 transition-colors hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                  >
                    Scratch Cards
                  </button>
                </li>
              )}
              <li>
                <button
                  type="button"
                  onClick={() => onOpenDoc('changelog')}
                  className="inline-flex items-center gap-1.5 py-0.5 transition-colors hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                >
                  <span>Changelog</span>
                  <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">v2.13</span>
                </button>
              </li>
            </ul>
          </div>

          {/* Column 2: Resources */}
          <div>
            <h3 className="text-xs font-semibold tracking-wide text-zinc-950 dark:text-[#FAFAFA] mb-3 sm:mb-4">
              Resources
            </h3>
            <ul className="space-y-2 sm:space-y-2.5 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
              <li>
                <button
                  type="button"
                  onClick={() => onOpenDoc('docs')}
                  className="inline-block py-0.5 transition-colors hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                >
                  Documentation
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenDoc('shortcuts')}
                  className="inline-block py-0.5 transition-colors hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                >
                  Keyboard Shortcuts
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenDoc('brand-kit')}
                  className="inline-block py-0.5 transition-colors hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                >
                  Brand Kit
                </button>
              </li>
            </ul>
          </div>

          {/* Column 3: Legal */}
          <div>
            <h3 className="text-xs font-semibold tracking-wide text-zinc-950 dark:text-[#FAFAFA] mb-3 sm:mb-4">
              Legal
            </h3>
            <ul className="space-y-2 sm:space-y-2.5 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
              <li>
                <button
                  type="button"
                  onClick={() => onOpenDoc('terms')}
                  className="inline-block py-0.5 transition-colors hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                >
                  Terms of Service
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenDoc('privacy')}
                  className="inline-block py-0.5 transition-colors hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                >
                  Privacy Policy
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenDoc('cookies')}
                  className="inline-block py-0.5 transition-colors hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                >
                  Cookie Policy
                </button>
              </li>
            </ul>
          </div>

          {/* Column 4: Kontyra */}
          <div>
            <h3 className="text-xs font-semibold tracking-wide text-zinc-950 dark:text-[#FAFAFA] mb-3 sm:mb-4">
              Kontyra
            </h3>
            <ul className="space-y-2 sm:space-y-2.5 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
              <li>
                <button
                  type="button"
                  onClick={() => onOpenDoc('about')}
                  className="inline-block py-0.5 transition-colors hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                >
                  About Kontyra
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenDoc('support')}
                  className="inline-block py-0.5 transition-colors hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                >
                  Contact Support
                </button>
              </li>
              <li>
                <a
                  href={`/@${officialAccountUsername}`}
                  onClick={(e) => {
                    if (onOpenCreatorProfile) {
                      e.preventDefault();
                      onOpenCreatorProfile(officialAccountUsername);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 py-0.5 transition-colors hover:text-zinc-950 dark:hover:text-white"
                >
                  <span aria-hidden="true" className="inline-flex">
                    <VerifiedBadge variant="official" size={14} interactive={false} />
                  </span>
                  <span>
                    Official Account ·{' '}
                    <span className="font-mono">@{officialAccountUsername}</span>
                  </span>
                </a>
              </li>
              {officialTeam && (
                <li>
                  <a
                    href={`/team/${encodeURIComponent(officialTeam.slug)}`}
                    onClick={(e) => {
                      if (onOpenTeamProfile) {
                        e.preventDefault();
                        onOpenTeamProfile(officialTeam.slug);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 py-0.5 transition-colors hover:text-zinc-950 dark:hover:text-white"
                  >
                    <span aria-hidden="true" className="inline-flex">
                      <VerifiedBadge
                        variant={officialSealVariant(officialTeam.badge)}
                        size={14}
                        interactive={false}
                      />
                    </span>
                    <span>
                      Official Team ·{' '}
                      <span className="font-mono">{officialTeam.name}</span>
                    </span>
                  </a>
                </li>
              )}
              <li>
                <a
                  href="/@rayben"
                  onClick={(e) => {
                    if (onOpenCreatorProfile) {
                      e.preventDefault();
                      onOpenCreatorProfile('rayben');
                    }
                  }}
                  className="inline-block py-0.5 transition-colors hover:text-zinc-950 dark:hover:text-white"
                >
                  Founder · <span className="font-mono">@rayben</span>
                </a>
              </li>
              <li className="flex items-center gap-2.5 sm:gap-3 pt-0.5 text-xs">
                <a
                  href="https://x.com"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block py-0.5 transition-colors hover:text-zinc-950 dark:hover:text-white"
                >
                  X
                </a>
                <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">/</span>
                <a
                  href="https://github.com"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block py-0.5 transition-colors hover:text-zinc-950 dark:hover:text-white"
                >
                  GitHub
                </a>
                <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">/</span>
                <a
                  href="https://linkedin.com"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block py-0.5 transition-colors hover:text-zinc-950 dark:hover:text-white"
                >
                  LinkedIn
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Anchor Line */}
        <div className="pt-6 sm:pt-8 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <div className="flex flex-col sm:flex-row items-center gap-3 text-center sm:text-left">
            <BrandLogo />
            <span className="hidden sm:inline text-zinc-300 dark:text-zinc-700" aria-hidden="true">
              ·
            </span>
            <p className="text-zinc-600 dark:text-zinc-400">
              A Kontyra Product · Developed by{' '}
              <a
                href="https://www.kontyra.name.ng"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-zinc-900 underline decoration-zinc-300 underline-offset-4 hover:decoration-zinc-900 dark:text-zinc-200 dark:decoration-zinc-700 dark:hover:decoration-white"
              >
                Kontyra Teams
              </a>
              .
            </p>
          </div>
          <p className="tabular-nums">© 2026 Kontyra. All rights reserved.</p>
        </div>
      </div>
    </footer>
  );
};
