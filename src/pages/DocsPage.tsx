import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check } from 'lucide-react';
import { CHANGELOG_RELEASES, type ChangelogRelease } from '../data/changelogs';
import { apiGetChangelogs, apiSendSupportMessage } from '../services/cardRepository';
import { DocPageId } from '../types/routes';

interface DocsPageProps {
  activeSection: DocPageId;
  onSelectSection: (section: DocPageId) => void;
  onOpenChangelogRelease: (version: string) => void;
  onOpenFeedback: () => void;
  onNavigateHome: () => void;
}

const NAV_GROUPS: {
  group: string;
  items: { id: DocPageId; label: string }[];
}[] = [
  {
    group: 'Documentation',
    items: [
      { id: 'docs', label: 'Quickstart & Specs' },
      { id: 'shortcuts', label: 'Keyboard Shortcuts' },
      { id: 'changelog', label: 'Changelog' },
      { id: 'brand-kit', label: 'Brand Kit' },
    ],
  },
  {
    group: 'Legal',
    items: [
      { id: 'terms', label: 'Terms of Service' },
      { id: 'privacy', label: 'Privacy Policy' },
      { id: 'cookies', label: 'Cookie Policy' },
    ],
  },
  {
    group: 'Kontyra',
    items: [
      { id: 'about', label: 'About Kontyra' },
      { id: 'support', label: 'Contact Support' },
    ],
  },
];

export const DocsPage: React.FC<DocsPageProps> = ({
  activeSection,
  onSelectSection,
  onOpenChangelogRelease,
  onOpenFeedback,
  onNavigateHome,
}) => {
  const [supportEmail, setSupportEmail] = useState('');
  const [supportMsg, setSupportMsg] = useState('');
  const [supportError, setSupportError] = useState<string | null>(null);
  const [supportSent, setSupportSent] = useState(false);
  const [changelogs, setChangelogs] = useState<ChangelogRelease[]>(CHANGELOG_RELEASES);

  useEffect(() => {
    if (activeSection !== 'changelog') return;
    apiGetChangelogs()
      .then((list) => {
        if (list.length > 0) setChangelogs(list);
      })
      .catch(() => {
        // Keep built-in CHANGELOG_RELEASES
      });
  }, [activeSection]);

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail.trim())) {
      setSupportError('Enter a valid email address.');
      return;
    }
    if (supportMsg.trim().length < 8) {
      setSupportError('Please include a short message (8+ characters).');
      return;
    }
    setSupportError(null);
    try {
      await apiSendSupportMessage({
        email: supportEmail.trim(),
        message: supportMsg.trim(),
      });
      setSupportSent(true);
    } catch (err) {
      setSupportError(
        err instanceof Error ? err.message : 'Unable to send support message.'
      );
    }
  };

  const currentLabel =
    NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === activeSection)?.label ||
    'Documentation';

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-12">
      <div className="mb-4 sm:mb-6 flex flex-wrap items-center justify-between gap-2 sm:gap-3 border-b border-zinc-200 pb-3.5 sm:pb-4 dark:border-[#27272A]">
        <button
          type="button"
          onClick={onNavigateHome}
          className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Card Studio
        </button>
        <div className="text-xs text-zinc-500 truncate">
          <span className="hidden sm:inline">LogToCard Reference / </span>
          <span className="text-zinc-900 dark:text-zinc-200">{currentLabel}</span>
        </div>
      </div>

      {/* Mobile Clean Horizontal Section Switcher */}
      <div className="md:hidden mb-4 -mx-4 px-4 flex items-center gap-1.5 overflow-x-auto pb-1">
        {NAV_GROUPS.flatMap((group) => group.items).map((item) => {
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                setSupportSent(false);
                setSupportError(null);
              }}
              className={`min-h-[36px] shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                active
                  ? 'border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-[#09090B]'
                  : 'border-zinc-200 bg-white text-zinc-600 hover:text-zinc-950 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-col md:flex-row gap-6 md:gap-8">
        {/* Desktop Grouped Sidebar Navigation */}
        <aside className="hidden md:block w-56 shrink-0">
          <div className="flex flex-col gap-5">
            {NAV_GROUPS.map((group) => (
              <div key={group.group}>
                <div className="mb-1.5 px-2 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                  {group.group}
                </div>
                <div className="flex flex-col gap-1">
                  {group.items.map((item) => {
                    const active = activeSection === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onSelectSection(item.id);
                          setSupportSent(false);
                          setSupportError(null);
                        }}
                        className={`rounded-md px-2.5 py-1.5 text-left text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                          active
                            ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                            : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800/70 dark:hover:text-white'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* Main Content */}
        <div className="min-w-0 flex-1 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-8 text-sm leading-relaxed text-zinc-700 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-300">
          {activeSection === 'docs' && (
            <div className="space-y-8 max-w-2xl">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                  Documentation
                </h1>
                <p className="mt-2 text-zinc-600 dark:text-zinc-400">
                  Everything you need to capture highlights, balance card typography, archive past drafts, and export crisp PNGs with LogToCard.
                </p>
              </div>

              <div>
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                  1. Quickstart Guide
                </h2>
                <ol className="mt-2.5 list-decimal pl-5 space-y-2 text-zinc-600 dark:text-zinc-400">
                  <li>Enter or paste any quote, engineering note, or highlight into the generator canvas.</li>
                  <li>Optionally attach an author handle or source link in the attribution field.</li>
                  <li>Pick a Core, Festive Season, or Pro Studio theme, choose a font pairing (or upload a custom font on Pro), and adjust alignment or layering.</li>
                  <li>Click <strong className="text-zinc-950 dark:text-white">Export PNG</strong> (1× Free, up to 4× Pro) to download locally, or click <strong className="text-zinc-950 dark:text-white">Save to Account</strong> to store it to your Dashboard and Cloudflare R2.</li>
                </ol>
              </div>

              <div>
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                  2. Typography Auto-Scaling Rules
                </h2>
                <p className="mt-2 text-zinc-600 dark:text-zinc-400">
                  LogToCard measures character count and aspect ratio on every keystroke to keep margins balanced:
                </p>
                <div className="mt-3 overflow-x-auto rounded-xl border border-zinc-200 dark:border-[#27272A]">
                  <table className="w-full text-left text-xs tabular-nums">
                    <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-500 dark:border-[#27272A] dark:bg-[#09090B]">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Character Range</th>
                        <th className="px-4 py-2.5 font-medium">Square 1:1</th>
                        <th className="px-4 py-2.5 font-medium">Wide 16:9</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 dark:divide-[#27272A]">
                      <tr>
                        <td className="px-4 py-2.5">1 – 60 chars</td>
                        <td className="px-4 py-2.5 font-mono">66 px (54 px mono)</td>
                        <td className="px-4 py-2.5 font-mono">62 px (52 px mono)</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2.5">61 – 120 chars</td>
                        <td className="px-4 py-2.5 font-mono">54 px (44 px mono)</td>
                        <td className="px-4 py-2.5 font-mono">50 px (42 px mono)</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2.5">121 – 200 chars</td>
                        <td className="px-4 py-2.5 font-mono">44 px (36 px mono)</td>
                        <td className="px-4 py-2.5 font-mono">40 px (34 px mono)</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2.5">201 – 260 chars</td>
                        <td className="px-4 py-2.5 font-mono">36 px (30 px mono)</td>
                        <td className="px-4 py-2.5 font-mono">34 px (28 px mono)</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                  3. Export, Asset &amp; Cloud Storage Specs
                </h2>
                <ul className="mt-2.5 space-y-1.5 text-zinc-600 dark:text-zinc-400 font-mono text-xs">
                  <li>Format: Uncompressed lossless PNG (sRGB) + Multi-Card Bulk ZIP</li>
                  <li>Uploaded Assets: PNG, JPEG, WebP &amp; sanitized SVG vector logos/backdrops</li>
                  <li>Square 1:1 Dimensions: 1200 × 1200 px (up to 4800 × 4800 px at 4×)</li>
                  <li>Wide 16:9 Dimensions: 1600 × 900 px (up to 6400 × 3600 px at 4×)</li>
                  <li>Portrait 4:5 Dimensions: 1200 × 1500 px (up to 4800 × 6000 px at 4×)</li>
                  <li>Story 9:16 Dimensions: 1080 × 1920 px (up to 4320 × 7680 px at 4×)</li>
                  <li>Custom Dimensions: Configurable 600–2400 px width &amp; height</li>
                  <li>Attribution: Permanent LogToCard · Kontyra mark on every card</li>
                  <li>Storage Allowance: up to 100 saved cards on Starter (admin-configurable limit and card cost) / 500+ cards (Pro)</li>
                  <li>Cloud Save: Cloudflare R2 PNG snapshots, backdrop/logo assets &amp; metadata</li>
                </ul>
              </div>

              <div>
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                  4. Credit Economy &amp; Card Retention
                </h2>
                <p className="mt-2 text-zinc-600 dark:text-zinc-400">
                  Every new Free Starter account receives a one-time allocation of <strong className="text-zinc-950 dark:text-white">30 credits</strong> (2 credits per new card by default, enough for 15 new cards). Administrators can adjust the Starter card limit and new-card credit cost. Existing uncharged cards on legacy accounts count against this allowance. Extra credits can fund more cards up to the Starter storage cap. Editing saved cards and downloading PNG exports are always free.
                </p>
                <ul className="mt-2.5 space-y-1.5 text-zinc-600 dark:text-zinc-400 font-mono text-xs">
                  <li>New Card / Duplicate card: 2 credits</li>
                  <li>Renew card retention (+30 days): 2 credits</li>
                  <li>Edit existing card / Download PNG: 0 credits (Free)</li>
                  <li>Free Card Retention: 30 days with 7d, 3d &amp; 24h alerts before auto-deletion</li>
                  <li>Pro Retention: Extended retention policy configured by your workspace tier</li>
                  <li>Credits: Check your balance and history, transfer credits by @username, redeem promo codes, or retire unused credits from the Credits page, Account, or Dashboard. Existing uncharged cards count toward the one-time 30-credit allowance.</li>
                </ul>
              </div>
            </div>
          )}

          {activeSection === 'shortcuts' && (
            <div className="space-y-6 max-w-2xl">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                  Web-to-Card Keyboard Shortcuts
                </h1>
                <p className="mt-2 text-zinc-600 dark:text-zinc-400">
                  Navigate the studio and clip web passages without lifting your hands from the keyboard.
                </p>
              </div>
              <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 dark:divide-[#27272A] dark:border-[#27272A]">
                {[
                  { keys: '⌘ / Ctrl + Shift + L', desc: 'Clip highlighted webpage selection into LogToCard' },
                  { keys: '⌘ / Ctrl + Enter', desc: 'Reframe & pulse preview inside Card Studio' },
                  { keys: '⌘ / Ctrl + E', desc: 'Export current card as high-resolution PNG inside Card Studio' },
                ].map((shortcut) => (
                  <div
                    key={shortcut.keys}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                  >
                    <span className="text-sm text-zinc-700 dark:text-zinc-300">
                      {shortcut.desc}
                    </span>
                    <kbd className="rounded-md border border-zinc-300 bg-zinc-100 px-2.5 py-1 font-mono text-xs text-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 whitespace-nowrap shrink-0">
                      {shortcut.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeSection === 'changelog' && (
            <div className="space-y-6 max-w-2xl">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                  Changelog
                </h1>
                <p className="mt-2 text-zinc-600 dark:text-zinc-400">
                  Product updates shipped by the LogToCard team. Open a release for details and a shareable page.
                </p>
              </div>
              <div className="space-y-3 border-t border-zinc-200 pt-6 dark:border-[#27272A]">
                {changelogs.map((rel) => (
                  <button
                    key={rel.version}
                    type="button"
                    onClick={() => onOpenChangelogRelease(rel.version)}
                    className="w-full rounded-xl border border-zinc-200 bg-white p-4 text-left transition hover:border-zinc-400 dark:border-[#27272A] dark:bg-[#121215] dark:hover:border-zinc-600"
                  >
                    <span className="text-xs font-mono text-zinc-500">
                      {rel.version} · {rel.dateLabel}
                    </span>
                    <span className="mt-1 block text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                      {rel.title}
                    </span>
                    <span className="mt-1.5 block text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                      {rel.summary || rel.bullets?.[0] || rel.cardQuote}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeSection === 'brand-kit' && (
            <div className="space-y-6 max-w-2xl">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                  Brand Kit
                </h1>
                <p className="mt-2 text-zinc-600 dark:text-zinc-400">
                  Official LogToCard and Kontyra monochrome tokens and typography standards.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-xs">
                <div className="rounded-xl border border-zinc-200 bg-[#09090B] p-4 text-white dark:border-[#27272A]">
                  <div>Obsidian Black</div>
                  <div className="mt-1 text-zinc-400">#09090B</div>
                </div>
                <div className="rounded-xl border border-zinc-200 bg-white p-4 text-zinc-950 dark:border-[#27272A]">
                  <div>Pure White</div>
                  <div className="mt-1 text-zinc-500">#FFFFFF</div>
                </div>
                <div className="rounded-xl border border-zinc-200 bg-[#121215] p-4 text-white dark:border-[#27272A]">
                  <div>Charcoal Surface</div>
                  <div className="mt-1 text-zinc-400">#121215</div>
                </div>
                <div className="rounded-xl border border-zinc-200 bg-[#F5F1E8] p-4 text-[#181613]">
                  <div>Editorial Paper</div>
                  <div className="mt-1 text-[#6A6358]">#F5F1E8</div>
                </div>
              </div>
            </div>
          )}

          {activeSection === 'terms' && (
            <div className="space-y-5 max-w-2xl">
              <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                Terms of Service
              </h1>
              <p className="text-xs text-zinc-500">Effective Date: December 2026 · Kontyra</p>
              <p>
                By accessing or using LogToCard, operated by Kontyra, you agree to be bound by these Terms of Service. You retain 100% ownership and intellectual property rights to every quote, note, and PNG image card you generate.
              </p>
              <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                1. Acceptable Use
              </h2>
              <p>
                You may use LogToCard for personal, editorial, or commercial publishing. You agree not to automate abusive scraping, redistribute unlawful content, or misrepresent Kontyra branding as an official endorsement.
              </p>
              <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                2. Subscriptions &amp; Billing
              </h2>
              <p>
                Free Starter access requires no payment method. LogToCard Pro ($8/month) bills monthly and can be canceled at any time with access continuing through the current billing cycle.
              </p>
            </div>
          )}

          {activeSection === 'privacy' && (
            <div className="space-y-5 max-w-2xl">
              <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                Privacy Policy
              </h1>
              <p className="text-xs text-zinc-500">Last Updated: December 2026</p>
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-[#27272A] dark:bg-[#09090B]">
                <p className="font-medium text-zinc-950 dark:text-[#FAFAFA]">
                  Local Client-Side Canvas Rendering
                </p>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                  LogToCard renders every preview and local PNG download directly in your browser using HTML5 Canvas. Unauthenticated drafts are never uploaded.
                </p>
              </div>
              <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                1. Saved Cards &amp; Cloudflare R2 Snapshots
              </h2>
              <p>
                When you sign in (with Google, Kontyra SSO, or your account credentials) and explicitly save a card to your Dashboard, your card metadata and any exported PNG snapshot are stored under your private user account in Firestore / workspace storage and Cloudflare R2 object storage.
              </p>
              <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                2. Data Deletion
              </h2>
              <p>
                Deleting a card from your Dashboard removes both the card record and its associated PNG object key.
              </p>
            </div>
          )}

          {activeSection === 'cookies' && (
            <div className="space-y-5 max-w-2xl">
              <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                Cookie Policy
              </h1>
              <p className="text-xs text-zinc-500">Minimal Session &amp; Preference Storage Disclosure</p>
              <p>
                LogToCard uses strictly minimal cookies and browser storage only for essential interface preferences and Kontyra SSO session integrity:
              </p>
              <ul className="list-disc pl-5 space-y-2 text-zinc-600 dark:text-zinc-400">
                <li>
                  <code className="font-mono text-xs text-zinc-950 dark:text-white">logtocard_theme</code> — Remembers Dark or Light theme mode.
                </li>
                <li>
                  <code className="font-mono text-xs text-zinc-950 dark:text-white">logtocard_cookie_notice</code> — Remembers dismissal of the cookie banner.
                </li>
                <li>
                  <code className="font-mono text-xs text-zinc-950 dark:text-white">oauth_session</code> — HttpOnly cookie used solely when signed in via Kontyra SSO.
                </li>
              </ul>
            </div>
          )}

          {activeSection === 'about' && (
            <div className="space-y-5 max-w-2xl">
              <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                About Kontyra
              </h1>
              <p>
                Kontyra is a Nigerian technology company building software products, digital platforms, developer tools, and technology infrastructure. Established on <strong>15 August 2025</strong> as Cool Shot Systems, the company adopted the Kontyra identity on <strong>1 January 2026</strong>.
              </p>
              <p>
                Founded by Heritage Oladoye, Kontyra builds focused, reliable utilities like LogToCard alongside its broader ecosystem spanning developer infrastructure, digital identity, events, and productivity.
              </p>
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-xs space-y-1.5 dark:border-[#27272A] dark:bg-[#09090B]">
                <div><span className="text-zinc-500">Website:</span> <a href="https://www.kontyra.name.ng" target="_blank" rel="noreferrer" className="underline">https://www.kontyra.name.ng</a></div>
                <div><span className="text-zinc-500">Support:</span> <a href="mailto:hello@kontyra.name.ng" className="underline">hello@kontyra.name.ng</a></div>
                <div><span className="text-zinc-500">Press:</span> <a href="mailto:press@kontyra.name.ng" className="underline">press@kontyra.name.ng</a></div>
              </div>
              <p className="font-mono text-xs text-zinc-500">
                LogToCard — Log it. Ship it. Card it. | A Kontyra Product.
              </p>
            </div>
          )}

          {activeSection === 'support' && (
            <div className="space-y-5 max-w-xl">
              <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                Contact Support
              </h1>
              <p className="text-zinc-600 dark:text-zinc-400">
                For private bugs, account questions, or other issues, send us a support message. For feature ideas, visit the Collective Feedback board.
              </p>
              <button
                type="button"
                onClick={onOpenFeedback}
                className="text-sm font-medium text-zinc-900 underline underline-offset-4 hover:text-zinc-600 dark:text-zinc-200 dark:hover:text-white"
              >
                Browse the Collective Feedback board
              </button>
              {supportSent ? (
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-5 dark:border-[#27272A] dark:bg-[#09090B]">
                  <div className="flex items-center gap-2 font-medium text-zinc-950 dark:text-white">
                    <Check className="h-4 w-4" />
                    Message received
                  </div>
                  <p className="mt-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                    We will reply to {supportEmail} within one business day.
                  </p>
                </div>
              ) : (
                <form onSubmit={(e) => void handleSupportSubmit(e)} noValidate className="space-y-4">
                  <div>
                    <label
                      htmlFor="doc-support-email"
                      className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Your email
                    </label>
                    <input
                      id="doc-support-email"
                      type="email"
                      value={supportEmail}
                      onChange={(e) => setSupportEmail(e.target.value)}
                      placeholder="you@domain.com"
                      className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="doc-support-msg"
                      className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Message
                    </label>
                    <textarea
                      id="doc-support-msg"
                      rows={4}
                      value={supportMsg}
                      onChange={(e) => setSupportMsg(e.target.value)}
                      placeholder="How can we help?"
                      className="w-full resize-none rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm text-zinc-950 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                    />
                  </div>
                  {supportError && (
                    <p className="text-xs font-medium text-zinc-950 dark:text-white">
                      {supportError}
                    </p>
                  )}
                  <button
                    type="submit"
                    className="w-full sm:w-auto min-h-[44px] rounded-lg bg-[#09090B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
                  >
                    Send Message
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
