# Changelog

All notable changes to **Paper Trail** (`paper-trail` / `custom_components/paper_trail/`) are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
