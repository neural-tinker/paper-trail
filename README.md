# Paper Trail

[![HACS Custom](https://img.shields.io/badge/HACS-Pending%20Approval%20(Custom%20Repo)-f59e0b.svg?style=flat-square)](https://www.hacs.xyz/)
[![Live Sandbox](https://img.shields.io/badge/Live%20Sandbox-GitHub%20Pages-0ea5e9.svg?style=flat-square)](https://neural-tinker.github.io/paper-trail/)
[![Zero Helpers](https://img.shields.io/badge/Home%20Assistant-Zero%20Helpers-18BCF2.svg?style=flat-square)](https://www.home-assistant.io/)
[![Version](https://img.shields.io/badge/version-v1.0.6-10b981.svg?style=flat-square)](./CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](./LICENSE)

Digital purchase file cabinet for household receipts, manuals, warranties, and after-service lookup.

![Paper Trail Preview](https://raw.githubusercontent.com/neural-tinker/paper-trail/main/dist/paper-trail-story.gif)

> **Try It Live in Your Browser (No Install Required):** Open the [**Interactive GitHub Pages Sandbox**](https://neural-tinker.github.io/paper-trail/) to test **Paper Trail**, Admin vs. Non-Admin household user roles, simulated backend interactions, and Light/Dark themes right in your browser.

---

## Installation

### Option 1: Manual Installation

1. Copy `custom_components/paper_trail/` from the [latest release](https://github.com/neural-tinker/paper-trail/releases/latest) into `<config>/custom_components/paper_trail/`.
2. **Restart Home Assistant**.
3. Complete the **Important — Add the Integration** step below.

### Option 2: HACS / Home Assistant Marketplace — Custom Repository *(Pending Default Catalog Approval)*

> **Note:** Built-in catalog search in HACS / Home Assistant Marketplace is currently **pending [`hacs/default`](https://github.com/hacs/default) review**. Until merged into the default catalog, add this repository as a Custom Repository:

[![Open your Home Assistant instance and open a repository inside the Home Assistant Community Store.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=neural-tinker&repository=paper-trail&category=integration)

1. Open **HACS** (or **Settings → Marketplace** on Home Assistant `2026.11+`).
2. Open **⋮ (top right) → Custom repositories**, paste `https://github.com/neural-tinker/paper-trail`, select category **Integration**, and click **Add**.
3. Select **Paper Trail**, click **Download**, and **restart Home Assistant**.
4. Complete the **Important — Add the Integration** step below.

#### <span style="color: #dc2626;">🔴 Important — Required Final Step: Add the Integration!</span>

![Important](https://img.shields.io/badge/IMPORTANT-You%20MUST%20Add%20the%20Integration%20After%20Restarting-dc2626?style=flat-square)

> [!CAUTION]
> **Downloading via HACS or copying files into `custom_components/` only places the files on disk—the custom card will NOT appear until you add the integration!**
> After restarting Home Assistant, go to **Settings → Devices & Services → + Add Integration**, search for **Paper Trail**, and click **Submit** (or click the button below). Adding the integration starts the backend and automatically registers `/paper_trail_static/paper-trail.js?v=1.0.6` in Lovelace Dashboard Resources.

[![Open your Home Assistant instance and start setting up a new integration.](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=paper_trail)

---

## Usage

Add **`Paper Trail`** from the Home Assistant **Add Card** picker, or use YAML (both `custom:paper-trail` and `custom:paper-trail-card` are registered by the bundle):

### Minimal YAML

```yaml
type: custom:paper-trail
```

### Full YAML Configuration

```yaml
type: custom:paper-trail
card_id: paper_trail_main
admin_lock: true
title: Paper Trail
show_header: true
default_grouping: area
expiring_soon_days: 0
show_archived_toggle: true
haptics: true
height_mode: auto
card_height: 560
admin_control_only: false
```

---

## Configuration

Add **Paper Trail** from the Home Assistant **Add Card** picker, tune display settings visually in **Edit Mode** or the in-card **Settings Gear** drawer, or configure it in YAML.

### Minimal YAML

```yaml
type: custom:paper-trail
```

### Full YAML Configuration

```yaml
type: custom:paper-trail
# card_id: paper_trail_abc1234  # Optional; auto-generated per card instance when omitted
admin_lock: true
title: Paper Trail
show_header: true
default_grouping: area
expiring_soon_days: 0
show_archived_toggle: true
haptics: true
height_mode: auto
card_height: 560
admin_control_only: false
```

### YAML Options

| Key | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `card_id` | `string` | Auto-generated | Unique card instance ID used for per-card Live Settings Gear overrides (`localStorage` + `frontend/set_user_data`). |
| `admin_lock` | `boolean` | `true` | Visible only to HA Admins at the top of the Settings Drawer; locks card settings to HA Admins and hides the Settings Gear for non-admin users. |
| `title` | `string` | `"Paper Trail"` | Header title displayed on the file cabinet card. |
| `show_header` | `boolean` | `true` | Show or hide the cabinet header brand block. |
| `default_grouping` | `string` | `"area"` | Default drawer grouping: `"area"` (Home Assistant Areas), `"category"`, or `"status"`. |
| `expiring_soon_days` | `number` | `0` | Per-card Attention Strip lookahead override in days (`0` inherits the integration option, default `60`). |
| `show_archived_toggle` | `boolean` | `true` | Show or hide the Active / Archived filter toggle in the toolbar. |
| `haptics` | `boolean` | `true` | Enable native Home Assistant Companion App haptic feedback (`window` `haptic` events, zero audio). |
| `height_mode` | `string` | `"auto"` | `"auto"` (full-screen on Panel & Cast), `"fullscreen"`, or `"fixed"`. |
| `card_height` | `number` | `560` | Fixed card height in pixels (`320`–`920`, step `20`). |
| `admin_control_only` | `boolean` | `false` | Visible only to HA Admins; restricts create/edit/upload/delete controls to HA Admins. |

---

## Troubleshooting

1. **Can't see `Paper Trail` in the "Add Card" picker (or seeing `"Custom element doesn't exist: paper-trail"` )?**
   - **You likely forgot to add the integration after restarting!** Installing via HACS or copying `<config>/custom_components/paper_trail/` does **not** activate the card by itself. Go to **Settings → Devices & Services → + Add Integration**, search for **Paper Trail**, and click **Submit**. *(Do not manually add `/local/...` dashboard resources—activating the integration serves and registers `/paper_trail_static/paper-trail.js` automatically.)*

2. **`Paper Trail` doesn't appear when searching in `Settings → Devices & Services → + Add Integration`?**
   - **Did you do a full Home Assistant restart?** Go to **Developer Tools → YAML → Restart → Restart Home Assistant** (a *Quick Reload* will not discover new `custom_components/`).
   - **Refresh your browser's cached integration list:** Hard-refresh the **Devices & Services** page (`Ctrl+Shift+R` on Windows/Linux or `Cmd+Shift+R` on macOS).
   - **Check manual folder path & naming:** Confirm `manifest.json` sits directly at `<config>/custom_components/paper_trail/manifest.json` (using underscores `paper_trail`, not nested inside an extra subfolder).

3. **Home Assistant Companion App (iOS / Android) or wall tablet still shows `"Custom element doesn't exist"` or an older version after installing/updating?**
   - Mobile WebViews aggressively cache frontend JS modules. In the Companion App, open **Settings → Companion App → Troubleshooting → Reset Frontend Cache** (or force-close and reopen the app). On desktop browsers, press `Ctrl+Shift+R` / `Cmd+Shift+R`.

4. **Using YAML-mode Lovelace dashboards (`lovelace: mode: yaml`)?**
   - First confirm **Paper Trail** is added under **Settings → Devices & Services**. The integration calls `add_extra_js_url` automatically for YAML mode, but if your setup requires explicit `resources:` entries in `configuration.yaml`, add:
     ```yaml
     url: /paper_trail_static/paper-trail.js
     type: module
     ```

5. **Removed the files in HACS or `custom_components/` first, and now see a `404` console error for `/paper_trail_static/paper-trail.js`?**
   - Deleting the integration entry in **Settings → Devices & Services → Paper Trail → ⋮ → Delete** *before* uninstalling the files automatically removes the Lovelace resource. If you already deleted the files first, open **Settings → Dashboards → ⋮ (top right) → Resources** and delete the leftover `/paper_trail_static/paper-trail.js` entry.

---

## Uninstalling

1. Remove any `custom:paper-trail` cards from your dashboards.
2. Go to **Settings → Devices & Services → Paper Trail → ⋮ → Delete** (automatically cleans up the Lovelace Dashboard Resource, `<config>/.storage/paper_trail`, and `<config>/.storage/paper_trail_media/`).
3. Remove **Paper Trail** in HACS / Marketplace (or delete `<config>/custom_components/paper_trail/`) and restart Home Assistant.

---

## License

Released under the [MIT License](./LICENSE).
