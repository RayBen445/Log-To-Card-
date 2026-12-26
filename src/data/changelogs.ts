import type { CardFontId, CardThemeId } from '../types/card';

export interface ChangelogRelease {
  version: string;
  dateLabel: string;
  title: string;
  summary?: string;
  bullets?: string[];
  cardQuote: string;
  cardTheme: CardThemeId;
  cardFont: CardFontId;
  cardBadge: string;
  releasedAtMs: number;
}

export const CHANGELOG_RELEASES: ChangelogRelease[] = [
  {
    version: 'v2.14',
    dateLabel: 'December 26, 2026 (Latest)',
    title: 'Headless Render API, Developers Workspace, 3-Part Launch Cards & Independent Alignment',
    summary:
      'Automate card image generation with the new Headless Render API (v1), craft bold Title + Quote + Author launch announcements with optional dividers and author handles/avatars, align titles and body copy independently, and reach out for custom workspace plans directly beneath Business pricing.',
    bullets: [
      'Launched the Headless Render API (v1) with /api/v1/themes, /api/v1/render, and cached /api/v1/renders/:cacheKey endpoints outputting PNG, SVG, or hosted image URLs—powered by hashed API keys, domain allowlists, hourly/daily rate limits, free cache hits, and Admin metering controls.',
      'Opened the dedicated Developers workspace (/developers) with API key management, one-time secret creation, inline revocation, a free sandbox request builder, live previews, and copyable cURL/JS/Node snippets.',
      'Added the 3-part card format (Title / Headline + Quote / Body + Author), a one-click Launch / Changelog preset, an optional accent divider between Title and Content, and dedicated Author handle and optional circular avatar slots across preview, PNG export, and the Render API.',
      'Introduced independent Left / Center / Right alignment controls for Title / Headline and body Content inside Card Studio.',
      'Added a Custom / Enterprise inquiry band and modal beneath the Business plan routed directly into the Founder Inbox.',
      'Resolved horizontal and grid overflow issues across Close Friends, Teams, Team Profiles, Brand Kit, Marketplace, Docs, Studio, and Owner Inbox.',
    ],
    cardQuote:
      'LogToCard v2.14 ships the Headless Render API (v1), /developers workspace, 3-part Launch cards with dividers & author handles, independent alignment, and custom enterprise inquiries.',
    cardTheme: 'midnight-dark',
    cardFont: 'bricolage',
    cardBadge: 'RELEASE v2.14',
    releasedAtMs: Date.UTC(2026, 11, 26),
  },
  {
    version: 'v2.13',
    dateLabel: 'December 20, 2026',
    title: 'Public Scratch Cards, Website Iframe Embedding, Kontyra Holiday Launch & Studio Upgrades',
    summary:
      'Discover interactive public scratch cards across Explore and Creator Profiles, embed live cards and scratch reveals onto any website via iframe, celebrate with Kontyra Holiday Edition presets, and design faster with collapsible studio panels and Naira billing.',
    bullets: [
      'Brought signed-in public scratch cards into the Explore gallery (with a dedicated Scratch Cards tab) and Creator Profiles, complete with live foil scratching.',
      'Launched clean, card-only iframe embedding (/embed/card/:id and /embed/scratch/:id) with live scratch reveals, theme switching, and a copyable Embed Code modal across Explore, Shared Links, Dashboard, and Scratch Studio.',
      'Released the Kontyra Holiday Edition across Festive templates, hero showcases, and Scratch Studio quick-launch presets for Christmas Eve, Christmas Day, New Year\'s Eve, and New Year 2027.',
      'Added Close Friends and Early Access sharing directly inside Card Studio Visibility, plus collapsible open-and-close accordions across both studios and a mobile Edit/Preview switcher in Scratch Studio.',
      'Aligned Naira (₦) pricing tiers, Paystack checkout verification, and plan-aware Credits messaging for Starter, Pro, and Business workspaces.',
    ],
    cardQuote:
      'LogToCard v2.13 ships public scratch cards in Explore, interactive website iframe embedding, the Kontyra Holiday Edition, and collapsible studio controls.',
    cardTheme: 'festive-champagne',
    cardFont: 'bricolage',
    cardBadge: 'RELEASE v2.13',
    releasedAtMs: Date.UTC(2026, 11, 20),
  },
  {
    version: 'v2.12',
    dateLabel: 'December 18, 2026',
    title: 'Full UI Upgrade: Liquid Transparent Glass, Editorial Architecture & Studio Precision',
    summary:
      'A ground-up interface overhaul introducing liquid transparent glass surfaces, Bricolage Grotesque display typography, refined navigation, skeleton loading states, and tighter responsive card grids across every screen.',
    bullets: [
      'Introduced Liquid Transparent UI surfaces with refractive optical blur, specular rim highlights, and crisp dual-theme legibility across sidebars, toolbars, modals, and card frames.',
      'Paired expressive Bricolage Grotesque display headings with Plus Jakarta Sans prose and tabular JetBrains Mono numerals.',
      'Redesigned the landing experience with focused single-action CTAs, studio hairline grids, editorial numbering, and a refined Specimen Marquee stage.',
      'Upgraded the Sidebar navigation, Card Studio, Scratch Card Studio, Dashboard metrics strip, Explore gallery, Marketplace, and Creator Profiles for consistent elevation and zero-overflow card controls.',
      'Added smooth skeleton loading states on Explore, Marketplace, and Profile views, plus direct Bookmarks discovery from both Explore and Dashboard.',
    ],
    cardQuote:
      'LogToCard v2.12 brings a full UI upgrade: liquid transparent glass surfaces, sharper editorial typography, and precision-aligned Studio controls.',
    cardTheme: 'midnight-dark',
    cardFont: 'bricolage',
    cardBadge: 'RELEASE v2.12',
    releasedAtMs: Date.UTC(2026, 11, 18),
  },
  {
    version: 'v2.11',
    dateLabel: 'December 17, 2026',
    title: 'Image & Shape Layers, Multi-Format Exports, Close Friends & Creator Profiles',
    summary:
      'Design scratch cards with custom titles, reveal copy, artwork, panel layouts, and foil finishes; add multi-layer image editing, vector shapes, selected-text styling, and PNG/JPG/WebP exports—plus Close Friends circles, public card comments, and upgraded creator profiles.',
    bullets: [
      'Added the Image Layers inspector with crop, transforms, filters, and scrim overlays, alongside Shape Elements and free-form Text Layers with selected-text styling, gradients, and outlines.',
      'Expanded Studio exports to support PNG, JPG, and WebP formats with adjustable quality and 1×–4× resolution scaling.',
      'Introduced Close Friends and Early Access card visibility circles for trusted community members, plus threaded comments on public cards.',
      'Upgraded creator profiles with custom avatars, verified social links, up to three pinned featured cards, and Pro creator badges.',
      'Added categorized Shared Background Library browsing and expanded Owner Admin controls for Pro trials, announcements, and promo codes.',
    ],
    cardQuote:
      'LogToCard v2.11 launches Image & Shape Layers, selected-text styling, PNG/JPG/WebP exports, Close Friends circles, public comments, and richer creator profiles.',
    cardTheme: 'pro-obsidian-brass',
    cardFont: 'fraunces',
    cardBadge: 'RELEASE v2.11',
    releasedAtMs: Date.UTC(2026, 11, 17),
  },
  {
    version: 'v2.10',
    dateLabel: 'December 16, 2026',
    title: 'A Clearer Credits, Brand & Sharing Experience',
    summary:
      'A dedicated Credits page makes balances and activity easier to follow, creator-published codes are easier to discover, Brand Kit has its own focused editor, and sharing card images is clearer.',
    bullets: [
      'Check your remaining credits and activity from the new Credits page and the balance shown in navigation.',
      'Find creator-published codes and redemption updates in the Credits area, with card creation unavailable when your balance cannot cover it.',
      'Manage your visual identity in a dedicated Brand Kit page, separated from account settings.',
      'Find the image-link action more easily when sharing eligible public cards.',
      'Pages across the app now use more focused layouts with clearer spacing and hierarchy.',
    ],
    cardQuote:
      'LogToCard v2.10 makes credits, Brand Kit editing, and sharing card images easier to find and use.',
    cardTheme: 'pro-emerald-atelier',
    cardFont: 'bricolage',
    cardBadge: 'RELEASE v2.10',
    releasedAtMs: Date.UTC(2026, 11, 16),
  },
  {
    version: 'v2.9',
    dateLabel: 'December 2026',
    title: 'Credit Economy, 30-Day Card Retention, Safe SVG Uploads & Workspace Hardening',
    bullets: [
      'Launched the auditable Credit Economy: new accounts receive 30 starter credits (2 credits per new or duplicated card, free edits and PNG exports), plus peer-to-peer credit transfers, voluntary credit removal, and promo code redemption.',
      'Added automated Card Retention & Expiration: Free cards include 30-day cloud retention with 7-day, 3-day, and 24-hour expiration alerts, one-click +30-day credit renewals, automatic expired cleanup, and extended Pro retention.',
      'Added sanitized SVG vector uploads for card backdrops, logos, and Brand Kit badges alongside PNG/JPEG/WebP, plus Studio keyboard shortcuts (⌘/Ctrl+Enter to Reframe and ⌘/Ctrl+E to Export PNG).',
      'Strengthened workspace security and tier fidelity: strict Pro feature enforcement on card saves and duplicates, Viewer read-only enforcement in Team Workspaces, permanent LogToCard · Kontyra footer attribution, and structured JSON API error handling.',
    ],
    cardQuote:
      'LogToCard v2.9 launches the Credit Economy, 30-day Card Retention & renewals, sanitized SVG vector uploads, Studio shortcuts, and stricter workspace security.',
    cardTheme: 'pro-emerald-atelier',
    cardFont: 'bricolage',
    cardBadge: 'RELEASE v2.9',
    releasedAtMs: 1765862400000,
  },
  {
    version: 'v2.8',
    dateLabel: 'December 2026',
    title: 'Mobile Specimen Polish & Auto-Published Changelog Cards',
    bullets: [
      'Automatically converts every LogToCard Changelog release into a public Announcement Card published to Explore and @logtocard.',
      'Refined the mobile Specimen Preview header and switcher tabs for crisp responsive framing across small viewports.',
    ],
    cardQuote:
      'LogToCard v2.8 ships responsive mobile Specimen Previews and automatic Changelog-to-Explore Announcement Cards.',
    cardTheme: 'pro-obsidian-brass',
    cardFont: 'fraunces',
    cardBadge: 'RELEASE v2.8',
    releasedAtMs: 1765776000000,
  },
  {
    version: 'v2.7',
    dateLabel: 'December 2026',
    title:
      'Authenticated Studio Architecture, Creation Modes, Image Layers, Teams, Marketplace & Community',
    bullets: [
      'Separated the public discovery landing page (no mobile bottom bar when signed out) from the authenticated Studio, Dashboard, and Account workspace.',
      'Added Greeting Card, Announcement, and Quote of the Day creation modes alongside Standard Quote cards.',
      'Added 4:5 Portrait, 9:16 Vertical Story, custom pixel dimensions (600–2400 px), R2 photo backdrop uploads with scrim slider, brand logo badges, and multi-card Bulk ZIP export.',
      'Launched Dashboard Folders, one-click Card Duplication, and 15-step Version History snapshots with restore.',
      'Introduced Team Workspaces with shared folders and Brand Kits, public /@username creator profiles, Card Likes & Bookmarks, Explore Remixing, Template Marketplace, and the Collective Feedback board.',
    ],
    cardQuote:
      'LogToCard v2.7 brings Greeting, Announcement & Quote of the Day modes, R2 image backdrops, Bulk ZIP exports, Folders, Version History, and Team Workspaces.',
    cardTheme: 'midnight-dark',
    cardFont: 'sans',
    cardBadge: 'RELEASE v2.7',
    releasedAtMs: 1765689600000,
  },
  {
    version: 'v2.6',
    dateLabel: 'December 2026',
    title:
      'Festive Season & Pro Studio Collections, Custom Fonts, Layering, Brand Kits & 3× Exports',
    summary:
      'Added 4 Festive Season surfaces, 4 Pro Studio themes, 4 new typographic families plus custom .woff2/.ttf/.otf font uploads, positioning & layering inspector, Brand Kits, up to 3× print-grade PNG exports, expanded storage tiers (25 / 500 cards), per-card analytics, and the permanent LogToCard · Kontyra attribution mark.',
    cardQuote:
      'LogToCard v2.6 introduces Festive Season & Pro Studio collections, custom font uploads, layering controls, Brand Kits, and 3× lossless PNG exports.',
    cardTheme: 'pro-nordic-frost',
    cardFont: 'cormorant',
    cardBadge: 'RELEASE v2.6',
    releasedAtMs: 1765603200000,
  },
  {
    version: 'v2.5',
    dateLabel: 'December 2026',
    title: 'Dedicated Pages, Kontyra SSO, Archiving & Cloudflare R2 Storage',
    summary:
      'Added full-page Sign In, Sign Up, Dashboard, and Account views, integrated Kontyra OIDC single sign-on, enabled card archiving, and added Cloudflare R2 PNG snapshot storage.',
    cardQuote:
      'LogToCard v2.5 launches dedicated Dashboard & Account pages, Kontyra OIDC single sign-on, card archiving, and persistent Cloudflare R2 snapshot storage.',
    cardTheme: 'warm-paper',
    cardFont: 'serif',
    cardBadge: 'RELEASE v2.5',
    releasedAtMs: 1765516800000,
  },
  {
    version: 'v2.4',
    dateLabel: 'December 2026',
    title: 'Stark Monochrome Interface & Light Mode',
    summary:
      'Refined studio UI in pure obsidian and white, added instant light/dark workspace switching, and introduced the Wall of Cards gallery.',
    cardQuote:
      'LogToCard v2.4 refines the studio in pure obsidian & white monochrome with instant light/dark switching and the Wall of Cards gallery.',
    cardTheme: 'bold-monochrome',
    cardFont: 'mono',
    cardBadge: 'RELEASE v2.4',
    releasedAtMs: 1765430400000,
  },
];
