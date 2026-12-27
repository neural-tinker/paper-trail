# Changelog

All notable changes to **Paper Trail** (`paper-trail` / `custom_components/paper_trail/`) are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.7] - 2026-12-26

### Added
- **Instant Zero-Flash Cached Purchase Hydration & Cold-Load Skeleton**: Added a two-tier per-user client snapshot cache (`CABINET_MEMORY_CACHE` for instant SPA tab switches + stripped-URL `localStorage` metadata & `area_names` cache storing zero `signed_url`/`signed_download_url`/`authSig` tokens) paired with drawer signature diffing (`0` DOM rebuilds when the live `paper_trail/subscribe` push confirms cached data) and an accessible `oklab` pre-hydration skeleton (`aria-busy`, `inert`, `role="status"`, `prefers-reduced-motion`, `forced-colors`) on uncached cold loads so the empty-cabinet onboarding view never flashes when purchases exist.

### Changed
- **Single-Header Image Receipt Viewer (`MODAL-*` Compliance)**: Removed the legacy bottom `.modal-footer` bar from the image receipt viewer and consolidated zoom, fit, and signed-download (`mdi:download`) controls into unboxed ghost header icon buttons paired with a header zoom-percentage pill.

## [1.0.6] - 2026-12-19

### Added
- **Native Top-Layer MD3 `<dialog>` Modals & Mobile Companion App Sheets**: Migrated Purchase Detail, Edit Purchase, New Purchase, and Document Viewer modals to native Shadow-DOM `<dialog class="pt-dialog">` elements opened via `.showModal()`—rendering centered Material Design 3 modal cards with native `::backdrop` scrim dimming on desktop/tablet and full-bleed `100vw × 100dvh` safe-area sheets covering the HA top bar on mobile Companion App viewports.
- **Anchored Overflow Menu (`mdi:dots-horizontal`)**: Added a View Mode header overflow dropdown menu grouping `Archive`/`Unarchive` (`--warning-color`), a divider, and two-step `Delete` (`mdi:trash-can-outline`, `--error-color`).

### Changed
- **Standardized Icon-Only MD3 Modal Headers (Zero Sticky Bottom Bars)**: Removed sticky bottom action bars and duplicate `X` buttons across all modals. View Mode uses far-left ghost `mdi:close` paired with far-right `mdi:pencil-outline` and `mdi:dots-horizontal`; Edit & New Purchase modes use far-left ghost `mdi:close` paired with a far-right live validation-gated primary `mdi:check` pill/circle and transactional save/cancel (ignoring accidental outside `::backdrop` clicks and creating zero partial drafts).
- **Subtle `DOCUMENTS` Header Action**: Refined the `mdi:file-plus-outline` Add File button inside the collapsed-by-default `DOCUMENTS` box to a subtle lightly outlined ghost button.

## [1.0.5] - 2026-12-17

### Added
- **Up-Front Purchase Date Calendar Events & Live Cross-Referenced Deadlines (`calendar.paper_trail`)**: Emits all-day `Purchased: <Item>` events (`uid="<purchase_id>:purchase"`) alongside primary warranty and dated attachment deadlines on active purchases, dynamically cross-referencing every sibling deadline under `Associated Dates:` whenever dates or attachments are added, edited, cleared, or deleted.
- **Collapsible Boxed `DOCUMENTS` Section**: Wraps Purchase Detail attachments in a boxed `DOCUMENTS` section (collapsed by default on modal open) with a far-left `mdi:chevron-down` chevron, `mdi:file-document-multiple-outline`, `.meta-label` typography matching `SUPPORT`, a live file count badge, and a right-aligned `mdi:file-plus-outline` Add File button that auto-expands the section.

### Changed
- **Dirty-Aware Inline Attachment Edit Action**: Inline attachment editing now starts with a dark secondary `mdi:arrow-u-left-top` Return button that closes without WebSocket calls when unmodified, transitioning live to a primary blue `mdi:content-save-outline` Save button as soon as metadata changes (and reverting if restored).

## [1.0.4] - 2026-12-17

### Added
- **Image Viewer Loading Spinner & Signed Download Button**: Added a clean, text-free `mdi:loading` spinner while high-resolution receipt images load (with an `mdi:image-off-outline` error fallback) and a bottom-right signed `mdi:download` button (`?download=1`) so image receipts can be saved directly on desktop browsers and the Home Assistant Companion App.

### Changed
- **Redesigned 3-Tier Warranty & Support Card**: Upgraded the Purchase Detail warranty card with a color-coded status pill (`Active` green, nearing-expiration amber, `Expired` red, `Archived` muted), an icon-driven expiration row (`mdi:calendar-end` + bold `YYYY-MM-DD`) above a color-matched progress bar and right-aligned remaining-days countdown (`<N>d`), and a conditional `SUPPORT` section with 50/50 sibling tappable `mdi:phone` and `mdi:web` (clean domain + `mdi:open-in-new`) tiles that expand to full width when only one contact is present and hide when empty.

## [1.0.3] - 2026-12-16

### Added
- **Top-of-Drawer Admin Lock (`admin_lock: true` default)**: Added an HA-Admin-only Admin Lock toggle at the top of `<paper-trail-editor>` and the Live Settings Drawer (synced via `.storage/paper_trail` `global_settings`). When enabled, HA Admins retain full Settings Drawer access while non-admin users have the Settings Gear and Card Settings hidden and server-side `update_card_settings` mutations blocked (`Unauthorized`).
- **Companion-Safe PDF Download Sheet & Signed `?download=1` URLs**: Added per-caller `signed_download_url` (`Content-Disposition: attachment`) support to `/api/paper_trail/files/{purchase_id}/{attachment_id}`, upload responses, and `paper_trail/sign_file_url`, paired with a compact Download-only dialog (`mdi:download`) for PDF attachments so PDFs download reliably in desktop browsers and the Home Assistant Companion App WebView.

### Changed
- **Native MDI Modal Footers & Purchase Detail Action Hierarchy**: Replaced text Cancel/Save buttons in Add/Edit Purchase modals with built-in `<ha-icon>` MDI buttons (`mdi:close` + primary `mdi:content-save-outline`), and styled the Purchase Detail bottom `Archive` and `Edit` buttons in primary blue around a compact center `Delete` icon button.
- **Refined Warranty & After-Service Card**: Right-aligned the `Active` / `Archived` status pill alongside `Warranty: <Provider>`, paired the `mdi:phone-outline` phone link with a right-aligned `mdi:web` Support Website icon button, and centered the `Warranty Expires` countdown row.

## [1.0.2] - 2026-12-16

### Added
- **Built-in `<ha-icon>` MDI Controls**: Replaced text action labels across Purchase Detail, Attachment cards, File Edit mode, and the Receipt Viewer with native Home Assistant `<ha-icon>` Material Design Icons (with inline SVG fallbacks for offline/sandbox rendering).
- **Unclipped Pan & Two-Finger Pinch-to-Zoom Receipt Viewer**: Added full unclipped tall-receipt panning, two-finger pinch-to-zoom, and 1-tap `Fit Entire Document`, `Fit Receipt Width`, and `Zoom In/Out` controls (up to `5×` width).

### Changed
- **Refined Purchase Detail & Dialog Layout**: Positioned compact Home Assistant Area and Category pills side by side under the title, organized metadata into a balanced 6-cell grid (`Retailer`, `Price`, `Purchase Date`, `Item`, `Model #`, `Serial #` with 1-tap Copy), stacked the Warranty & After-Service card (`Warranty: <Provider>` + `Active`/`Archived` pill + `Warranty Expires` countdown), streamlined attachment file-edit controls (top-right Delete, bottom-left View, bottom-right Save-and-close), added a bottom `Archive` · `Delete` · `Edit` MDI footer bar, and moved the `Home Assistant Area` dropdown directly above `Notes` in Add/Edit dialogs.

### Removed
- **Deprecated Attachment `manufacturer_warranty` Deadline Type**: Removed `manufacturer_warranty` from attachment `date_type` options (`return_window`, `extended_warranty`, and `other` remain; purchase-level `warranty_expiration_date` now exclusively tracks manufacturer warranties).

## [1.0.1] - 2026-12-15

### Added
- **Purchase-Level Warranty Expiration & Calendar Sync**: Added optional `warranty_expiration_date` on purchases that automatically surfaces as all-day `CalendarEvent` entries in `calendar.paper_trail` (`uid="<purchase_id>:warranty"`) alongside dated attachment deadlines.
- **One-Tap Metadata Copy**: Added inline `Copy` buttons for `Item`, `Model #`, and `Serial #` in the Purchase Detail view.

### Changed
- **Direct Partial-Purchase Auto-Save & Modal Safety**: Add/Edit dialogs now ignore accidental outside backdrop clicks and auto-save partial entries directly to `.storage/paper_trail` via debounced `paper_trail/upsert` (with clean `+ Add Purchase` starts and automatic cleanup when clicking `Cancel` on a newly started record).
- **Refined Purchase Detail Layout**: Organized Purchase Detail with a compact Home Assistant Area pill, a structured 2×4 metadata grid, and a unified Warranty & After-Service bar with an `Active` / `Archived` status pill.
- **Streamlined Purchase Schema**: Removed the redundant standalone `Brand` field so product titles naturally carry brand names without duplicate entry.

## [1.0.0] - 2026-12-14

### Added
- **Zero-Helper Digital Purchase File Cabinet (`custom:paper-trail` & `custom:paper-trail-card`)**: Organize major household purchases by Home Assistant Area, Category, or Status with instant search, structured warranty/after-service lookup, and one-tap serial number copy.
- **Protected Document Storage & Per-Caller Signed URLs**: Store receipt photos, warranty certificates, serial plates, and PDF manuals (`JPEG`, `PNG`, `WebP`, `PDF`) inside `<config>/.storage/paper_trail_media/` (included in Home Assistant Backups) with optional server-side Pillow image downscaling and authenticated `async_sign_path` inline previews.
- **Native Deadline Calendar (`calendar.paper_trail`)**: Surfaces return-window and warranty expiration dates on active purchases as all-day `CalendarEvent` entries for native Home Assistant offset reminder automations.
- **Real-Time Household Sync & Admin Control Lock**: Non-admin WebSocket sync (`paper_trail/subscribe`) with optional HA-Admin-only write protection, 1-click UI ConfigFlow & OptionsFlow, automatic Lovelace resource registration, Companion App Haptics, and clean uninstall (`async_remove_entry`).
- **Offline Interactive GitHub Pages Demo**: Tailored browser sandbox (`docs/`) simulating household purchases, inline document previews, `calendar.paper_trail` deadlines, and Admin vs. Non-Admin roles.
