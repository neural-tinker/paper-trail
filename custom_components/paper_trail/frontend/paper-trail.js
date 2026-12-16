/*!
 * Paper Trail (paper-trail)
 * @version 1.0.2
 * @author neural-tinker
 * @license MIT
 * Copyright (c) 2026 neural-tinker
 * Bundled Lovelace card module for Home Assistant custom integration (HACS & HA Marketplace).
 */

const CARD_TAG = "paper-trail";
const EDITOR_TAG = `${CARD_TAG}-editor`;
const ALIAS_CARD_TAG = "paper-trail-card";
const ALIAS_EDITOR_TAG = `${ALIAS_CARD_TAG}-editor`;
const CARD_TITLE = "Paper Trail";
const CARD_VERSION = "1.0.2";
const CARD_DESCRIPTION =
  "Digital purchase file cabinet for household receipts, manuals, warranties, and after-service lookup.";
const CARD_PREFIX = "paper_trail";
const STORAGE_PREFIX = "paper_trail";
const ASSET_BASE_URL = "/paper_trail_static/assets";
const SAVE_DEBOUNCE_MS = 400;
const AUTO_SAVE_DEBOUNCE_MS = 500;
const UNTITLED_PURCHASE_NAME = "Untitled Purchase";

const INLINE_ASSETS = Object.freeze({});

const DEFAULT_CONFIG = Object.freeze({
  type: `custom:${CARD_TAG}`,
  card_id: null,
  title: "Paper Trail",
  show_header: true,
  default_grouping: "area",
  expiring_soon_days: 0,
  show_archived_toggle: true,
  haptics: true,
  height_mode: "auto",
  card_height: 560,
  admin_control_only: false,
});

const CATEGORY_OPTIONS = Object.freeze([
  { value: "appliances", label: "Appliances" },
  { value: "electronics", label: "Electronics" },
  { value: "furniture", label: "Furniture" },
  { value: "home_hvac", label: "Home & HVAC" },
  { value: "tools", label: "Tools" },
  { value: "personal", label: "Personal" },
  { value: "outdoor", label: "Outdoor" },
  { value: "other", label: "Other" },
]);

const CATEGORY_LABELS = Object.freeze(
  Object.fromEntries(CATEGORY_OPTIONS.map((o) => [o.value, o.label]))
);

const DOC_TYPE_OPTIONS = Object.freeze([
  { value: "receipt", label: "Receipt" },
  { value: "warranty", label: "Warranty" },
  { value: "manual", label: "Manual" },
  { value: "serial_plate", label: "Serial Plate" },
  { value: "other", label: "Other" },
]);

const DOC_TYPE_LABELS = Object.freeze(
  Object.fromEntries(DOC_TYPE_OPTIONS.map((o) => [o.value, o.label]))
);

const DATE_TYPE_OPTIONS = Object.freeze([
  { value: "", label: "No tracked deadline" },
  { value: "return_window", label: "Return Window" },
  { value: "extended_warranty", label: "Extended Warranty" },
  { value: "other", label: "Other Deadline" },
]);

const DATE_TYPE_LABELS = Object.freeze({
  return_window: "Return Window",
  extended_warranty: "Extended Warranty",
  other: "Other",
});

const WARRANTY_PROVIDER_OPTIONS = Object.freeze([
  { value: "", label: "Not specified" },
  { value: "manufacturer", label: "Manufacturer" },
  { value: "extended_plan", label: "Extended Plan" },
  { value: "retailer", label: "Retailer" },
  { value: "credit_card", label: "Credit Card" },
  { value: "other", label: "Other" },
]);

const WARRANTY_PROVIDER_LABELS = Object.freeze({
  manufacturer: "Manufacturer",
  extended_plan: "Extended Plan",
  retailer: "Retailer",
  credit_card: "Credit Card",
  other: "Other",
});

const EDITOR_SCHEMA = Object.freeze([
  {
    key: "admin_control_only",
    label: "Admin Control Lock (Admins Only)",
    type: "boolean",
    adminOnly: true,
  },
  {
    key: "title",
    label: "Cabinet Title",
    type: "text",
    placeholder: "Paper Trail",
  },
  {
    key: "show_header",
    label: "Show Cabinet Header",
    type: "boolean",
  },
  {
    key: "default_grouping",
    label: "Default Drawer Grouping",
    type: "select",
    options: [
      { value: "area", label: "Area (Home Assistant Areas)" },
      { value: "category", label: "Category" },
      { value: "status", label: "Status (Active / Archived)" },
    ],
  },
  {
    key: "expiring_soon_days",
    label: "Expiring Soon Override (0 = Integration Default)",
    type: "range",
    min: 0,
    max: 365,
    step: 5,
    unit: "d",
  },
  {
    key: "show_archived_toggle",
    label: "Show Active / Archived Filter",
    type: "boolean",
  },
  {
    key: "haptics",
    label: "Haptic Feedback",
    type: "boolean",
  },
  {
    key: "height_mode",
    label: "Card Height Mode",
    type: "select",
    options: [
      { value: "auto", label: "Auto (Full-Screen on Panel & Cast)" },
      { value: "fullscreen", label: "Always Full-Screen Height" },
      { value: "fixed", label: "Always Fixed Height" },
    ],
  },
  {
    key: "card_height",
    label: "Fixed Card Height",
    type: "range",
    min: 320,
    max: 920,
    step: 20,
    unit: "px",
  },
]);

/* -------------------------------------------------------------------------- */
/* Utility Helpers                                                            */
/* -------------------------------------------------------------------------- */

function deepClone(value) {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (typeof structuredClone === "function") {
    try {
      return structuredClone(value);
    } catch (_) {
      // Fall back to JSON clone
    }
  }
  return JSON.parse(JSON.stringify(value));
}

function generateUniqueCardId() {
  return `${CARD_PREFIX}_${Math.random().toString(36).slice(2, 9)}`;
}

function getStorageKey(cardId) {
  return `${STORAGE_PREFIX}_${cardId || "default"}`;
}

function normalizeCardType(rawType, fallbackTag = CARD_TAG) {
  const s = String(rawType || "").trim();
  if (s === `custom:${ALIAS_CARD_TAG}`) return `custom:${ALIAS_CARD_TAG}`;
  if (s === `custom:${CARD_TAG}`) return `custom:${CARD_TAG}`;
  return `custom:${fallbackTag}`;
}

function computeConfigSignature(config) {
  if (!config || typeof config !== "object") return "";
  const normalized = {
    ...deepClone(DEFAULT_CONFIG),
    ...deepClone(config),
    type: normalizeCardType(config.type),
    card_id: config.card_id || "default",
  };
  const sorted = {};
  for (const key of Object.keys(normalized).sort()) {
    sorted[key] = normalized[key];
  }
  return JSON.stringify(sorted);
}

function parseOverrideEnvelope(rawEntry, expectedBaseSig = null) {
  if (!rawEntry || typeof rawEntry !== "object") return null;
  if (rawEntry.config && typeof rawEntry.config === "object") {
    if (
      expectedBaseSig &&
      typeof rawEntry.base_sig === "string" &&
      rawEntry.base_sig.length > 0 &&
      rawEntry.base_sig !== expectedBaseSig
    ) {
      return null;
    }
    return {
      base_sig: typeof rawEntry.base_sig === "string" ? rawEntry.base_sig : "",
      updated_at: Number(rawEntry.updated_at) || 0,
      config: deepClone(rawEntry.config),
    };
  }
  return {
    base_sig: "",
    updated_at: 0,
    config: deepClone(rawEntry),
  };
}

function readLocalConfigOverride(cardId, expectedBaseSig = null) {
  try {
    const key = getStorageKey(cardId);
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const envelope = parseOverrideEnvelope(parsed, expectedBaseSig);
    if (!envelope && parsed && typeof parsed === "object" && parsed.base_sig) {
      window.localStorage.removeItem(key);
    }
    return envelope;
  } catch (_) {
    return null;
  }
}

function writeLocalConfigOverride(cardId, config, baseSig = "", updatedAt = Date.now()) {
  const envelope = {
    base_sig: baseSig || "",
    updated_at: Number(updatedAt) || Date.now(),
    config: deepClone(config),
  };
  try {
    window.localStorage.setItem(getStorageKey(cardId), JSON.stringify(envelope));
  } catch (_) {
    // Ignore private-browsing quota restrictions
  }
  return envelope;
}

function clearLocalConfigOverride(cardId) {
  try {
    window.localStorage.removeItem(getStorageKey(cardId));
  } catch (_) {
    // Ignore storage errors
  }
}

function clearUserConfigOverride(hass, cardId) {
  clearLocalConfigOverride(cardId);
  if (hass && typeof hass.callWS === "function") {
    Promise.resolve(
      hass.callWS({
        type: "frontend/set_user_data",
        key: getStorageKey(cardId),
        value: null,
      })
    ).catch(() => {});
  }
}

function makeOpId() {
  return `op_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function todayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function computeDaysUntil(isoDateStr) {
  if (typeof isoDateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(isoDateStr.trim())) {
    return null;
  }
  const [y, m, d] = isoDateStr.trim().split("-").map(Number);
  const target = new Date(y, m - 1, d, 0, 0, 0, 0);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

function formatDeadlineCountdown(daysUntil) {
  if (daysUntil === null || !Number.isFinite(daysUntil)) return "";
  if (daysUntil === 0) return "Expires today";
  if (daysUntil === 1) return "1d left";
  if (daysUntil > 1) return `${daysUntil}d left`;
  const ago = Math.abs(daysUntil);
  return ago === 1 ? "Expired 1d ago" : `Expired ${ago}d ago`;
}

function formatByteSize(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "0 B";
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function formatCurrencyAmount(price, currencyCode = "USD", locale = undefined) {
  if (price === null || price === undefined || price === "") return "";
  const num = Number(price);
  if (!Number.isFinite(num)) return "";
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: String(currencyCode || "USD").toUpperCase(),
    }).format(num);
  } catch (_) {
    return `${num.toFixed(2)} ${String(currencyCode || "USD")}`;
  }
}

function sanitizeTelHref(rawPhone) {
  if (typeof rawPhone !== "string") return "";
  const cleaned = rawPhone.replace(/[^0-9+*#,;-]/g, "").trim();
  return cleaned ? `tel:${cleaned}` : "";
}

function sanitizeHttpUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return "";
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
  } catch (_) {
    return "";
  }
  return "";
}

function createEl(tag, className = "", text = null) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== null && text !== undefined) {
    el.textContent = String(text);
  }
  return el;
}

const SVG_NS = "http://www.w3.org/2000/svg";

const MDI_FALLBACK_PATHS = Object.freeze({
  "mdi:file-plus-outline":
    "M14 2H6C4.89 2 4 2.89 4 4V20C4 21.11 4.89 22 6 22H13.81C13.28 21.09 13 20.05 13 19C13 18.67 13.03 18.33 13.08 18H6V4H13V9H18V13.08C18.33 13.03 18.67 13 19 13C19.34 13 19.67 13.03 20 13.08V8L14 2M18 15V18H15V20H18V23H20V20H23V18H20V15H18Z",
  "mdi:close":
    "M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z",
  "mdi:eye-outline":
    "M12,9A3,3 0 0,1 15,12A3,3 0 0,1 12,15A3,3 0 0,1 9,12A3,3 0 0,1 12,9M12,4.5C17,4.5 21.27,7.61 23,12C21.27,16.39 17,19.5 12,19.5C7,19.5 2.73,16.39 1,12C2.73,7.61 7,4.5 12,4.5M3.18,12C4.83,15.36 8.24,17.5 12,17.5C15.76,17.5 19.17,15.36 20.82,12C19.17,8.64 15.76,6.5 12,6.5C8.24,6.5 4.83,8.64 3.18,12Z",
  "mdi:pencil-outline":
    "M14.06,9L15,9.94L5.92,19H5V18.08L14.06,9M17.66,3C17.41,3 17.15,3.1 16.96,3.29L15.13,5.12L18.88,8.87L20.71,7.04C21.1,6.65 21.1,6 20.71,5.63L18.37,3.29C18.17,3.09 17.92,3 17.66,3M14.06,6.19L3,17.25V21H6.75L17.81,9.94L14.06,6.19Z",
  "mdi:delete-outline":
    "M6,19A2,2 0 0,0 8,21H16A2,2 0 0,0 18,19V7H6V19M8,9H16V19H8V9M15.5,4L14.5,3H9.5L8.5,4H5V6H19V4H15.5Z",
  "mdi:delete-forever":
    "M6,19A2,2 0 0,0 8,21H16A2,2 0 0,0 18,19V7H6V19M8.46,11.88L9.87,10.47L12,12.59L14.12,10.47L15.53,11.88L13.41,14L15.53,16.12L14.12,17.53L12,15.41L9.88,17.53L8.47,16.12L10.59,14L8.46,11.88M15.5,4L14.5,3H9.5L8.5,4H5V6H19V4H15.5Z",
  "mdi:content-save-outline":
    "M17 3H5C3.89 3 3 3.9 3 5V19C3 20.1 3.89 21 5 21H19C20.1 21 21 20.1 21 19V7L17 3M19 19H5V5H16.17L19 7.83V19M12 12C10.34 12 9 13.34 9 15S10.34 18 12 18 15 16.66 15 15 13.66 12 12 12M6 6H15V10H6V6Z",
  "mdi:upload":
    "M9,16V10H5L12,3L19,10H15V16H9M5,20V18H19V20H5Z",
  "mdi:archive-arrow-down-outline":
    "M20 21H4V10H6V19H18V10H20V21M3 3H21V9H3V3M5 5V7H19V5M10.5 11V14H8L12 18L16 14H13.5V11",
  "mdi:archive-arrow-up-outline":
    "M20 21H4V10H6V19H18V10H20V21M3 3H21V9H3V3M5 5V7H19V5M10.5 17V14H8L12 10L16 14H13.5V17",
  "mdi:magnify-minus-outline":
    "M15.5,14H14.71L14.43,13.73C15.41,12.59 16,11.11 16,9.5A6.5,6.5 0 0,0 9.5,3A6.5,6.5 0 0,0 3,9.5A6.5,6.5 0 0,0 9.5,16C11.11,16 12.59,15.41 13.73,14.43L14,14.71V15.5L19,20.5L20.5,19L15.5,14M9.5,14C7,14 5,12 5,9.5C5,7 7,5 9.5,5C12,5 14,7 14,9.5C14,12 12,14 9.5,14M7,9H12V10H7V9Z",
  "mdi:magnify-plus-outline":
    "M15.5,14L20.5,19L19,20.5L14,15.5V14.71L13.73,14.43C12.59,15.41 11.11,16 9.5,16A6.5,6.5 0 0,1 3,9.5A6.5,6.5 0 0,1 9.5,3A6.5,6.5 0 0,1 16,9.5C16,11.11 15.41,12.59 14.43,13.73L14.71,14H15.5M9.5,14C12,14 14,12 14,9.5C14,7 12,5 9.5,5C7,5 5,7 5,9.5C5,12 7,14 9.5,14M12,10H10V12H9V10H7V9H9V7H10V9H12V10Z",
  "mdi:arrow-expand-horizontal":
    "M9,11H15V8L19,12L15,16V13H9V16L5,12L9,8V11M2,20V4H4V20H2M20,20V4H22V20H20Z",
  "mdi:fit-to-page-outline":
    "M20 2H4C2.9 2 2 2.9 2 4V20C2 21.1 2.9 22 4 22H20C21.1 22 22 21.1 22 20V4C22 2.9 21.1 2 20 2M20 20H4V4H20V20M6 6H11V8H8V11H6V6M18 18H13V16H16V13H18V18M18 11H16V8H13V6H18V11M8 13V16H11V18H6V13H8Z",
  "mdi:open-in-new":
    "M14,3V5H17.59L7.76,14.83L9.17,16.24L19,6.41V10H21V3M19,19H5V5H12V3H5C3.89,3 3,3.9 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V12H19V19Z",
});

function createMdiIcon(icon, sizePx = 21) {
  if (typeof customElements !== "undefined" && customElements.get("ha-icon")) {
    const haIcon = document.createElement("ha-icon");
    haIcon.setAttribute("icon", icon);
    haIcon.setAttribute("aria-hidden", "true");
    haIcon.style.setProperty("--mdc-icon-size", `${sizePx}px`);
    return haIcon;
  }
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.style.width = `${sizePx}px`;
  svg.style.height = `${sizePx}px`;
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", MDI_FALLBACK_PATHS[icon] || MDI_FALLBACK_PATHS["mdi:eye-outline"]);
  svg.appendChild(path);
  return svg;
}

function createIconBtn({
  icon,
  label,
  variant = "secondary",
  size = "normal",
  haptic = "light",
  role = "",
}) {
  const btn = createEl("button", `icon-btn icon-btn-${variant}`);
  btn.type = "button";
  btn.dataset.size = size;
  if (haptic) {
    btn.dataset.haptic = haptic;
  }
  if (role) {
    btn.dataset.role = role;
  }
  btn.setAttribute("aria-label", label);
  btn.title = label;
  const iconPx = size === "sm" ? 17 : size === "lg" ? 22 : 21;
  btn.appendChild(createMdiIcon(icon, iconPx));
  return btn;
}

/**
 * Companion App Haptics (`window` `CustomEvent("haptic")`, zero audio).
 */
const VALID_HAPTIC_TYPES = Object.freeze(
  new Set(["light", "medium", "heavy", "selection", "success", "warning", "failure"])
);
const HAPTIC_SELECTION_THROTTLE_MS = 50;
const HAPTIC_PENDING_DEFAULT_TTL_MS = 8000;

function isHapticTargetDisabled(el) {
  if (!el || typeof el !== "object") return true;
  if (el.disabled === true) return true;
  if (typeof el.matches === "function" && el.matches(":disabled")) return true;
  if (typeof el.getAttribute === "function" && el.getAttribute("aria-disabled") === "true") {
    return true;
  }
  if (typeof el.closest === "function" && el.closest("[disabled], [aria-disabled='true']")) {
    return true;
  }
  return false;
}

function dispatchCompanionHaptic(type = "light") {
  if (typeof window === "undefined" || !VALID_HAPTIC_TYPES.has(type)) return;
  window.dispatchEvent(new CustomEvent("haptic", { detail: type }));
}

function resolveAssetUrl(relativePath, hass = null) {
  const clean = String(relativePath || "").replace(/^\/+/, "");
  if (clean && Object.prototype.hasOwnProperty.call(INLINE_ASSETS, clean)) {
    return INLINE_ASSETS[clean];
  }

  try {
    if (
      typeof import.meta !== "undefined" &&
      import.meta.url &&
      /^https?:/i.test(import.meta.url) &&
      /\/(?:hacsfiles|local\/community|[a-z0-9_]+_static)\//i.test(import.meta.url)
    ) {
      const moduleDir = new URL("./", import.meta.url);
      return clean ? new URL(`assets/${clean}`, moduleDir).href : new URL("assets", moduleDir).href;
    }
  } catch (_) {
    // Fall through to canonical asset resolution
  }

  const canonicalPath = clean ? `${ASSET_BASE_URL}/${clean}` : ASSET_BASE_URL;

  if (hass && typeof hass.hassUrl === "function") {
    try {
      const resolved = hass.hassUrl(canonicalPath);
      if (typeof resolved === "string" && resolved.length > 0) {
        return resolved;
      }
    } catch (_) {
      // Fall through
    }
  }

  if (typeof hass?.auth?.data?.hassUrl === "string" && hass.auth.data.hassUrl.length > 0) {
    try {
      return new URL(canonicalPath, hass.auth.data.hassUrl).href;
    } catch (_) {
      // Fall through
    }
  }

  try {
    if (
      typeof import.meta !== "undefined" &&
      import.meta.url &&
      /^https?:/i.test(import.meta.url)
    ) {
      return new URL(canonicalPath, import.meta.url).href;
    }
  } catch (_) {
    // Ignore non-HTTP module URLs
  }

  return canonicalPath;
}

function resolveBackendPath(pathOrUrl, hass = null) {
  const raw = String(pathOrUrl || "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw) || /^data:/i.test(raw) || /^blob:/i.test(raw)) {
    return raw;
  }
  if (hass && typeof hass.hassUrl === "function") {
    try {
      const resolved = hass.hassUrl(raw);
      if (typeof resolved === "string" && resolved.length > 0) return resolved;
    } catch (_) {
      // Fall through
    }
  }
  if (typeof hass?.auth?.data?.hassUrl === "string" && hass.auth.data.hassUrl.length > 0) {
    try {
      return new URL(raw, hass.auth.data.hassUrl).href;
    } catch (_) {
      // Fall through
    }
  }
  return raw;
}

/* -------------------------------------------------------------------------- */
/* Shared Visual Settings Editor (`<paper-trail-editor>`)                     */
/* -------------------------------------------------------------------------- */

class PaperTrailEditor extends HTMLElement {
  constructor(defaultTag = CARD_TAG) {
    super();
    this._defaultTag = defaultTag;
    this.attachShadow({ mode: "open" });
    this._config = {
      ...deepClone(DEFAULT_CONFIG),
      type: `custom:${defaultTag}`,
    };
    this._hass = null;
    this._lovelace = null;
    this._rendered = false;
    this._hapticsBound = false;
    this._lastSelectionHaptic = 0;
  }

  _initHaptics() {
    if (this._hapticsBound || !this.shadowRoot) return;
    this._hapticsBound = true;
    this.shadowRoot.addEventListener(
      "click",
      (e) => {
        if (e.__forgeHapticHandled) return;
        const el = e.composedPath().find((n) => n?.dataset?.haptic);
        if (!el || isHapticTargetDisabled(el)) return;
        e.__forgeHapticHandled = true;
        this._haptic(el.dataset.haptic);
      },
      { capture: true }
    );
  }

  _haptic(type = "light") {
    if (this._config?.haptics === false) return;
    if (typeof document !== "undefined" && document.hidden) return;
    if (!VALID_HAPTIC_TYPES.has(type)) return;
    if (type === "selection") {
      const now = typeof performance !== "undefined" ? performance.now() : Date.now();
      if (now - (this._lastSelectionHaptic || 0) < HAPTIC_SELECTION_THROTTLE_MS) return;
      this._lastSelectionHaptic = now;
    }
    dispatchCompanionHaptic(type);
  }

  set hass(hass) {
    const prevIsAdmin = this._hass?.user?.is_admin;
    this._hass = hass;
    if (this._rendered && prevIsAdmin !== hass?.user?.is_admin) {
      this._syncAdminVisibility();
    }
  }

  get hass() {
    return this._hass;
  }

  set lovelace(lovelace) {
    this._lovelace = lovelace;
  }

  get lovelace() {
    return this._lovelace;
  }

  setConfig(config) {
    const incoming = deepClone(config || {});
    this._config = {
      ...deepClone(DEFAULT_CONFIG),
      ...incoming,
      type: normalizeCardType(incoming.type, this._defaultTag),
      card_id: incoming.card_id || this._config.card_id || null,
    };

    if (!this._rendered) {
      this._buildDOM();
    }
    this._syncAdminVisibility();
    this._syncControlsFromConfig();
  }

  _syncAdminVisibility() {
    if (!this._rendered) return;
    const isAdmin = this._hass?.user?.is_admin === true;
    for (const row of this.shadowRoot.querySelectorAll('[data-admin-only="true"]')) {
      row.hidden = !isAdmin;
      row.style.display = isAdmin ? "" : "none";
    }
  }

  _buildDOM() {
    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
          box-sizing: border-box;
          font-family: var(--ha-font-family-body, var(--paper-font-body1_-_font-family, Roboto, Noto, system-ui, -apple-system, sans-serif));
          color: var(--primary-text-color, #212121);
        }
        .editor-root {
          display: flex;
          flex-direction: column;
          gap: 14px;
          padding: 4px 0;
        }
        .control-row {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .control-row.inline {
          flex-direction: row;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }
        .control-row[hidden] {
          display: none !important;
        }
        .control-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 13px;
          font-weight: 500;
          color: var(--primary-text-color, #212121);
        }
        .value-badge {
          font-variant-numeric: tabular-nums;
          font-size: 11.5px;
          font-weight: 600;
          padding: 2px 8px;
          border-radius: 999px;
          background: var(--secondary-background-color, rgba(3, 169, 244, 0.12));
          background: color-mix(in srgb, var(--primary-color, #03a9f4) 12%, transparent);
          color: var(--primary-text-color, #212121);
        }
        input[type="text"],
        select {
          width: 100%;
          box-sizing: border-box;
          padding: 8px 10px;
          border-radius: 8px;
          border: 1px solid var(--input-idle-line-color, var(--divider-color, rgba(0, 0, 0, 0.22)));
          background: var(--ha-card-background, var(--card-background-color, #ffffff));
          color: var(--primary-text-color, #212121);
          font-size: 13px;
          outline: none;
        }
        input[type="text"]:focus,
        select:focus {
          border-color: var(--primary-color, #03a9f4);
        }
        input[type="text"]:focus-visible,
        select:focus-visible,
        input[type="range"]:focus-visible,
        input[type="checkbox"]:focus-visible,
        .reset-btn:focus-visible {
          outline: 2px solid var(--primary-color, #03a9f4);
          outline-offset: 2px;
        }
        input[type="range"] {
          width: 100%;
          accent-color: var(--primary-color, #03a9f4);
          cursor: pointer;
        }
        input[type="checkbox"] {
          width: 18px;
          height: 18px;
          accent-color: var(--primary-color, #03a9f4);
          cursor: pointer;
          flex-shrink: 0;
        }
        .editor-footer {
          display: flex;
          justify-content: flex-end;
          padding-top: 10px;
          margin-top: 6px;
          border-top: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
        }
        .reset-btn {
          appearance: none;
          border: 1px solid var(--error-color, #db4437);
          border-color: color-mix(in srgb, var(--error-color, #db4437) 45%, transparent);
          background: rgba(219, 68, 55, 0.1);
          background: color-mix(in srgb, var(--error-color, #db4437) 10%, transparent);
          color: var(--error-color, #db4437);
          border-radius: 8px;
          padding: 7px 12px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
        }
        .reset-btn:hover {
          background: rgba(219, 68, 55, 0.18);
          background: color-mix(in srgb, var(--error-color, #db4437) 18%, transparent);
        }
      </style>
      <div class="editor-root" data-role="editor-controls"></div>
      <div class="editor-footer">
        <button type="button" class="reset-btn" data-role="reset-defaults" data-haptic="heavy">
          Reset to Defaults
        </button>
      </div>
    `;

    this._initHaptics();

    const container = this.shadowRoot.querySelector('[data-role="editor-controls"]');

    for (const field of EDITOR_SCHEMA) {
      const row = document.createElement("div");
      row.className = field.type === "boolean" ? "control-row inline" : "control-row";
      if (field.adminOnly) {
        row.dataset.adminOnly = "true";
      }

      if (field.type === "boolean") {
        const label = document.createElement("label");
        label.className = "control-header";
        label.setAttribute("for", `ctrl-${field.key}`);
        label.textContent = field.label;

        const input = document.createElement("input");
        input.type = "checkbox";
        input.id = `ctrl-${field.key}`;
        input.dataset.key = field.key;
        if (field.key !== "haptics") {
          input.dataset.haptic = "light";
        }
        input.addEventListener("change", () => {
          this._updateField(field.key, input.checked);
          if (field.key === "haptics" && input.checked) {
            this._haptic("light");
          }
          if (
            field.key === "admin_control_only" &&
            this._hass?.user?.is_admin === true &&
            typeof this._hass?.callWS === "function"
          ) {
            Promise.resolve(
              this._hass.callWS({
                type: "paper_trail/mutate",
                action: "update_global_settings",
                payload: { admin_control_only: input.checked },
                op_id: makeOpId(),
              })
            ).catch(() => {});
          }
        });

        row.append(label, input);
      } else if (field.type === "range") {
        const header = document.createElement("div");
        header.className = "control-header";

        const label = document.createElement("label");
        label.setAttribute("for", `ctrl-${field.key}`);
        label.textContent = field.label;

        const badge = document.createElement("span");
        badge.className = "value-badge";
        badge.dataset.badgeFor = field.key;

        header.append(label, badge);

        const input = document.createElement("input");
        input.type = "range";
        input.id = `ctrl-${field.key}`;
        input.dataset.key = field.key;
        input.min = String(field.min ?? 0);
        input.max = String(field.max ?? 100);
        input.step = String(field.step ?? 1);
        input.addEventListener("input", () => {
          const numericVal = Number(input.value);
          badge.textContent = this._formatRangeBadge(field, numericVal);
          if (String(numericVal) !== input.dataset.lastStepVal) {
            input.dataset.lastStepVal = String(numericVal);
            this._haptic("selection");
          }
          this._updateField(field.key, numericVal);
        });

        row.append(header, input);
      } else if (field.type === "select") {
        const header = document.createElement("div");
        header.className = "control-header";
        const label = document.createElement("label");
        label.setAttribute("for", `ctrl-${field.key}`);
        label.textContent = field.label;
        header.append(label);

        const select = document.createElement("select");
        select.id = `ctrl-${field.key}`;
        select.dataset.key = field.key;
        for (const opt of field.options || []) {
          const optionEl = document.createElement("option");
          optionEl.value = opt.value;
          optionEl.textContent = opt.label;
          select.appendChild(optionEl);
        }
        select.addEventListener("change", () => {
          this._haptic("selection");
          this._updateField(field.key, select.value);
        });

        row.append(header, select);
      } else {
        const header = document.createElement("div");
        header.className = "control-header";
        const label = document.createElement("label");
        label.setAttribute("for", `ctrl-${field.key}`);
        label.textContent = field.label;
        header.append(label);

        const input = document.createElement("input");
        input.type = "text";
        input.id = `ctrl-${field.key}`;
        input.dataset.key = field.key;
        input.placeholder = field.placeholder || "";
        input.addEventListener("input", () => {
          this._updateField(field.key, input.value);
        });

        row.append(header, input);
      }

      container.appendChild(row);
    }

    const resetBtn = this.shadowRoot.querySelector('[data-role="reset-defaults"]');
    resetBtn.addEventListener("click", () => {
      this._resetToDefaults();
    });

    this._rendered = true;
    this._syncAdminVisibility();
  }

  _formatRangeBadge(field, val) {
    const n = Number(val ?? 0);
    if (field.key === "expiring_soon_days" && n <= 0) {
      return "Auto";
    }
    return `${n}${field.unit || ""}`;
  }

  _syncControlsFromConfig() {
    if (!this._rendered) return;

    for (const field of EDITOR_SCHEMA) {
      const control = this.shadowRoot.querySelector(`[data-key="${field.key}"]`);
      if (!control) continue;

      const val = this._config[field.key] ?? DEFAULT_CONFIG[field.key];
      if (field.type === "boolean") {
        control.checked = Boolean(val);
      } else {
        if (this.shadowRoot.activeElement !== control) {
          control.value = String(val ?? "");
        }
        if (field.type === "range") {
          control.dataset.lastStepVal = String(val ?? "");
        }
      }

      const badge = this.shadowRoot.querySelector(`[data-badge-for="${field.key}"]`);
      if (badge) {
        badge.textContent =
          field.type === "range" ? this._formatRangeBadge(field, val) : String(val ?? "");
      }
    }
  }

  _updateField(key, value) {
    const nextConfig = {
      ...deepClone(this._config),
      [key]: value,
      type: normalizeCardType(this._config?.type, this._defaultTag),
    };
    this._config = nextConfig;
    this._emitConfigChanged(nextConfig);
  }

  _resetToDefaults() {
    const preservedCardId = this._config?.card_id || generateUniqueCardId();
    const resetConfig = {
      ...deepClone(DEFAULT_CONFIG),
      type: normalizeCardType(this._config?.type, this._defaultTag),
      card_id: preservedCardId,
    };
    this._config = resetConfig;
    this._syncControlsFromConfig();
    this._emitConfigChanged(resetConfig);
  }

  _emitConfigChanged(updatedConfig) {
    if (this.dataset.role !== "live-editor" && this.dataset.liveDrawer !== "true") {
      clearUserConfigOverride(this._hass, updatedConfig.card_id || "default");
    }

    this.dispatchEvent(
      new CustomEvent("config-changed", {
        detail: { config: deepClone(updatedConfig) },
        bubbles: true,
        composed: true,
      })
    );
  }
}

class PaperTrailCardAliasEditor extends PaperTrailEditor {
  constructor() {
    super(ALIAS_CARD_TAG);
  }
}

/* -------------------------------------------------------------------------- */
/* Main Bundled Custom Card (`<paper-trail>` & `<paper-trail-card>`)          */
/* -------------------------------------------------------------------------- */

class PaperTrailElement extends HTMLElement {
  static generateCardId() {
    return generateUniqueCardId();
  }

  static getConfigElement() {
    return document.createElement(EDITOR_TAG);
  }

  static getStubConfig() {
    return {
      ...deepClone(DEFAULT_CONFIG),
      type: `custom:${CARD_TAG}`,
      card_id: PaperTrailElement.generateCardId(),
    };
  }

  constructor(defaultTag = CARD_TAG, editorTag = EDITOR_TAG) {
    super();
    this._defaultTag = defaultTag;
    this._editorTag = editorTag;
    this.attachShadow({ mode: "open" });

    this._config = {
      ...deepClone(DEFAULT_CONFIG),
      type: `custom:${defaultTag}`,
    };
    this._baseConfig = deepClone(this._config);
    this._baseSig = "";
    this._localOverrideUpdatedAt = 0;
    this._hydratedUserDataKey = null;
    this._hydratingUserDataKey = null;

    this._hass = null;
    this._isPanel = false;
    this._editPreview = false;
    this._pickerPreviewMode = false;
    this._drawerOpen = false;
    this._domBuilt = false;
    this._hapticsBound = false;
    this._lastSelectionHaptic = 0;
    this._pendingHaptics = new Map();

    // Backend state
    this._backendHydrated = false;
    this._backendError = "";
    this._wsUnsub = null;
    this._wsSubscribing = false;
    this._wsSubscribedUserId = null;
    this._purchases = [];
    this._retailers = [];
    this._integrationOptions = {
      expiring_soon_days: 60,
      max_upload_mb: 25,
      resize_images: true,
      max_image_dimension: 2000,
      signed_url_ttl_seconds: 300,
    };
    this._globalSettings = { admin_control_only: false };
    this._currency = "USD";

    // View & modal UI state
    this._searchQuery = "";
    this._groupingOverride = null;
    this._statusView = "active";
    this._collapsedGroups = new Set();
    this._activePurchaseId = null;
    this._confirmDeletePurchaseId = null;
    this._confirmDeleteAttachmentId = null;
    this._editingAttachmentId = null;
    this._copiedSerialToast = false;
    this._noticeText = "";
    this._noticeKind = "info";
    this._modalPointerDownLayer = null;

    // Add/Edit Purchase modal & auto-save state
    this._purchaseModalOpen = false;
    this._purchaseModalMode = "create";
    this._purchaseFormOriginal = null;
    this._createdDuringSessionId = null;
    this._purchaseFormDirty = false;
    this._purchaseAutoSaveTimer = null;
    this._purchaseAutoSaveInFlight = null;
    this._purchaseAutoSaveQueued = false;
    this._purchaseAutoSaveModifiedExisting = false;
    this._purchaseAutoSaveState = "";
    this._purchaseFormError = "";
    this._purchaseFormSaving = false;
    this._purchaseFormDraft = null;

    // Upload form state inside detail modal
    this._uploadPanelOpen = false;
    this._uploadError = "";
    this._uploadBusy = false;

    // Document viewer modal state
    this._viewerOpen = false;
    this._viewerAttachment = null;
    this._viewerPurchaseId = null;
    this._viewerSignedUrl = "";
    this._viewerScale = 1;
    this._viewerFitScale = 1;
    this._viewerFitWidthScale = 1;
    this._viewerMinScale = 0.05;
    this._viewerMaxScale = 8;
    this._viewerNatW = 0;
    this._viewerNatH = 0;
    this._viewerMode = "fit-all";
    this._viewerRetriedSign = false;

    // Lifecycle timers & observers
    this._layoutRafId = null;
    this._resizeObserver = null;
    this._saveDebounceTimer = null;
    this._postLayoutTimer = null;
    this._toastTimer = null;
    this._holdTimer = null;
    this._boundWindowResize = () => this._handleViewportEnvironmentChange();
    this._boundVisibilityChange = () => this._handleVisibilityChange();

    this._resolveAssetUrl = (relPath) => resolveAssetUrl(relPath, this._hass);
  }

  set isPanel(value) {
    const next = Boolean(value);
    if (this._isPanel !== next) {
      this._isPanel = next;
      if (this.isConnected && !this._pickerPreviewMode) {
        this._applyConfigToView();
      }
    }
  }

  get isPanel() {
    return this._isPanel;
  }

  set preview(value) {
    const next = Boolean(value);
    if (this._editPreview !== next) {
      this._editPreview = next;
      if (this.isConnected && !this._pickerPreviewMode) {
        this._handleViewportEnvironmentChange();
      }
    }
  }

  get preview() {
    return this._editPreview;
  }

  setConfig(config) {
    if (!config || typeof config !== "object") {
      throw new Error(`${CARD_TITLE}: Invalid configuration provided.`);
    }

    const clonedIncoming = deepClone(config);
    const resolvedCardId = clonedIncoming.card_id || this._config?.card_id || "default";
    const resolvedType = normalizeCardType(clonedIncoming.type, this._defaultTag);

    this._baseConfig = {
      ...deepClone(DEFAULT_CONFIG),
      ...clonedIncoming,
      type: resolvedType,
      card_id: resolvedCardId,
    };

    const nextBaseSig = computeConfigSignature(this._baseConfig);
    if (this._baseSig && this._baseSig !== nextBaseSig) {
      this._hydratedUserDataKey = null;
    }
    this._baseSig = nextBaseSig;

    const inEditDialog = this._editPreview || (this.isConnected && this._isInsideEditDialog());
    const localEnv = inEditDialog
      ? null
      : readLocalConfigOverride(resolvedCardId, this._baseSig);
    this._localOverrideUpdatedAt = localEnv ? localEnv.updated_at : 0;

    const prevDefaultGrouping = this._config?.default_grouping;
    this._config = {
      ...deepClone(this._baseConfig),
      ...(localEnv?.config || {}),
      type: resolvedType,
      card_id: resolvedCardId,
    };
    if (prevDefaultGrouping !== this._config.default_grouping) {
      this._groupingOverride = null;
    }

    if (!this._domBuilt) {
      this._buildShadowDOM();
    }

    if (this.isConnected) {
      this._pickerPreviewMode = this._isInsideCardPicker();
      this.dataset.pickerPreview = String(this._pickerPreviewMode);
      if (this._pickerPreviewMode) {
        this._applyPickerPreviewMode();
      } else {
        this._applyConfigToView();
        this._hydrateUserConfigFromHass();
      }
    }

    const liveEditor = this.shadowRoot.querySelector('[data-role="live-editor"]');
    if (liveEditor && typeof liveEditor.setConfig === "function") {
      liveEditor.setConfig(this._config);
    }
  }

  set hass(hass) {
    const prevHass = this._hass;
    this._hass = hass;
    const liveEditor = this.shadowRoot?.querySelector('[data-role="live-editor"]');
    if (liveEditor) {
      liveEditor.hass = hass;
    }
    if (!this.isConnected || this._pickerPreviewMode) {
      return;
    }

    const areasChanged = prevHass?.areas !== hass?.areas;
    const currencyChanged = prevHass?.config?.currency !== hass?.config?.currency;
    const userChanged =
      !prevHass ||
      prevHass.user?.id !== hass?.user?.id ||
      prevHass.user?.is_admin !== hass?.user?.is_admin;

    if (currencyChanged && hass?.config?.currency && !this._backendHydrated) {
      this._currency = hass.config.currency;
    }

    if (userChanged) {
      this._hydrateUserConfigFromHass();
      this._ensureBackendSubscription();
    } else if (!this._wsUnsub && !this._wsSubscribing) {
      this._ensureBackendSubscription();
    }

    if (areasChanged || currencyChanged || userChanged) {
      this._renderCabinetContent();
    }

    if (this._domBuilt && String(this._isFullHeightActive()) !== this.dataset.fullscreen) {
      this._handleViewportEnvironmentChange();
    }
  }

  get hass() {
    return this._hass;
  }

  getCardSize() {
    return Math.max(1, Math.round(this._getCardHeight() / 50));
  }

  getGridOptions() {
    return {
      columns: 12,
      min_columns: 6,
      rows: 9,
      min_rows: 5,
    };
  }

  connectedCallback() {
    if (!this._domBuilt) {
      this._buildShadowDOM();
    }

    this._pickerPreviewMode = this._isInsideCardPicker();
    this.dataset.pickerPreview = String(this._pickerPreviewMode);

    if (this._pickerPreviewMode) {
      this._applyPickerPreviewMode();
      return;
    }

    if ((this._editPreview || this._isInsideEditDialog()) && this._baseConfig) {
      this._localOverrideUpdatedAt = 0;
      this._config = deepClone(this._baseConfig);
    }

    this._setupResizeObserver();
    this._applyConfigToView();
    this._hydrateUserConfigFromHass();
    this._ensureBackendSubscription();

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this._boundVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("resize", this._boundWindowResize, { passive: true });
      this._layoutRafId = window.requestAnimationFrame(() => {
        this._layoutRafId = null;
        if (this.isConnected && !this._pickerPreviewMode) {
          this._handleViewportEnvironmentChange();
        }
      });
      this._postLayoutTimer = setTimeout(() => {
        this._postLayoutTimer = null;
        if (this.isConnected && !this._pickerPreviewMode) {
          this._handleViewportEnvironmentChange();
        }
      }, 150);
    }
  }

  disconnectedCallback() {
    this._teardownBackendSubscription();
    this._pendingHaptics.clear();
    this._clearHoldTimer();

    if (this._layoutRafId !== null && typeof window !== "undefined") {
      window.cancelAnimationFrame(this._layoutRafId);
      this._layoutRafId = null;
    }
    if (this._toastTimer) {
      clearTimeout(this._toastTimer);
      this._toastTimer = null;
    }
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this._boundVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("resize", this._boundWindowResize);
    }
    if (this._postLayoutTimer) {
      clearTimeout(this._postLayoutTimer);
      this._postLayoutTimer = null;
    }
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    if (this._saveDebounceTimer) {
      clearTimeout(this._saveDebounceTimer);
      this._saveDebounceTimer = null;
      this._persistUserConfigOverride();
    }
    if (this._purchaseAutoSaveTimer) {
      clearTimeout(this._purchaseAutoSaveTimer);
      this._purchaseAutoSaveTimer = null;
      if (this._purchaseFormDirty) {
        this._runPurchaseAutoSave();
      }
    }
  }

  _handleVisibilityChange() {
    if (!this.isConnected || this._pickerPreviewMode) return;
    if (typeof document !== "undefined" && !document.hidden) {
      if (this._viewerOpen && this._viewerPurchaseId && this._viewerAttachment?.id) {
        this._refreshViewerSignedUrl();
      }
      if (!this._wsUnsub && !this._wsSubscribing) {
        this._ensureBackendSubscription();
      }
    }
  }

  _setupResizeObserver() {
    if (this._resizeObserver || typeof ResizeObserver === "undefined") return;
    const viewport = this.shadowRoot?.querySelector('[data-role="viewport"]');
    if (!viewport) return;
    this._resizeObserver = new ResizeObserver(() => {
      if (this.isConnected && !this._pickerPreviewMode && this._isFullHeightActive()) {
        this._applyFullscreenHeight(viewport);
      }
    });
    this._resizeObserver.observe(this);
  }

  /* -------------- Card Picker, Panel & Google Cast Helpers ----------------- */

  _getCardHeight() {
    const raw = Number(this._config.card_height ?? DEFAULT_CONFIG.card_height);
    if (!Number.isFinite(raw)) return DEFAULT_CONFIG.card_height;
    return Math.min(920, Math.max(320, raw));
  }

  _isInsideCardPicker() {
    let node = this;
    while (node) {
      const tag = node.tagName ? node.tagName.toUpperCase() : "";
      if (tag === "HUI-CARD-PICKER" || tag.endsWith("-CARD-PICKER")) {
        return true;
      }
      const root = typeof node.getRootNode === "function" ? node.getRootNode() : null;
      if (node.parentElement) {
        node = node.parentElement;
      } else if (root && root !== document && root.host) {
        node = root.host;
      } else {
        node = null;
      }
    }
    return false;
  }

  _isInsideEditDialog() {
    let node = this;
    while (node) {
      const tag = node.tagName ? node.tagName.toUpperCase() : "";
      if (tag === "HUI-DIALOG-EDIT-CARD" || tag === "HA-DIALOG" || tag === "HUI-CARD-PREVIEW") {
        return true;
      }
      const root = typeof node.getRootNode === "function" ? node.getRootNode() : null;
      if (node.parentElement) {
        node = node.parentElement;
      } else if (root && root !== document && root.host) {
        node = root.host;
      } else {
        node = null;
      }
    }
    return false;
  }

  _isFullHeightActive() {
    if (this._pickerPreviewMode || this._editPreview || this._isInsideEditDialog()) {
      return false;
    }

    const mode = this._config.height_mode || "auto";
    if (mode === "fullscreen") return true;
    if (mode === "fixed") return false;

    if (this._isPanel || this.hasAttribute("ispanel")) {
      return true;
    }

    let node = this;
    while (node) {
      if (node !== this && node.isPanel === true) {
        return true;
      }
      const tag = node.tagName ? node.tagName.toUpperCase() : "";
      if (tag === "HUI-PANEL-VIEW" || tag === "HC-LOVELACE" || tag === "HC-MAIN") {
        return true;
      }
      const root = typeof node.getRootNode === "function" ? node.getRootNode() : null;
      if (node.parentElement) {
        node = node.parentElement;
      } else if (root && root !== document && root.host) {
        node = root.host;
      } else {
        node = null;
      }
    }

    if (typeof document !== "undefined" && document.querySelector?.("hc-main, hc-lovelace")) {
      return true;
    }

    const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
    if (ua.includes("CrKey") || ua.includes("Fuchsia")) {
      return true;
    }

    return false;
  }

  _applyFullscreenHeight(viewport) {
    const fullHeight = this._isFullHeightActive();
    this.dataset.fullscreen = String(fullHeight);
    if (!viewport) return;

    if (!fullHeight) {
      viewport.style.height = `${this._getCardHeight()}px`;
      return;
    }

    viewport.style.height = "";

    if (this.isConnected && typeof window !== "undefined" && window.innerHeight > 0) {
      const hostRect = this.getBoundingClientRect();
      const pageTop = hostRect.top + (window.scrollY || 0);
      if (hostRect.width > 0 && pageTop >= 0 && pageTop <= 160) {
        const exactH = Math.max(240, Math.floor(window.innerHeight - pageTop));
        viewport.style.height = `${exactH}px`;
      }
    }
  }

  _applyPickerPreviewMode() {
    if (!this._domBuilt) return;
    this.dataset.fullscreen = "false";
    const viewport = this.shadowRoot.querySelector('[data-role="viewport"]');
    if (viewport) {
      viewport.style.height = "180px";
    }
    const pickerTitle = this.shadowRoot.querySelector('[data-role="picker-title"]');
    if (pickerTitle) {
      pickerTitle.textContent = this._config.title || CARD_TITLE;
    }
  }

  _handleViewportEnvironmentChange() {
    if (!this._domBuilt || this._pickerPreviewMode) return;
    const viewport = this.shadowRoot?.querySelector('[data-role="viewport"]');
    this._applyFullscreenHeight(viewport);
  }

  /* ------------------ Companion App Haptics (`window` event) --------------- */

  _initHaptics() {
    if (this._hapticsBound || !this.shadowRoot) return;
    this._hapticsBound = true;
    this.shadowRoot.addEventListener(
      "click",
      (e) => {
        if (e.__forgeHapticHandled) return;
        const el = e.composedPath().find((n) => n?.dataset?.haptic);
        if (!el || isHapticTargetDisabled(el)) return;
        e.__forgeHapticHandled = true;
        this._haptic(el.dataset.haptic);
      },
      { capture: true }
    );
  }

  _haptic(type = "light") {
    if (this._config?.haptics === false) return;
    if (this._pickerPreviewMode) return;
    if (typeof document !== "undefined" && document.hidden) return;
    if (!VALID_HAPTIC_TYPES.has(type)) return;
    if (type === "selection") {
      const now = typeof performance !== "undefined" ? performance.now() : Date.now();
      if (now - (this._lastSelectionHaptic || 0) < HAPTIC_SELECTION_THROTTLE_MS) return;
      this._lastSelectionHaptic = now;
    }
    dispatchCompanionHaptic(type);
  }

  _expectHapticConfirmation(actionKey = "default", ttlMs = HAPTIC_PENDING_DEFAULT_TTL_MS) {
    if (!actionKey || this._config?.haptics === false) return;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    this._pendingHaptics.set(
      actionKey,
      now + Math.max(250, Number(ttlMs) || HAPTIC_PENDING_DEFAULT_TTL_MS)
    );
  }

  _confirmPendingHaptic(actionKey = "default", type = "success") {
    const expiresAt = this._pendingHaptics.get(actionKey);
    if (!expiresAt) return false;
    this._pendingHaptics.delete(actionKey);
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (now <= expiresAt) {
      this._haptic(type);
      return true;
    }
    return false;
  }

  _clearHoldTimer() {
    if (this._holdTimer) {
      clearTimeout(this._holdTimer);
      this._holdTimer = null;
    }
  }

  /* ------------------ Backend WebSocket Hydration & Sync ------------------- */

  _teardownBackendSubscription() {
    const unsub = this._wsUnsub;
    this._wsUnsub = null;
    this._wsSubscribing = false;
    this._wsSubscribedUserId = null;
    if (typeof unsub === "function") {
      Promise.resolve(unsub()).catch(() => {});
    }
  }

  async _ensureBackendSubscription() {
    if (
      !this.isConnected ||
      this._pickerPreviewMode ||
      !this._hass ||
      typeof this._hass.callWS !== "function"
    ) {
      return;
    }

    const userId = this._hass.user?.id || "anon";
    if ((this._wsUnsub || this._wsSubscribing) && this._wsSubscribedUserId === userId) {
      return;
    }

    this._teardownBackendSubscription();
    this._wsSubscribing = true;
    this._wsSubscribedUserId = userId;

    const conn = this._hass.connection;
    if (conn && typeof conn.subscribeMessage === "function") {
      try {
        const unsub = await conn.subscribeMessage(
          (eventPayload) => {
            this._applyBackendSnapshot(eventPayload);
          },
          { type: "paper_trail/subscribe" }
        );
        if (!this.isConnected || this._pickerPreviewMode) {
          Promise.resolve(unsub()).catch(() => {});
          return;
        }
        this._wsUnsub = unsub;
        this._wsSubscribing = false;
        this._backendError = "";
        return;
      } catch (_) {
        this._wsSubscribing = false;
      }
    } else {
      this._wsSubscribing = false;
    }

    // Fallback to one-shot `paper_trail/list` when connection.subscribeMessage is shimmed/absent
    try {
      const snap = await this._hass.callWS({ type: "paper_trail/list" });
      if (snap && typeof snap === "object") {
        this._backendError = "";
        this._applyBackendSnapshot(snap);
      }
    } catch (_) {
      // Keep UI responsive in isolated preview environments without backend
    }
  }

  _applyBackendSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== "object") return;
    this._backendHydrated = true;
    this._backendError = "";

    if (Array.isArray(snapshot.purchases)) {
      this._purchases = snapshot.purchases;
    }
    if (Array.isArray(snapshot.retailers)) {
      this._retailers = snapshot.retailers;
    }
    if (snapshot.options && typeof snapshot.options === "object") {
      this._integrationOptions = {
        ...this._integrationOptions,
        ...snapshot.options,
      };
    }
    if (snapshot.global_settings && typeof snapshot.global_settings === "object") {
      this._globalSettings = {
        ...this._globalSettings,
        ...snapshot.global_settings,
      };
    }
    if (typeof snapshot.currency === "string" && snapshot.currency.trim()) {
      this._currency = snapshot.currency.trim();
    } else if (this._hass?.config?.currency) {
      this._currency = this._hass.config.currency;
    }

    // Guard reload hydration: only close detail modal if backend is hydrated and purchase was deleted
    if (
      this._backendHydrated &&
      this._activePurchaseId &&
      !this._purchases.some((p) => p.id === this._activePurchaseId)
    ) {
      this._activePurchaseId = null;
      this._confirmDeletePurchaseId = null;
      this._uploadPanelOpen = false;
    }

    this._renderCabinetContent();
    this._refreshDatalists();
    if (this._activePurchaseId) {
      this._renderDetailModal({ fromBackendPush: true });
    }
  }

  _isWriteLockedForCurrentUser() {
    const locked =
      Boolean(this._globalSettings?.admin_control_only) ||
      Boolean(this._config?.admin_control_only);
    if (!locked) return false;
    return this._hass?.user?.is_admin !== true;
  }

  _getAreaMap() {
    const map = new Map();
    const areas = this._hass?.areas;
    if (areas && typeof areas === "object") {
      for (const [key, areaObj] of Object.entries(areas)) {
        if (areaObj && typeof areaObj === "object") {
          const id = String(areaObj.area_id || key).trim();
          const name = String(areaObj.name || id).trim();
          if (id && name) {
            map.set(id, name);
          }
        }
      }
    }
    return map;
  }

  _resolveAreaName(areaId) {
    if (!areaId || typeof areaId !== "string") return "Unassigned";
    const areaMap = this._getAreaMap();
    return areaMap.get(areaId) || "Unassigned";
  }

  _getEffectiveExpiringSoonDays() {
    const cardOverride = Number(this._config?.expiring_soon_days || 0);
    if (Number.isFinite(cardOverride) && cardOverride >= 7) {
      return Math.min(365, Math.round(cardOverride));
    }
    const integDefault = Number(this._integrationOptions?.expiring_soon_days || 60);
    return Number.isFinite(integDefault) && integDefault >= 7 ? integDefault : 60;
  }

  _getEffectiveGrouping() {
    const candidate = this._groupingOverride || this._config?.default_grouping || "area";
    return ["area", "category", "status"].includes(candidate) ? candidate : "area";
  }

  _showNotice(message, kind = "info") {
    this._noticeText = String(message || "");
    this._noticeKind = kind;
    this._renderNoticeBanner();
    if (this._toastTimer) {
      clearTimeout(this._toastTimer);
    }
    if (this._noticeText) {
      this._toastTimer = setTimeout(() => {
        this._toastTimer = null;
        this._noticeText = "";
        this._renderNoticeBanner();
      }, 4500);
    }
  }

  /* ------------------------------ DOM & Styles ----------------------------- */

  _buildShadowDOM() {
    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
          min-width: 0;
          --pt-primary: var(--primary-color, #03a9f4);
          --pt-on-primary: var(--text-primary-color, #ffffff);
          --pt-bg: var(--ha-card-background, var(--card-background-color, #ffffff));
          --pt-surface: var(--secondary-background-color, #f5f5f5);
          --pt-text: var(--primary-text-color, #212121);
          --pt-muted: var(--secondary-text-color, #727272);
          --pt-disabled: var(--disabled-text-color, #9e9e9e);
          --pt-border: var(--ha-card-border-color, var(--divider-color, rgba(0, 0, 0, 0.12)));
          --pt-icon: var(--state-icon-color, #44739e);
          --pt-danger: var(--error-color, #db4437);
          --pt-warn: var(--warning-color, #ffa600);
          --pt-info: var(--info-color, #039be5);
          --pt-ok: var(--success-color, #43a047);
          font-family: var(--ha-font-family-body, var(--paper-font-body1_-_font-family, Roboto, Noto, system-ui, -apple-system, sans-serif));
        }
        :host([data-fullscreen="true"]) {
          display: block;
          width: 100%;
          height: 100%;
        }
        ha-card {
          position: relative;
          overflow: hidden;
          min-width: 0;
          min-height: 180px;
          border-radius: var(--ha-card-border-radius, 12px);
          background: var(--pt-bg);
          color: var(--pt-text);
          box-sizing: border-box;
        }
        :host([data-fullscreen="true"]) ha-card {
          width: 100%;
          height: 100%;
          border-radius: 0;
          border: none;
          box-shadow: none;
        }
        .viewport {
          position: relative;
          width: 100%;
          height: 560px;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          box-sizing: border-box;
        }
        :host([data-fullscreen="true"]) .viewport {
          width: 100%;
          height: calc(100vh - var(--header-height, 0px));
          height: calc(100dvh - var(--header-height, 0px));
          min-height: 100%;
        }
        :host([data-picker-preview="true"]) .viewport {
          height: 180px !important;
          min-height: 180px;
        }
        :host([data-picker-preview="true"]) .cabinet-shell,
        :host([data-picker-preview="true"]) .settings-gear-btn,
        :host([data-picker-preview="true"]) .modal-layer {
          display: none !important;
        }

        /* Picker Preview (<hui-card-picker>) */
        .picker-preview {
          display: none;
          position: absolute;
          inset: 0;
          background: var(--pt-bg);
          color: var(--pt-primary);
          pointer-events: none;
          padding: 14px 16px;
          box-sizing: border-box;
          flex-direction: column;
          justify-content: space-between;
        }
        :host([data-picker-preview="true"]) .picker-preview {
          display: flex;
        }
        .picker-svg-wrap {
          flex: 1;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .picker-svg-wrap svg {
          width: 100%;
          max-width: 310px;
          height: 112px;
          display: block;
        }
        .picker-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .picker-badge {
          max-width: 72%;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          padding: 4px 10px;
          border-radius: 999px;
          background: var(--pt-surface);
          background: color-mix(in srgb, var(--pt-primary) 12%, var(--pt-bg));
          border: 1px solid var(--pt-border);
          color: var(--pt-text);
          font-size: 12px;
          font-weight: 600;
        }
        .picker-sub {
          font-size: 11px;
          color: var(--pt-muted);
          font-weight: 500;
        }

        /* Main Cabinet Shell */
        .cabinet-shell {
          display: flex;
          flex-direction: column;
          flex: 1;
          min-height: 0;
          min-width: 0;
        }
        .cabinet-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 14px 52px 10px 16px;
          border-bottom: 1px solid var(--pt-border);
          flex-wrap: wrap;
        }
        .cabinet-header[data-hidden="true"] {
          padding-top: 10px;
          padding-bottom: 8px;
        }
        .header-brand {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 0;
        }
        .cabinet-icon-tile {
          width: 34px;
          height: 34px;
          border-radius: 9px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          background: var(--pt-surface);
          background: color-mix(in srgb, var(--pt-primary) 14%, var(--pt-bg));
          color: var(--pt-primary);
          flex-shrink: 0;
        }
        .cabinet-icon-tile svg {
          width: 19px;
          height: 19px;
          fill: currentColor;
        }
        .header-titles {
          min-width: 0;
        }
        .cabinet-title {
          font-size: 16px;
          font-weight: 600;
          line-height: 1.2;
          color: var(--ha-card-header-color, var(--pt-text));
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .cabinet-subtitle {
          font-size: 12px;
          color: var(--pt-muted);
          margin-top: 2px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        /* Buttons & Inputs */
        button {
          font-family: inherit;
        }
        button:focus-visible,
        input:focus-visible,
        select:focus-visible,
        textarea:focus-visible,
        a:focus-visible {
          outline: 2px solid var(--pt-primary);
          outline-offset: 2px;
        }
        .btn-primary {
          appearance: none;
          border: none;
          border-radius: 8px;
          padding: 7px 12px;
          font-size: 12.5px;
          font-weight: 600;
          background: var(--pt-primary);
          color: var(--pt-on-primary);
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          white-space: nowrap;
        }
        .btn-primary:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
        .btn-secondary {
          appearance: none;
          border: 1px solid var(--pt-border);
          border-radius: 8px;
          padding: 6px 11px;
          font-size: 12.5px;
          font-weight: 500;
          background: var(--pt-surface);
          color: var(--pt-text);
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          text-decoration: none;
          white-space: nowrap;
        }
        .btn-secondary:hover {
          border-color: var(--pt-primary);
        }
        .btn-danger {
          appearance: none;
          border: 1px solid var(--pt-danger);
          border-color: color-mix(in srgb, var(--pt-danger) 45%, transparent);
          border-radius: 8px;
          padding: 6px 11px;
          font-size: 12.5px;
          font-weight: 600;
          background: rgba(219, 68, 55, 0.1);
          background: color-mix(in srgb, var(--pt-danger) 12%, transparent);
          color: var(--pt-danger);
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          white-space: nowrap;
        }

        /* Notice Banner */
        .notice-banner {
          display: none;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 7px 14px;
          font-size: 12px;
          font-weight: 500;
          border-bottom: 1px solid var(--pt-border);
          background: var(--pt-surface);
        }
        .notice-banner[data-visible="true"] {
          display: flex;
        }
        .notice-banner[data-kind="error"] {
          background: color-mix(in srgb, var(--pt-danger) 12%, var(--pt-bg));
          color: var(--pt-danger);
        }
        .notice-banner[data-kind="success"] {
          background: color-mix(in srgb, var(--pt-ok) 12%, var(--pt-bg));
          color: var(--pt-ok);
        }

        /* Attention Strip */
        .attention-strip {
          display: none;
          gap: 8px;
          padding: 9px 14px;
          overflow-x: auto;
          border-bottom: 1px solid var(--pt-border);
          background: var(--pt-surface);
          flex-shrink: 0;
        }
        .attention-strip[data-visible="true"] {
          display: flex;
        }
        .attention-chip {
          appearance: none;
          border: 1px solid var(--pt-border);
          border-radius: 999px;
          padding: 5px 11px;
          font-size: 11.5px;
          font-weight: 600;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          white-space: nowrap;
          flex-shrink: 0;
          background: var(--pt-bg);
          color: var(--pt-text);
        }
        .attention-chip[data-tone="return_window"] {
          border-color: color-mix(in srgb, var(--pt-danger) 48%, transparent);
          background: color-mix(in srgb, var(--pt-danger) 11%, var(--pt-bg));
          color: var(--pt-danger);
        }
        .attention-chip[data-tone="warranty"] {
          border-color: color-mix(in srgb, var(--pt-warn) 52%, transparent);
          background: color-mix(in srgb, var(--pt-warn) 13%, var(--pt-bg));
          color: var(--pt-text);
        }
        .attention-chip[data-tone="other"] {
          border-color: color-mix(in srgb, var(--pt-info) 45%, transparent);
          background: color-mix(in srgb, var(--pt-info) 11%, var(--pt-bg));
          color: var(--pt-info);
        }
        .chip-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: currentColor;
          flex-shrink: 0;
        }
        .attention-chip[data-tone="warranty"] .chip-dot {
          background: var(--pt-warn);
        }

        /* Filter & Controls Bar */
        .controls-bar {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 10px 14px;
          border-bottom: 1px solid var(--pt-border);
          flex-wrap: wrap;
          flex-shrink: 0;
        }
        .search-box {
          flex: 1 1 150px;
          min-width: 0;
          position: relative;
        }
        .search-input {
          width: 100%;
          box-sizing: border-box;
          padding: 7px 10px;
          border-radius: 8px;
          border: 1px solid var(--pt-border);
          background: var(--pt-surface);
          color: var(--pt-text);
          font-size: 12.5px;
          outline: none;
        }
        .search-input:focus {
          border-color: var(--pt-primary);
          background: var(--pt-bg);
        }
        .grouping-select {
          box-sizing: border-box;
          padding: 7px 9px;
          border-radius: 8px;
          border: 1px solid var(--pt-border);
          background: var(--pt-surface);
          color: var(--pt-text);
          font-size: 12px;
          font-weight: 500;
          cursor: pointer;
          max-width: 145px;
        }
        .status-pills {
          display: inline-flex;
          border-radius: 8px;
          border: 1px solid var(--pt-border);
          overflow: hidden;
          background: var(--pt-surface);
        }
        .status-pills[data-hidden="true"] {
          display: none;
        }
        .status-pill {
          appearance: none;
          border: none;
          background: transparent;
          color: var(--pt-muted);
          padding: 6px 10px;
          font-size: 11.5px;
          font-weight: 600;
          cursor: pointer;
        }
        .status-pill[data-active="true"] {
          background: var(--pt-primary);
          color: var(--pt-on-primary);
        }

        /* Drawers & Folder List */
        .cabinet-body {
          flex: 1;
          overflow-y: auto;
          padding: 12px 14px 16px;
          display: flex;
          flex-direction: column;
          gap: 10px;
          min-height: 0;
        }
        .cabinet-drawer {
          border: 1px solid var(--pt-border);
          border-radius: 10px;
          background: var(--pt-surface);
          overflow: hidden;
        }
        .cabinet-drawer-header {
          width: 100%;
          appearance: none;
          border: none;
          background: transparent;
          color: var(--pt-text);
          padding: 9px 12px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          cursor: pointer;
          text-align: start;
        }
        .drawer-label-group {
          display: flex;
          align-items: center;
          gap: 8px;
          min-width: 0;
        }
        .drawer-handle {
          width: 18px;
          height: 5px;
          border-radius: 999px;
          background: var(--pt-icon);
          opacity: 0.55;
          flex-shrink: 0;
        }
        .drawer-group-title {
          font-size: 13px;
          font-weight: 600;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .drawer-count-badge {
          font-size: 11px;
          font-weight: 600;
          padding: 1px 7px;
          border-radius: 999px;
          background: var(--pt-bg);
          border: 1px solid var(--pt-border);
          color: var(--pt-muted);
          flex-shrink: 0;
        }
        .drawer-chevron {
          font-size: 12px;
          color: var(--pt-muted);
          transition: transform 0.16s ease;
        }
        .cabinet-drawer[data-collapsed="true"] .drawer-chevron {
          transform: rotate(-90deg);
        }
        .cabinet-drawer[data-collapsed="true"] .folder-grid {
          display: none;
        }
        .folder-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
          gap: 8px;
          padding: 2px 10px 10px;
        }
        .folder-card {
          appearance: none;
          width: 100%;
          text-align: start;
          border: 1px solid var(--pt-border);
          border-top: 3px solid var(--pt-primary);
          border-radius: 8px;
          background: var(--pt-bg);
          color: var(--pt-text);
          padding: 10px 11px;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          gap: 6px;
          box-sizing: border-box;
          min-width: 0;
          transition: border-color 0.15s ease, transform 0.12s ease;
        }
        .folder-card:hover {
          border-color: var(--pt-primary);
        }
        .folder-title-row {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 6px;
        }
        .folder-name {
          font-size: 13.5px;
          font-weight: 600;
          line-height: 1.25;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .folder-price {
          font-size: 12px;
          font-weight: 600;
          color: var(--pt-muted);
          white-space: nowrap;
          flex-shrink: 0;
        }
        .folder-sub {
          font-size: 11.5px;
          color: var(--pt-muted);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .folder-badges {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 5px;
          margin-top: 2px;
        }
        .mini-badge {
          font-size: 10.5px;
          font-weight: 600;
          padding: 2px 7px;
          border-radius: 999px;
          background: var(--pt-surface);
          border: 1px solid var(--pt-border);
          color: var(--pt-muted);
        }
        .mini-badge[data-tone="return_window"] {
          color: var(--pt-danger);
          border-color: color-mix(in srgb, var(--pt-danger) 42%, transparent);
          background: color-mix(in srgb, var(--pt-danger) 10%, var(--pt-bg));
        }
        .mini-badge[data-tone="warranty"] {
          color: var(--pt-text);
          border-color: color-mix(in srgb, var(--pt-warn) 50%, transparent);
          background: color-mix(in srgb, var(--pt-warn) 14%, var(--pt-bg));
        }
        .mini-badge[data-tone="other"] {
          color: var(--pt-info);
          border-color: color-mix(in srgb, var(--pt-info) 42%, transparent);
          background: color-mix(in srgb, var(--pt-info) 10%, var(--pt-bg));
        }

        /* Empty Cabinet State */
        .empty-cabinet {
          flex: 1;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          text-align: center;
          padding: 20px 16px;
          border: 1px dashed var(--pt-border);
          border-radius: 12px;
          background: var(--pt-surface);
          gap: 10px;
          min-height: 220px;
        }
        .empty-art {
          width: 64px;
          height: 64px;
          border-radius: 16px;
          display: flex;
          align-items: center;
          justify-content: center;
          background: var(--pt-bg);
          border: 1px solid var(--pt-border);
          color: var(--pt-primary);
        }
        .empty-art svg {
          width: 34px;
          height: 34px;
          fill: currentColor;
        }
        .empty-title {
          font-size: 15px;
          font-weight: 600;
          color: var(--pt-text);
        }
        .empty-desc {
          font-size: 12.5px;
          color: var(--pt-muted);
          max-width: 380px;
          line-height: 1.45;
        }
        .empty-pills {
          display: flex;
          flex-wrap: wrap;
          justify-content: center;
          gap: 6px;
          margin: 2px 0 4px;
        }

        /* Contained In-Card Modals (WB-CONTAINER compliant) */
        .modal-layer {
          display: none;
          position: absolute;
          inset: 0;
          z-index: 8;
          background: rgba(0, 0, 0, 0.45);
          padding: 12px;
          box-sizing: border-box;
          align-items: center;
          justify-content: center;
        }
        .modal-layer[data-open="true"] {
          display: flex;
        }
        .modal-layer[data-z="high"] {
          z-index: 9;
        }
        .modal-layer[data-z="top"] {
          z-index: 12;
        }
        .modal-sheet {
          width: 100%;
          max-width: 640px;
          max-height: 100%;
          border-radius: 12px;
          border: 1px solid var(--pt-border);
          background: var(--pt-bg);
          color: var(--pt-text);
          display: flex;
          flex-direction: column;
          overflow: hidden;
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.24);
        }
        .modal-header {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 10px;
          padding: 12px 14px;
          border-bottom: 1px solid var(--pt-border);
          flex-shrink: 0;
        }
        .modal-header-main {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 4px;
          min-width: 0;
          flex: 1;
        }
        .modal-title-row {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 8px;
          min-width: 0;
          max-width: 100%;
        }
        .modal-title {
          font-size: 15px;
          font-weight: 600;
          line-height: 1.28;
          word-break: break-word;
        }
        .detail-header-pills {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 6px;
          max-width: 100%;
        }
        .area-sub-pill {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 10.5px;
          font-weight: 600;
          line-height: 1.2;
          padding: 2px 8px;
          border-radius: 999px;
          background: var(--pt-surface);
          border: 1px solid var(--pt-border);
          color: var(--pt-muted);
          max-width: 100%;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .icon-btn {
          appearance: none;
          width: 40px;
          height: 40px;
          padding: 0;
          border-radius: 9px;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          text-decoration: none;
          box-sizing: border-box;
          transition: border-color 0.15s ease, background-color 0.15s ease, opacity 0.15s ease;
        }
        .icon-btn[data-size="sm"] {
          width: 32px;
          height: 32px;
          border-radius: 8px;
        }
        .icon-btn ha-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          line-height: 1;
          pointer-events: none;
        }
        .icon-btn svg {
          fill: currentColor;
          display: block;
          pointer-events: none;
        }
        .icon-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
        .icon-btn-primary {
          border: none;
          background: var(--pt-primary);
          color: var(--pt-on-primary);
        }
        .icon-btn-secondary {
          border: 1px solid var(--pt-border);
          background: var(--pt-bg);
          color: var(--pt-text);
        }
        .icon-btn-secondary:hover {
          border-color: var(--pt-primary);
        }
        .icon-btn-danger {
          border: 1px solid var(--pt-danger);
          border-color: color-mix(in srgb, var(--pt-danger) 45%, transparent);
          background: rgba(219, 68, 55, 0.1);
          background: color-mix(in srgb, var(--pt-danger) 12%, transparent);
          color: var(--pt-danger);
        }
        .icon-btn-danger:hover {
          background: color-mix(in srgb, var(--pt-danger) 20%, transparent);
        }
        .autosave-pill {
          display: none;
          align-items: center;
          font-size: 11px;
          font-weight: 600;
          padding: 2px 8px;
          border-radius: 999px;
          border: 1px solid var(--pt-border);
          background: var(--pt-surface);
          color: var(--pt-muted);
          white-space: nowrap;
          flex-shrink: 0;
        }
        .autosave-pill[data-visible="true"] {
          display: inline-flex;
        }
        .autosave-pill[data-state="saved"] {
          color: var(--pt-ok);
          border-color: color-mix(in srgb, var(--pt-ok) 42%, transparent);
          background: color-mix(in srgb, var(--pt-ok) 11%, var(--pt-bg));
        }
        .autosave-pill[data-state="error"] {
          color: var(--pt-danger);
          border-color: color-mix(in srgb, var(--pt-danger) 42%, transparent);
          background: color-mix(in srgb, var(--pt-danger) 11%, var(--pt-bg));
        }
        .icon-close-btn {
          appearance: none;
          border: 1px solid var(--pt-border);
          background: transparent;
          color: var(--pt-muted);
          border-radius: 7px;
          padding: 4px 9px;
          font-size: 16px;
          line-height: 1;
          cursor: pointer;
          flex-shrink: 0;
        }
        .icon-close-btn:hover {
          background: var(--pt-surface);
          color: var(--pt-text);
        }
        .modal-body {
          container-type: inline-size;
          flex: 1;
          overflow-y: auto;
          padding: 12px 14px;
          display: flex;
          flex-direction: column;
          gap: 12px;
          min-height: 0;
        }
        .modal-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 8px;
          padding: 10px 14px;
          border-top: 1px solid var(--pt-border);
          background: var(--pt-surface);
          flex-shrink: 0;
        }
        .detail-footer {
          display: grid;
          grid-template-columns: 1fr auto 1fr;
          align-items: center;
          gap: 8px;
        }
        .detail-footer-slot {
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .detail-footer-slot[data-align="start"] {
          justify-content: flex-start;
        }
        .detail-footer-slot[data-align="center"] {
          justify-content: center;
        }
        .detail-footer-slot[data-align="end"] {
          justify-content: flex-end;
        }

        /* Detail Modal Sections */
        .meta-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
        }
        @container (min-width: 500px) {
          .meta-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
        }
        .meta-cell {
          padding: 8px 10px;
          border-radius: 8px;
          background: var(--pt-surface);
          border: 1px solid var(--pt-border);
          min-width: 0;
        }
        .meta-label {
          font-size: 10.5px;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.03em;
          color: var(--pt-muted);
        }
        .meta-val-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          margin-top: 3px;
        }
        .meta-val {
          font-size: 12.5px;
          font-weight: 500;
          color: var(--pt-text);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .meta-val[data-empty="true"] {
          color: var(--pt-muted);
          opacity: 0.72;
        }
        .meta-sub {
          font-size: 10.5px;
          font-weight: 600;
          color: var(--pt-muted);
          margin-top: 2px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .copy-pill {
          appearance: none;
          border: 1px solid var(--pt-border);
          border-radius: 6px;
          background: var(--pt-bg);
          color: var(--pt-primary);
          font-size: 10.5px;
          font-weight: 600;
          padding: 2px 6px;
          cursor: pointer;
          flex-shrink: 0;
        }
        .action-bar {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 8px;
          padding: 10px 12px;
          border-radius: 9px;
          background: var(--pt-surface);
          border: 1px solid var(--pt-border);
        }
        .warranty-pills-row {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 6px;
        }
        .warranty-status-pill {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          font-size: 10.5px;
          font-weight: 600;
          padding: 2px 9px;
          border-radius: 999px;
          border: 1px solid var(--pt-border);
          background: var(--pt-bg);
          color: var(--pt-muted);
          white-space: nowrap;
        }
        .warranty-status-pill[data-status="active"] {
          color: var(--pt-ok);
          border-color: color-mix(in srgb, var(--pt-ok) 45%, transparent);
          background: color-mix(in srgb, var(--pt-ok) 12%, var(--pt-bg));
        }
        .warranty-expiry-row {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 6px;
          font-size: 12px;
          color: var(--pt-text);
        }
        .warranty-expiry-label {
          font-size: 10.5px;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.03em;
          color: var(--pt-muted);
        }
        .warranty-expiry-date {
          font-weight: 600;
          color: var(--pt-text);
        }
        .warranty-expiry-date[data-empty="true"] {
          color: var(--pt-muted);
          opacity: 0.72;
        }
        .warranty-expiry-sub {
          font-size: 11px;
          font-weight: 600;
          color: var(--pt-muted);
        }
        .warranty-contacts-row {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 8px;
        }
        .notes-block {
          padding: 10px 12px;
          border-radius: 9px;
          background: var(--pt-surface);
          border: 1px solid var(--pt-border);
          font-size: 12.5px;
          line-height: 1.45;
          white-space: pre-wrap;
          word-break: break-word;
        }
        .section-heading-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .section-heading {
          font-size: 13px;
          font-weight: 600;
          color: var(--pt-text);
        }
        .attachments-list {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .attachment-row {
          border: 1px solid var(--pt-border);
          border-radius: 9px;
          padding: 9px 11px;
          background: var(--pt-surface);
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .attachment-main {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          flex-wrap: nowrap;
        }
        .attachment-info {
          display: flex;
          flex-direction: column;
          gap: 3px;
          min-width: 0;
          flex: 1;
        }
        .attachment-name {
          font-size: 12.5px;
          font-weight: 600;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .attachment-meta {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 5px;
          font-size: 11px;
          color: var(--pt-muted);
        }
        .attachment-actions {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
          flex-shrink: 0;
        }
        .attachment-edit-footer {
          grid-column: 1 / -1;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding-top: 2px;
        }

        /* Forms */
        .form-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
          gap: 10px;
        }
        .form-field {
          display: flex;
          flex-direction: column;
          gap: 4px;
          min-width: 0;
        }
        .form-field.full {
          grid-column: 1 / -1;
        }
        .form-label {
          font-size: 11.5px;
          font-weight: 600;
          color: var(--pt-muted);
        }
        .form-input,
        .form-select,
        .form-textarea {
          width: 100%;
          box-sizing: border-box;
          padding: 7px 10px;
          border-radius: 8px;
          border: 1px solid var(--pt-border);
          background: var(--pt-surface);
          color: var(--pt-text);
          font-size: 12.5px;
          font-family: inherit;
        }
        .form-textarea {
          min-height: 68px;
          resize: vertical;
        }
        .form-error {
          padding: 8px 10px;
          border-radius: 8px;
          background: color-mix(in srgb, var(--pt-danger) 12%, var(--pt-bg));
          border: 1px solid color-mix(in srgb, var(--pt-danger) 40%, transparent);
          color: var(--pt-danger);
          font-size: 12px;
          font-weight: 500;
        }
        .upload-card {
          padding: 10px 12px;
          border-radius: 9px;
          border: 1px solid var(--pt-primary);
          background: var(--pt-surface);
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .upload-card-actions {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .selected-file-pill {
          display: none;
          align-items: center;
          gap: 6px;
          font-size: 11.5px;
          font-weight: 600;
          color: var(--pt-ok);
          padding: 4px 9px;
          border-radius: 8px;
          background: color-mix(in srgb, var(--pt-ok) 11%, var(--pt-bg));
          border: 1px solid color-mix(in srgb, var(--pt-ok) 38%, transparent);
        }
        .selected-file-pill[data-visible="true"] {
          display: inline-flex;
        }

        /* Document Viewer */
        .modal-sheet.viewer-sheet {
          max-width: 780px;
          height: 100%;
        }
        .modal-body.viewer-body {
          padding: 8px 10px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          flex: 1;
          min-height: 0;
        }
        .viewer-canvas {
          flex: 1;
          min-height: 0;
          width: 100%;
          height: 100%;
          box-sizing: border-box;
          background: var(--pt-surface);
          border-radius: 8px;
          border: 1px solid var(--pt-border);
          overflow: auto;
          overscroll-behavior: contain;
          display: flex;
          padding: 8px;
          touch-action: none;
          user-select: none;
          -webkit-user-select: none;
          cursor: grab;
        }
        .viewer-canvas[data-panning="true"] {
          cursor: grabbing;
        }
        .viewer-canvas[data-pdf="true"] {
          touch-action: auto;
          cursor: default;
          padding: 0;
        }
        .viewer-stage {
          margin: auto;
          flex-shrink: 0;
          display: flex;
        }
        .viewer-img {
          display: block;
          max-width: none;
          max-height: none;
          border-radius: 4px;
          user-select: none;
          -webkit-user-drag: none;
          pointer-events: none;
        }
        .viewer-zoom-readout {
          appearance: none;
          border: 1px solid var(--pt-border);
          background: var(--pt-bg);
          color: var(--pt-text);
          border-radius: 8px;
          height: 36px;
          min-width: 54px;
          padding: 0 8px;
          font-size: 11.5px;
          font-weight: 600;
          font-variant-numeric: tabular-nums;
          cursor: pointer;
        }
        .viewer-zoom-readout:hover {
          border-color: var(--pt-primary);
        }
        .viewer-iframe {
          width: 100%;
          height: 100%;
          min-height: 320px;
          border: none;
          border-radius: 8px;
          background: #ffffff;
        }

        /* Live Settings Gear & Drawer */
        .settings-gear-btn {
          position: absolute;
          top: 12px;
          inset-inline-end: 12px;
          z-index: 6;
          width: 34px;
          height: 34px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          border: 1px solid var(--pt-border);
          border-radius: 50%;
          background: var(--pt-bg);
          color: var(--pt-muted);
          cursor: pointer;
          opacity: 0.68;
          transition: opacity 0.2s ease, transform 0.2s ease, background-color 0.2s ease, color 0.2s ease;
        }
        ha-card:hover .settings-gear-btn,
        .settings-gear-btn:focus-visible,
        .settings-gear-btn[data-active="true"] {
          opacity: 1;
          color: var(--pt-text);
          background: var(--pt-surface);
        }
        .settings-gear-btn:hover {
          transform: rotate(24deg);
        }
        .settings-gear-btn svg {
          width: 17px;
          height: 17px;
          fill: currentColor;
        }
        .drawer-backdrop {
          position: absolute;
          inset: 0;
          z-index: 14;
          background: rgba(0, 0, 0, 0.45);
          opacity: 0;
          pointer-events: none;
          transition: opacity 0.2s ease;
        }
        .drawer-backdrop[data-open="true"] {
          opacity: 1;
          pointer-events: auto;
        }
        .settings-drawer {
          position: absolute;
          top: 0;
          inset-inline-end: 0;
          bottom: 0;
          z-index: 15;
          width: min(320px, 90%);
          max-height: 100%;
          box-sizing: border-box;
          display: flex;
          flex-direction: column;
          background: var(--pt-bg);
          color: var(--pt-text);
          border-inline-start: 1px solid var(--pt-border);
          box-shadow: none;
          pointer-events: none;
          visibility: hidden;
          transform: translateX(102%);
          transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), visibility 0s linear 0.22s;
        }
        .settings-drawer[data-open="true"] {
          transform: translateX(0);
          box-shadow: -8px 0 28px rgba(0, 0, 0, 0.2);
          pointer-events: auto;
          visibility: visible;
          transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), visibility 0s linear 0s;
        }
        .drawer-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 12px 14px;
          border-bottom: 1px solid var(--pt-border);
        }
        .drawer-title {
          font-size: 14px;
          font-weight: 600;
          color: var(--pt-text);
        }
        .drawer-close-btn {
          appearance: none;
          border: 1px solid var(--pt-border);
          background: transparent;
          color: var(--pt-muted);
          font-size: 18px;
          line-height: 1;
          padding: 4px 8px;
          border-radius: 6px;
          cursor: pointer;
        }
        .drawer-close-btn:hover {
          color: var(--pt-text);
          background: var(--pt-surface);
        }
        .drawer-body {
          flex: 1;
          overflow-y: auto;
          padding: 12px 14px 16px;
        }
      </style>

      <ha-card>
        <div class="viewport" data-role="viewport">
          <!-- Static <hui-card-picker> Preview -->
          <div class="picker-preview" data-role="picker-preview" aria-hidden="true">
            <div class="picker-svg-wrap">
              <svg viewBox="0 0 320 110" fill="none">
                <rect x="8" y="8" width="136" height="94" rx="10" stroke="currentColor" stroke-opacity="0.35" stroke-width="2"/>
                <rect x="20" y="20" width="112" height="32" rx="6" fill="currentColor" fill-opacity="0.14"/>
                <rect x="60" y="33" width="32" height="6" rx="3" fill="currentColor" fill-opacity="0.7"/>
                <rect x="20" y="58" width="112" height="32" rx="6" fill="currentColor" fill-opacity="0.1"/>
                <rect x="60" y="71" width="32" height="6" rx="3" fill="currentColor" fill-opacity="0.55"/>
                <rect x="160" y="14" width="148" height="24" rx="12" fill="currentColor" fill-opacity="0.15"/>
                <circle cx="174" cy="26" r="4" fill="currentColor"/>
                <rect x="186" y="23" width="94" height="6" rx="3" fill="currentColor" fill-opacity="0.6"/>
                <rect x="160" y="48" width="148" height="48" rx="8" stroke="currentColor" stroke-opacity="0.28" stroke-width="1.5"/>
                <rect x="172" y="60" width="84" height="7" rx="3.5" fill="currentColor" fill-opacity="0.55"/>
                <rect x="172" y="75" width="56" height="6" rx="3" fill="currentColor" fill-opacity="0.3"/>
              </svg>
            </div>
            <div class="picker-footer">
              <div class="picker-badge" data-role="picker-title">Paper Trail</div>
              <span class="picker-sub">Receipts &amp; Warranties</span>
            </div>
          </div>

          <!-- Interactive File Cabinet Shell -->
          <div class="cabinet-shell" data-role="cabinet-shell">
            <header class="cabinet-header" data-role="cabinet-header">
              <div class="header-brand" data-role="header-brand">
                <span class="cabinet-icon-tile" aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <path d="M14,8H10V6H14V8M20,4V20C20,21.11 19.11,22 18,22H6C4.89,22 4,21.11 4,20V4C4,2.89 4.89,2 6,2H18C19.11,2 20,2.89 20,4M18,13H6V20H18V13M18,4H6V11H18V4M14,15H10V17H14V15Z"/>
                  </svg>
                </span>
                <div class="header-titles">
                  <div class="cabinet-title" data-role="title-text"></div>
                  <div class="cabinet-subtitle" data-role="subtitle-text"></div>
                </div>
              </div>
              <button
                type="button"
                class="btn-primary"
                data-role="add-purchase-btn"
                data-haptic="light"
                aria-label="Add Purchase"
              >
                + Add Purchase
              </button>
            </header>

            <div class="notice-banner" data-role="notice-banner" role="status" aria-live="polite"></div>
            <div class="attention-strip" data-role="attention-strip" aria-label="Expiring Soon"></div>

            <div class="controls-bar">
              <div class="search-box">
                <input
                  type="search"
                  class="search-input"
                  data-role="search-input"
                  placeholder="Search item, model, serial, retailer, notes..."
                  aria-label="Search purchases"
                />
              </div>
              <select
                class="grouping-select"
                data-role="grouping-select"
                aria-label="Group drawers by"
              >
                <option value="area">Group: Area</option>
                <option value="category">Group: Category</option>
                <option value="status">Group: Status</option>
              </select>
              <div class="status-pills" data-role="status-pills" role="group" aria-label="Purchase status filter">
                <button
                  type="button"
                  class="status-pill"
                  data-role="status-active"
                  data-haptic="light"
                  data-active="true"
                >
                  Active
                </button>
                <button
                  type="button"
                  class="status-pill"
                  data-role="status-archived"
                  data-haptic="light"
                  data-active="false"
                >
                  Archived
                </button>
              </div>
            </div>

            <div class="cabinet-body" data-role="cabinet-body"></div>
          </div>

          <!-- Purchase Folder Detail Modal -->
          <div class="modal-layer" data-role="detail-modal" data-open="false"></div>

          <!-- Add / Edit Purchase Modal -->
          <div class="modal-layer" data-role="purchase-modal" data-z="high" data-open="false"></div>

          <!-- Document Viewer Lightbox Modal -->
          <div class="modal-layer" data-role="viewer-modal" data-z="top" data-open="false"></div>

          <datalist id="pt-retailers-list" data-role="retailers-datalist"></datalist>
        </div>

        <button
          type="button"
          class="settings-gear-btn"
          data-role="settings-gear"
          data-haptic="light"
          aria-label="Card Settings"
          title="Card Settings"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84a.48.48 0 0 0-.48.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.49.49 0 0 0-.59.22L2.74 8.87a.48.48 0 0 0 .12.61l2.03 1.58c-.05.3-.07.62-.07.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.48-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.49.49 0 0 0-.12-.61l-2.03-1.58ZM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2Z"/>
          </svg>
        </button>

        <div class="drawer-backdrop" data-role="drawer-backdrop"></div>
        <aside
          class="settings-drawer"
          data-role="settings-drawer"
          data-open="false"
          aria-label="Card Settings Drawer"
        >
          <div class="drawer-header">
            <span class="drawer-title">Settings</span>
            <button
              type="button"
              class="drawer-close-btn"
              data-role="settings-close"
              data-haptic="light"
              aria-label="Close Settings"
            >
              &times;
            </button>
          </div>
          <div class="drawer-body" data-role="drawer-body"></div>
        </aside>
      </ha-card>
    `;

    this._initHaptics();

    const gearBtn = this.shadowRoot.querySelector('[data-role="settings-gear"]');
    const closeBtn = this.shadowRoot.querySelector('[data-role="settings-close"]');
    const backdrop = this.shadowRoot.querySelector('[data-role="drawer-backdrop"]');
    const addBtn = this.shadowRoot.querySelector('[data-role="add-purchase-btn"]');
    const searchInput = this.shadowRoot.querySelector('[data-role="search-input"]');
    const groupingSelect = this.shadowRoot.querySelector('[data-role="grouping-select"]');
    const statusActiveBtn = this.shadowRoot.querySelector('[data-role="status-active"]');
    const statusArchivedBtn = this.shadowRoot.querySelector('[data-role="status-archived"]');

    gearBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this._toggleDrawer(!this._drawerOpen);
    });

    closeBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this._toggleDrawer(false);
    });

    backdrop.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this._toggleDrawer(false);
    });

    addBtn.addEventListener("click", () => {
      if (this._isWriteLockedForCurrentUser()) {
        this._haptic("failure");
        this._showNotice("Editing is restricted to Home Assistant Administrators.", "error");
        return;
      }
      this._openPurchaseModal(null);
    });

    searchInput.addEventListener("input", () => {
      this._searchQuery = searchInput.value;
      this._renderDrawersOnly();
    });

    groupingSelect.addEventListener("change", () => {
      this._haptic("selection");
      this._groupingOverride = groupingSelect.value;
      this._collapsedGroups.clear();
      this._renderCabinetContent();
    });

    statusActiveBtn.addEventListener("click", () => {
      if (this._statusView !== "active") {
        this._statusView = "active";
        this._renderCabinetContent();
      }
    });

    statusArchivedBtn.addEventListener("click", () => {
      if (this._statusView !== "archived") {
        this._statusView = "archived";
        this._renderCabinetContent();
      }
    });

    // Note: `purchase-modal` intentionally ignores backdrop clicks so partially filled
    // items are never dismissed accidentally by clicking outside the dialog.
    for (const role of ["detail-modal", "viewer-modal"]) {
      const layer = this.shadowRoot.querySelector(`[data-role="${role}"]`);
      layer.addEventListener("pointerdown", (ev) => {
        this._modalPointerDownLayer = ev.target === layer ? layer : null;
      });
      layer.addEventListener("click", (ev) => {
        const startedOnBackdrop = this._modalPointerDownLayer === layer;
        this._modalPointerDownLayer = null;
        if (ev.target !== layer || !startedOnBackdrop) return;
        if (role === "viewer-modal") {
          this._closeViewerModal();
        } else if (
          role === "detail-modal" &&
          !this._uploadPanelOpen &&
          !this._uploadBusy &&
          !this._editingAttachmentId &&
          !this._confirmDeletePurchaseId &&
          !this._confirmDeleteAttachmentId
        ) {
          this._closeDetailModal();
        }
      });
    }

    this.shadowRoot.addEventListener("keydown", (ev) => {
      if (ev.key !== "Escape") return;
      if (this._viewerOpen) {
        ev.stopPropagation();
        this._closeViewerModal();
      } else if (this._purchaseModalOpen) {
        ev.stopPropagation();
        this._closePurchaseModalWithFlush();
      } else if (this._activePurchaseId) {
        ev.stopPropagation();
        this._closeDetailModal();
      } else if (this._drawerOpen) {
        ev.stopPropagation();
        this._toggleDrawer(false);
      }
    });

    this._domBuilt = true;
  }

  _toggleDrawer(open) {
    this._drawerOpen = Boolean(open);
    const drawer = this.shadowRoot.querySelector('[data-role="settings-drawer"]');
    const backdrop = this.shadowRoot.querySelector('[data-role="drawer-backdrop"]');
    const gearBtn = this.shadowRoot.querySelector('[data-role="settings-gear"]');
    const drawerBody = this.shadowRoot.querySelector('[data-role="drawer-body"]');

    if (this._drawerOpen) {
      let liveEditor = drawerBody.querySelector('[data-role="live-editor"]');
      if (!liveEditor) {
        liveEditor = document.createElement(this._editorTag);
        liveEditor.dataset.role = "live-editor";
        liveEditor.hass = this._hass;
        liveEditor.addEventListener("config-changed", (ev) => {
          this._handleLiveEditorConfigChanged(ev);
        });
        drawerBody.appendChild(liveEditor);
      }
      liveEditor.setConfig(this._config);
    }

    drawer.dataset.open = String(this._drawerOpen);
    backdrop.dataset.open = String(this._drawerOpen);
    gearBtn.dataset.active = String(this._drawerOpen);
  }

  /* ------------ Card-Owned Persistence (Live Settings Drawer) -------------- */

  _handleLiveEditorConfigChanged(event) {
    event.stopPropagation();
    const updated = event.detail?.config;
    if (!updated || typeof updated !== "object") return;

    const cardId = this._config?.card_id || updated.card_id || "default";
    const prevGrouping = this._config?.default_grouping;

    this._config = {
      ...deepClone(DEFAULT_CONFIG),
      ...deepClone(updated),
      type: normalizeCardType(updated.type, this._defaultTag),
      card_id: cardId,
    };
    if (prevGrouping !== this._config.default_grouping) {
      this._groupingOverride = null;
    }
    this._applyConfigToView();

    const now = Date.now();
    this._localOverrideUpdatedAt = now;
    writeLocalConfigOverride(cardId, this._config, this._baseSig, now);

    if (this._saveDebounceTimer) {
      clearTimeout(this._saveDebounceTimer);
    }
    this._saveDebounceTimer = setTimeout(() => {
      this._saveDebounceTimer = null;
      this._persistUserConfigOverride();
    }, SAVE_DEBOUNCE_MS);
  }

  async _persistUserConfigOverride() {
    if (!this._hass || typeof this._hass.callWS !== "function") {
      return;
    }

    const cardId = this._config?.card_id || "default";
    const storageKey = getStorageKey(cardId);
    const payload = {
      base_sig: this._baseSig || computeConfigSignature(this._baseConfig || this._config),
      updated_at: this._localOverrideUpdatedAt || Date.now(),
      config: deepClone(this._config),
    };

    try {
      await this._hass.callWS({
        type: "frontend/set_user_data",
        key: storageKey,
        value: payload,
      });
    } catch (_) {
      // Retain localStorage fallback when WS user_data is unavailable
    }
  }

  async _hydrateUserConfigFromHass() {
    if (
      !this.isConnected ||
      this._pickerPreviewMode ||
      this._editPreview ||
      this._isInsideEditDialog() ||
      !this._hass ||
      typeof this._hass.callWS !== "function"
    ) {
      return;
    }

    const userId = this._hass.user?.id || "anon";
    const cardId = this._config?.card_id || "default";
    const hydrateKey = `${userId}|${cardId}|${this._baseSig || ""}`;
    if (
      this._hydratedUserDataKey === hydrateKey ||
      this._hydratingUserDataKey === hydrateKey
    ) {
      return;
    }
    this._hydratingUserDataKey = hydrateKey;

    try {
      const res = await this._hass.callWS({
        type: "frontend/get_user_data",
        key: getStorageKey(cardId),
      });
      this._hydratedUserDataKey = hydrateKey;
      this._hydratingUserDataKey = null;

      if (
        !this.isConnected ||
        this._pickerPreviewMode ||
        this._editPreview ||
        this._isInsideEditDialog() ||
        this._saveDebounceTimer
      ) {
        return;
      }

      const remoteEnv = parseOverrideEnvelope(res?.value, this._baseSig);
      if (
        res &&
        Object.prototype.hasOwnProperty.call(res, "value") &&
        res.value &&
        !remoteEnv
      ) {
        Promise.resolve(
          this._hass.callWS({
            type: "frontend/set_user_data",
            key: getStorageKey(cardId),
            value: null,
          })
        ).catch(() => {});
        return;
      }

      if (remoteEnv && remoteEnv.updated_at >= (this._localOverrideUpdatedAt || 0)) {
        this._localOverrideUpdatedAt = remoteEnv.updated_at;
        this._config = {
          ...deepClone(this._baseConfig || DEFAULT_CONFIG),
          ...remoteEnv.config,
          type: normalizeCardType(this._config.type, this._defaultTag),
          card_id: cardId,
        };
        writeLocalConfigOverride(cardId, this._config, this._baseSig, remoteEnv.updated_at);
        const liveEditor = this.shadowRoot?.querySelector('[data-role="live-editor"]');
        if (liveEditor && typeof liveEditor.setConfig === "function") {
          liveEditor.setConfig(this._config);
        }
        this._applyConfigToView();
      }
    } catch (_) {
      this._hydratingUserDataKey = null;
    }
  }

  /* ----------------------- Safe-DOM Rendering Methods ---------------------- */

  _applyConfigToView() {
    if (!this._domBuilt) return;
    if (this._pickerPreviewMode) {
      this._applyPickerPreviewMode();
      return;
    }

    const viewport = this.shadowRoot.querySelector('[data-role="viewport"]');
    this._applyFullscreenHeight(viewport);

    const headerEl = this.shadowRoot.querySelector('[data-role="cabinet-header"]');
    const brandEl = this.shadowRoot.querySelector('[data-role="header-brand"]');
    const showHeader = Boolean(this._config.show_header ?? DEFAULT_CONFIG.show_header);
    if (headerEl && brandEl) {
      headerEl.dataset.hidden = String(!showHeader);
      brandEl.style.display = showHeader ? "flex" : "none";
    }

    this._renderCabinetContent();
  }

  _renderNoticeBanner() {
    const banner = this.shadowRoot?.querySelector('[data-role="notice-banner"]');
    if (!banner) return;
    if (!this._noticeText) {
      banner.dataset.visible = "false";
      banner.replaceChildren();
      return;
    }
    banner.dataset.visible = "true";
    banner.dataset.kind = this._noticeKind || "info";
    const msgSpan = createEl("span", "", this._noticeText);
    const dismissBtn = createEl("button", "copy-pill", "Dismiss");
    dismissBtn.type = "button";
    dismissBtn.dataset.haptic = "light";
    dismissBtn.setAttribute("aria-label", "Dismiss notice");
    dismissBtn.addEventListener("click", () => {
      this._noticeText = "";
      this._renderNoticeBanner();
    });
    banner.replaceChildren(msgSpan, dismissBtn);
  }

  _refreshDatalists() {
    const retailersDl = this.shadowRoot?.querySelector('[data-role="retailers-datalist"]');
    if (retailersDl) {
      const nodes = this._retailers.map((r) => {
        const opt = document.createElement("option");
        opt.value = String(r);
        return opt;
      });
      retailersDl.replaceChildren(...nodes);
    }
  }

  _renderCabinetContent() {
    if (!this._domBuilt || this._pickerPreviewMode) return;

    const titleEl = this.shadowRoot.querySelector('[data-role="title-text"]');
    const subtitleEl = this.shadowRoot.querySelector('[data-role="subtitle-text"]');
    const addBtn = this.shadowRoot.querySelector('[data-role="add-purchase-btn"]');
    const groupingSelect = this.shadowRoot.querySelector('[data-role="grouping-select"]');
    const statusPills = this.shadowRoot.querySelector('[data-role="status-pills"]');
    const statusActiveBtn = this.shadowRoot.querySelector('[data-role="status-active"]');
    const statusArchivedBtn = this.shadowRoot.querySelector('[data-role="status-archived"]');

    const activeCount = this._purchases.filter((p) => p.status !== "archived").length;
    const archivedCount = this._purchases.filter((p) => p.status === "archived").length;
    const lookaheadDays = this._getEffectiveExpiringSoonDays();

    if (titleEl) {
      titleEl.textContent = String(this._config.title ?? DEFAULT_CONFIG.title);
    }
    if (subtitleEl) {
      const parts = [
        `${activeCount} active ${activeCount === 1 ? "folder" : "folders"}`,
      ];
      if (archivedCount > 0) {
        parts.push(`${archivedCount} archived`);
      }
      parts.push(`${lookaheadDays}d alert window`);
      parts.push(this._currency || "USD");
      subtitleEl.textContent = parts.join(" · ");
    }

    if (addBtn) {
      addBtn.disabled = this._isWriteLockedForCurrentUser();
    }

    const effectiveGrouping = this._getEffectiveGrouping();
    if (groupingSelect && groupingSelect.value !== effectiveGrouping) {
      groupingSelect.value = effectiveGrouping;
    }

    const showArchivedToggle = Boolean(
      this._config.show_archived_toggle ?? DEFAULT_CONFIG.show_archived_toggle
    );
    if (!showArchivedToggle && effectiveGrouping !== "status") {
      this._statusView = "active";
    }
    if (statusPills) {
      const hidePills = !showArchivedToggle || effectiveGrouping === "status";
      statusPills.dataset.hidden = String(hidePills);
    }
    if (statusActiveBtn) {
      statusActiveBtn.dataset.active = String(this._statusView === "active");
      statusActiveBtn.textContent = `Active (${activeCount})`;
    }
    if (statusArchivedBtn) {
      statusArchivedBtn.dataset.active = String(this._statusView === "archived");
      statusArchivedBtn.textContent = `Archived (${archivedCount})`;
    }

    this._renderAttentionStrip(lookaheadDays);
    this._renderDrawersOnly();
  }

  _getWarrantyDeadlineLabel(purchase) {
    const wp = String(purchase?.warranty_provider || "").trim();
    if (wp === "manufacturer") return "Manufacturer Warranty";
    if (wp === "extended_plan") return "Extended Warranty";
    if (wp === "retailer") return "Retailer Warranty";
    if (wp === "credit_card") return "Credit Card Warranty";
    return "Warranty";
  }

  _collectExpiringDeadlines(lookaheadDays) {
    const items = [];
    for (const purchase of this._purchases) {
      if (!purchase || purchase.status !== "active") continue;

      if (purchase.warranty_expiration_date) {
        const wDays = computeDaysUntil(purchase.warranty_expiration_date);
        if (wDays !== null && wDays <= lookaheadDays && wDays >= -30) {
          items.push({
            purchase,
            attachment: null,
            daysUntil: wDays,
            tone: "warranty",
            dateTypeLabel: this._getWarrantyDeadlineLabel(purchase),
          });
        }
      }

      for (const att of purchase.attachments || []) {
        if (!att || !att.expiration_date) continue;
        const days = computeDaysUntil(att.expiration_date);
        if (days === null) continue;
        if (days <= lookaheadDays && days >= -30) {
          const dtKey = String(att.date_type || "other");
          const tone =
            dtKey === "return_window"
              ? "return_window"
              : dtKey === "extended_warranty"
              ? "warranty"
              : "other";
          items.push({
            purchase,
            attachment: att,
            daysUntil: days,
            tone,
            dateTypeLabel: DATE_TYPE_LABELS[dtKey] || "Deadline",
          });
        }
      }
    }
    items.sort((a, b) => a.daysUntil - b.daysUntil);
    return items;
  }

  _renderAttentionStrip(lookaheadDays) {
    const strip = this.shadowRoot?.querySelector('[data-role="attention-strip"]');
    if (!strip) return;

    const expiring = this._collectExpiringDeadlines(lookaheadDays);
    if (expiring.length === 0) {
      strip.dataset.visible = "false";
      strip.replaceChildren();
      return;
    }

    strip.dataset.visible = "true";
    const chipNodes = expiring.map((item) => {
      const btn = createEl("button", "attention-chip");
      btn.type = "button";
      btn.dataset.haptic = "light";
      btn.dataset.tone = item.tone;
      const countdown = formatDeadlineCountdown(item.daysUntil);
      const labelText = `${item.dateTypeLabel}: ${item.purchase.name} · ${countdown}`;
      btn.setAttribute("aria-label", labelText);
      const dot = createEl("span", "chip-dot");
      const txt = createEl("span", "", labelText);
      btn.append(dot, txt);
      btn.addEventListener("click", () => {
        this._openDetailModal(item.purchase.id);
      });
      return btn;
    });
    strip.replaceChildren(...chipNodes);
  }

  _matchesSearch(purchase, queryLower) {
    if (!queryLower) return true;
    const fields = [
      purchase.name,
      purchase.model_number,
      purchase.serial_number,
      purchase.retailer,
      purchase.notes,
      CATEGORY_LABELS[purchase.category] || purchase.category,
      this._resolveAreaName(purchase.area_id),
    ];
    return fields.some((f) => typeof f === "string" && f.toLowerCase().includes(queryLower));
  }

  _nearestPurchaseDeadline(purchase) {
    let best = null;

    if (purchase.warranty_expiration_date) {
      const wDays = computeDaysUntil(purchase.warranty_expiration_date);
      if (wDays !== null) {
        best = {
          days: wDays,
          date: purchase.warranty_expiration_date,
          label: this._getWarrantyDeadlineLabel(purchase),
          tone: "warranty",
        };
      }
    }

    for (const att of purchase.attachments || []) {
      if (!att || !att.expiration_date) continue;
      const days = computeDaysUntil(att.expiration_date);
      if (days === null) continue;
      if (!best || days < best.days) {
        const dtKey = String(att.date_type || "other");
        best = {
          days,
          date: att.expiration_date,
          label: DATE_TYPE_LABELS[dtKey] || "Deadline",
          tone:
            dtKey === "return_window"
              ? "return_window"
              : dtKey === "extended_warranty"
              ? "warranty"
              : "other",
        };
      }
    }
    return best;
  }

  _renderDrawersOnly() {
    const body = this.shadowRoot?.querySelector('[data-role="cabinet-body"]');
    if (!body) return;

    const effectiveGrouping = this._getEffectiveGrouping();
    const queryLower = String(this._searchQuery || "").trim().toLowerCase();

    const visiblePurchases = this._purchases.filter((p) => {
      if (!p || typeof p !== "object") return false;
      if (effectiveGrouping !== "status") {
        const st = p.status === "archived" ? "archived" : "active";
        if (st !== this._statusView) return false;
      }
      return this._matchesSearch(p, queryLower);
    });

    if (visiblePurchases.length === 0) {
      body.replaceChildren(this._buildEmptyStateNode(queryLower));
      return;
    }

    const groups = new Map();
    for (const rec of visiblePurchases) {
      let groupKey = "unassigned";
      let groupTitle = "Unassigned";
      if (effectiveGrouping === "area") {
        const areaName = this._resolveAreaName(rec.area_id);
        groupKey = areaName === "Unassigned" ? "__unassigned__" : `area:${areaName}`;
        groupTitle = areaName;
      } else if (effectiveGrouping === "category") {
        const cat = String(rec.category || "other");
        groupKey = `cat:${cat}`;
        groupTitle = CATEGORY_LABELS[cat] || "Other";
      } else {
        const st = rec.status === "archived" ? "archived" : "active";
        groupKey = `status:${st}`;
        groupTitle = st === "archived" ? "Archived Purchases" : "Active Purchases";
      }
      if (!groups.has(groupKey)) {
        groups.set(groupKey, { key: groupKey, title: groupTitle, items: [] });
      }
      groups.get(groupKey).items.push(rec);
    }

    const sortedGroups = Array.from(groups.values()).sort((a, b) => {
      if (a.key === "__unassigned__") return 1;
      if (b.key === "__unassigned__") return -1;
      if (a.key === "status:active") return -1;
      if (b.key === "status:active") return 1;
      return a.title.localeCompare(b.title);
    });

    const drawerNodes = sortedGroups.map((grp) => this._buildDrawerNode(grp));
    body.replaceChildren(...drawerNodes);
  }

  _buildEmptyStateNode(queryLower) {
    const wrap = createEl("div", "empty-cabinet");

    const art = createEl("div", "empty-art");
    art.innerHTML = `
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M14,8H10V6H14V8M20,4V20C20,21.11 19.11,22 18,22H6C4.89,22 4,21.11 4,20V4C4,2.89 4.89,2 6,2H18C19.11,2 20,2.89 20,4M18,13H6V20H18V13M18,4H6V11H18V4M14,15H10V17H14V15Z"/>
      </svg>
    `;

    if (queryLower) {
      wrap.append(
        art,
        createEl("div", "empty-title", "No matching purchase folders"),
        createEl(
          "div",
          "empty-desc",
          "Try clearing your search filter or switching between Active and Archived drawers."
        )
      );
      const clearBtn = createEl("button", "btn-secondary", "Clear Search");
      clearBtn.type = "button";
      clearBtn.dataset.haptic = "light";
      clearBtn.addEventListener("click", () => {
        this._searchQuery = "";
        const searchInput = this.shadowRoot.querySelector('[data-role="search-input"]');
        if (searchInput) searchInput.value = "";
        this._renderDrawersOnly();
      });
      wrap.appendChild(clearBtn);
      return wrap;
    }

    if (this._statusView === "archived" && this._getEffectiveGrouping() !== "status") {
      wrap.append(
        art,
        createEl("div", "empty-title", "No archived purchases"),
        createEl(
          "div",
          "empty-desc",
          "Archived items stay searchable with their receipts and manuals while hiding from active calendar alerts."
        )
      );
      return wrap;
    }

    const pills = createEl("div", "empty-pills");
    for (const label of [
      "Protected Receipts & PDFs",
      "HA Area Drawers",
      "Calendar Return & Warranty Alerts",
    ]) {
      pills.appendChild(createEl("span", "mini-badge", label));
    }

    wrap.append(
      art,
      createEl("div", "empty-title", "Your Purchase File Cabinet is Ready"),
      createEl(
        "div",
        "empty-desc",
        "Store receipts, warranty terms, manuals, serial numbers, and support contacts for major household purchases."
      ),
      pills
    );

    if (!this._isWriteLockedForCurrentUser()) {
      const cta = createEl("button", "btn-primary", "+ File First Purchase");
      cta.type = "button";
      cta.dataset.haptic = "light";
      cta.addEventListener("click", () => this._openPurchaseModal(null));
      wrap.appendChild(cta);
    }

    return wrap;
  }

  _buildDrawerNode(grp) {
    const collapsed = this._collapsedGroups.has(grp.key);
    const section = createEl("section", "cabinet-drawer");
    section.dataset.collapsed = String(collapsed);

    const headerBtn = createEl("button", "cabinet-drawer-header");
    headerBtn.type = "button";
    headerBtn.dataset.haptic = "light";
    headerBtn.setAttribute("aria-expanded", String(!collapsed));
    headerBtn.setAttribute("aria-label", `${grp.title} (${grp.items.length})`);

    const left = createEl("div", "drawer-label-group");
    left.append(
      createEl("span", "drawer-handle"),
      createEl("span", "drawer-group-title", grp.title),
      createEl("span", "drawer-count-badge", String(grp.items.length))
    );

    const chevron = createEl("span", "drawer-chevron", "\u25BE");
    headerBtn.append(left, chevron);
    headerBtn.addEventListener("click", () => {
      if (this._collapsedGroups.has(grp.key)) {
        this._collapsedGroups.delete(grp.key);
      } else {
        this._collapsedGroups.add(grp.key);
      }
      this._renderDrawersOnly();
    });

    const grid = createEl("div", "folder-grid");
    for (const purchase of grp.items) {
      grid.appendChild(this._buildFolderCardNode(purchase));
    }

    section.append(headerBtn, grid);
    return section;
  }

  _buildFolderCardNode(purchase) {
    const cardBtn = createEl("button", "folder-card");
    cardBtn.type = "button";
    cardBtn.dataset.haptic = "light";
    cardBtn.setAttribute("aria-label", `Open purchase folder ${purchase.name}`);

    const titleRow = createEl("div", "folder-title-row");
    titleRow.appendChild(createEl("div", "folder-name", purchase.name));
    const formattedPrice = formatCurrencyAmount(
      purchase.price,
      this._currency,
      this._hass?.locale?.language
    );
    if (formattedPrice) {
      titleRow.appendChild(createEl("span", "folder-price", formattedPrice));
    }

    const subtitleParts = [
      purchase.retailer,
      purchase.model_number ? `Model ${purchase.model_number}` : null,
    ].filter(Boolean);
    const subText =
      subtitleParts.length > 0
        ? subtitleParts.join(" · ")
        : CATEGORY_LABELS[purchase.category] || "Household Purchase";
    const subEl = createEl("div", "folder-sub", subText);

    const badges = createEl("div", "folder-badges");
    if (purchase.name === UNTITLED_PURCHASE_NAME) {
      const draftBadge = createEl("span", "mini-badge", "Draft");
      draftBadge.dataset.tone = "warranty";
      badges.appendChild(draftBadge);
    }
    badges.appendChild(createEl("span", "mini-badge", purchase.purchase_date || ""));
    const attCount = Array.isArray(purchase.attachments) ? purchase.attachments.length : 0;
    badges.appendChild(
      createEl("span", "mini-badge", `${attCount} ${attCount === 1 ? "file" : "files"}`)
    );

    const nearest =
      purchase.status === "active" ? this._nearestPurchaseDeadline(purchase) : null;
    if (nearest) {
      const expBadge = createEl(
        "span",
        "mini-badge",
        `${nearest.label} · ${formatDeadlineCountdown(nearest.days)}`
      );
      expBadge.dataset.tone = nearest.tone;
      badges.appendChild(expBadge);
    } else if (purchase.status === "archived") {
      badges.appendChild(createEl("span", "mini-badge", "Archived"));
    }

    cardBtn.append(titleRow, subEl, badges);

    let holdTriggered = false;
    cardBtn.addEventListener("pointerdown", () => {
      holdTriggered = false;
      this._clearHoldTimer();
      if (purchase.serial_number) {
        this._holdTimer = setTimeout(() => {
          this._holdTimer = null;
          holdTriggered = true;
          this._haptic("medium");
          this._copyTextToClipboard(
            purchase.serial_number,
            `Copied serial # for ${purchase.name}`
          );
        }, 520);
      }
    });
    for (const evName of ["pointerup", "pointercancel", "pointerleave"]) {
      cardBtn.addEventListener(evName, () => this._clearHoldTimer());
    }

    cardBtn.addEventListener("click", (ev) => {
      if (holdTriggered) {
        ev.preventDefault();
        holdTriggered = false;
        return;
      }
      this._openDetailModal(purchase.id);
    });

    return cardBtn;
  }

  async _copyTextToClipboard(text, successMsg, fallbackPrefix = "Copied") {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(String(text));
        this._showNotice(successMsg, "success");
        return;
      }
    } catch (_) {
      // Fall through to notice fallback when clipboard permissions are restricted
    }
    this._showNotice(`${fallbackPrefix}: ${text}`, "info");
  }

  /* ---------------------- Purchase Folder Detail Modal --------------------- */

  _openDetailModal(purchaseId) {
    this._activePurchaseId = purchaseId;
    this._confirmDeletePurchaseId = null;
    this._confirmDeleteAttachmentId = null;
    this._editingAttachmentId = null;
    this._uploadPanelOpen = false;
    this._uploadError = "";
    this._renderDetailModal();
  }

  _closeDetailModal() {
    this._activePurchaseId = null;
    this._confirmDeletePurchaseId = null;
    this._confirmDeleteAttachmentId = null;
    this._editingAttachmentId = null;
    this._uploadPanelOpen = false;
    this._uploadError = "";
    const layer = this.shadowRoot?.querySelector('[data-role="detail-modal"]');
    if (layer) {
      layer.dataset.open = "false";
      layer.replaceChildren();
    }
  }

  _renderDetailModal(options = {}) {
    const fromBackendPush = Boolean(options?.fromBackendPush);
    const layer = this.shadowRoot?.querySelector('[data-role="detail-modal"]');
    if (!layer) return;

    const purchase = this._purchases.find((p) => p.id === this._activePurchaseId);
    if (!purchase) {
      layer.dataset.open = "false";
      layer.replaceChildren();
      return;
    }

    // Preserve active typing / file selection inside upload or inline attachment-edit form
    // ONLY during incoming live WS pushes while that inline subform is still open.
    if (fromBackendPush && layer.dataset.open === "true") {
      const activeEl = this.shadowRoot.activeElement;
      const inOpenUploadCard = Boolean(
        this._uploadPanelOpen &&
          activeEl &&
          typeof activeEl.closest === "function" &&
          activeEl.closest('[data-role="upload-card"]')
      );
      const inOpenEditForm = Boolean(
        this._editingAttachmentId &&
          activeEl &&
          typeof activeEl.closest === "function" &&
          activeEl.closest('[data-role="attachment-edit-form"]')
      );
      if (this._uploadBusy || inOpenUploadCard || inOpenEditForm) {
        return;
      }
    }

    layer.dataset.open = "true";
    const writeLocked = this._isWriteLockedForCurrentUser();

    const sheet = createEl("div", "modal-sheet");
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-label", purchase.name);

    const header = createEl("div", "modal-header");
    const headerMain = createEl("div", "modal-header-main");
    headerMain.appendChild(createEl("div", "modal-title", purchase.name));

    const headerPills = createEl("div", "detail-header-pills");
    const areaName = this._resolveAreaName(purchase.area_id);
    const areaPill = createEl("span", "area-sub-pill", areaName);
    areaPill.dataset.role = "detail-area-pill";
    areaPill.title = `Home Assistant Area: ${areaName}`;

    const categoryLabel = CATEGORY_LABELS[purchase.category] || purchase.category || "Other";
    const categoryPill = createEl("span", "area-sub-pill", categoryLabel);
    categoryPill.dataset.role = "detail-category-pill";
    categoryPill.title = `Category: ${categoryLabel}`;

    headerPills.append(areaPill, categoryPill);
    headerMain.appendChild(headerPills);

    const closeBtn = createEl("button", "icon-close-btn", "\u00D7");
    closeBtn.type = "button";
    closeBtn.dataset.haptic = "light";
    closeBtn.setAttribute("aria-label", "Close folder details");
    closeBtn.addEventListener("click", () => this._closeDetailModal());
    header.append(headerMain, closeBtn);

    const body = createEl("div", "modal-body");

    // 1. Balanced 6-Cell Metadata Grid:
    // Retailer · Price · Purchase Date · Item (Copy) · Model # (Copy) · Serial # (Copy)
    const metaGrid = createEl("div", "meta-grid");
    const addMetaCell = (label, value, { copyable = false, subText = "" } = {}) => {
      const hasVal =
        value !== null && value !== undefined && String(value).trim() !== "";
      const displayVal = hasVal ? String(value).trim() : "\u2014";
      const cell = createEl("div", "meta-cell");
      cell.appendChild(createEl("div", "meta-label", label));

      const row = createEl("div", "meta-val-row");
      const valSpan = createEl("span", "meta-val", displayVal);
      if (!hasVal) {
        valSpan.dataset.empty = "true";
      } else {
        valSpan.title = displayVal;
      }
      row.appendChild(valSpan);

      if (copyable && hasVal) {
        const copyBtn = createEl("button", "copy-pill", "Copy");
        copyBtn.type = "button";
        copyBtn.dataset.haptic = "light";
        copyBtn.setAttribute("aria-label", `Copy ${label}`);
        copyBtn.addEventListener("click", () => {
          this._copyTextToClipboard(
            displayVal,
            `Copied ${label} to clipboard`,
            label
          );
          copyBtn.textContent = "Copied";
          setTimeout(() => {
            copyBtn.textContent = "Copy";
          }, 1600);
        });
        row.appendChild(copyBtn);
      }
      cell.appendChild(row);

      if (subText) {
        cell.appendChild(createEl("div", "meta-sub", subText));
      }
      metaGrid.appendChild(cell);
    };

    addMetaCell("Retailer", purchase.retailer);
    addMetaCell(
      "Price",
      formatCurrencyAmount(purchase.price, this._currency, this._hass?.locale?.language)
    );
    addMetaCell("Purchase Date", purchase.purchase_date);
    addMetaCell("Item", purchase.name, {
      copyable: purchase.name !== UNTITLED_PURCHASE_NAME,
    });
    addMetaCell("Model #", purchase.model_number, { copyable: true });
    addMetaCell("Serial #", purchase.serial_number, { copyable: true });
    body.appendChild(metaGrid);

    // 2. Warranty & After-Service Section:
    // Top row: Warranty Type pill + Status ("Active"/"Archived") pill right after it
    // Second row: Warranty Expiration Date directly under the Warranty Type pill
    // Third row: Call / Support Website contacts (when present)
    const safeTel = sanitizeTelHref(purchase.support_phone || "");
    const safeUrl = sanitizeHttpUrl(purchase.support_url || "");
    const wpLabel = purchase.warranty_provider
      ? WARRANTY_PROVIDER_LABELS[purchase.warranty_provider] || purchase.warranty_provider
      : "";
    const isArchived = purchase.status === "archived";

    const actionBar = createEl("div", "action-bar");
    actionBar.dataset.role = "warranty-section";

    const warrantyPillsRow = createEl("div", "warranty-pills-row");
    const warrantyTypePill = createEl(
      "span",
      "mini-badge",
      wpLabel ? `Warranty: ${wpLabel}` : "Warranty"
    );
    warrantyTypePill.dataset.role = "warranty-type-pill";

    const statusPill = createEl(
      "span",
      "warranty-status-pill",
      isArchived ? "Archived" : "Active"
    );
    statusPill.dataset.role = "warranty-status-pill";
    statusPill.dataset.status = isArchived ? "archived" : "active";

    warrantyPillsRow.append(warrantyTypePill, statusPill);
    actionBar.appendChild(warrantyPillsRow);

    const warrantyDays = purchase.warranty_expiration_date
      ? computeDaysUntil(purchase.warranty_expiration_date)
      : null;
    const expiryRow = createEl("div", "warranty-expiry-row");
    expiryRow.dataset.role = "warranty-expiry";
    expiryRow.appendChild(createEl("span", "warranty-expiry-label", "Warranty Expires"));
    const hasExp = Boolean(
      purchase.warranty_expiration_date &&
        String(purchase.warranty_expiration_date).trim() !== ""
    );
    const expiryDateSpan = createEl(
      "span",
      "warranty-expiry-date",
      hasExp ? String(purchase.warranty_expiration_date).trim() : "\u2014"
    );
    if (!hasExp) {
      expiryDateSpan.dataset.empty = "true";
    }
    expiryRow.appendChild(expiryDateSpan);
    if (hasExp && warrantyDays !== null && !isArchived) {
      expiryRow.appendChild(
        createEl("span", "warranty-expiry-sub", `\u00B7 ${formatDeadlineCountdown(warrantyDays)}`)
      );
    }
    actionBar.appendChild(expiryRow);

    if (safeTel || safeUrl) {
      const contactsRow = createEl("div", "warranty-contacts-row");
      if (safeTel) {
        const callLink = createEl("a", "btn-secondary", `Call ${purchase.support_phone}`);
        callLink.href = safeTel;
        callLink.dataset.haptic = "light";
        contactsRow.appendChild(callLink);
      }
      if (safeUrl) {
        const urlLink = createEl("a", "btn-secondary", "Support Website \u2197");
        urlLink.href = safeUrl;
        urlLink.target = "_blank";
        urlLink.rel = "noopener noreferrer";
        urlLink.dataset.haptic = "light";
        contactsRow.appendChild(urlLink);
      }
      actionBar.appendChild(contactsRow);
    }
    body.appendChild(actionBar);

    // 3. Notes Block
    if (purchase.notes) {
      const notesWrap = createEl("div", "");
      notesWrap.appendChild(createEl("div", "meta-label", "Notes"));
      const notesBox = createEl("div", "notes-block", purchase.notes);
      notesBox.style.marginTop = "4px";
      notesWrap.appendChild(notesBox);
      body.appendChild(notesWrap);
    }

    // 4. Attachments Section + Mobile-First Upload (MDI Icons)
    const attHeader = createEl("div", "section-heading-row");
    const attachments = Array.isArray(purchase.attachments) ? purchase.attachments : [];
    attHeader.appendChild(
      createEl("div", "section-heading", `Documents & Attachments (${attachments.length})`)
    );
    if (!writeLocked) {
      const toggleUploadBtn = createIconBtn({
        icon: this._uploadPanelOpen ? "mdi:close" : "mdi:file-plus-outline",
        label: this._uploadPanelOpen ? "Close file upload" : "Add file",
        variant: this._uploadPanelOpen ? "secondary" : "primary",
        haptic: "light",
        role: "toggle-upload-btn",
      });
      toggleUploadBtn.addEventListener("click", () => {
        const opening = !this._uploadPanelOpen;
        this._uploadPanelOpen = opening;
        this._uploadError = "";
        this._renderDetailModal();
        if (opening) {
          const uploadCard = layer.querySelector('[data-role="upload-card"]');
          const fileInput = layer.querySelector('[data-role="upload-file-input"]');
          if (uploadCard && typeof uploadCard.scrollIntoView === "function") {
            uploadCard.scrollIntoView({ block: "nearest", behavior: "smooth" });
          }
          if (fileInput && typeof fileInput.click === "function") {
            try {
              fileInput.click();
            } catch (_) {
              // Keep visible file chooser input ready inside .upload-card
            }
          }
        }
      });
      attHeader.appendChild(toggleUploadBtn);
    }
    body.appendChild(attHeader);

    if (this._uploadPanelOpen && !writeLocked) {
      body.appendChild(this._buildUploadPanelNode(purchase));
    }

    const attList = createEl("div", "attachments-list");
    if (attachments.length === 0) {
      attList.appendChild(
        createEl(
          "div",
          "meta-cell",
          "No files attached yet. Tap the add-file icon above to capture a receipt photo or upload a PDF manual."
        )
      );
    } else {
      for (const att of attachments) {
        attList.appendChild(this._buildAttachmentRowNode(purchase, att, writeLocked));
      }
    }
    body.appendChild(attList);

    // 5. Folder Actions Footer (Left-to-Right: Archive · Smaller Delete · Edit)
    const footer = createEl("div", "modal-footer detail-footer");
    const leftSlot = createEl("div", "detail-footer-slot");
    leftSlot.dataset.align = "start";
    const centerSlot = createEl("div", "detail-footer-slot");
    centerSlot.dataset.align = "center";
    const rightSlot = createEl("div", "detail-footer-slot");
    rightSlot.dataset.align = "end";

    if (!writeLocked) {
      const nextStatus = isArchived ? "active" : "archived";
      const archiveBtn = createIconBtn({
        icon: isArchived
          ? "mdi:archive-arrow-up-outline"
          : "mdi:archive-arrow-down-outline",
        label: isArchived ? "Unarchive purchase" : "Archive purchase",
        variant: "secondary",
        haptic: "heavy",
        role: "archive-purchase-btn",
      });
      archiveBtn.addEventListener("click", () =>
        this._handleToggleStatus(purchase.id, nextStatus)
      );
      leftSlot.appendChild(archiveBtn);

      if (this._confirmDeletePurchaseId === purchase.id) {
        const cancelDel = createIconBtn({
          icon: "mdi:close",
          label: "Cancel delete purchase",
          variant: "secondary",
          size: "sm",
          haptic: "light",
          role: "cancel-delete-purchase-btn",
        });
        cancelDel.addEventListener("click", () => {
          this._confirmDeletePurchaseId = null;
          this._renderDetailModal();
        });
        const confirmDel = createIconBtn({
          icon: "mdi:delete-forever",
          label: "Confirm permanent delete purchase",
          variant: "danger",
          size: "sm",
          haptic: "heavy",
          role: "confirm-delete-purchase-btn",
        });
        confirmDel.addEventListener("click", () =>
          this._handleDeletePurchase(purchase.id)
        );
        centerSlot.append(cancelDel, confirmDel);
      } else {
        const delBtn = createIconBtn({
          icon: "mdi:delete-outline",
          label: "Delete purchase",
          variant: "danger",
          size: "sm",
          haptic: "",
          role: "delete-purchase-btn",
        });
        delBtn.addEventListener("click", () => {
          this._haptic("warning");
          this._confirmDeletePurchaseId = purchase.id;
          this._renderDetailModal();
        });
        centerSlot.appendChild(delBtn);
      }

      const editBtn = createIconBtn({
        icon: "mdi:pencil-outline",
        label: "Edit purchase",
        variant: "secondary",
        haptic: "light",
        role: "edit-purchase-btn",
      });
      editBtn.addEventListener("click", () => this._openPurchaseModal(purchase));
      rightSlot.appendChild(editBtn);
    } else {
      leftSlot.appendChild(
        createEl("span", "mini-badge", "Read-only (Admin Control Lock active)")
      );
    }

    footer.append(leftSlot, centerSlot, rightSlot);
    sheet.append(header, body, footer);
    layer.replaceChildren(sheet);
  }

  _buildUploadPanelNode(purchase) {
    const box = createEl("form", "upload-card");
    box.dataset.role = "upload-card";
    box.addEventListener("submit", (ev) => ev.preventDefault());

    if (this._uploadError) {
      box.appendChild(createEl("div", "form-error", this._uploadError));
    }

    const grid = createEl("div", "form-grid");

    // File input (mobile camera/photo/PDF friendly)
    const fileField = createEl("div", "form-field full");
    const fileLabel = createEl(
      "label",
      "form-label",
      `Document File (JPEG, PNG, WebP, or PDF · max ${this._integrationOptions.max_upload_mb || 25} MB)`
    );
    fileLabel.setAttribute("for", "pt-upload-file");
    const fileInput = createEl("input", "form-input");
    fileInput.type = "file";
    fileInput.id = "pt-upload-file";
    fileInput.dataset.role = "upload-file-input";
    fileInput.accept = "image/jpeg,image/png,image/webp,application/pdf";

    const selectedPill = createEl("div", "selected-file-pill");
    selectedPill.dataset.role = "selected-file-pill";
    fileField.append(fileLabel, fileInput, selectedPill);

    // Document type
    const docField = createEl("div", "form-field");
    const docLabel = createEl("label", "form-label", "Document Type");
    docLabel.setAttribute("for", "pt-upload-doctype");
    const docSelect = createEl("select", "form-select");
    docSelect.id = "pt-upload-doctype";
    for (const opt of DOC_TYPE_OPTIONS) {
      const o = createEl("option", "", opt.label);
      o.value = opt.value;
      docSelect.appendChild(o);
    }
    docField.append(docLabel, docSelect);

    fileInput.addEventListener("change", () => {
      const chosen = fileInput.files && fileInput.files[0];
      if (chosen) {
        selectedPill.textContent = `Selected: ${chosen.name} (${formatByteSize(chosen.size)})`;
        selectedPill.dataset.visible = "true";
        const errNode = box.querySelector(".form-error");
        if (errNode) errNode.remove();
        this._uploadError = "";
        const lowerName = String(chosen.name || "").toLowerCase();
        if (lowerName.includes("manual")) docSelect.value = "manual";
        else if (lowerName.includes("warranty")) docSelect.value = "warranty";
        else if (lowerName.includes("serial")) docSelect.value = "serial_plate";
      } else {
        selectedPill.textContent = "";
        selectedPill.dataset.visible = "false";
      }
    });

    // Date type
    const dtField = createEl("div", "form-field");
    const dtLabel = createEl("label", "form-label", "Tracked Deadline Type");
    dtLabel.setAttribute("for", "pt-upload-datetype");
    const dtSelect = createEl("select", "form-select");
    dtSelect.id = "pt-upload-datetype";
    for (const opt of DATE_TYPE_OPTIONS) {
      const o = createEl("option", "", opt.label);
      o.value = opt.value;
      dtSelect.appendChild(o);
    }
    dtField.append(dtLabel, dtSelect);

    // Expiration date
    const expField = createEl("div", "form-field");
    const expLabel = createEl("label", "form-label", "Expiration / Return Deadline");
    expLabel.setAttribute("for", "pt-upload-expdate");
    const expInput = createEl("input", "form-input");
    expInput.type = "date";
    expInput.id = "pt-upload-expdate";
    expField.append(expLabel, expInput);

    grid.append(fileField, docField, dtField, expField);

    const actions = createEl("div", "upload-card-actions");
    const cancelUploadBtn = createIconBtn({
      icon: "mdi:close",
      label: "Cancel file upload",
      variant: "secondary",
      haptic: "light",
      role: "upload-cancel-btn",
    });
    cancelUploadBtn.addEventListener("click", () => {
      this._uploadPanelOpen = false;
      this._uploadError = "";
      this._renderDetailModal();
    });

    const uploadBtn = createIconBtn({
      icon: "mdi:upload",
      label: this._uploadBusy ? "Uploading document" : "Upload document",
      variant: "primary",
      haptic: "",
      role: "upload-submit-btn",
    });
    uploadBtn.disabled = this._uploadBusy;
    uploadBtn.addEventListener("click", async () => {
      const chosen = fileInput.files && fileInput.files[0];
      if (!chosen) {
        this._haptic("failure");
        this._uploadError = "Select a receipt image or PDF file to upload.";
        this._showUploadErrorInline(box, this._uploadError);
        return;
      }
      if (expInput.value && !dtSelect.value) {
        this._haptic("warning");
        this._uploadError = "Choose a Tracked Deadline Type when an Expiration Date is set.";
        this._showUploadErrorInline(box, this._uploadError);
        return;
      }
      const maxBytes = (Number(this._integrationOptions.max_upload_mb) || 25) * 1024 * 1024;
      if (chosen.size > maxBytes) {
        this._haptic("failure");
        this._uploadError = `Selected file exceeds the ${this._integrationOptions.max_upload_mb || 25} MB limit.`;
        this._showUploadErrorInline(box, this._uploadError);
        return;
      }

      this._uploadBusy = true;
      uploadBtn.disabled = true;
      this._expectHapticConfirmation("upload_attachment");

      try {
        await this._uploadAttachmentMultipart({
          purchaseId: purchase.id,
          file: chosen,
          docType: docSelect.value,
          dateType: dtSelect.value || "",
          expirationDate: expInput.value || "",
        });
        this._uploadBusy = false;
        this._uploadPanelOpen = false;
        this._uploadError = "";
        this._confirmPendingHaptic("upload_attachment", "success");
        this._showNotice(`Uploaded ${chosen.name}`, "success");
        await this._refreshBackendList();
      } catch (err) {
        this._uploadBusy = false;
        this._pendingHaptics.delete("upload_attachment");
        this._haptic("failure");
        uploadBtn.disabled = false;
        this._uploadError = String(err?.message || err || "Upload failed.");
        this._showUploadErrorInline(box, this._uploadError);
      }
    });

    actions.append(cancelUploadBtn, uploadBtn);
    box.append(grid, actions);
    return box;
  }

  _showUploadErrorInline(containerEl, message) {
    if (!containerEl) return;
    let errNode = containerEl.querySelector(".form-error");
    if (!errNode) {
      errNode = createEl("div", "form-error");
      containerEl.prepend(errNode);
    }
    errNode.textContent = message;
  }

  async _uploadAttachmentMultipart({
    purchaseId,
    file,
    docType,
    dateType,
    expirationDate,
  }) {
    const formData = new FormData();
    formData.append("purchase_id", purchaseId);
    formData.append("file", file, file.name);
    formData.append("doc_type", docType);
    if (dateType) formData.append("date_type", dateType);
    if (expirationDate) formData.append("expiration_date", expirationDate);

    const uploadUrl = resolveBackendPath("/api/paper_trail/upload", this._hass);
    let resp;
    if (typeof this._hass?.fetchWithAuth === "function") {
      resp = await this._hass.fetchWithAuth("/api/paper_trail/upload", {
        method: "POST",
        body: formData,
      });
    } else {
      const token = this._hass?.auth?.data?.access_token || "";
      resp = await fetch(uploadUrl, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
    }

    let bodyJson = null;
    try {
      bodyJson = await resp.json();
    } catch (_) {
      bodyJson = null;
    }

    if (!resp.ok) {
      throw new Error(bodyJson?.message || `Upload failed (HTTP ${resp.status})`);
    }
    return bodyJson;
  }

  _buildAttachmentRowNode(purchase, att, writeLocked) {
    const isEditingFile = this._editingAttachmentId === att.id && !writeLocked;
    const displayName = att.original_filename || att.stored_filename || "document";
    const row = createEl("div", "attachment-row");
    row.dataset.editing = String(isEditingFile);
    const main = createEl("div", "attachment-main");
    const info = createEl("div", "attachment-info");

    info.appendChild(createEl("div", "attachment-name", displayName));

    const meta = createEl("div", "attachment-meta");
    meta.appendChild(
      createEl("span", "mini-badge", DOC_TYPE_LABELS[att.doc_type] || "Document")
    );
    meta.appendChild(createEl("span", "", formatByteSize(att.size_bytes)));
    meta.appendChild(
      createEl("span", "", att.mime_type === "application/pdf" ? "PDF" : "Image")
    );
    if (att.expiration_date) {
      const dtKey = String(att.date_type || "other");
      const days = computeDaysUntil(att.expiration_date);
      const chip = createEl(
        "span",
        "mini-badge",
        `${DATE_TYPE_LABELS[dtKey] || "Deadline"}: ${att.expiration_date} (${formatDeadlineCountdown(days)})`
      );
      chip.dataset.tone =
        dtKey === "return_window"
          ? "return_window"
          : dtKey === "extended_warranty"
          ? "warranty"
          : "other";
      meta.appendChild(chip);
    }
    info.appendChild(meta);

    const actions = createEl("div", "attachment-actions");

    if (!isEditingFile) {
      // Normal purchase view: View + Edit MDI icons only (no Delete button)
      const viewBtn = createIconBtn({
        icon: "mdi:eye-outline",
        label: `View ${displayName}`,
        variant: "secondary",
        haptic: "light",
        role: "attachment-view-btn",
      });
      viewBtn.addEventListener("click", () => this._openViewerModal(purchase.id, att));
      actions.appendChild(viewBtn);

      if (!writeLocked) {
        const editMetaBtn = createIconBtn({
          icon: "mdi:pencil-outline",
          label: `Edit metadata for ${displayName}`,
          variant: "secondary",
          haptic: "light",
          role: "attachment-edit-btn",
        });
        editMetaBtn.addEventListener("click", () => {
          this._editingAttachmentId = att.id;
          this._confirmDeleteAttachmentId = null;
          this._renderDetailModal();
        });
        actions.appendChild(editMetaBtn);
      }
    } else {
      // File edit view mode: Delete MDI icon in the top-right (no Close button)
      if (this._confirmDeleteAttachmentId === att.id) {
        const cancelBtn = createIconBtn({
          icon: "mdi:close",
          label: `Cancel deleting ${displayName}`,
          variant: "secondary",
          haptic: "light",
          role: "attachment-cancel-delete-btn",
        });
        cancelBtn.addEventListener("click", () => {
          this._confirmDeleteAttachmentId = null;
          this._renderDetailModal();
        });
        const confirmBtn = createIconBtn({
          icon: "mdi:delete-forever",
          label: `Confirm delete ${displayName}`,
          variant: "danger",
          haptic: "heavy",
          role: "attachment-confirm-delete-btn",
        });
        confirmBtn.addEventListener("click", () =>
          this._handleDeleteAttachment(purchase.id, att.id)
        );
        actions.append(cancelBtn, confirmBtn);
      } else {
        const delBtn = createIconBtn({
          icon: "mdi:delete-outline",
          label: `Delete ${displayName}`,
          variant: "danger",
          haptic: "",
          role: "attachment-delete-btn",
        });
        delBtn.addEventListener("click", () => {
          this._haptic("warning");
          this._confirmDeleteAttachmentId = att.id;
          this._renderDetailModal();
        });
        actions.appendChild(delBtn);
      }
    }

    main.append(info, actions);
    row.appendChild(main);

    if (isEditingFile) {
      row.appendChild(this._buildAttachmentEditForm(purchase.id, att));
    }

    return row;
  }

  _buildAttachmentEditForm(purchaseId, att) {
    const displayName = att.original_filename || att.stored_filename || "document";
    const wrap = createEl("div", "form-grid");
    wrap.dataset.role = "attachment-edit-form";

    const docSelect = createEl("select", "form-select");
    docSelect.setAttribute("aria-label", "Document Type");
    for (const opt of DOC_TYPE_OPTIONS) {
      const o = createEl("option", "", opt.label);
      o.value = opt.value;
      o.selected = opt.value === att.doc_type;
      docSelect.appendChild(o);
    }

    const dtSelect = createEl("select", "form-select");
    dtSelect.setAttribute("aria-label", "Deadline Type");
    for (const opt of DATE_TYPE_OPTIONS) {
      const o = createEl("option", "", opt.label);
      o.value = opt.value;
      o.selected = opt.value === (att.date_type || "");
      dtSelect.appendChild(o);
    }

    const expInput = createEl("input", "form-input");
    expInput.type = "date";
    expInput.setAttribute("aria-label", "Expiration Date");
    expInput.value = att.expiration_date || "";

    // Bottom bar of file edit view: View MDI icon on bottom-left, Save MDI icon on bottom-right
    const footerRow = createEl("div", "attachment-edit-footer");

    const viewBtn = createIconBtn({
      icon: "mdi:eye-outline",
      label: `View ${displayName}`,
      variant: "secondary",
      haptic: "light",
      role: "attachment-edit-view-btn",
    });
    viewBtn.addEventListener("click", () => this._openViewerModal(purchaseId, att));

    const saveBtn = createIconBtn({
      icon: "mdi:content-save-outline",
      label: `Save metadata for ${displayName}`,
      variant: "primary",
      haptic: "light",
      role: "attachment-save-btn",
    });
    saveBtn.addEventListener("click", async () => {
      if (expInput.value && !dtSelect.value) {
        this._haptic("warning");
        this._showNotice("Select a Deadline Type when an Expiration Date is set.", "error");
        return;
      }
      try {
        await this._hass.callWS({
          type: "paper_trail/update_attachment",
          purchase_id: purchaseId,
          attachment_id: att.id,
          doc_type: docSelect.value,
          date_type: dtSelect.value || null,
          expiration_date: expInput.value || null,
          op_id: makeOpId(),
        });
        this._editingAttachmentId = null;
        this._confirmDeleteAttachmentId = null;
        this._renderDetailModal();
        await this._refreshBackendList();
      } catch (err) {
        this._haptic("failure");
        this._showNotice(err?.message || "Failed updating attachment.", "error");
      }
    });

    footerRow.append(viewBtn, saveBtn);
    wrap.append(docSelect, dtSelect, expInput, footerRow);
    return wrap;
  }

  /* ----------------------- Document Viewer Lightbox ------------------------ */

  async _openViewerModal(purchaseId, att) {
    this._viewerOpen = true;
    this._viewerPurchaseId = purchaseId;
    this._viewerAttachment = att;
    this._viewerScale = 1;
    this._viewerFitScale = 1;
    this._viewerFitWidthScale = 1;
    this._viewerMinScale = 0.05;
    this._viewerMaxScale = 8;
    this._viewerNatW = 0;
    this._viewerNatH = 0;
    this._viewerMode = "fit-all";
    this._viewerRetriedSign = false;
    this._viewerSignedUrl = resolveBackendPath(att.signed_url || "", this._hass);
    this._renderViewerModal();
    await this._refreshViewerSignedUrl({ forceRender: !this._viewerSignedUrl });
  }

  async _refreshViewerSignedUrl({ forceRender = true } = {}) {
    if (
      !this._viewerOpen ||
      !this._viewerPurchaseId ||
      !this._viewerAttachment?.id ||
      typeof this._hass?.callWS !== "function"
    ) {
      return;
    }
    try {
      const res = await this._hass.callWS({
        type: "paper_trail/sign_file_url",
        purchase_id: this._viewerPurchaseId,
        attachment_id: this._viewerAttachment.id,
      });
      const rawUrl = res?.url || res?.signed_url || "";
      if (rawUrl && this._viewerOpen) {
        const nextUrl = resolveBackendPath(rawUrl, this._hass);
        const hadUrl = Boolean(this._viewerSignedUrl);
        this._viewerSignedUrl = nextUrl;
        if (forceRender || !hadUrl) {
          this._renderViewerModal();
        } else {
          const openLink = this.shadowRoot?.querySelector('[data-role="viewer-open-link"]');
          if (openLink) {
            openLink.href = nextUrl;
          }
        }
      }
    } catch (_) {
      // Keep existing signed_url fallback
    }
  }

  _closeViewerModal() {
    this._viewerOpen = false;
    this._viewerAttachment = null;
    this._viewerPurchaseId = null;
    this._viewerSignedUrl = "";
    this._viewerScale = 1;
    this._viewerNatW = 0;
    this._viewerNatH = 0;
    this._viewerMode = "fit-all";
    const layer = this.shadowRoot?.querySelector('[data-role="viewer-modal"]');
    if (layer) {
      layer.dataset.open = "false";
      layer.replaceChildren();
    }
  }

  _computeViewerFitScales(canvas, natW, natH) {
    const pad = 16;
    const availW = Math.max(80, (canvas?.clientWidth || 320) - pad);
    const availH = Math.max(80, (canvas?.clientHeight || 360) - pad);
    const fitWidthScale = availW / Math.max(1, natW);
    const fitHeightScale = availH / Math.max(1, natH);
    const fitAllScale = Math.min(fitWidthScale, fitHeightScale);
    const minScale = Math.max(0.02, fitAllScale * 0.85);
    const maxScale = Math.max(fitWidthScale * 5, fitAllScale * 6, 4);
    return { fitAllScale, fitWidthScale, minScale, maxScale };
  }

  _applyViewerScale(nextScale, { anchorClientX = null, anchorClientY = null, scrollToTop = false } = {}) {
    const layer = this.shadowRoot?.querySelector('[data-role="viewer-modal"]');
    if (!layer || !this._viewerNatW || !this._viewerNatH) return;
    const canvas = layer.querySelector('[data-role="viewer-canvas"]');
    const img = layer.querySelector('[data-role="viewer-img"]');
    const readout = layer.querySelector('[data-role="viewer-zoom-readout"]');
    if (!canvas || !img) return;

    const clamped = Math.min(
      this._viewerMaxScale,
      Math.max(this._viewerMinScale, Number(nextScale) || this._viewerFitScale || 1)
    );
    const prevScale = this._viewerScale || clamped;
    const rect = canvas.getBoundingClientRect();
    const focalX =
      anchorClientX !== null && Number.isFinite(anchorClientX)
        ? anchorClientX - rect.left
        : canvas.clientWidth / 2;
    const focalY =
      anchorClientY !== null && Number.isFinite(anchorClientY)
        ? anchorClientY - rect.top
        : canvas.clientHeight / 2;

    const contentX = canvas.scrollLeft + focalX;
    const contentY = canvas.scrollTop + focalY;

    this._viewerScale = clamped;
    const targetW = Math.max(1, Math.round(this._viewerNatW * clamped));
    const targetH = Math.max(1, Math.round(this._viewerNatH * clamped));
    img.style.width = `${targetW}px`;
    img.style.height = `${targetH}px`;
    img.dataset.scale = clamped.toFixed(4);

    if (scrollToTop) {
      canvas.scrollTop = 0;
      canvas.scrollLeft = Math.max(0, Math.round((canvas.scrollWidth - canvas.clientWidth) / 2));
    } else if (prevScale > 0 && Math.abs(clamped - prevScale) > 1e-5) {
      const ratio = clamped / prevScale;
      canvas.scrollLeft = Math.max(0, contentX * ratio - focalX);
      canvas.scrollTop = Math.max(0, contentY * ratio - focalY);
    }

    if (readout) {
      const base = this._viewerFitScale > 0 ? this._viewerFitScale : 1;
      const pct = Math.max(10, Math.round((clamped / base) * 100));
      readout.textContent = `${pct}%`;
    }
  }

  _bindViewerGestures(canvas, img) {
    const activePointers = new Map();
    let pinchPrevDist = 0;
    let pinchPrevMid = null;
    let lastTapTime = 0;
    let lastTapPos = null;
    let movedDuringPointer = false;

    const getTwoPointers = () => {
      const pts = Array.from(activePointers.values());
      return pts.length >= 2 ? [pts[0], pts[1]] : null;
    };

    canvas.addEventListener("pointerdown", (ev) => {
      if (ev.pointerType === "mouse" && ev.button !== 0) return;
      activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      canvas.dataset.panning = "true";
      if (activePointers.size === 1) {
        movedDuringPointer = false;
      }
      if (typeof canvas.setPointerCapture === "function") {
        try {
          canvas.setPointerCapture(ev.pointerId);
        } catch (_) {
          // Ignore synthetic pointer events without active pointerId
        }
      }
      const pair = getTwoPointers();
      if (pair) {
        pinchPrevDist = Math.hypot(pair[1].x - pair[0].x, pair[1].y - pair[0].y);
        pinchPrevMid = {
          x: (pair[0].x + pair[1].x) / 2,
          y: (pair[0].y + pair[1].y) / 2,
        };
      }
    });

    canvas.addEventListener("pointermove", (ev) => {
      if (!activePointers.has(ev.pointerId)) return;
      const prevPt = activePointers.get(ev.pointerId);
      const nextPt = { x: ev.clientX, y: ev.clientY };
      activePointers.set(ev.pointerId, nextPt);

      if (activePointers.size === 1) {
        const dx = nextPt.x - prevPt.x;
        const dy = nextPt.y - prevPt.y;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
          movedDuringPointer = true;
        }
        canvas.scrollLeft -= dx;
        canvas.scrollTop -= dy;
        return;
      }

      const pair = getTwoPointers();
      if (pair && this._viewerNatW > 0) {
        const dist = Math.hypot(pair[1].x - pair[0].x, pair[1].y - pair[0].y);
        const mid = {
          x: (pair[0].x + pair[1].x) / 2,
          y: (pair[0].y + pair[1].y) / 2,
        };
        if (pinchPrevDist > 4 && dist > 4) {
          const nextScale = this._viewerScale * (dist / pinchPrevDist);
          this._viewerMode = "custom";
          this._applyViewerScale(nextScale, {
            anchorClientX: mid.x,
            anchorClientY: mid.y,
          });
        }
        if (pinchPrevMid) {
          canvas.scrollLeft -= mid.x - pinchPrevMid.x;
          canvas.scrollTop -= mid.y - pinchPrevMid.y;
        }
        pinchPrevDist = dist;
        pinchPrevMid = mid;
      }
    });

    const endPointer = (ev) => {
      const wasSingle = activePointers.size === 1;
      activePointers.delete(ev.pointerId);
      if (activePointers.size === 0) {
        canvas.dataset.panning = "false";
        pinchPrevDist = 0;
        pinchPrevMid = null;
        if (wasSingle && !movedDuringPointer && ev.type === "pointerup" && this._viewerNatW > 0) {
          const now = Date.now();
          const nearPrev =
            lastTapPos &&
            Math.hypot(ev.clientX - lastTapPos.x, ev.clientY - lastTapPos.y) < 28;
          if (now - lastTapTime < 320 && nearPrev) {
            lastTapTime = 0;
            lastTapPos = null;
            const atFitAll = Math.abs(this._viewerScale - this._viewerFitScale) <= this._viewerFitScale * 0.08;
            const target = atFitAll
              ? Math.max(this._viewerFitWidthScale, this._viewerFitScale * 2.2)
              : this._viewerFitScale;
            this._viewerMode = atFitAll ? "custom" : "fit-all";
            this._applyViewerScale(target, {
              anchorClientX: ev.clientX,
              anchorClientY: ev.clientY,
            });
          } else {
            lastTapTime = now;
            lastTapPos = { x: ev.clientX, y: ev.clientY };
          }
        }
      } else if (activePointers.size === 1) {
        pinchPrevDist = 0;
        pinchPrevMid = null;
      }
    };

    canvas.addEventListener("pointerup", endPointer);
    canvas.addEventListener("pointercancel", endPointer);

    // Wheel / trackpad pinch zoom (`Ctrl` + wheel zooms around pointer; plain wheel scrolls receipt)
    canvas.addEventListener(
      "wheel",
      (ev) => {
        if (!this._viewerNatW || (!ev.ctrlKey && !ev.metaKey)) return;
        ev.preventDefault();
        const factor = ev.deltaY < 0 ? 1.18 : 1 / 1.18;
        this._viewerMode = "custom";
        this._applyViewerScale(this._viewerScale * factor, {
          anchorClientX: ev.clientX,
          anchorClientY: ev.clientY,
        });
      },
      { passive: false }
    );

    // Initialize exact natural receipt dimensions as soon as image decodes
    const initFromNaturalSize = () => {
      const natW = img.naturalWidth || 0;
      const natH = img.naturalHeight || 0;
      if (!natW || !natH) return;
      this._viewerNatW = natW;
      this._viewerNatH = natH;
      const scales = this._computeViewerFitScales(canvas, natW, natH);
      this._viewerFitScale = scales.fitAllScale;
      this._viewerFitWidthScale = scales.fitWidthScale;
      this._viewerMinScale = scales.minScale;
      this._viewerMaxScale = scales.maxScale;
      const startScale =
        this._viewerMode === "fit-width" ? scales.fitWidthScale : scales.fitAllScale;
      this._viewerScale = startScale;
      this._applyViewerScale(startScale, { scrollToTop: true });
    };

    img.addEventListener("load", initFromNaturalSize);
    if (img.complete && img.naturalWidth > 0) {
      window.requestAnimationFrame(() => initFromNaturalSize());
    }
  }

  _renderViewerModal() {
    const layer = this.shadowRoot?.querySelector('[data-role="viewer-modal"]');
    if (!layer) return;
    if (!this._viewerOpen || !this._viewerAttachment) {
      layer.dataset.open = "false";
      layer.replaceChildren();
      return;
    }

    layer.dataset.open = "true";
    const att = this._viewerAttachment;
    const isPdf = att.mime_type === "application/pdf";
    const sheet = createEl("div", "modal-sheet viewer-sheet");
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-label", att.original_filename || "Document Viewer");

    const header = createEl("div", "modal-header");
    header.appendChild(
      createEl("div", "modal-title", att.original_filename || "Document Preview")
    );
    const closeBtn = createEl("button", "icon-close-btn", "\u00D7");
    closeBtn.type = "button";
    closeBtn.dataset.haptic = "light";
    closeBtn.setAttribute("aria-label", "Close document viewer");
    closeBtn.addEventListener("click", () => this._closeViewerModal());
    header.appendChild(closeBtn);

    const body = createEl("div", "modal-body viewer-body");
    const canvas = createEl("div", "viewer-canvas");
    canvas.dataset.role = "viewer-canvas";
    canvas.dataset.pdf = String(isPdf);

    if (!this._viewerSignedUrl) {
      const stage = createEl("div", "viewer-stage");
      stage.appendChild(createEl("span", "", "Generating signed document link..."));
      canvas.appendChild(stage);
    } else if (isPdf) {
      const iframe = createEl("iframe", "viewer-iframe");
      iframe.src = this._viewerSignedUrl;
      iframe.title = att.original_filename || "PDF Document";
      iframe.setAttribute("sandbox", "allow-same-origin");
      canvas.appendChild(iframe);
    } else {
      const stage = createEl("div", "viewer-stage");
      const img = createEl("img", "viewer-img");
      img.dataset.role = "viewer-img";
      img.draggable = false;
      img.src = this._viewerSignedUrl;
      img.alt = att.original_filename || "Attachment preview";
      img.addEventListener("error", () => {
        if (!this._viewerRetriedSign) {
          this._viewerRetriedSign = true;
          this._refreshViewerSignedUrl({ forceRender: true });
        }
      });
      stage.appendChild(img);
      canvas.appendChild(stage);
      this._bindViewerGestures(canvas, img);
    }
    body.appendChild(canvas);

    const footer = createEl("div", "modal-footer");
    const left = createEl("div", "attachment-actions");
    if (!isPdf) {
      const zoomOutBtn = createIconBtn({
        icon: "mdi:magnify-minus-outline",
        label: "Zoom out",
        variant: "secondary",
        size: "sm",
        haptic: "light",
        role: "viewer-zoom-out",
      });
      zoomOutBtn.addEventListener("click", () => {
        if (!this._viewerNatW) return;
        this._viewerMode = "custom";
        this._applyViewerScale(this._viewerScale / 1.35);
      });

      const zoomReadout = createEl("button", "viewer-zoom-readout", "100%");
      zoomReadout.type = "button";
      zoomReadout.dataset.role = "viewer-zoom-readout";
      zoomReadout.dataset.haptic = "light";
      zoomReadout.setAttribute("aria-label", "Reset zoom to fit entire document");
      zoomReadout.title = "Fit entire document";
      zoomReadout.addEventListener("click", () => {
        if (!this._viewerNatW) return;
        const scales = this._computeViewerFitScales(
          canvas,
          this._viewerNatW,
          this._viewerNatH
        );
        this._viewerFitScale = scales.fitAllScale;
        this._viewerFitWidthScale = scales.fitWidthScale;
        this._viewerMode = "fit-all";
        this._applyViewerScale(scales.fitAllScale, { scrollToTop: true });
      });

      const zoomInBtn = createIconBtn({
        icon: "mdi:magnify-plus-outline",
        label: "Zoom in",
        variant: "secondary",
        size: "sm",
        haptic: "light",
        role: "viewer-zoom-in",
      });
      zoomInBtn.addEventListener("click", () => {
        if (!this._viewerNatW) return;
        this._viewerMode = "custom";
        this._applyViewerScale(this._viewerScale * 1.35);
      });

      const fitWidthBtn = createIconBtn({
        icon: "mdi:arrow-expand-horizontal",
        label: "Fit receipt width",
        variant: "secondary",
        size: "sm",
        haptic: "light",
        role: "viewer-fit-width",
      });
      fitWidthBtn.addEventListener("click", () => {
        if (!this._viewerNatW) return;
        const scales = this._computeViewerFitScales(
          canvas,
          this._viewerNatW,
          this._viewerNatH
        );
        this._viewerFitScale = scales.fitAllScale;
        this._viewerFitWidthScale = scales.fitWidthScale;
        this._viewerMode = "fit-width";
        this._applyViewerScale(scales.fitWidthScale, { scrollToTop: true });
      });

      const fitPageBtn = createIconBtn({
        icon: "mdi:fit-to-page-outline",
        label: "Fit entire document",
        variant: "secondary",
        size: "sm",
        haptic: "light",
        role: "viewer-fit-page",
      });
      fitPageBtn.addEventListener("click", () => {
        if (!this._viewerNatW) return;
        const scales = this._computeViewerFitScales(
          canvas,
          this._viewerNatW,
          this._viewerNatH
        );
        this._viewerFitScale = scales.fitAllScale;
        this._viewerFitWidthScale = scales.fitWidthScale;
        this._viewerMode = "fit-all";
        this._applyViewerScale(scales.fitAllScale, { scrollToTop: true });
      });

      left.append(zoomOutBtn, zoomReadout, zoomInBtn, fitWidthBtn, fitPageBtn);
    } else {
      left.appendChild(createEl("span", "mini-badge", "Signed inline PDF"));
    }

    const right = createEl("div", "attachment-actions");
    if (this._viewerSignedUrl) {
      const openLink = createEl("a", "icon-btn icon-btn-primary");
      openLink.dataset.role = "viewer-open-link";
      openLink.href = this._viewerSignedUrl;
      openLink.target = "_blank";
      openLink.rel = "noopener noreferrer";
      openLink.dataset.haptic = "light";
      openLink.setAttribute("aria-label", "Open or download document");
      openLink.title = "Open or download document";
      openLink.appendChild(createMdiIcon("mdi:open-in-new", 21));
      right.appendChild(openLink);
    }

    footer.append(left, right);
    sheet.append(header, body, footer);
    layer.replaceChildren(sheet);
  }

  /* ----------------------- Add / Edit Purchase Modal ----------------------- */

  _clearPurchaseAutoSaveTimer() {
    if (this._purchaseAutoSaveTimer) {
      clearTimeout(this._purchaseAutoSaveTimer);
      this._purchaseAutoSaveTimer = null;
    }
  }

  _updateAutoSavePill(state = "", text = "") {
    this._purchaseAutoSaveState = state;
    const pill = this.shadowRoot?.querySelector('[data-role="autosave-pill"]');
    if (!pill) return;
    if (!state || !text) {
      pill.dataset.visible = "false";
      pill.dataset.state = "";
      pill.textContent = "";
      return;
    }
    pill.dataset.visible = "true";
    pill.dataset.state = state;
    pill.textContent = text;
  }

  _openPurchaseModal(existingPurchase = null) {
    this._clearPurchaseAutoSaveTimer();
    this._purchaseAutoSaveQueued = false;
    this._purchaseModalOpen = true;
    this._purchaseModalMode = existingPurchase ? "edit" : "create";
    this._purchaseFormOriginal = existingPurchase ? deepClone(existingPurchase) : null;
    this._createdDuringSessionId = null;
    this._purchaseFormDirty = false;
    this._purchaseAutoSaveModifiedExisting = false;
    this._purchaseAutoSaveState = "";
    this._purchaseFormError = "";
    this._purchaseFormSaving = false;

    const existingName =
      existingPurchase && existingPurchase.name !== UNTITLED_PURCHASE_NAME
        ? existingPurchase.name || ""
        : "";

    this._purchaseFormDraft = existingPurchase
      ? {
          id: existingPurchase.id,
          name: existingName,
          category: existingPurchase.category || "appliances",
          area_id: existingPurchase.area_id || "",
          purchase_date: existingPurchase.purchase_date || todayIsoDate(),
          warranty_expiration_date: existingPurchase.warranty_expiration_date || "",
          price:
            existingPurchase.price !== null && existingPurchase.price !== undefined
              ? String(existingPurchase.price)
              : "",
          retailer: existingPurchase.retailer || "",
          model_number: existingPurchase.model_number || "",
          serial_number: existingPurchase.serial_number || "",
          warranty_provider: existingPurchase.warranty_provider || "",
          support_phone: existingPurchase.support_phone || "",
          support_url: existingPurchase.support_url || "",
          notes: existingPurchase.notes || "",
          status: existingPurchase.status || "active",
        }
      : {
          id: "",
          name: "",
          category: "appliances",
          area_id: "",
          purchase_date: todayIsoDate(),
          warranty_expiration_date: "",
          price: "",
          retailer: "",
          model_number: "",
          serial_number: "",
          warranty_provider: "",
          support_phone: "",
          support_url: "",
          notes: "",
          status: "active",
        };
    this._renderPurchaseModal();
  }

  _resetAndHidePurchaseModal() {
    this._clearPurchaseAutoSaveTimer();
    this._purchaseAutoSaveQueued = false;
    this._purchaseModalOpen = false;
    this._purchaseFormOriginal = null;
    this._createdDuringSessionId = null;
    this._purchaseFormDirty = false;
    this._purchaseAutoSaveModifiedExisting = false;
    this._purchaseAutoSaveState = "";
    this._purchaseFormError = "";
    this._purchaseFormSaving = false;
    this._purchaseFormDraft = null;
    const layer = this.shadowRoot?.querySelector('[data-role="purchase-modal"]');
    if (layer) {
      layer.dataset.open = "false";
      layer.replaceChildren();
    }
  }

  _buildAutoSavePayload(draft) {
    const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(String(draft.purchase_date || "").trim())
      ? String(draft.purchase_date).trim()
      : this._purchaseFormOriginal?.purchase_date || todayIsoDate();

    const rawWarrantyExp = String(draft.warranty_expiration_date || "").trim();
    const cleanWarrantyExp = /^\d{4}-\d{2}-\d{2}$/.test(rawWarrantyExp)
      ? rawWarrantyExp
      : null;

    const rawPrice = String(draft.price ?? "").trim();
    let cleanPrice = null;
    if (rawPrice !== "") {
      const num = Number(rawPrice);
      if (Number.isFinite(num) && num >= 0) {
        cleanPrice = num;
      }
    }

    const rawUrl = String(draft.support_url || "").trim();
    const cleanUrl = rawUrl ? sanitizeHttpUrl(rawUrl) || null : null;

    return {
      id: draft.id || this._createdDuringSessionId || null,
      name: String(draft.name || "").trim() || UNTITLED_PURCHASE_NAME,
      category: CATEGORY_LABELS[draft.category] ? draft.category : "appliances",
      area_id: String(draft.area_id || "").trim() || null,
      purchase_date: cleanDate,
      warranty_expiration_date: cleanWarrantyExp,
      price: cleanPrice,
      retailer: String(draft.retailer || "").trim() || null,
      model_number: String(draft.model_number || "").trim() || null,
      serial_number: String(draft.serial_number || "").trim() || null,
      warranty_provider: draft.warranty_provider || null,
      support_phone: String(draft.support_phone || "").trim() || null,
      support_url: cleanUrl,
      notes: String(draft.notes || "").trim() || null,
      status: draft.status || "active",
    };
  }

  _schedulePurchaseAutoSave() {
    if (!this._purchaseModalOpen || !this._purchaseFormDraft || this._purchaseFormSaving) {
      return;
    }
    this._purchaseFormDirty = true;
    this._clearPurchaseAutoSaveTimer();
    this._updateAutoSavePill("saving", "Saving\u2026");
    this._purchaseAutoSaveTimer = setTimeout(() => {
      this._purchaseAutoSaveTimer = null;
      this._runPurchaseAutoSave();
    }, AUTO_SAVE_DEBOUNCE_MS);
  }

  async _runPurchaseAutoSave() {
    if (
      !this._purchaseFormDraft ||
      !this._hass ||
      typeof this._hass.callWS !== "function"
    ) {
      return null;
    }

    if (this._purchaseAutoSaveInFlight) {
      this._purchaseAutoSaveQueued = true;
      return this._purchaseAutoSaveInFlight;
    }

    const runLoop = async () => {
      let latestSaved = null;
      do {
        this._purchaseAutoSaveQueued = false;
        if (!this._purchaseFormDraft) break;
        const payload = this._buildAutoSavePayload(this._purchaseFormDraft);
        this._updateAutoSavePill("saving", "Saving\u2026");
        try {
          const res = await this._hass.callWS({
            type: "paper_trail/upsert",
            purchase: payload,
            op_id: makeOpId(),
          });
          const saved = res?.purchase || res;
          latestSaved = saved;
          if (saved?.id) {
            if (this._purchaseFormDraft && !this._purchaseFormDraft.id) {
              this._purchaseFormDraft.id = saved.id;
            }
            if (this._purchaseModalMode === "create" && !this._createdDuringSessionId) {
              this._createdDuringSessionId = saved.id;
            }
            if (this._purchaseModalMode === "edit") {
              this._purchaseAutoSaveModifiedExisting = true;
            }
          }
          if (!this._purchaseAutoSaveQueued) {
            this._updateAutoSavePill("saved", "Auto-saved");
          }
        } catch (_) {
          if (!this._purchaseAutoSaveQueued) {
            this._updateAutoSavePill("error", "Auto-save pending");
          }
        }
      } while (this._purchaseAutoSaveQueued && this._purchaseFormDraft);

      this._purchaseAutoSaveInFlight = null;
      if (latestSaved) {
        await this._refreshBackendList();
      }
      return latestSaved;
    };

    this._purchaseAutoSaveInFlight = runLoop();
    return this._purchaseAutoSaveInFlight;
  }

  async _closePurchaseModalWithFlush() {
    if (!this._purchaseModalOpen) return;
    const wasCreate = this._purchaseModalMode === "create";
    const hadPendingTimer = Boolean(this._purchaseAutoSaveTimer);
    this._clearPurchaseAutoSaveTimer();

    if (this._purchaseFormDirty && (hadPendingTimer || !this._createdDuringSessionId)) {
      await this._runPurchaseAutoSave();
    } else if (this._purchaseAutoSaveInFlight) {
      await this._purchaseAutoSaveInFlight;
    }

    const savedPartialId = this._createdDuringSessionId;
    this._resetAndHidePurchaseModal();
    if (wasCreate && savedPartialId) {
      this._showNotice(
        "Partial purchase auto-saved. Click it anytime to finish or delete.",
        "info"
      );
    }
  }

  async _cancelPurchaseModal() {
    if (!this._purchaseModalOpen) return;
    const mode = this._purchaseModalMode;
    const original = this._purchaseFormOriginal ? deepClone(this._purchaseFormOriginal) : null;
    const modifiedExisting = this._purchaseAutoSaveModifiedExisting;

    this._clearPurchaseAutoSaveTimer();
    this._purchaseAutoSaveQueued = false;

    const cancelBtn = this.shadowRoot?.querySelector('[data-role="purchase-cancel-btn"]');
    const saveBtn = this.shadowRoot?.querySelector('[data-role="purchase-save-btn"]');
    if (cancelBtn) cancelBtn.disabled = true;
    if (saveBtn) saveBtn.disabled = true;

    if (this._purchaseAutoSaveInFlight) {
      try {
        await this._purchaseAutoSaveInFlight;
      } catch (_) {
        // Ignore in-flight errors before cleanup
      }
    }

    const createdId =
      mode === "create"
        ? this._createdDuringSessionId || this._purchaseFormDraft?.id || ""
        : "";

    if (
      mode === "create" &&
      createdId &&
      this._hass &&
      typeof this._hass.callWS === "function"
    ) {
      try {
        await this._hass.callWS({
          type: "paper_trail/delete",
          purchase_id: createdId,
          op_id: makeOpId(),
        });
        if (this._activePurchaseId === createdId) {
          this._activePurchaseId = null;
        }
        await this._refreshBackendList();
      } catch (_) {
        // Ignore if record had not been committed
      }
    } else if (
      mode === "edit" &&
      modifiedExisting &&
      original?.id &&
      this._hass &&
      typeof this._hass.callWS === "function"
    ) {
      try {
        await this._hass.callWS({
          type: "paper_trail/upsert",
          purchase: {
            id: original.id,
            name: original.name,
            category: original.category,
            area_id: original.area_id || null,
            purchase_date: original.purchase_date,
            warranty_expiration_date: original.warranty_expiration_date || null,
            price: original.price ?? null,
            retailer: original.retailer || null,
            model_number: original.model_number || null,
            serial_number: original.serial_number || null,
            warranty_provider: original.warranty_provider || null,
            support_phone: original.support_phone || null,
            support_url: original.support_url || null,
            notes: original.notes || null,
            status: original.status || "active",
          },
          op_id: makeOpId(),
        });
        await this._refreshBackendList();
      } catch (_) {
        // Ignore revert failure
      }
    }

    this._resetAndHidePurchaseModal();
  }

  _renderPurchaseModal() {
    const layer = this.shadowRoot?.querySelector('[data-role="purchase-modal"]');
    if (!layer) return;
    if (!this._purchaseModalOpen || !this._purchaseFormDraft) {
      layer.dataset.open = "false";
      layer.replaceChildren();
      return;
    }

    layer.dataset.open = "true";
    const draft = this._purchaseFormDraft;
    const isEdit = this._purchaseModalMode === "edit";

    const sheet = createEl("form", "modal-sheet");
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-label", isEdit ? "Edit Purchase" : "Add Purchase");
    sheet.addEventListener("submit", (ev) => {
      ev.preventDefault();
      this._submitPurchaseForm();
    });

    const header = createEl("div", "modal-header");
    const headerMain = createEl("div", "modal-header-main");
    const titleRow = createEl("div", "modal-title-row");
    titleRow.appendChild(
      createEl("div", "modal-title", isEdit ? "Edit Purchase Folder" : "New Purchase Folder")
    );
    const autoSavePill = createEl("span", "autosave-pill");
    autoSavePill.dataset.role = "autosave-pill";
    titleRow.appendChild(autoSavePill);
    headerMain.appendChild(titleRow);

    const closeBtn = createEl("button", "icon-close-btn", "\u00D7");
    closeBtn.type = "button";
    closeBtn.dataset.haptic = "light";
    closeBtn.setAttribute("aria-label", "Close purchase form");
    closeBtn.addEventListener("click", () => this._closePurchaseModalWithFlush());
    header.append(headerMain, closeBtn);

    const body = createEl("div", "modal-body");
    const errBox = createEl("div", "form-error", this._purchaseFormError);
    errBox.dataset.role = "purchase-form-error";
    errBox.style.display = this._purchaseFormError ? "block" : "none";
    body.appendChild(errBox);

    const grid = createEl("div", "form-grid");

    const makeInputField = ({
      key,
      label,
      type = "text",
      required = false,
      placeholder = "",
      listId = "",
      full = false,
      step = "",
      min = "",
    }) => {
      const wrap = createEl("div", full ? "form-field full" : "form-field");
      const lbl = createEl("label", "form-label", required ? `${label} *` : label);
      lbl.setAttribute("for", `pt-form-${key}`);
      const inp = createEl("input", "form-input");
      inp.type = type;
      inp.id = `pt-form-${key}`;
      inp.required = required;
      inp.placeholder = placeholder;
      if (listId) inp.setAttribute("list", listId);
      if (step) inp.step = step;
      if (min !== "") inp.min = min;
      inp.value = String(draft[key] ?? "");
      inp.addEventListener("input", () => {
        draft[key] = inp.value;
        this._schedulePurchaseAutoSave();
      });
      wrap.append(lbl, inp);
      return wrap;
    };

    const makeSelectField = ({ key, label, options, full = false }) => {
      const wrap = createEl("div", full ? "form-field full" : "form-field");
      const lbl = createEl("label", "form-label", label);
      lbl.setAttribute("for", `pt-form-${key}`);
      const sel = createEl("select", "form-select");
      sel.id = `pt-form-${key}`;
      for (const opt of options) {
        const o = createEl("option", "", opt.label);
        o.value = opt.value;
        o.selected = opt.value === String(draft[key] ?? "");
        sel.appendChild(o);
      }
      sel.addEventListener("change", () => {
        draft[key] = sel.value;
        this._schedulePurchaseAutoSave();
      });
      wrap.append(lbl, sel);
      return wrap;
    };

    // Build HA Area picker options with graceful handling if existing area_id was deleted
    const areaMap = this._getAreaMap();
    const areaOptions = [{ value: "", label: "Unassigned" }];
    const sortedAreas = Array.from(areaMap.entries()).sort((a, b) =>
      a[1].localeCompare(b[1])
    );
    for (const [id, name] of sortedAreas) {
      areaOptions.push({ value: id, label: name });
    }
    if (draft.area_id && !areaMap.has(draft.area_id)) {
      draft.area_id = "";
    }

    // Flow:
    // 1) Category, Retailer, Price, Purchase Date
    // 2) Item (full width)
    // 3) Model #, Serial #, Warranty Expiration Date, Warranty Provider, After-Service Phone, Support Website URL
    // 4) Home Assistant Area (full width, directly above Notes)
    // 5) Notes
    grid.append(
      makeSelectField({
        key: "category",
        label: "Category *",
        options: CATEGORY_OPTIONS,
      }),
      makeInputField({
        key: "retailer",
        label: "Retailer",
        placeholder: "Costco, Home Depot...",
        listId: "pt-retailers-list",
      }),
      makeInputField({
        key: "price",
        label: `Price (${this._currency || "USD"})`,
        type: "number",
        step: "0.01",
        min: "0",
        placeholder: "899.99",
      }),
      makeInputField({
        key: "purchase_date",
        label: "Purchase Date",
        type: "date",
        required: true,
      }),
      makeInputField({
        key: "name",
        label: "Item",
        required: true,
        placeholder: "Philips Sonicare Toothbrush, LG Front-Load Washer...",
        full: true,
      }),
      makeInputField({
        key: "model_number",
        label: "Model #",
        placeholder: "HX7129/02",
      }),
      makeInputField({
        key: "serial_number",
        label: "Serial #",
        placeholder: "SN-123456789",
      }),
      makeInputField({
        key: "warranty_expiration_date",
        label: "Warranty Expiration Date",
        type: "date",
      }),
      makeSelectField({
        key: "warranty_provider",
        label: "Warranty Provider",
        options: WARRANTY_PROVIDER_OPTIONS,
      }),
      makeInputField({
        key: "support_phone",
        label: "After-Service Phone",
        type: "tel",
        placeholder: "1-800-243-0000",
      }),
      makeInputField({
        key: "support_url",
        label: "Support Website URL",
        type: "url",
        placeholder: "https://support.example.com",
      }),
      makeSelectField({
        key: "area_id",
        label: "Home Assistant Area",
        options: areaOptions,
        full: true,
      })
    );

    const notesWrap = createEl("div", "form-field full");
    const notesLbl = createEl(
      "label",
      "form-label",
      "Notes (Credit card +1 yr coverage, registration email, claim ID...)"
    );
    notesLbl.setAttribute("for", "pt-form-notes");
    const notesArea = createEl("textarea", "form-textarea");
    notesArea.id = "pt-form-notes";
    notesArea.value = String(draft.notes ?? "");
    notesArea.addEventListener("input", () => {
      draft.notes = notesArea.value;
      this._schedulePurchaseAutoSave();
    });
    notesWrap.append(notesLbl, notesArea);
    grid.appendChild(notesWrap);

    body.appendChild(grid);

    const footer = createEl("div", "modal-footer");
    const cancelBtn = createEl("button", "btn-secondary", "Cancel");
    cancelBtn.type = "button";
    cancelBtn.dataset.role = "purchase-cancel-btn";
    cancelBtn.dataset.haptic = "light";
    cancelBtn.addEventListener("click", () => this._cancelPurchaseModal());

    const saveBtn = createEl(
      "button",
      "btn-primary",
      this._purchaseFormSaving ? "Saving..." : isEdit ? "Save Changes" : "Create Folder"
    );
    saveBtn.type = "submit";
    saveBtn.disabled = this._purchaseFormSaving;
    saveBtn.dataset.role = "purchase-save-btn";

    footer.append(cancelBtn, saveBtn);
    sheet.append(header, body, footer);
    layer.replaceChildren(sheet);
  }

  _setPurchaseFormErrorInline(msg) {
    this._purchaseFormError = String(msg || "");
    const errBox = this.shadowRoot?.querySelector('[data-role="purchase-form-error"]');
    if (errBox) {
      errBox.textContent = this._purchaseFormError;
      errBox.style.display = this._purchaseFormError ? "block" : "none";
    }
    const saveBtn = this.shadowRoot?.querySelector('[data-role="purchase-save-btn"]');
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = this._purchaseModalMode === "edit" ? "Save Changes" : "Create Folder";
    }
  }

  async _submitPurchaseForm() {
    if (!this._purchaseFormDraft || this._purchaseFormSaving) return;
    this._clearPurchaseAutoSaveTimer();
    this._purchaseAutoSaveQueued = false;

    const d = this._purchaseFormDraft;
    if (!String(d.name || "").trim()) {
      this._haptic("failure");
      this._setPurchaseFormErrorInline("Item is required.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.purchase_date || "").trim())) {
      this._haptic("failure");
      this._setPurchaseFormErrorInline("Purchase Date must be a valid YYYY-MM-DD date.");
      return;
    }
    const rawWarrantyExp = String(d.warranty_expiration_date || "").trim();
    if (rawWarrantyExp && !/^\d{4}-\d{2}-\d{2}$/.test(rawWarrantyExp)) {
      this._haptic("failure");
      this._setPurchaseFormErrorInline(
        "Warranty Expiration Date must be a valid YYYY-MM-DD date."
      );
      return;
    }
    if (String(d.support_url || "").trim() && !sanitizeHttpUrl(d.support_url)) {
      this._haptic("failure");
      this._setPurchaseFormErrorInline("Support URL must start with http:// or https://.");
      return;
    }

    this._purchaseFormSaving = true;
    const saveBtn = this.shadowRoot?.querySelector('[data-role="purchase-save-btn"]');
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = "Saving...";
    }

    if (this._purchaseAutoSaveInFlight) {
      try {
        await this._purchaseAutoSaveInFlight;
      } catch (_) {
        // Proceed with explicit submit payload
      }
    }

    const payload = {
      id: d.id || this._createdDuringSessionId || null,
      name: d.name.trim(),
      category: d.category,
      area_id: d.area_id || null,
      purchase_date: d.purchase_date.trim(),
      warranty_expiration_date: rawWarrantyExp || null,
      price: String(d.price || "").trim() === "" ? null : Number(d.price),
      retailer: d.retailer.trim() || null,
      model_number: d.model_number.trim() || null,
      serial_number: d.serial_number.trim() || null,
      warranty_provider: d.warranty_provider || null,
      support_phone: d.support_phone.trim() || null,
      support_url: d.support_url.trim() || null,
      notes: d.notes.trim() || null,
      status: d.status || "active",
    };

    this._expectHapticConfirmation("upsert_purchase");

    try {
      const res = await this._hass.callWS({
        type: "paper_trail/upsert",
        purchase: payload,
        op_id: makeOpId(),
      });
      const saved = res?.purchase || res;
      this._purchaseFormSaving = false;
      this._confirmPendingHaptic("upsert_purchase", "success");
      this._resetAndHidePurchaseModal();
      await this._refreshBackendList();
      if (saved?.id) {
        this._openDetailModal(saved.id);
      }
    } catch (err) {
      this._purchaseFormSaving = false;
      this._pendingHaptics.delete("upsert_purchase");
      this._haptic("failure");
      this._setPurchaseFormErrorInline(err?.message || "Failed saving purchase.");
    }
  }

  async _handleToggleStatus(purchaseId, nextStatus) {
    try {
      await this._hass.callWS({
        type: "paper_trail/set_status",
        purchase_id: purchaseId,
        status: nextStatus,
        op_id: makeOpId(),
      });
      this._showNotice(
        nextStatus === "archived" ? "Archived purchase folder" : "Restored purchase folder",
        "success"
      );
      await this._refreshBackendList();
    } catch (err) {
      this._haptic("failure");
      this._showNotice(err?.message || "Failed updating status.", "error");
    }
  }

  async _handleDeletePurchase(purchaseId) {
    try {
      await this._hass.callWS({
        type: "paper_trail/delete",
        purchase_id: purchaseId,
        op_id: makeOpId(),
      });
      this._closeDetailModal();
      this._showNotice("Deleted purchase folder and attachments", "success");
      await this._refreshBackendList();
    } catch (err) {
      this._haptic("failure");
      this._showNotice(err?.message || "Failed deleting purchase.", "error");
    }
  }

  async _handleDeleteAttachment(purchaseId, attachmentId) {
    try {
      await this._hass.callWS({
        type: "paper_trail/delete_attachment",
        purchase_id: purchaseId,
        attachment_id: attachmentId,
        op_id: makeOpId(),
      });
      this._confirmDeleteAttachmentId = null;
      if (this._editingAttachmentId === attachmentId) {
        this._editingAttachmentId = null;
      }
      this._renderDetailModal();
      this._showNotice("Deleted attachment file", "success");
      await this._refreshBackendList();
    } catch (err) {
      this._haptic("failure");
      this._showNotice(err?.message || "Failed deleting attachment.", "error");
    }
  }

  async _refreshBackendList() {
    if (!this._hass || typeof this._hass.callWS !== "function") return;
    try {
      const snap = await this._hass.callWS({ type: "paper_trail/list" });
      this._applyBackendSnapshot(snap);
    } catch (_) {
      // Live subscription push handles updates automatically
    }
  }
}

class PaperTrailCardAliasElement extends PaperTrailElement {
  static getConfigElement() {
    return document.createElement(ALIAS_EDITOR_TAG);
  }

  static getStubConfig() {
    return {
      ...deepClone(DEFAULT_CONFIG),
      type: `custom:${ALIAS_CARD_TAG}`,
      card_id: PaperTrailElement.generateCardId(),
    };
  }

  constructor() {
    super(ALIAS_CARD_TAG, ALIAS_EDITOR_TAG);
  }
}

/* -------------------------------------------------------------------------- */
/* Custom Element & Home Assistant Card Picker Registration                   */
/* -------------------------------------------------------------------------- */

if (!customElements.get(EDITOR_TAG)) {
  customElements.define(EDITOR_TAG, PaperTrailEditor);
}

if (!customElements.get(CARD_TAG)) {
  customElements.define(CARD_TAG, PaperTrailElement);
}

if (!customElements.get(ALIAS_EDITOR_TAG)) {
  customElements.define(ALIAS_EDITOR_TAG, PaperTrailCardAliasEditor);
}

if (!customElements.get(ALIAS_CARD_TAG)) {
  customElements.define(ALIAS_CARD_TAG, PaperTrailCardAliasElement);
}

if (typeof window !== "undefined") {
  window.customCards = window.customCards || [];
  if (!window.customCards.some((card) => card.type === CARD_TAG)) {
    window.customCards.push({
      type: CARD_TAG,
      name: CARD_TITLE,
      description: CARD_DESCRIPTION,
      preview: true,
    });
  }

  window.__forgeHaLoggedCards = window.__forgeHaLoggedCards || new Set();
  if (!window.__forgeHaLoggedCards.has(CARD_TAG)) {
    window.__forgeHaLoggedCards.add(CARD_TAG);
    console.info(
      `%c ${CARD_TITLE} %c v${CARD_VERSION} `,
      "background:#0ea5e9;color:#082f49;font-weight:700;padding:2px 6px;border-radius:4px 0 0 4px;",
      "background:#1e293b;color:#f8fafc;font-weight:600;padding:2px 6px;border-radius:0 4px 4px 0;"
    );
  }
}
