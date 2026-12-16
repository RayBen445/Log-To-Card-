import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, Copy, ExternalLink } from 'lucide-react';
import { CHANGELOG_RELEASES, type ChangelogRelease } from '../data/changelogs';
import { apiGetChangelogs } from '../services/cardRepository';

interface ChangelogPageProps {
  version?: string;
  onOpenRelease: (version: string) => void;
  onOpenIndex: () => void;
}

function getReleaseDescription(release: ChangelogRelease): string {
  return release.summary || release.bullets?.[0] || release.cardQuote;
}

export const ChangelogPage: React.FC<ChangelogPageProps> = ({
  version,
  onOpenRelease,
  onOpenIndex,
}) => {
  const [releases, setReleases] = useState<ChangelogRelease[]>(CHANGELOG_RELEASES);
  const [loadError, setLoadError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [loading, setLoading] = useState(true);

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
  const release = version
    ? sortedReleases.find((item) => item.version === version)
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
    } catch {
      setCopyError(true);
    }
  };

  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-14">
      {version && (
        <button
          type="button"
          onClick={onOpenIndex}
          className="mb-8 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-zinc-600 transition-colors hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white"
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
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-zinc-950 dark:text-white sm:text-4xl">
              Changelog
            </h1>
            <p className="mt-3 text-base leading-7 text-zinc-600 dark:text-zinc-400">
              A record of what’s new in LogToCard. Open any release for its own
              shareable page.
            </p>
          </header>

          <div className="grid gap-4 sm:grid-cols-2">
            {sortedReleases.map((item) => (
              <button
                key={item.version}
                type="button"
                onClick={() => onOpenRelease(item.version)}
                className="group flex min-h-48 flex-col rounded-2xl border border-zinc-200 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-zinc-300 hover:shadow-md dark:border-[#27272A] dark:bg-[#121215] dark:hover:border-zinc-600"
              >
                <span className="text-xs font-mono text-zinc-500">
                  {item.version} <span aria-hidden="true">·</span> {item.dateLabel}
                </span>
                <span className="mt-3 text-lg font-semibold leading-snug text-zinc-950 group-hover:text-emerald-800 dark:text-white dark:group-hover:text-emerald-300">
                  {item.title}
                </span>
                <span className="mt-2 line-clamp-3 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                  {getReleaseDescription(item)}
                </span>
                <span className="mt-auto inline-flex items-center gap-1 pt-4 text-xs font-medium text-zinc-500 group-hover:text-emerald-700 dark:group-hover:text-emerald-400">
                  Read release <ExternalLink className="h-3.5 w-3.5" />
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : loading ? (
        <p className="py-16 text-center text-sm text-zinc-500">Loading release…</p>
      ) : release ? (
        <article className="mx-auto max-w-3xl">
          <header className="border-b border-zinc-200 pb-7 dark:border-[#27272A]">
            <p className="text-sm font-mono text-zinc-500">
              {release.version} <span aria-hidden="true">·</span> {release.dateLabel}
            </p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-zinc-950 dark:text-white sm:text-4xl">
              {release.title}
            </h1>
            {release.summary && (
              <p className="mt-4 text-base leading-7 text-zinc-600 dark:text-zinc-300">
                {release.summary}
              </p>
            )}
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-zinc-950 px-4 text-sm font-medium text-white transition hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Link copied' : 'Copy release link'}
              </button>
              {copyError && (
                <span role="status" className="text-sm text-red-600 dark:text-red-400">
                  Could not copy the link. Copy the page URL from your browser.
                </span>
              )}
            </div>
          </header>

          {release.bullets && release.bullets.length > 0 && (
            <ul className="mt-7 space-y-4">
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
            className="mt-5 rounded-lg bg-zinc-950 px-4 py-2.5 text-sm font-medium text-white dark:bg-white dark:text-zinc-950"
          >
            View all releases
          </button>
        </div>
      )}
    </section>
  );
};
