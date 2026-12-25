# LogToCard Unified Card Interactions & Quick Actions Plan

> **Status**: Saved draft — awaiting your pick of optional items and approval before implementation.

Make every card across LogToCard feel crisp, native, and effortless to interact with: **tap/click opens the card**, **long-press or right-click reveals a quick-action modal** (copy image, download, share, and more), and optional gestures like double-tap to like and swipe navigation let users browse smoothly across mobile and desktop.

## User Review & Critical Decisions

> [!IMPORTANT]
> Items **1 & 2** are locked in. Confirm which optional items (**3–12**) you want included in the first build—by default, we recommend shipping the core pack (**1–5, 7, 8, 10, 12**) first, and keeping owner shortcuts (**9**) plus swipe/double-tap (**6, 11**) right behind them if you want the full set in one pass.

- **Confirmed Decision — Primary Click (Item 1)**: Clicking or tapping a card anywhere on its surface opens the full-screen viewer (with a direct link to its dedicated permalink page). Inner buttons (like Like, Remix, or Menu) continue to stop propagation so they trigger only their own action.
- **Confirmed Decision — Long-Press / Right-Click Menu (Item 2)**: Holding a card on touch devices (~480 ms) or right-clicking on desktop opens a clean quick-action modal/sheet anchored with **Copy Image to Clipboard** and **Download PNG**.
- **Recommended Default — Supporting Quick Actions (Items 3–5, 7, 8, 10)**: Reuse LogToCard's existing PNG/SVG/PDF renderer, clipboard exporter, share link, bookmark, and Remix handlers directly inside the quick-action modal so zero new backend endpoints are needed.
- **Open Choice — Full vs. Phased Scope**: Confirm whether to include **Double-Tap to Like (6)**, **Owner-Only Shortcuts (9)**, and **Swipe Next/Previous in Full-Screen View (11)** in the same pass or as a quick follow-up.

---

## 1. Overview & Core Concept

- **What It Does**: Standardizes pointer, touch, and keyboard interactions on every card tile across Explore, Creator Profiles, Team Profiles, Dashboard, and Changelog. Users get predictable, native-feeling gestures without hunting for tiny hover icons on mobile.
- **Target Audience / Persona**: Mobile-first readers and creators who browse feeds, save inspiration, share cards to WhatsApp/X, or manage dozens of saved cards in their Dashboard.
- **Key Value**: Cuts everyday actions (copying an image, downloading PNG/4K, grabbing a quote or link, bookmarking, remixing) down to a single hold or right-click, while making card previews truly tappable to inspect.

---

## 2. User Experience & Visual Design

- **Full Feature Catalog**:
  1. **Tap / Click to Open** *(Confirmed)* — Direct click opens the full-screen modal immediately; supports `Enter` / `Space` keyboard activation for accessibility.
  2. **Long-Press / Right-Click Quick Action Modal** *(Confirmed)* — ~480 ms press on touch (or right-click on desktop) opens the action sheet featuring **Copy Image** and **Download PNG**.
  3. **Copy Quote Text** — Copies the quote body plus attribution as clean plain text.
  4. **Copy Share Link** — Copies the card's full permalink URL with inline confirmation feedback.
  5. **Native Share Sheet** — Invokes device sharing (passing the PNG file when supported, otherwise the share link) with graceful fallback to copying the link.
  6. **Double-Tap to Like** *(Optional)* — Double-tapping a public card toggles its Like state and flashes a brief centered heart pulse; single-tap waits briefly (~240 ms) only on likeable feeds to distinguish intent cleanly.
  7. **Bookmark / Save Toggle** — Save or unsave public cards directly from the quick-action modal without leaving the scroll position.
  8. **Remix in Studio** — Loads the card's theme, font, layout, and content into the Studio composer in one tap.
  9. **Owner-Only Shortcuts** *(Optional)* — When long-pressing your own card in Dashboard or Profile, reveal **Edit in Studio**, **Duplicate**, **Move to Folder**, **Change Visibility**, **Pin to Profile**, and **Delete** (with confirmation).
  10. **Download Size & Format Choice** — Compact switcher inside the quick-action modal for **Standard PNG** vs **4K PNG** (plus existing SVG/PDF options when eligible).
  11. **Swipe Next / Previous in Full-Screen** *(Optional)* — Horizontal swipe on touch or Left/Right arrow keys on desktop to step through the surrounding feed, profile grid, or Dashboard folder without closing the modal.
  12. **Tactile Press Feedback & Scroll Safety** — Gentle scale-down cue during hold, subtle haptic pulse on supported phones (`navigator.vibrate`), automatic cancel if the finger moves >10 px (so scrolling never triggers the modal), and prevention of accidental text selection or browser default image callout menus.

- **Visual Identity & Theme**:
  - *Aesthetic Direction*: Quiet, monochrome glass-surface sheet matching LogToCard's existing full-screen modal and dropdown styling.
  - *Color Palette & Mood*: Inherits `--background`, `--card`, `--foreground`, `--muted-foreground`, and `--border` tokens so it feels seamless in both light and dark modes, with a subtle backdrop blur and muted danger styling reserved strictly for Delete.
  - *Typography & Hierarchy*: Mini card thumbnail + single-line quote preview and creator label at the top of the modal, followed by clear icon-led action rows grouped logically (*Capture & Share → Create → Manage*).
  - *Component Styling & Layout*: Renders as a **bottom sheet on mobile** (thumb-friendly rounded top edge, drag/tap-outside to dismiss) and a **compact centered modal on desktop**, with generous touch targets (≥44 px row height) and zero cluttered pill badges.

- **Interactive Feedback & Motion**:
  - **Hold feedback**: Subtle `0.97` scale settle while holding; snaps back smoothly if canceled by scroll or early release.
  - **Action states**: Individual row spinners while rendering the PNG for Copy Image / Download / Native Share; temporary green/monochrome check state + brief toast confirmation on success.
  - **Fallback & Error Handling**: Clear inline message when a browser blocks clipboard image writes (offering **Download PNG** right beside it) or if rendering fails; prevents double-submission while an export is running.
  - **Keyboard Accessibility**: `Escape` closes the modal, `Tab` stays focused inside the dialog, and arrow keys navigate card lists when item 11 is enabled.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Single Reusable Gesture Hook & Quick-Action Sheet**
  - *Chosen Approach*: Build one shared card-interaction wrapper/hook (handling click, long-press, right-click, scroll-cancellation, and optional double-tap) paired with one shared quick-action modal used across Explore, Creator Profiles, Team Profiles, Dashboard, and Changelog.
  - *Why*: Guarantees identical feel, timing, scroll safety, and accessibility everywhere without duplicating event logic per page.
  - *Alternatives Considered*: Hand-wiring separate press timers inside each page (hard to maintain and prone to inconsistent timing or scroll bugs).

- **Decision 2 — Reuse Existing Client-Side Export & Clipboard Pipeline**
  - *Chosen Approach*: Hook **Copy Image**, **Download PNG / 4K**, and **Native Share** straight into LogToCard's existing image rendering and clipboard utilities (honoring owner badges, watermarks, and resolution presets).
  - *Why*: Zero new server dependencies, works offline/instantly for already-loaded cards, and matches the exact PNG output produced inside the Studio and Full-Screen modal.
  - *Alternatives Considered*: Generating new server-side thumbnails for every long-press (adds unnecessary latency and network cost).

- **Decision 3 — Scroll-First Gesture Safety & Conflict Suppression**
  - *Chosen Approach*: Cancel the long-press timer immediately when pointer movement exceeds 10 px, ignore gestures starting on nested buttons/links, suppress the trailing `click` event right after a long-press triggers, and disable browser text selection only on the press-target wrapper.
  - *Why*: Prevents frustrating misfires while scrolling feeds on phones and ensures lifting a finger after a long-press never accidentally opens the full-screen viewer behind the modal.

- **Decision 4 — Optional Double-Tap Delay Kept Strictly Scoped**
  - *Chosen Approach*: Only add the short double-tap disambiguation wait on views where liking is active; non-likeable views (like personal Dashboard folders or Changelog) open immediately on pointer click with zero delay.
  - *Why*: Keeps navigation snappy everywhere while allowing natural double-tap likes in social feeds.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Diagram

```text
┌────────────────────────────────────────────────────────────────────┐
│  Card Surface Views                                                │
│  Explore • Creator Profiles • Team Profiles • Dashboard • Changelog│
└───────────────────────────────┬────────────────────────────────────┘
                                │ wraps each card tile
                                ▼
┌────────────────────────────────────────────────────────────────────┐
│  Shared Card Gesture Layer                                         │
│  • Click / Enter → Open Full-Screen Modal                          │
│  • Touch Hold (~480 ms) / Right-Click → Open Quick Actions         │
│  • Scroll Cancel (>10 px move) & Post-Hold Click Suppression       │
│  • Optional Double-Tap → Toggle Like + Heart Pulse                 │
└────────────────┬───────────────────────────────────┬───────────────┘
                 │                                   │
                 ▼                                   ▼
┌─────────────────────────────────┐  ┌───────────────────────────────┐
│  Card Quick-Action Sheet/Modal  │  │  Card Full-Screen Viewer      │
│  • Preview Header               │  │  • Optional Swipe / Arrow     │
│  • Copy Image / Download / 4K   │  │    Prev & Next Card Context   │
│  • Copy Text / Link / Share     │  │  • Direct Permalink Action    │
│  • Bookmark / Remix             │  │  • Format & QR Export Controls│
│  • Owner Actions (optional)     │  └───────────────┬───────────────┘
└────────────────┬────────────────┘                  │
                 │                                   │
                 ▼                                   ▼
┌────────────────────────────────────────────────────────────────────┐
│  Existing Export & Domain Services                                 │
│  • Image Renderer (PNG / 4K / SVG / PDF)  • Clipboard Image API    │
│  • Native Web Share API (with fallback)   • Existing Like/Save/    │
│  • Haptic Pulse (optional)                • Remix/Owner Callbacks  │
└────────────────────────────────────────────────────────────────────┘
```

### Data Model & State

- **Active Quick-Action Context**: Holds the currently selected card snapshot, its optional owner badge metadata, permalink path, public/owner flags, and page-supplied action callbacks (like, bookmark, remix, edit, duplicate, move, visibility, pin, delete).
- **Per-Action Transient State**: Tracks which action row is currently busy (`copy-image`, `download`, `share`), temporary confirmation state (`copied-image`, `copied-text`, `copied-link`), selected download preset (`standard` vs `4k`), and inline error message (e.g., clipboard unsupported fallback).
- **Gesture State (Ref-Based)**: Long-press timer handle, start coordinates `(x, y)`, `didLongPress` flag (blocks trailing click), `isPressing` visual cue boolean, and optional last-tap timestamp for double-tap detection.
- **Full-Screen Collection Context (Item 11)**: Optional array of visible cards + active index so Previous/Next controls and swipe gestures step through the exact filtered list the user opened from.

### Interactive Component & State Mapping

- **Shared Card Gesture Wrapper**:
  - *Pointer Down*: Ignores right-button and nested interactive controls (`button`, `a`, `input`); records start coordinates and starts the ~480 ms timer while toggling `isPressing`.
  - *Pointer Move*: Cancels the timer and clears `isPressing` if distance exceeds 10 px.
  - *Pointer Up / Cancel*: Clears timer and `isPressing`. If long-press already fired, consumes the subsequent `click`.
  - *Context Menu (Desktop Right-Click)*: Prevents default browser menu on the card surface and opens Quick Actions directly.
  - *Click / Keyboard (`Enter`/`Space`)*: Opens the Full-Screen Viewer (or triggers Double-Tap Like when enabled on likeable feeds and two taps occur within ~250 ms).
- **Card Quick-Action Sheet / Modal**:
  - *Capture & Share Group*: **Copy Image** calls clipboard PNG helper (with inline fallback button to Download if browser blocks image writes); **Download** triggers Standard PNG / 4K PNG export with spinner; **Copy Quote** formats text + author; **Copy Link** writes permalink URL; **Share** uses native file/link share when available.
  - *Create & Save Group*: **Bookmark** invokes existing toggle handler with instant feedback; **Remix in Studio** closes the sheet and routes into Studio with the card state.
  - *Owner Group (Conditional)*: Shown only when owner callbacks are supplied; routes Edit/Duplicate/Move/Visibility/Pin cleanly, and shows an inline confirmation step before Delete.
- **Full-Screen Viewer Enhancements (Optional Item 11)**:
  - Adds subtle left/right navigation buttons on desktop, horizontal swipe threshold handling on touch, and `ArrowLeft` / `ArrowRight` key bindings alongside `Escape` close.

### Key Sequences & Integrations

1. **Long-Press → Copy Image Flow**: User holds card for ~480 ms → light haptic tap + sheet slides up → user taps **Copy Image** → row displays spinner while rendering PNG → writes `image/png` blob via Clipboard API → switches to check confirmation + dismisses or lets user pick another action. On browsers that block `ClipboardItem`, shows a clean message with a one-tap **Download PNG** fallback.
2. **Double-Tap → Like Flow (Optional)**: On public feeds, two taps inside ~250 ms toggle the card's Like via the existing API handler, trigger a brief heart animation overlay, and keep the card closed; a single tap opens the Full-Screen Viewer cleanly.
3. **Zero Backend Schema Changes**: Every action reuses existing client export utilities and existing API endpoints—no database migration, no Firestore rule changes, and no new server routes required.
