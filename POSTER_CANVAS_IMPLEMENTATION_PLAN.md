# Desktop Poster & Elements Studio — Implementation Plan

## 1. Vision & Scope
Bring Canva/Figma-style promotional flyer and multi-section poster creation into **LogToCard** as a dedicated **Poster / Flyer** (`poster`) mode in Card Studio.

- **Desktop-Only Creation (`>= 1024px`)**: Direct-manipulation canvas workspace where creators can drag elements freely, resize via handles, rotate, snap to alignment guides, reorder layers, and adjust colors, typography, icons, and photos in full detail.
- **Cross-Device Viewing & Sharing**: Saved posters render cleanly on mobile, tablet, and desktop across Shared Card pages (`/c/:id`), Embeds (`/embed/card/:id`), Explore, Creator Profiles, Dashboard, and High-Res PNG / Clickable PDF / SVG exports.
- **Existing Visual Asset Prepared**: `src/assets/images/poster_analyst_desk_1798023157108.jpg` is generated and ready to serve as the default hero workspace photo for the flagship *Services & Skills Flyer* template.

---

## 2. Core Design Decisions
1. **Compound Draggable Blocks + Loose Graphic Layers**  
   Rather than forcing users to manage 30 disconnected text boxes and rectangles, poster sections (e.g., *Tools & Skills Grid*, *Service Block*, *Checklist Box*, *Curved Backdrop*, *Contact Strip*) behave as cohesive draggable/resizable blocks whose internal items, icons, and colors remain fully editable. Existing `imageLayers`, `shapes`, and `textLayers` also plug into the same selection and drag system.
2. **Search, Feed & Rule Compatibility**  
   When `mode === 'poster'`, `card.quote` automatically stays synced with a concise poster headline summary (`1..260` chars) and `card.author` stays synced with the creator handle/contact label (`<= 48` chars), keeping Explore, Search, Dashboard cards, OpenGraph metadata, Version History, and Firestore validation compatible without breaking existing card flows.
3. **Zero-Drift Export Fidelity**  
   Every poster element kind must render identically in both:
   - Live DOM/SVG preview (`src/components/CardPreview.tsx`)
   - HTML5 2D Canvas exporter (`src/utils/exportCardPng.ts`) for `1×–4×` PNG/JPG/WebP, clipboard copy, save thumbnails, SVG, and clickable PDF links (`tel:`, `mailto:`, CTA, QR stamp).

---

## 3. Data Model & Validation Updates

### A. Shared Types (`src/types/card.ts` & `server/storeTypes.ts`)
- Extend `CardMode`:
  ```ts
  export type CardMode = 'quote' | 'greeting' | 'announcement' | 'qotd' | 'poster';
  ```
- Add `posterData?: CardPosterConfig` to `CardState`, `CardVersionSnapshot`, `CommunityTemplate`, `StoredCard`, `StoredCardVersion`, and `StoredMarketplaceTemplate`:
  - `canvasBgColor`: hex color (e.g. `#0B2239`)
  - `surfaceColor`: hex color (e.g. `#FFFFFF`)
  - `accentColor`: hex color (e.g. `#FACC15`)
  - `elements`: `CardPosterElement[]` (capped at 24 elements per poster)
- Every `CardPosterElement` includes shared transform and layer properties:
  - `id`, `name`, `kind`
  - `x`, `y`, `width`, `height` (percentage of canvas `0–100+`)
  - `rotation` (`-180..180`), `opacity` (`0..1`), `zIndex` (`0..100`), `visible`, `locked`
- **Supported Element Kinds ("Bring in Elements")**:
  1. `curved-panel` — Asymmetric curved/wave backdrop, arch, pill card, or diagonal split (`fillColor`, `borderColor`, `borderWidth`, `cornerRadius`, `curveStyle`).
  2. `header-block` — Two-tone headline (`line1`, `line1Color`, `line2`, `line2Color`), role subtitle, underline bar, and sub-tagline.
  3. `brush-banner` — Brush-stroke highlight ribbon or angled callout sticker (e.g. *"TOOLS & SKILLS"*, *"WHY CHOOSE ME?"*, *"Let's Work Together!"*) with `bgColor`, `textColor`, `bannerStyle` (`brush | pill | ribbon | sticker`).
  4. `service-card` — Icon badge (`chart`, `document`, `graduation`, `code`, `palette`, `megaphone`, `briefcase`, `globe`, `cpu`, `sparkles`), bold heading, and editable bullet list (`dot | check | arrow`).
  5. `skills-grid` — Multi-column badge grid (2–4 columns) for tools/stacks (`label`, `sublabel`, `badgeText`, `badgeBg`, `badgeTextColor`, `tileBg`).
  6. `checklist-box` — Optional header icon + title + checkmark items (used for *"Why Choose Me?"* or *"Perfect For"* panels).
  7. `callout-text` — Script/italic or display callout quote (e.g. *"I help you work smarter, not harder!"*, *"Your Data, My Analysis, Your Success!"*).
  8. `contact-bar` — Phone/WhatsApp (`tel:` interactive link), email (`mailto:` interactive link), right-aligned motto, and bottom pipe-separated discipline strip.

### B. Server & Firestore Persistence
- **`server/createApp.ts`**:
  - Update `normalizeMode()` to accept `'poster'`.
  - Add `normalizePosterData()` to strictly sanitize hex colors, clamp numeric geometry bounds, truncate strings/arrays, and reject malformed non-object/non-array payloads.
  - Preserve `posterData` in `POST /api/cards`, `PUT /api/cards/:id`, version snapshots/restores, remixes, and `POST /api/marketplace-templates`.
- **`src/services/cardRepository.ts`**:
  - Pass sanitized `posterData` in `sanitizeCardState()` and preserve it in `subscribeSavedCards()`.
- **`firebase-blueprint.json`, `firestore.rules`, `security_spec.md`**:
  - Allow `'poster'` in `mode` enum checks.
  - Allow optional bounded `posterData` map (`data.posterData is map && data.posterData.keys().size() <= 6` and list guard on `elements`).
  - Run `npx eslint firestore.rules` and deploy via `DeployRules` before testing Firestore saves.

---

## 4. UI & UX Architecture

### A. Studio Mode Switcher & Templates (`HeroPlayground.tsx`, `src/types/card.ts`)
- Add **`Flyer / Poster`** as the 5th creation mode tab in `HeroPlayground`.
- Add ready-to-edit poster templates to `CARD_TEMPLATES`:
  1. **Services & Skills Flyer** (`4:5` portrait, Navy & Gold palette, analytics desk photo in `imageLayers`, curved white services panel, 3 service cards, 7-item tools grid, Why Choose Me list, Perfect For box, *"Let's Work Together!"* brush sticker, contact bar + tags).
  2. **Studio & Agency Portfolio Flyer** (`4:5` portrait, Emerald/Editorial variant for designers, developers, and consultants).
- Include 1-click **Poster Color Palette Presets** (*Navy & Gold Classic*, *Midnight Emerald*, *Obsidian & Brass*, *Slate & Coral*, *Warm Editorial Light*) plus custom canvas/surface/accent color pickers.

### B. Desktop Direct-Manipulation Canvas (`src/components/PosterCanvasStage.tsx`)
- **Desktop Viewport Check (`>= 1024px`)**:
  - Expand Studio layout when in Poster mode to maximize canvas stage breathing room.
  - On `< 1024px`, replace interactive drag controls with a clean mobile notice explaining that Poster Canvas editing is desktop-only, while keeping Preview, Save to Account, Copy PNG, and Export active.
- **Interactive Pointer Engine**:
  - **Select**: Click any poster element, image layer, shape, or text layer directly on the canvas to select it and show a crisp bounding frame.
  - **Drag to Move**: Pointer drag updates `x` / `y` smoothly in percentage coordinates with **smart 50% vertical/horizontal center & edge snap guides**.
  - **Resize Handles**: 8-point corner/edge handles adjust `width` / `height` (clamped safely) and scale text proportionally when resizing typography blocks.
  - **Rotate Handle**: Top stem handle computes angle smoothly around element center (with optional `Shift` 15° snap).
  - **Keyboard & Toolbar Actions**: Arrow nudge (`0.5%`, `Shift+Arrow` `2%`), `Delete`/`Backspace` remove, `Ctrl/Cmd+D` duplicate, Undo/Redo history (`Ctrl/Cmd+Z`), Bring Forward / Send Backward, Lock / Hide toggles.

### C. "Bring in Elements" Drawer & Contextual Inspector (`src/components/PosterInspector.tsx`)
- **Add Elements Tab / Palette**:
  - Click or drop in any element: `+ Curved Panel`, `+ Header Block`, `+ Brush Banner`, `+ Service Card`, `+ Tools & Skills Grid`, `+ Checklist Box`, `+ Callout Quote`, `+ Contact Bar`, `+ Upload Photo`, `+ Shape`, `+ Text Layer`, plus QR stamp toggle.
- **Properties Inspector (Right Column)**:
  - Dynamically edits whichever element is selected on the canvas:
    - Position/size/rotation/opacity numeric fine-tuning
    - Colors (background, title, text, accent, icon background)
    - Content arrays (add/remove/reorder service bullets, skill badges + abbreviations, checklist items, bottom footer tags)
    - Font family, alignment, corner radius, border width, icon choice
- **Layers Stack Tab**:
  - Unified z-index list of all elements on the poster with quick select, eye visibility toggle, lock toggle, duplicate, and reorder buttons.

---

## 5. Rendering & Export Parity
- **`src/components/CardPreview.tsx`**:
  - When `card.mode === 'poster'`, render the `posterData.canvasBgColor` stage, SVG curved panels, brush-stroke ribbons, icon service cards, skill grids, checklist boxes, callout text, contact footer (with clickable `tel:` / `mailto:` links when `interactiveLinks` is enabled), plus `imageLayers`, `shapes`, and `textLayers` sorted cleanly by `zIndex`.
- **`src/utils/exportCardPng.ts`**:
  - Implement matching 2D Canvas drawing helpers for all 8 `CardPosterElement` kinds (including curved Bezier paths, brush-stroke banners, Lucide-style vector icons, skill badge pills, checkmarks, and contact bar icons).
  - Register `tel:` / `mailto:` `ExportLinkRegion`s so exported **PDF** and **SVG** posters have clickable phone, email, attribution, and QR links.
- **`src/components/CardSnapshotImage.tsx`**:
  - Add a clean poster summary fallback layout when rendering card thumbnails before/without a cached PNG URL.

---

## 6. Verification Checklist
1. **Security & Rules**:
   - Update `firebase-blueprint.json`, `firestore.rules`, and `security_spec.md`.
   - Validate with `npx eslint firestore.rules` and deploy with `DeployRules`.
2. **Automated Tests (`tests/`)**:
   - Test `POST /api/cards`, `PUT /api/cards/:id`, version restore, and remix with `mode: 'poster'` and `posterData`.
   - Verify server clamps/rejects invalid colors, oversized element lists (`> 24`), or malformed nested payloads.
   - Run `npx tsx --test tests/*.test.ts`.
3. **Build, Lint & Browser Verification**:
   - Run `compile_applet` and `lint_applet` (`tsc --noEmit`).
   - Manually verify in desktop (`>= 1024px`) and mobile (`< 1024px`) viewports: dragging, resizing, rotating, adding elements, editing service/tool items, saving to account, exporting PNG/PDF, and loading shared/embedded poster links.
