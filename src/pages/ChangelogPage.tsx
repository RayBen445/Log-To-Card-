import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, Copy, ExternalLink, Maximize2 } from 'lucide-react';
import { CHANGELOG_RELEASES, type ChangelogRelease } from '../data/changelogs';
import { apiGetChangelogs } from '../services/cardRepository';
import { CardState } from '../types/card';
import { CardFullScreenModal } from '../components/CardFullScreenModal';
import { CardPreview } from '../components/CardPreview';

interface ChangelogPageProps {
  version?: string;
  onOpenRelease: (version: string) => void;
  onOpenIndex: () => void;
  onOpenCardPermalink?: (cardId: string) => void;
}

function getReleaseDescription(release: ChangelogRelease): string {
  return release.summary || release.bullets?.[0] || release.cardQuote;
}

function buildChangelogCardId(version: string): string {
  const slug = version.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return `card_changelog_${slug || 'release'}`;
}

function releaseToCardState(release: ChangelogRelease): CardState {
  return {
    quote: release.cardQuote,
    author: 'Kontyra Engineering',
    ownerUsername: 'logtocard',
    ownerIsOfficial: true,
    theme: release.cardTheme,
    font: release.cardFont,
    aspectRatio: '1:1',
    showWatermark: true,
    mode: 'announcement',
    modeMeta: {
      badge: release.cardBadge,
      ctaText: 'Read Changelog',
      ctaUrl: `/changelog/${encodeURIComponent(release.version)}`,
    },
  };
}

export const ChangelogPage: React.FC<ChangelogPageProps> = ({
  version,
  onOpenRelease,
  onOpenIndex,
  onOpenCardPermalink,
}) => {
  const [releases, setReleases] = useState<ChangelogRelease[]>(CHANGELOG_RELEASES);
  const [loadError, setLoadError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [fullScreenRelease, setFullScreenRelease] = useState<ChangelogRelease | null>(null);

  useEffect(() => {
    let active = true;
    apiGetChangelogs()
      .then((list) => {
        if (active && list.length > 0) setReleases(list);
      })
      .catch(() => {
        if (active) setLoadError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const sortedReleases = useMemo(
    () => [...releases].sort((a, b) => b.releasedAtMs - a.releasedAtMs),
    [releases]
  );
  const normalizedVersion = version ? version.trim().toLowerCase() : '';
  const release = normalizedVersion
    ? sortedReleases.find((item) => item.version.toLowerCase() === normalizedVersion)
    : undefined;

  useEffect(() => {
    const previousTitle = document.title;
    document.title = release
      ? `${release.title} | LogToCard Changelog`
      : 'Changelog | LogToCard';
    return () => {
      document.title = previousTitle;
    };
  }, [release]);

  const handleCopyLink = async () => {
    setCopied(false);
    setCopyError(false);
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError(true);
    }
  };

  const fullScreenCardId = fullScreenRelease
    ? buildChangelogCardId(fullScreenRelease.version)
    : '';

  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-14">
      {version && (
        <button
          type="button"
          onClick={onOpenIndex}
          className="mb-8 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-zinc-600 transition-colors hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          All changelogs
        </button>
      )}

      {loadError && (
        <p
          role="status"
          className="mb-5 rounded-xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
        >
          Live release updates are unavailable. Showing the built-in changelog.
        </p>
      )}

      {!version ? (
        <div className="space-y-8">
          <header className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700 dark:text-emerald-400">
              Product updates
            </p>
            <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight text-zinc-950 dark:text-white sm:text-4xl">
              Changelog
            </h1>
            <p className="mt-3 text-base leading-7 text-zinc-600 dark:text-zinc-400">
              Release notes for LogToCard, newest first. Open any entry for the shipped details, a full-screen announcement, and a link you can share.
            </p>
          </header>

          <div className="grid gap-4 sm:grid-cols-2">
            {sortedReleases.map((item) => {
              const cardId = buildChangelogCardId(item.version);
              return (
                <article
                  key={item.version}
                  className="motion-interactive-card group flex min-h-48 flex-col rounded-2xl border liquid-glass p-5 text-left transition hover:border-zinc-300 dark:hover:border-white/20"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono text-zinc-500">
                      {item.version} <span aria-hidden="true">·</span> {item.dateLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => setFullScreenRelease(item)}
                      title={`Open ${item.version} card in full screen`}
                      aria-label={`Open ${item.version} card in full screen`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-zinc-200 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950 dark:border-[#27272A] dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white cursor-pointer"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenRelease(item.version)}
                    className="mt-3 text-left cursor-pointer"
                  >
                    <h2 className="text-lg font-semibold leading-snug text-zinc-950 group-hover:text-emerald-800 dark:text-white dark:group-hover:text-emerald-300">
                      {item.title}
                    </h2>
                    <p className="mt-2 line-clamp-3 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                      {getReleaseDescription(item)}
                    </p>
                  </button>

                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4 text-xs font-medium">
                    <button
                      type="button"
                      onClick={() => onOpenRelease(item.version)}
                      className="inline-flex items-center gap-1 text-zinc-600 hover:text-emerald-700 dark:text-zinc-400 dark:hover:text-emerald-400 cursor-pointer"
                    >
                      Read release <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                    <a
                      href={`/c/${encodeURIComponent(cardId)}`}
                      onClick={(e) => {
                        if (onOpenCardPermalink) {
                          e.preventDefault();
                          onOpenCardPermalink(cardId);
                        }
                      }}
                      className="inline-flex items-center gap-1 text-zinc-500 hover:text-zinc-950 dark:hover:text-white"
                    >
                      Card link
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : release ? (
        <article className="mx-auto max-w-3xl space-y-8">
          <header className="border-b border-zinc-200 pb-7 dark:border-[#27272A]">
            <p className="text-sm font-mono text-zinc-500">
              {release.version} <span aria-hidden="true">·</span> {release.dateLabel}
            </p>
            <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight text-zinc-950 dark:text-white sm:text-4xl">
              {release.title}
            </h1>
            {release.summary && (
              <p className="mt-4 text-base leading-7 text-zinc-600 dark:text-zinc-300">
                {release.summary}
              </p>
            )}
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-zinc-950 px-4 text-sm font-medium text-white transition hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 cursor-pointer"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Link copied' : 'Copy release link'}
              </button>
              <button
                type="button"
                onClick={() => setFullScreenRelease(release)}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-zinc-200 bg-white px-4 text-sm font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <Maximize2 className="h-4 w-4" />
                Open Full Screen
              </button>
              <a
                href={`/c/${encodeURIComponent(buildChangelogCardId(release.version))}`}
                onClick={(e) => {
                  if (onOpenCardPermalink) {
                    e.preventDefault();
                    onOpenCardPermalink(buildChangelogCardId(release.version));
                  }
                }}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-zinc-200 bg-white px-4 text-sm font-medium text-zinc-800 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <ExternalLink className="h-4 w-4" />
                View Announcement Card
              </a>
              {copyError && (
                <span role="status" className="text-sm text-red-600 dark:text-red-400">
                  Could not copy the link. Copy the page URL from your browser.
                </span>
              )}
            </div>
          </header>

          {/* Visual Release Announcement Card Preview */}
          <div className="rounded-2xl border liquid-glass p-4 sm:p-6">
            <div className="mx-auto max-w-md">
              <CardPreview
                card={releaseToCardState(release)}
                pulseKey={0}
                interactiveLinks
                attributionHref="/@logtocard"
              />
            </div>
          </div>

          {release.bullets && release.bullets.length > 0 && (
            <ul className="space-y-4">
              {release.bullets.map((bullet, index) => (
                <li
                  key={`${release.version}-${index}`}
                  className="flex gap-3 text-sm leading-7 text-zinc-700 dark:text-zinc-300"
                >
                  <span className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                  {bullet}
                </li>
              ))}
            </ul>
          )}
        </article>
      ) : loading ? (
        <p className="py-16 text-center text-sm text-zinc-500">Loading release…</p>
      ) : (
        <div className="mx-auto max-w-xl rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-[#27272A] dark:bg-[#121215]">
          <h1 className="text-2xl font-semibold text-zinc-950 dark:text-white">
            Release not found
          </h1>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            This changelog entry may have been removed or the link may be incorrect.
          </p>
          <button
            type="button"
            onClick={onOpenIndex}
            className="mt-5 rounded-lg bg-zinc-950 px-4 py-2.5 text-sm font-medium text-white dark:bg-white dark:text-zinc-950 cursor-pointer"
          >
            View all releases
          </button>
        </div>
      )}

      <CardFullScreenModal
        open={Boolean(fullScreenRelease)}
        onClose={() => setFullScreenRelease(null)}
        card={fullScreenRelease ? releaseToCardState(fullScreenRelease) : null}
        title={fullScreenRelease?.title}
        subtitle={
          fullScreenRelease
            ? `${fullScreenRelease.version} · ${fullScreenRelease.dateLabel}`
            : undefined
        }
        permalinkPath={
          fullScreenCardId ? `/c/${encodeURIComponent(fullScreenCardId)}` : undefined
        }
        attributionHref="/@logtocard"
        onOpenPermalink={
          fullScreenCardId && onOpenCardPermalink
            ? () => onOpenCardPermalink(fullScreenCardId)
            : undefined
        }
      />
    </section>
  );
};

