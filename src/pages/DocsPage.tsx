import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, Check, Download, Layers, Loader2, Send } from 'lucide-react';
import {
  BrandMark,
  getBrandMarkSvgMarkup,
  getUnifiedLogoSvgMarkup,
  LOGO_VARIANTS,
  LogoVariantInfo,
  UnifiedBrandMark,
} from '../components/BrandLogo';
import unifiedLogoImg from '../assets/images/logtocard_unified_logo_1797591827567.jpg';
import fourMarkGridImg from '../assets/images/logtocard_four_mark_grid_1797591828253.jpg';
import { CHANGELOG_RELEASES, type ChangelogRelease } from '../data/changelogs';
import {
  MySupportMessage,
  apiGetChangelogs,
  apiGetMySupportMessages,
  apiSendSupportMessage,
} from '../services/cardRepository';
import {
  BUSINESS_EXTRA_SEAT_PRICE_NGN,
  BUSINESS_MONTHLY_PRICE_NGN,
  BUSINESS_MONTHLY_PRICE_USD,
  BUSINESS_SAVED_CARD_LIMIT,
  BUSINESS_TEAM_MEMBER_LIMIT,
  DOWNGRADE_GRACE_DAYS,
  FREE_MONTHLY_PROMO_CREDITS,
  FREE_PROMO_CREDIT_CAP,
  FREE_STARTER_CREDITS,
  PRO_MONTHLY_PRICE_NGN,
  PRO_MONTHLY_PRICE_USD,
  PRO_SAVED_CARD_LIMIT,
  STARTER_SAVED_CARD_LIMIT,
} from '../types/credits';
import { DocPageId } from '../types/routes';
import { buildZipBlob, dataUrlToUint8Array } from '../utils/zipExport';

async function svgMarkupToPngDataUrl(svgMarkup: string, size = 512): Promise<string> {
  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const objectUrl = URL.createObjectURL(svgBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to render logo SVG to PNG.'));
      el.src = objectUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is unavailable.');
    ctx.drawImage(img, 0, 0, size, size);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface DocsPageProps {
  activeSection: DocPageId;
  onSelectSection: (section: DocPageId) => void;
  onOpenChangelogRelease: (version: string) => void;
  onOpenCreatorProfile?: (username: string) => void;
  onOpenFeedback: () => void;
  onNavigateHome: () => void;
  defaultEmail?: string;
  serverToken?: string | null;
  onSupportDelivered?: () => void;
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
  onOpenCreatorProfile,
  onOpenFeedback,
  onNavigateHome,
  defaultEmail,
  serverToken,
  onSupportDelivered,
}) => {
  const [supportEmail, setSupportEmail] = useState(defaultEmail || '');
  const [supportMsg, setSupportMsg] = useState('');
  const [supportError, setSupportError] = useState<string | null>(null);
  const [supportSending, setSupportSending] = useState(false);
  const [supportSent, setSupportSent] = useState(false);
  const [myTickets, setMyTickets] = useState<MySupportMessage[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [changelogs, setChangelogs] = useState<ChangelogRelease[]>(CHANGELOG_RELEASES);
  const [logoInk, setLogoInk] = useState<'#09090B' | '#FFFFFF'>('#09090B');
  const [downloadingAllLogos, setDownloadingAllLogos] = useState(false);
  const [logoStatus, setLogoStatus] = useState<string | null>(null);

  useEffect(() => {
    if (activeSection !== 'support' || !serverToken) {
      setMyTickets([]);
      return;
    }
    let active = true;
    setLoadingTickets(true);
    void apiGetMySupportMessages(serverToken)
      .then((list) => {
        if (active) setMyTickets(list);
      })
      .catch(() => {
        if (active) setMyTickets([]);
      })
      .finally(() => {
        if (active) setLoadingTickets(false);
      });
    return () => {
      active = false;
    };
  }, [activeSection, serverToken, supportSent]);

  const handleDownloadLogoSvg = (variant: LogoVariantInfo) => {
    const svg = getBrandMarkSvgMarkup(variant.id, logoInk, 512);
    triggerBlobDownload(
      new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
      `logtocard-logo-${variant.id}.svg`
    );
    setLogoStatus(`Downloaded ${variant.name.replace(/\\|\//g, '').trim()} SVG.`);
  };

  const handleDownloadLogoPng = async (variant: LogoVariantInfo) => {
    try {
      const svg = getBrandMarkSvgMarkup(variant.id, logoInk, 512);
      const pngDataUrl = await svgMarkupToPngDataUrl(svg, 512);
      const pngBytes = dataUrlToUint8Array(pngDataUrl);
      triggerBlobDownload(
        new Blob([pngBytes.slice().buffer], { type: 'image/png' }),
        `logtocard-logo-${variant.id}-512px.png`
      );
      setLogoStatus(`Downloaded ${variant.name.replace(/\\|\//g, '').trim()} 512px PNG.`);
    } catch (err) {
      setLogoStatus(err instanceof Error ? err.message : 'Could not export PNG.');
    }
  };

  const handleDownloadUnifiedSvg = () => {
    const svg = getUnifiedLogoSvgMarkup(logoInk, 512);
    triggerBlobDownload(
      new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
      'logtocard-unified-logo.svg'
    );
    setLogoStatus('Downloaded Unified LogToCard SVG.');
  };

  const handleDownloadUnifiedPng = async () => {
    try {
      const svg = getUnifiedLogoSvgMarkup(logoInk, 512);
      const pngDataUrl = await svgMarkupToPngDataUrl(svg, 512);
      const pngBytes = dataUrlToUint8Array(pngDataUrl);
      triggerBlobDownload(
        new Blob([pngBytes.slice().buffer], { type: 'image/png' }),
        'logtocard-unified-logo-512px.png'
      );
      setLogoStatus('Downloaded Unified LogToCard 512px PNG.');
    } catch (err) {
      setLogoStatus(err instanceof Error ? err.message : 'Could not export unified PNG.');
    }
  };

  const handleDownloadStudioAsset = async (
    assetUrl: string,
    filename: string,
    label: string
  ) => {
    try {
      const resp = await fetch(assetUrl);
      if (!resp.ok) throw new Error('Unable to fetch logo asset.');
      const blob = await resp.blob();
      triggerBlobDownload(blob, filename);
      setLogoStatus(`Downloaded ${label}.`);
    } catch (err) {
      setLogoStatus(err instanceof Error ? err.message : 'Could not download asset.');
    }
  };

  const handleDownloadAllLogosZip = async () => {
    setDownloadingAllLogos(true);
    setLogoStatus(null);
    try {
      const encoder = new TextEncoder();
      const entries: { filename: string; data: Uint8Array }[] = [];
      const unifiedSvg = getUnifiedLogoSvgMarkup(logoInk, 512);
      entries.push({
        filename: '00-unified-logo.svg',
        data: encoder.encode(unifiedSvg),
      });
      const unifiedPngUrl = await svgMarkupToPngDataUrl(unifiedSvg, 512);
      entries.push({
        filename: '00-unified-logo-512px.png',
        data: dataUrlToUint8Array(unifiedPngUrl),
      });
      for (let i = 0; i < LOGO_VARIANTS.length; i += 1) {
        const variant = LOGO_VARIANTS[i];
        const prefix = `${String(i + 1).padStart(2, '0')}-${variant.id}`;
        const svg = getBrandMarkSvgMarkup(variant.id, logoInk, 512);
        entries.push({
          filename: `${prefix}.svg`,
          data: encoder.encode(svg),
        });
        const pngDataUrl = await svgMarkupToPngDataUrl(svg, 512);
        entries.push({
          filename: `${prefix}-512px.png`,
          data: dataUrlToUint8Array(pngDataUrl),
        });
      }
      const zipBlob = buildZipBlob(entries);
      triggerBlobDownload(zipBlob, 'logtocard-brand-kit.zip');
      setLogoStatus('Downloaded unified logo + all 4 marks in logtocard-brand-kit.zip.');
    } catch (err) {
      setLogoStatus(err instanceof Error ? err.message : 'Could not package logo ZIP.');
    } finally {
      setDownloadingAllLogos(false);
    }
  };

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

  useEffect(() => {
    if (defaultEmail && !supportEmail) {
      setSupportEmail(defaultEmail);
    }
  }, [defaultEmail, supportEmail]);

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (supportSending) return;
    const trimmedEmail = supportEmail.trim();
    const trimmedMsg = supportMsg.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setSupportError('Enter a valid email address.');
      return;
    }
    if (trimmedMsg.length < 8) {
      setSupportError('Please include a short message (8+ characters).');
      return;
    }
    setSupportError(null);
    setSupportSending(true);
    try {
      await apiSendSupportMessage({
        email: trimmedEmail,
        message: trimmedMsg,
      });
      setSupportEmail(trimmedEmail);
      setSupportSent(true);
      onSupportDelivered?.();
    } catch (err) {
      setSupportError(
        err instanceof Error ? err.message : 'Unable to send support message.'
      );
    } finally {
      setSupportSending(false);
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
        <div className="min-w-0 flex-1 rounded-2xl border liquid-glass p-4 sm:p-8 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
          {activeSection === 'docs' && (
            <div className="space-y-8 max-w-2xl">
              <div>
                <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                  Documentation
                </h1>
                <p className="mt-2 text-zinc-600 dark:text-zinc-400">
                  Everything you need to design Studio and Scratch Cards, attach redeem codes, embed interactive cards on websites, collaborate with teams, and export up to 4× PNG/JPG/WebP assets.
                </p>
              </div>

              <div>
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                  1. Quickstart Guide
                </h2>
                <ol className="mt-2.5 list-decimal pl-5 space-y-2 text-zinc-600 dark:text-zinc-400">
                  <li>Enter or paste any quote, engineering note, announcement, or holiday greeting into the Studio canvas.</li>
                  <li>Optionally attach an author handle or source link in the attribution field and organize Image, Shape, and Text layers inside collapsible Studio sections.</li>
                  <li>Pick from 16+ Core, Festive Season, or Pro Studio themes, choose a font pairing (or upload custom fonts on Pro), and set visibility (Private, Close Friends, Early Access, or Public).</li>
                  <li>Click <strong className="text-zinc-950 dark:text-white">Export</strong> (1× Free, up to 4× Pro &amp; Business in PNG, JPG, or WebP) to download locally, or click <strong className="text-zinc-950 dark:text-white">Save</strong> to store it to your Dashboard and Cloudflare R2.</li>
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
                  <li>Export Formats: PNG, JPG, and WebP (1× Free, up to 4× Pro &amp; Business) + Multi-Card Bulk ZIP</li>
                  <li>Uploaded Assets: PNG, JPEG, WebP &amp; sanitized SVG vector logos/backdrops</li>
                  <li>Square 1:1 Dimensions: 1200 × 1200 px (up to 4800 × 4800 px at 4×)</li>
                  <li>Wide 16:9 Dimensions: 1600 × 900 px (up to 6400 × 3600 px at 4×)</li>
                  <li>Portrait 4:5 Dimensions: 1200 × 1500 px (up to 4800 × 6000 px at 4×)</li>
                  <li>Story 9:16 Dimensions: 1080 × 1920 px (up to 4320 × 7680 px at 4×)</li>
                  <li>Custom Dimensions: Configurable 600–2400 px width &amp; height</li>
                  <li>Attribution: Permanent LogToCard · Kontyra mark on every card</li>
                  <li>Storage Allowance: {STARTER_SAVED_CARD_LIMIT} saved cards (Free) · {PRO_SAVED_CARD_LIMIT} saved cards (Pro, ₦{PRO_MONTHLY_PRICE_NGN.toLocaleString()}/mo · ${PRO_MONTHLY_PRICE_USD}/mo) · {BUSINESS_SAVED_CARD_LIMIT.toLocaleString()} saved cards &amp; {BUSINESS_TEAM_MEMBER_LIMIT} base team seats (+₦{BUSINESS_EXTRA_SEAT_PRICE_NGN.toLocaleString()}/extra seat on Business, ₦{BUSINESS_MONTHLY_PRICE_NGN.toLocaleString()}/mo · ${BUSINESS_MONTHLY_PRICE_USD}/mo); Official Teams use admin-managed seat caps</li>
                  <li>Cloud Save: Cloudflare R2 PNG snapshots, backdrop/logo assets &amp; metadata</li>
                </ul>
              </div>

              <div>
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                  4. Credit Economy, Plans &amp; {DOWNGRADE_GRACE_DAYS}-Day Downgrade Policy
                </h2>
                <p className="mt-2 text-zinc-600 dark:text-zinc-400">
                  Every new Free account receives <strong className="text-zinc-950 dark:text-white">{FREE_STARTER_CREDITS} starter credits</strong> plus <strong className="text-zinc-950 dark:text-white">{FREE_MONTHLY_PROMO_CREDITS} promotional credits each month</strong> (capped at {FREE_PROMO_CREDIT_CAP} unused promotional credits). Promotional, redeemed, and purchased credit buckets are tracked separately, and purchased credits are never deleted when changing plans. Active <strong className="text-zinc-950 dark:text-white">Pro (₦{PRO_MONTHLY_PRICE_NGN.toLocaleString()}/mo · ${PRO_MONTHLY_PRICE_USD}/mo)</strong> and <strong className="text-zinc-950 dark:text-white">Business (₦{BUSINESS_MONTHLY_PRICE_NGN.toLocaleString()}/mo · ${BUSINESS_MONTHLY_PRICE_USD}/mo)</strong> subscribers save and renew at 0 credits (subject to fair-use protections).
                </p>
                <ul className="mt-2.5 space-y-1.5 text-zinc-600 dark:text-zinc-400 font-mono text-xs">
                  <li>New Studio or Scratch Card / Duplicate / Renew 30d (Free): 2 credits · Pro &amp; Business: 0 credits</li>
                  <li>Edit existing card, preview, export (within tier limits), share link/QR, or scratch reveal: 0 credits across all tiers</li>
                  <li>Free Card Retention: 30 days with 7d, 3d &amp; 24h alerts before auto-deletion</li>
                  <li>Pro &amp; Business Retention: Cards remain retained while your subscription is active</li>
                  <li>{DOWNGRADE_GRACE_DAYS}-Day Downgrade Policy: Downgrading (e.g. Business → Pro {PRO_SAVED_CARD_LIMIT}, Business → Free {STARTER_SAVED_CARD_LIMIT}, Pro → Free {STARTER_SAVED_CARD_LIMIT}) starts a {DOWNGRADE_GRACE_DAYS}-day grace countdown so you can pick cards to keep or download extras before excess personal slots are automatically deleted (shared team cards remain protected).</li>
                </ul>
              </div>

              <div>
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                  5. Interactive Scratch Cards &amp; Redeem Code Drops
                </h2>
                <p className="mt-2 text-zinc-600 dark:text-zinc-400">
                  Design reveal cards in Scratch Card Studio (<code className="font-mono text-xs text-zinc-950 dark:text-white">/scratch</code>) with brushed foil layers, custom reveal copy, and public or link-only visibility. Official credit <strong className="text-zinc-950 dark:text-white">Redeem Code</strong> drops are attached exclusively from the Admin Redeem Codes console in one click. Once a viewer scratches an admin-backed drop open, an interactive bar appears underneath with 1-click Copy and direct credit redemption (<code className="font-mono text-xs text-zinc-950 dark:text-white">/credits?code=…</code>).
                </p>
              </div>

              <div>
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                  6. Website Iframe Embeds
                </h2>
                <p className="mt-2 text-zinc-600 dark:text-zinc-400">
                  Any public Studio Card or Scratch Card can be embedded cleanly on blogs, changelogs, or portfolios without navigation chrome using <code className="font-mono text-xs text-zinc-950 dark:text-white">/embed/card/:id</code> or <code className="font-mono text-xs text-zinc-950 dark:text-white">/embed/scratch/:id</code>. Open the Embed Code modal from Explore, Shared Links, Dashboard, or Scratch Studio to copy a responsive iframe snippet with optional <code className="font-mono text-xs text-zinc-950 dark:text-white">?theme=light|dark|auto</code> styling.
                </p>
              </div>

              <div>
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                  7. Official Teams, Verification &amp; Close Friends
                </h2>
                <p className="mt-2 text-zinc-600 dark:text-zinc-400">
                  Teams on Business and Official Kontyra teams—such as <code className="font-mono text-xs text-zinc-950 dark:text-white">@logtocard</code>—have verified handles, public or private <code className="font-mono text-xs text-zinc-950 dark:text-white">/team/:slug</code> pages, shared Brand Kits, and Creator Team Affiliation so members can display an official team seal on their cards. For trusted audiences, switch Studio Card visibility to <strong className="text-zinc-950 dark:text-white">Close Friends</strong> or <strong className="text-zinc-950 dark:text-white">Early Access</strong>.
                </p>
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
            <div className="space-y-8 max-w-2xl">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                  Brand Kit &amp; Unified LogToCard Logo
                </h1>
                <p className="mt-2 text-zinc-600 dark:text-zinc-400">
                  Official unified LogToCard emblem uniting all 4 rotating marks (Frame, Monolith, Deck, and Fan) alongside downloadable monochrome SVGs, 512px PNGs, and a full ZIP package.
                </p>
              </div>

              <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white/85 p-5 dark:border-[#27272A] dark:bg-[#09090B]/75">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                      Unified Master Logo
                    </h2>
                    <p className="text-xs text-zinc-500">
                      Combines the rounded outer frame, fanned cards, and horizontal quote bars into one signature mark.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadUnifiedSvg}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Unified SVG
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadUnifiedPng()}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#09090B] px-3 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Unified PNG (512px)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div
                    className={`flex flex-col items-center justify-center rounded-xl border p-5 ${
                      logoInk === '#FFFFFF'
                        ? 'border-zinc-800 bg-[#09090B]'
                        : 'border-zinc-200 bg-[#FAFAFA]'
                    }`}
                  >
                    <UnifiedBrandMark
                      size={76}
                      className={logoInk === '#FFFFFF' ? '!text-white' : '!text-[#09090B]'}
                    />
                    <span className="mt-3 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                      Vector Master · /logo-unified.svg
                    </span>
                  </div>

                  <div className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-[#FAFAFA] p-3 dark:border-[#27272A] dark:bg-[#121215]">
                    <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-[#27272A]">
                      <img
                        src={unifiedLogoImg}
                        alt="LogToCard unified monochrome emblem"
                        referrerPolicy="no-referrer"
                        className="aspect-square w-full object-contain"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void handleDownloadStudioAsset(
                          unifiedLogoImg,
                          'logtocard-unified-emblem.jpg',
                          'Unified Studio Emblem'
                        )
                      }
                      className="mt-2.5 inline-flex min-h-[30px] w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Emblem Artwork
                    </button>
                  </div>

                  <div className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-[#FAFAFA] p-3 dark:border-[#27272A] dark:bg-[#121215]">
                    <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-[#27272A]">
                      <img
                        src={fourMarkGridImg}
                        alt="LogToCard polished 4-mark showcase grid"
                        referrerPolicy="no-referrer"
                        className="aspect-square w-full object-contain"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void handleDownloadStudioAsset(
                          fourMarkGridImg,
                          'logtocard-4-mark-sheet.jpg',
                          '4-Mark Showcase Sheet'
                        )
                      }
                      className="mt-2.5 inline-flex min-h-[30px] w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      4-Mark Sheet
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                      4 Rotating Logo Marks
                    </h2>
                    <p className="text-xs text-zinc-500">
                      Fan, Deck, Monolith, and Frame — transparent background, 512×512 SVG &amp; PNG.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]">
                      <button
                        type="button"
                        onClick={() => setLogoInk('#09090B')}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                          logoInk === '#09090B'
                            ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                            : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        Dark Ink
                      </button>
                      <button
                        type="button"
                        onClick={() => setLogoInk('#FFFFFF')}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                          logoInk === '#FFFFFF'
                            ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#09090B]'
                            : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        White Ink
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={downloadingAllLogos}
                      onClick={() => void handleDownloadAllLogosZip()}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#09090B] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 disabled:opacity-50 cursor-pointer"
                    >
                      {downloadingAllLogos ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Layers className="h-3.5 w-3.5" />
                      )}
                      {downloadingAllLogos ? 'Packaging ZIP…' : 'Download All (ZIP)'}
                    </button>
                  </div>
                </div>

                {logoStatus && (
                  <p role="status" className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    {logoStatus}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {LOGO_VARIANTS.map((variant, idx) => (
                    <div
                      key={variant.id}
                      className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white/80 p-4 dark:border-[#27272A] dark:bg-[#09090B]/70"
                    >
                      <div className="flex items-start gap-3.5">
                        <div
                          className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border ${
                            logoInk === '#FFFFFF'
                              ? 'border-zinc-800 bg-[#09090B]'
                              : 'border-zinc-200 bg-[#FAFAFA]'
                          }`}
                        >
                          <BrandMark
                            variant={variant.id}
                            size={36}
                            className={logoInk === '#FFFFFF' ? '!text-white' : '!text-[#09090B]'}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                            0{idx + 1} · {variant.svgPath}
                          </div>
                          <h3 className="mt-0.5 text-sm font-semibold text-zinc-950 dark:text-white">
                            {variant.name}
                          </h3>
                          <p className="mt-1 text-xs leading-4 text-zinc-500 dark:text-zinc-400">
                            {variant.description}
                          </p>
                        </div>
                      </div>
                      <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-3 dark:border-white/10">
                        <button
                          type="button"
                          onClick={() => handleDownloadLogoSvg(variant)}
                          className="inline-flex min-h-[32px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                          SVG
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDownloadLogoPng(variant)}
                          className="inline-flex min-h-[32px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#121215] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                          PNG (512px)
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                  Color Tokens
                </h2>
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
            </div>
          )}

          {activeSection === 'terms' && (
            <article className="space-y-5 max-w-2xl text-sm leading-7 text-zinc-600 dark:text-zinc-400">
              <header className="space-y-2">
                <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                  Terms of Service
                </h1>
                <p className="text-xs text-zinc-500">Effective December 18, 2026 · Kontyra</p>
                <p>
                  These terms apply to LogToCard, a service operated by Kontyra. By using the service, you agree to these terms. If you use LogToCard for an organization, you confirm that you are authorized to accept them on its behalf.
                </p>
              </header>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">1. Your account and content</h2>
                <p>
                  Keep your account details accurate and protect your sign-in credentials. You retain your rights in the text, images, and other material you provide, subject to rights held by their original owners. You give Kontyra permission to host, process, display, and back up that material only as needed to operate and improve LogToCard. Content you publish publicly may be viewed, shared, or commented on according to the features and visibility settings you choose.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">2. Acceptable use</h2>
                <p>
                  Use LogToCard lawfully and respect other people’s privacy, intellectual property, and access rights. Do not use it to publish unlawful or harmful material, impersonate another person, bypass access controls, abuse or disrupt the service, or misrepresent Kontyra’s endorsement. You are responsible for having permission to use the content you upload or share.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">3. Plans, credits, and billing</h2>
                <p>
                  Available features, plan prices, credit costs, and renewal terms are shown in the product when offered. Review those details before purchasing or using paid features. Credits and plan access are subject to the limits and rules shown in your account; do not assume unused credits have cash value or are transferable unless the product explicitly permits it. Any cancellation, refund, or renewal terms presented during checkout apply to that purchase.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">4. Sharing and removal</h2>
                <p>
                  You control whether cards are private or shared through the available settings, subject to the access rules for each feature. You may remove cards through your account.                   Removing a card cannot remove copies that other people already downloaded or shared.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">5. Service changes and availability</h2>
                <p>
                  We may update, suspend, or discontinue features as the product evolves. We work to keep LogToCard available and secure, but do not promise uninterrupted or error-free service. We may restrict or suspend access when reasonably needed to protect users, the service, or comply with law.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">6. Contact</h2>
                <p>
                  Questions about these terms? Contact Kontyra through the in-app Contact Support option. These terms do not limit rights that cannot be limited under applicable law.
                </p>
              </section>
            </article>
          )}

          {activeSection === 'privacy' && (
            <article className="space-y-5 max-w-2xl text-sm leading-7 text-zinc-600 dark:text-zinc-400">
              <header className="space-y-2">
                <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                  Privacy Policy
                </h1>
                <p className="text-xs text-zinc-500">Last updated December 18, 2026 · Kontyra</p>
                <p>
                  This policy describes how Kontyra handles information when you use LogToCard. The service lets you create cards locally, save them to an account, and share selected cards with others.
                </p>
              </header>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">1. Information you provide</h2>
                <p>
                  Depending on the features you use, this can include account and sign-in details, profile information, card text and design settings, images or logos you upload, comments, and messages sent to support. Sign-in may be available through Google, Kontyra single sign-on, or account credentials.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">2. Drafts, saved cards, and sharing</h2>
                <p>
                  Card previews and local exports are rendered in your browser. A draft is not sent to our card storage unless you use a feature that uploads or saves it. When you save a card or upload an asset, its content and related files are stored to provide that feature. Cards, profiles, and comments you choose to make public may be visible to other people.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">3. How we use and store information</h2>
                <p>
                  We use information to provide and secure accounts, save and display cards, enable sharing and community features, respond to support requests, and administer plans and credits. Account and card records are handled by the service’s database and workspace systems; uploaded images and snapshots may be stored in Cloudflare R2. We use this information for these service purposes, not to claim ownership of your original content.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">4. Retention and deletion</h2>
                <p>
                  Saved-card retention depends on the plan and retention rules shown in the product. Eligible Free cards have a 30-day retention period and may be deleted after that period unless renewed; paid Pro and Business subscribers retain cards while subscribed and receive a 30-day grace period to select or download excess cards after downgrading. Deleting a card removes its record and associated stored image when the deletion succeeds. Backups or records required for security, dispute handling, or legal compliance may remain for a limited period.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">5. Cookies and local preferences</h2>
                <p>
                  We keep your theme preference in your account when you are signed in so it can follow you across devices; a browser copy helps the page load promptly. The cookie notice dismissal stays in this browser and is not consent to optional tracking. Sign-in flows may use short-lived or session cookies. See the Cookie and Browser Storage Policy for the specific values and purposes.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">6. Your choices and contact</h2>
                <p>
                  You can manage profile and card visibility using the settings available in LogToCard, delete saved cards from your account, and contact us with privacy questions through the in-app Contact Support option. Applicable privacy laws may give you additional rights, depending on where you live.
                </p>
              </section>
            </article>
          )}

          {activeSection === 'cookies' && (
            <div className="space-y-5 max-w-2xl">
              <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                Cookie and Browser Storage Policy
              </h1>
              <p className="text-xs text-zinc-500">What LogToCard stores in your browser and why</p>
              <p>
                A cookie is a small value sent by your browser with a website request. LogToCard also uses browser storage, which stays in your browser and is not sent with every request. They are different tools, so this policy lists them separately.
              </p>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">Cookies used for sign-in</h2>
                <ul className="list-disc pl-5 space-y-2 text-zinc-600 dark:text-zinc-400">
                  <li>
                    <code className="font-mono text-xs text-zinc-950 dark:text-white">oauth_state_nonce</code> is a temporary, protected cookie used during Kontyra sign-in to match the sign-in response to the request. It expires after 10 minutes and is cleared after the callback.
                  </li>
                  <li>
                    <code className="font-mono text-xs text-zinc-950 dark:text-white">oauth_session</code> keeps a Kontyra sign-in session active. It is marked Secure and HttpOnly, and expires after 7 days. Secure and HttpOnly mean it is sent over HTTPS and cannot be read by page scripts.
                  </li>
                </ul>
                <p>
                  These cookies support authentication and account security. They are not used to serve advertising. Blocking cookies may prevent Kontyra sign-in from completing.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">Browser storage and preferences</h2>
                <ul className="list-disc pl-5 space-y-2 text-zinc-600 dark:text-zinc-400">
                  <li>
                    <code className="font-mono text-xs text-zinc-950 dark:text-white">logtocard_theme</code> keeps the selected appearance available when the app opens. When you are signed in, your theme preference is also saved to your account so it can follow you to another device; this browser copy helps the page load with your last selection.
                  </li>
                  <li>
                    <code className="font-mono text-xs text-zinc-950 dark:text-white">logtocard_cookie_notice</code> remembers that you dismissed the cookie notice on this browser. Dismissing the notice is not consent to advertising or optional tracking.
                  </li>
                  <li>
                    <code className="font-mono text-xs text-zinc-950 dark:text-white">logtocard_server_token</code> stores the account sign-in token for sessions that use LogToCard credentials. Treat this browser like a signed-in device and sign out on shared devices.
                  </li>
                  <li>
                    <code className="font-mono text-xs text-zinc-950 dark:text-white">logtocard_custom_fonts</code> and <code className="font-mono text-xs text-zinc-950 dark:text-white">logtocard-text-typography-presets-v1</code> keep custom font and text-style presets in this browser.
                  </li>
                  <li>
                    <code className="font-mono text-xs text-zinc-950 dark:text-white">logtocard_guest_scratch_history</code> keeps edit tokens for guest scratch cards so you can return to them from the same browser. Do not share this browser profile with people you do not trust.
                  </li>
                </ul>
                <p>
                  The theme and notice values are browser storage, not cookies. You can clear them in your browser settings; this resets the local appearance and may show the notice again. Clearing the sign-in token signs you out of that browser.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-zinc-950 dark:text-[#FAFAFA]">Changes and questions</h2>
                <p>
                  We will update this page if the browser storage or cookies LogToCard uses change. For questions, contact Kontyra through the in-app Contact Support option.
                </p>
              </section>
            </div>
          )}

          {activeSection === 'about' && (
            <div className="space-y-5 max-w-2xl">
              <div className="space-y-1.5">
                <p className="font-mono text-xs uppercase tracking-wider text-zinc-500">
                  A Kontyra Product · Developed by Kontyra Teams
                </p>
                <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                  About Kontyra
                </h1>
              </div>
              <p>
                <strong>LogToCard</strong> is an official <strong>Kontyra Product</strong> designed, engineered, and maintained by <strong>Kontyra Teams</strong>. Kontyra is a Nigerian technology company building software products, digital platforms, developer tools, and technology infrastructure. Established on <strong>15 August 2025</strong> as Cool Shot Systems, the company adopted the Kontyra identity on <strong>1 January 2026</strong>.
              </p>
              <p>
                Founded by Heritage Oladoye, Kontyra and its engineering teams build focused, reliable utilities like LogToCard alongside a broader ecosystem spanning developer infrastructure, digital identity, events, and productivity.
              </p>
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-xs space-y-1.5 dark:border-[#27272A] dark:bg-[#09090B]">
                <div><span className="text-zinc-500">Company:</span> <span className="font-medium text-zinc-900 dark:text-zinc-100">Kontyra · Developed by Kontyra Teams</span></div>
                <div>
                  <span className="text-zinc-500">Official Account:</span>{' '}
                  <a
                    href="/@logtocard"
                    onClick={(e) => {
                      if (onOpenCreatorProfile) {
                        e.preventDefault();
                        onOpenCreatorProfile('logtocard');
                      }
                    }}
                    className="font-mono font-medium text-zinc-900 underline underline-offset-2 hover:text-zinc-600 dark:text-zinc-100 dark:hover:text-zinc-300"
                  >
                    @logtocard
                  </a>{' '}
                  <span className="text-zinc-500">(LogToCard Official)</span>
                </div>
                <div>
                  <span className="text-zinc-500">Founder Account:</span>{' '}
                  <a
                    href="/@rayben"
                    onClick={(e) => {
                      if (onOpenCreatorProfile) {
                        e.preventDefault();
                        onOpenCreatorProfile('rayben');
                      }
                    }}
                    className="font-mono font-medium text-zinc-900 underline underline-offset-2 hover:text-zinc-600 dark:text-zinc-100 dark:hover:text-zinc-300"
                  >
                    @rayben
                  </a>{' '}
                  <span className="text-zinc-500">(Heritage Oladoye · Personal)</span>
                </div>
                <div><span className="text-zinc-500">Website:</span> <a href="https://www.kontyra.name.ng" target="_blank" rel="noreferrer" className="underline">https://www.kontyra.name.ng</a></div>
                <div><span className="text-zinc-500">Support:</span> <a href="mailto:hello@kontyra.name.ng" className="underline">hello@kontyra.name.ng</a></div>
                <div><span className="text-zinc-500">Press:</span> <a href="mailto:press@kontyra.name.ng" className="underline">press@kontyra.name.ng</a></div>
              </div>
              <p className="font-mono text-xs text-zinc-500">
                LogToCard — Log it. Ship it. Card it. | A Kontyra Product · Developed by Kontyra Teams.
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
                <div
                  role="status"
                  className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 dark:border-emerald-500/30 dark:bg-emerald-950/25"
                >
                  <div className="flex items-center gap-2 font-medium text-emerald-900 dark:text-emerald-200">
                    <Check className="h-4 w-4 shrink-0" />
                    Message received
                  </div>
                  <p className="mt-1.5 text-xs text-emerald-800/90 dark:text-emerald-200/80">
                    Your message was sent to support. We will reply to {supportEmail} within one business day.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSupportSent(false);
                      setSupportMsg('');
                      setSupportError(null);
                    }}
                    className="mt-4 inline-flex min-h-[36px] items-center rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-medium text-emerald-900 hover:bg-emerald-50 dark:border-emerald-500/40 dark:bg-[#09090B] dark:text-emerald-100 dark:hover:bg-emerald-950/50 cursor-pointer"
                  >
                    Send another message
                  </button>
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
                      disabled={supportSending}
                      value={supportEmail}
                      onChange={(e) => {
                        setSupportEmail(e.target.value);
                        if (supportError) setSupportError(null);
                      }}
                      placeholder="you@domain.com"
                      className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm text-zinc-950 disabled:opacity-60 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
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
                      disabled={supportSending}
                      value={supportMsg}
                      onChange={(e) => {
                        setSupportMsg(e.target.value);
                        if (supportError) setSupportError(null);
                      }}
                      placeholder="How can we help?"
                      className="w-full resize-none rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm text-zinc-950 disabled:opacity-60 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                    />
                  </div>
                  {supportError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
                    >
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{supportError}</span>
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={supportSending}
                    className="inline-flex w-full sm:w-auto min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#09090B] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-70 dark:bg-white dark:text-[#09090B] dark:hover:bg-zinc-200 cursor-pointer"
                  >
                    {supportSending ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Sending...
                      </>
                    ) : (
                      <>
                        <Send className="h-4 w-4" />
                        Send Message
                      </>
                    )}
                  </button>
                </form>
              )}

              {serverToken && (
                <div className="border-t border-zinc-200 pt-6 dark:border-[#27272A] space-y-3">
                  <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                    Your Support Replies
                  </h2>
                  {loadingTickets ? (
                    <p className="text-xs text-zinc-500">Loading your messages…</p>
                  ) : myTickets.length === 0 ? (
                    <p className="text-xs text-zinc-500">
                      Messages you send while signed in appear here along with our replies.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {myTickets.map((ticket) => (
                        <div
                          key={ticket.id}
                          className="min-w-0 overflow-hidden rounded-xl border border-zinc-200 bg-white p-4 space-y-2 dark:border-[#27272A] dark:bg-[#121215]"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-zinc-500">
                            <span className="uppercase">{ticket.status}</span>
                            <span>{new Date(ticket.createdAtMs).toLocaleString()}</span>
                          </div>
                          <p className="text-xs text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap break-words">
                            {ticket.body}
                          </p>
                          {ticket.ownerReply && (
                            <div className="min-w-0 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-950/25 dark:text-emerald-100">
                              <div className="mb-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold">
                                <span>Support reply</span>
                                {ticket.repliedAtMs && (
                                  <span className="font-mono font-normal opacity-75">
                                    {new Date(ticket.repliedAtMs).toLocaleString()}
                                  </span>
                                )}
                              </div>
                              <p className="whitespace-pre-wrap break-words">{ticket.ownerReply}</p>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
