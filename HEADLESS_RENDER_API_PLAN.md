# LogToCard Headless Render API (v1)

> **Status**: Saved draft — awaiting approval before implementation.

Turn LogToCard into an image-export engine that external platforms—such as blogs, SaaS changelogs, Kontyra, and social schedulers—can call with a single HTTP request to turn any post into a polished, branded card image without building layout or rendering infrastructure of their own.

## User Review & Critical Decisions

> [!IMPORTANT]
> You selected **Option 3: Headless Render API**. Please confirm or adjust the recommended defaults below before implementation begins.

- **Confirmed Decision — Integration Model**: External platforms send post content to a server-side render endpoint and receive a finished image (no embedded editor or user-facing popups required).
- **Recommended Default — Rendering Engine**: Lightweight server-side SVG-to-PNG rasterizer with bundled web fonts rather than a headless browser. Keeps latency under a few hundred milliseconds and memory usage low, while matching LogToCard themes and typography.
- **Recommended Default — Metering & Credit Cost**: Charge a small configurable credit fee per **unique uncached render** (default: **0.25 credits** per render, configurable in Platform Admin; identical cached requests are free). Free/Starter accounts receive a subtle LogToCard watermark; Pro and Business accounts automatically remove the watermark and apply their Brand Kit defaults.
- **Recommended Default — Response Modes**: Support three output modes on the same endpoint: `png` (direct binary image stream), `url` (stored in media storage and returned as a shareable HTTPS link with metadata), and `svg` (lightweight vector markup). Default to `png`.
- **Recommended Default — API Key Scope & Access**: Available to all signed-in accounts using hashed, revocable API keys (`ltc_live_...`), with optional per-key domain allowlists and plan-aware rate limits. Key creation and usage live in a dedicated **Developers** view inside the workspace.

---

## 1. Overview & Core Concept

- **What It Does**: Any platform with a LogToCard API key can send a post's text, author handle, optional badge/occasion metadata, theme, font, and aspect ratio to `POST /api/v1/render` and immediately receive a crisp, social-ready image—plus discover available themes, fonts, and ratios via `GET /api/v1/themes`.
- **Target Audience / Persona**: Indie founders, engineering teams, newsletters, CMS builders, and sibling products (like Kontyra) that already manage their own content and simply want reliable "Export Post as Image" output.
- **Key Value**: Partner platforms never maintain HTML-to-canvas hacks, font loading, aspect-ratio math, or theme styling. One authenticated request gives them deterministic, brand-consistent cards while driving ongoing credit usage and watermark visibility back to LogToCard.

---

## 2. User Experience & Visual Design

- **Key User Flows**:
  1. **API Key Onboarding**: A user opens the **Developers** workspace view, sees a clear zero-state explaining the three-step flow (*Create key → Send post → Get image*), and clicks **Create API Key**. They give it a label (for example, `Kontyra Production`), optionally bind it to a Team Brand Kit or allowed domains, and copy the full `ltc_live_...` secret **shown exactly once** inside a confirmation dialog.
  2. **Copy-Paste Integration**: Immediately below the key list, an interactive **Quickstart & Live Tester** lets the user type a sample post, pick a theme, font, ratio, and output format (`png`, `url`, or `svg`), see the rendered image preview in real time, and copy ready-made `cURL`, JavaScript `fetch`, or Node.js snippets pre-filled with the matching payload.
  3. **Usage & Key Management**: Each active key row displays its safe prefix (e.g., `ltc_live_8f3a••••`), optional bound Brand Kit, total renders, credits used, last-used timestamp, active/revoked status, and a **Revoke** button with an inline confirmation step.
  4. **Zero-Friction External Call**: When the partner platform calls the render endpoint, it returns either the raw PNG bytes (`image/png`), an SVG (`image/svg+xml`), or a JSON response containing the hosted image URL, pixel dimensions, cache hit status, credits charged, and remaining balance.
  5. **Admin Controls**: Platform owners adjust the default per-render credit cost, hourly/daily API rate limits, and optional global kill-switch inside the existing Admin platform configuration panel.

- **Visual Identity & Theme**:
  - *Aesthetic Direction*: Minimal monochrome utility console consistent with LogToCard's editorial liquid-glass studio feel—calm, high-contrast, and scannable with zero visual clutter.
  - *Color Palette & Mood*: Inherits existing paired light and dark monochrome tokens (`--background`, `--foreground`, `--card`, `--border`, `--muted-foreground`), sharp single-axis hairline dividers, and muted amber/zinc highlights strictly for credit or key-warning callouts.
  - *Typography & Hierarchy*: Pairs LogToCard's crisp geometric UI sans for headings and labels with monospace (`JetBrains Mono` / `IBM Plex Mono`) for API key prefixes, endpoint paths, HTTP status codes, and copyable code snippets.
  - *Component Styling & Layout*: Flat rectangular cards with crisp borders and generous breathing room (avoiding noisy pill badges or crowded dashboards). On desktop, a balanced two-column split puts the **Live Request Builder** beside the **Card Preview & Code Snippet** tabs; on mobile, they stack cleanly with scrollable code blocks and full-width copy actions.

- **Interactive Feedback & Motion**:
  - Subtle reveal transitions when opening the one-time key modal or switching snippet languages.
  - Explicit **Copy** confirmation icons/labels for secrets and code snippets.
  - Clear loading skeletons on the key list and spinner overlay inside the preview frame while running a test render.
  - Friendly, actionable error messages for invalid keys (`401`), insufficient credits (`402`), Pro-only themes on free accounts (`403`), invalid dimensions/payloads (`400`), or rate limits (`429`)—never leaking internal stack traces.
  - Empty state guiding first-time developers to generate a test key in one click.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Server-Side SVG-to-PNG Engine (No Headless Browser)**
  - *Chosen Approach*: Build a deterministic server-side SVG layout builder that mirrors LogToCard's 16 themes, 9 font families, 4 card modes, layout alignments, accent styles, and watermarks, then rasterize it directly to PNG on the server.
  - *Why*: Dramatically faster cold starts, tiny memory footprint, predictable output across environments, and zero risk of browser crashes under concurrent requests.
  - *Alternatives Considered*: Headless Chromium/Playwright (pixel-identical to DOM CSS, but heavy memory/startup cost and fragile inside containers) or client-side iframe capture (breaks the "partner doesn't worry about anything" headless promise).

- **Decision 2 — Hashed, Show-Once API Keys Tied to User/Team Ownership**
  - *Chosen Approach*: Generate cryptographically random keys prefixed with `ltc_live_`, store only the SHA-256 hash and a short display prefix, and validate incoming `Authorization: Bearer ltc_live_...` or `x-api-key` headers.
  - *Why*: Even if storage were inspected, plaintext partner secrets cannot be recovered. Binding each key to an owning user (and optional Team workspace) automatically reuses existing plans, Brand Kits, and credit ledgers.
  - *Alternatives Considered*: Passing user login session cookies (unsafe for server-to-server use) or unsigned public render URLs (vulnerable to scraping and runaway compute costs).

- **Decision 3 — Content-Hash Caching & Idempotent Billing**
  - *Chosen Approach*: Compute a deterministic hash from the normalized render spec (text, theme, font, ratio, dimensions, Brand Kit, watermark flag, scale, and format). Serve identical repeated requests straight from cache without charging credits again, and support an optional `Idempotency-Key` header.
  - *Why*: Platforms often regenerate Open Graph or social previews on page reloads; caching makes retries instantaneous and prevents surprising bills.
  - *Alternatives Considered*: Billing every single HTTP hit (penalizes retries and creates poor developer trust).

- **Decision 4 — Safe Input & Asset Handling**
  - *Chosen Approach*: Strictly escape all user-supplied text before SVG composition, restrict custom dimensions to the existing 600–2400 px range, enforce a maximum text length and safe HTTPS URL validation for optional logos/backgrounds, and block external SVG script or entity injection.
  - *Why*: Protects the server from SSRF, XSS inside SVG responses, and oversized memory allocations.
  - *Alternatives Considered*: Accepting arbitrary raw HTML/CSS templates (high security surface and inconsistent visual quality).

- **Decision 5 — Reusing Existing Storage, Media, and Credit Ledger**
  - *Chosen Approach*: Store API key metadata and lightweight render usage logs in the existing server persistence store, record credit deductions through the existing credit ledger under a new `api_render` transaction type, and persist `format: "url"` outputs in the existing media storage bucket.
  - *Why*: Keeps operations unified—users see API charges alongside normal card activity in their Account credit history, and admins monitor everything in one place.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Diagram

```text
┌──────────────────────────┐        ┌──────────────────────────────────┐
│  External Partner App    │        │  LogToCard Web Workspace         │
│  (Blog / SaaS / Kontyra) │        │  Developers View & Admin Config  │
└────────────┬─────────────┘        └────────────────┬─────────────────┘
             │ POST /api/v1/render                   │ Session Bearer Token
             │ GET  /api/v1/themes                   │ (Create/Revoke Keys,
             │ Authorization: Bearer ltc_live_...    │  Test Render, Limits)
             ▼                                       ▼
┌──────────────────────────────────────────────────────────────────────┐
│                       API Gateway & Guards                           │
│  • API Key Hash Lookup & Revocation Check  • Domain Allowlist Check  │
│  • Per-Key & Plan Rate Limiter             • Request Schema Validator│
└────────────────────────────────────┬─────────────────────────────────┘
                                     │
                                     ▼
┌──────────────────────────────────────────────────────────────────────┐
│                    Headless Render Orchestrator                      │
│  1. Resolve Plan, Theme/Font Entitlements & Bound Brand Kit          │
│  2. Compute Deterministic Content Hash → Check Render Cache          │
│  3. On Cache Miss: Atomic Credit Deduction (Ledger: api_render)      │
│  4. Sanitize Inputs & Resolve Safe Watermark / Accent Rules          │
└─────────────────┬──────────────────────────────────┬─────────────────┘
                  │                                  │
                  ▼                                  ▼
┌──────────────────────────────────┐  ┌────────────────────────────────┐
│   SVG Card Layout Engine         │  │   Persistence & Media Layer    │
│   • 16 Themes & 4 Card Modes     │  │   • API Keys (SHA-256 Hash)    │
│   • Bundled Font Metrics & Wrap  │  │   • Render Usage Counters      │
│   • Vector Rasterizer → PNG      │  │   • Credit Ledger & Config     │
└─────────────────┬────────────────┘  │   • Hosted Image Cache (URL)   │
                  │                   └────────────────────────────────┘
                  ▼
     Returns: image/png | image/svg+xml | JSON { url, width, height, ... }
```

### Data Model & State

- **API Key Record**: Key ID, owner user ID, optional bound team ID (for Brand Kit inheritance), user-facing label, non-sensitive display prefix, SHA-256 secret hash, optional allowed domain origins, active/revoked status, creation timestamp, last-used timestamp, cumulative render count, cumulative cache-hit count, and cumulative credits spent.
- **Render Request Payload**:
  - *Required*: `quote` (main text body, bounded length).
  - *Optional*: `author`, `theme` (defaults to account/team Brand Kit or `midnight-dark`), `font`, `aspectRatio` (`1:1`, `16:9`, `4:5`, `9:16`, or `custom` with width/height 600–2400 px), `scale` (`1` or `2`), `mode` (`quote`, `greeting`, `announcement`, `qotd`), `modeMeta` (`occasion`, `recipient`, `sender`, `badge`, `ctaText`), `layout` (`textAlign`, `verticalAlign`, `paddingScale`, `accentStyle`, `patternOverlay`), `watermark` (boolean, ignored on Starter where subtle branding is required), `logoUrl` (validated HTTPS image), and `format` (`png` | `url` | `svg`).
- **Credit Ledger & Platform Config Additions**:
  - Add `api_render` to credit transaction types so every billable render is auditable and reversible on failure.
  - Add `apiRenderCost`, `apiRateLimitHourly`, `apiRateLimitDaily`, and `apiRenderEnabled` to Platform Config so owners can tune pricing and quotas without redeploying.
- **Render Cache Entry**: Content hash key mapped to rendered image reference/bytes metadata, dimensions, MIME type, expiration timestamp, and creation time.

### Interactive Component & State Mapping

- **Developers View (Route & Navigation)**: Accessible directly from the user workspace menu (and optionally assignable in the customizable Mobile Bottom Bar). Loads the user's API keys, credit balance, available themes/fonts, and team Brand Kits on mount with clean loading and retry states.
- **Create API Key Modal**: Validates label length, optional domain list format, and selected Brand Kit team; submits creation request; switches into a locked "Copy your key now" confirmation state that clears the plaintext secret from memory as soon as the modal closes.
- **Key Management List**: Supports live filtering/status display, inline revoke confirmation (optimistic pending state with error rollback), and safe metadata updates (label, domain allowlist, default Brand Kit).
- **Interactive Sandbox & Snippet Panel**: Controlled form for sample post content, theme, font, ratio, mode, and format; validates inputs client-side before sending a preview render request using the user's session token (so they can test before pasting keys into production); updates the live image preview, response headers readout (dimensions, cache status, latency), and dynamic `cURL` / JS / Node.js code snippets in sync.
- **Admin Platform Settings Integration**: Adds API Render metering controls (`cost`, hourly/daily rate limits, enabled toggle) with numeric validation and save feedback matching existing configuration fields.

### Key Sequences & Integrations

1. **Authenticated Render Lifecycle (`POST /api/v1/render`)**:
   - Extract API key from `Authorization: Bearer` or `x-api-key` header → SHA-256 hash → lookup active key → reject `401` if missing/revoked.
   - Check global `apiRenderEnabled` switch, optional `Origin`/`Referer` allowlist, and sliding-window rate limits → reject `429` with `Retry-After` if exceeded.
   - Validate and normalize payload; verify Pro-only themes/fonts against the key owner's effective plan (returning clear `403` guidance if unavailable, or honoring trial access).
   - Resolve Brand Kit defaults (owner or bound team) and watermark rule (forced on Starter unless overridden by Pro/Business).
   - Check deterministic content-hash cache. If hit, return immediately with `X-LogToCard-Cache: HIT` and zero credit charge.
   - If miss, render SVG → rasterize PNG (if requested), deduct credits atomically inside the ledger (returning `402` if balance is insufficient before serving), cache output, increment key stats, and respond with `X-LogToCard-Cache: MISS` and `X-LogToCard-Credits-Charged`.
2. **Discovery Endpoint (`GET /api/v1/themes`)**:
   - Public or key-authenticated read returning the canonical catalog of theme IDs, names, collections, Pro flags, light/dark posture, supported fonts, aspect ratios, pixel bounds, and card modes so external UIs can build dropdowns dynamically without hardcoding.
3. **Font Bundling & Visual Fidelity**:
   - Bundle matching open-source font files (or fallback font stack for Pro fonts) directly in the server rasterizer configuration so server-rendered cards preserve clean line wrapping, hierarchy, and character spacing regardless of the host OS.
