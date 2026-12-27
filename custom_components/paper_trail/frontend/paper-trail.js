/*!
 * Paper Trail (paper-trail)
 * @version 1.0.7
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
const CARD_VERSION = "1.0.7";
const CARD_DESCRIPTION =
  "Digital purchase file cabinet for household receipts, manuals, warranties, and after-service lookup.";
const CARD_PREFIX = "paper_trail";
const STORAGE_PREFIX = "paper_trail";
const CABINET_CACHE_PREFIX = `${STORAGE_PREFIX}_cabinet_cache_v1`;
const CABINET_LAST_USER_KEY = `${STORAGE_PREFIX}_cabinet_last_user_v1`;
const CABINET_COLD_LOAD_FALLBACK_MS = 2500;
const CABINET_LOADING_ANNOUNCE_DELAY_MS = 120;
const CABINET_MEMORY_CACHE = new Map();
const ASSET_BASE_URL = "/paper_trail_static/assets";
const SAVE_DEBOUNCE_MS = 400;
const UNTITLED_PURCHASE_NAME = "Untitled Purchase";

const INLINE_ASSETS = Object.freeze({});

const DEFAULT_CONFIG = Object.freeze({
  type: `custom:${CARD_TAG}`,
  card_id: null,
  admin_lock: true,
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

const USER_SPECIFIC_KEYS = Object.freeze(
  new Set(
    EDITOR_SCHEMA.filter((field) => field && field.scope === "user" && field.key).map(
      (field) => field.key
    )
  )
);
const HAS_USER_SPECIFIC_SETTINGS = USER_SPECIFIC_KEYS.size > 0;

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

function getAdminLockStorageKey(cardId) {
  return `${STORAGE_PREFIX}_lock_${cardId || "default"}`;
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

function readLocalAdminLockOverride(cardId, expectedBaseSig = null) {
  try {
    const key = getAdminLockStorageKey(cardId);
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || typeof parsed.admin_lock !== "boolean") {
      return null;
    }
    if (
      expectedBaseSig &&
      typeof parsed.base_sig === "string" &&
      parsed.base_sig.length > 0 &&
      parsed.base_sig !== expectedBaseSig
    ) {
      window.localStorage.removeItem(key);
      return null;
    }
    return {
      base_sig: typeof parsed.base_sig === "string" ? parsed.base_sig : "",
      updated_at: Number(parsed.updated_at) || 0,
      admin_lock: Boolean(parsed.admin_lock),
    };
  } catch (_) {
    return null;
  }
}

function writeLocalAdminLockOverride(cardId, adminLock, baseSig = "", updatedAt = Date.now()) {
  const envelope = {
    base_sig: baseSig || "",
    updated_at: Number(updatedAt) || Date.now(),
    admin_lock: Boolean(adminLock),
  };
  try {
    window.localStorage.setItem(getAdminLockStorageKey(cardId), JSON.stringify(envelope));
  } catch (_) {
    // Ignore private-browsing quota restrictions
  }
  return envelope;
}

function clearLocalAdminLockOverride(cardId) {
  try {
    window.localStorage.removeItem(getAdminLockStorageKey(cardId));
  } catch (_) {
    // Ignore storage errors
  }
}

function sanitizeOverrideForCaller(candidateConfig, isLocked, isAdmin) {
  if (!candidateConfig || typeof candidateConfig !== "object") return {};
  if (isAdmin || !isLocked) {
    return deepClone(candidateConfig);
  }
  const filtered = {};
  for (const key of USER_SPECIFIC_KEYS) {
    if (Object.prototype.hasOwnProperty.call(candidateConfig, key)) {
      filtered[key] = deepClone(candidateConfig[key]);
    }
  }
  return filtered;
}

function clearUserConfigOverride(hass, cardId) {
  clearLocalConfigOverride(cardId);
  clearLocalAdminLockOverride(cardId);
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

function normalizeCacheUserId(userId) {
  const cleaned = String(userId || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .slice(0, 64);
  return cleaned || "";
}

function getCabinetCacheStorageKey(userId) {
  const norm = normalizeCacheUserId(userId) || "default";
  return `${CABINET_CACHE_PREFIX}_${norm}`;
}

function stripAuthSigFromString(val) {
  if (typeof val !== "string" || !val.includes("authSig=")) return val;
  return val
    .replace(/([?&])authSig=[^&#]*/gi, "$1")
    .replace(/[?&]+$/, "")
    .replace(/\?&/, "?");
}

function sanitizeSnapshotForCache(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || !Array.isArray(snapshot.purchases)) {
    return null;
  }
  const cleanPurchases = [];
  for (const rawRec of snapshot.purchases) {
    if (!rawRec || typeof rawRec !== "object") continue;
    const rec = deepClone(rawRec);
    for (const key of Object.keys(rec)) {
      if (typeof rec[key] === "string") {
        rec[key] = stripAuthSigFromString(rec[key]);
      }
    }
    if (Array.isArray(rec.attachments)) {
      rec.attachments = rec.attachments
        .filter((att) => att && typeof att === "object")
        .map((att) => {
          const cleanAtt = {};
          for (const [k, v] of Object.entries(att)) {
            if (
              k === "signed_url" ||
              k === "signed_download_url" ||
              k === "download_url" ||
              k === "url"
            ) {
              continue;
            }
            cleanAtt[k] = typeof v === "string" ? stripAuthSigFromString(v) : deepClone(v);
          }
          return cleanAtt;
        });
    }
    cleanPurchases.push(rec);
  }

  let cleanAreaNames = null;
  if (snapshot.area_names && typeof snapshot.area_names === "object") {
    cleanAreaNames = {};
    for (const [k, v] of Object.entries(snapshot.area_names)) {
      if (k && typeof v === "string" && v.trim()) {
        cleanAreaNames[k] = stripAuthSigFromString(v.trim());
      }
    }
  }

  return {
    purchases: cleanPurchases,
    retailers: Array.isArray(snapshot.retailers)
      ? snapshot.retailers.filter((r) => typeof r === "string")
      : [],
    options:
      snapshot.options && typeof snapshot.options === "object"
        ? deepClone(snapshot.options)
        : null,
    global_settings:
      snapshot.global_settings && typeof snapshot.global_settings === "object"
        ? deepClone(snapshot.global_settings)
        : null,
    currency: typeof snapshot.currency === "string" ? snapshot.currency.trim() : "",
    area_names: cleanAreaNames,
  };
}

function resolveTargetCacheUserId(explicitUserId = null) {
  const normExplicit = normalizeCacheUserId(explicitUserId);
  if (normExplicit) return normExplicit;
  try {
    const lastUser = normalizeCacheUserId(window.localStorage.getItem(CABINET_LAST_USER_KEY));
    if (lastUser) return lastUser;
  } catch (_) {
    // Ignore storage access restrictions
  }
  return "default";
}

function readCabinetSnapshotCache(explicitUserId = null) {
  const targetUser = resolveTargetCacheUserId(explicitUserId);
  const memEntry = CABINET_MEMORY_CACHE.get(targetUser);
  if (memEntry && memEntry.snapshot && Array.isArray(memEntry.snapshot.purchases)) {
    return {
      user_id: targetUser,
      updated_at: Number(memEntry.updated_at) || 0,
      snapshot: deepClone(memEntry.snapshot),
    };
  }
  try {
    const raw = window.localStorage.getItem(getCabinetCacheStorageKey(targetUser));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !parsed.snapshot) return null;
    const sanitized = sanitizeSnapshotForCache(parsed.snapshot);
    if (!sanitized) return null;
    const envelope = {
      version: 1,
      user_id: targetUser,
      updated_at: Number(parsed.updated_at) || 0,
      snapshot: sanitized,
    };
    CABINET_MEMORY_CACHE.set(targetUser, envelope);
    return {
      user_id: targetUser,
      updated_at: envelope.updated_at,
      snapshot: deepClone(sanitized),
    };
  } catch (_) {
    return null;
  }
}

function writeCabinetSnapshotCache(userId, snapshot) {
  const sanitized = sanitizeSnapshotForCache(snapshot);
  if (!sanitized) return;
  const targetUser = normalizeCacheUserId(userId) || resolveTargetCacheUserId(null);
  const envelope = {
    version: 1,
    user_id: targetUser,
    updated_at: Date.now(),
    snapshot: sanitized,
  };
  CABINET_MEMORY_CACHE.set(targetUser, envelope);
  try {
    window.localStorage.setItem(
      getCabinetCacheStorageKey(targetUser),
      JSON.stringify(envelope)
    );
    if (targetUser !== "default") {
      window.localStorage.setItem(CABINET_LAST_USER_KEY, targetUser);
    }
  } catch (_) {
    // Ignore private-browsing quota restrictions
  }
}

function clearCabinetSnapshotCache(userId = null) {
  const targetUser = normalizeCacheUserId(userId) || resolveTargetCacheUserId(null);
  CABINET_MEMORY_CACHE.delete(targetUser);
  try {
    window.localStorage.removeItem(getCabinetCacheStorageKey(targetUser));
  } catch (_) {
    // Ignore storage errors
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

function computeDaysBetweenIsoDates(startIsoStr, endIsoStr) {
  if (
    typeof startIsoStr !== "string" ||
    typeof endIsoStr !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(startIsoStr.trim()) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(endIsoStr.trim())
  ) {
    return null;
  }
  const [sy, sm, sd] = startIsoStr.trim().split("-").map(Number);
  const [ey, em, ed] = endIsoStr.trim().split("-").map(Number);
  const start = new Date(sy, sm - 1, sd, 0, 0, 0, 0);
  const end = new Date(ey, em - 1, ed, 0, 0, 0, 0);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  return Math.round((end.getTime() - start.getTime()) / 86400000);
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

function extractCleanDomain(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return "";
  try {
    const parsed = new URL(rawUrl.trim());
    const host = (parsed.hostname || "").toLowerCase().replace(/\.$/, "").replace(/^www\./i, "");
    return host || rawUrl.trim();
  } catch (_) {
    return rawUrl.trim().replace(/^https?:\/\/(?:www\.)?/i, "").split("/")[0];
  }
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
  "mdi:cog":
    "M12,15.5A3.5,3.5 0 0,1 8.5,12A3.5,3.5 0 0,1 12,8.5A3.5,3.5 0 0,1 15.5,12A3.5,3.5 0 0,1 12,15.5M19.43,12.97C19.47,12.65 19.5,12.33 19.5,12C19.5,11.67 19.47,11.34 19.43,11L21.54,9.37C21.73,9.22 21.78,8.95 21.66,8.73L19.66,5.27C19.54,5.05 19.27,4.96 19.05,5.05L16.56,6.05C16.04,5.66 15.5,5.32 14.87,5.07L14.5,2.42C14.46,2.18 14.25,2 14,2H10C9.75,2 9.54,2.18 9.5,2.42L9.13,5.07C8.5,5.32 7.96,5.66 7.44,6.05L4.95,5.05C4.73,4.96 4.46,5.05 4.34,5.27L2.34,8.73C2.21,8.95 2.27,9.22 2.46,9.37L4.57,11C4.53,11.34 4.5,11.67 4.5,12C4.5,12.33 4.53,12.65 4.57,12.97L2.46,14.63C2.27,14.78 2.21,15.05 2.34,15.27L4.34,18.73C4.46,18.95 4.73,19.03 4.95,18.95L7.44,17.94C7.96,18.34 8.5,18.68 9.13,18.93L9.5,21.58C9.54,21.82 9.75,22 10,22H14C14.25,22 14.46,21.82 14.5,21.58L14.87,18.93C15.5,18.67 16.04,18.34 16.56,17.94L19.05,18.95C19.27,19.03 19.54,18.95 19.66,18.73L21.66,15.27C21.78,15.05 21.73,14.78 21.54,14.63L19.43,12.97Z",
  "mdi:shield-lock-outline":
    "M12,1L3,5V11C3,16.55 6.84,21.74 12,23C17.16,21.74 21,16.55 21,11V5L12,1M12,3.18L19,6.3V11.22C19,15.54 16.05,19.69 12,20.93C7.95,19.69 5,15.54 5,11.22V6.3L12,3.18M12,7C10.6,7 9.5,8.1 9.5,9.5V11C8.9,11 8.5,11.4 8.5,12V15.5C8.5,16.1 8.9,16.5 9.5,16.5H14.5C15.1,16.5 15.5,16.1 15.5,15.5V12C15.5,11.4 15.1,11 14.5,11V9.5C14.5,8.1 13.4,7 12,7M12,8.2C12.8,8.2 13.3,8.7 13.3,9.5V11H10.7V9.5C10.7,8.7 11.2,8.2 12,8.2Z",
  "mdi:restore":
    "M13,3A9,9 0 0,0 4,12H1L4.89,15.89L4.96,16.03L9,12H6A7,7 0 0,1 13,5A7,7 0 0,1 20,12A7,7 0 0,1 13,19C11.07,19 9.32,18.21 8.06,16.94L6.64,18.36C8.27,20 10.5,21 13,21A9,9 0 0,0 22,12A9,9 0 0,0 13,3Z",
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
  "mdi:download":
    "M5,20H19V18H5M19,9H15V3H9V9H5L12,16L19,9Z",
  "mdi:file-pdf-box":
    "M19,3H5C3.89,3 3,3.89 3,5V19C3,20.11 3.89,21 5,21H19C20.11,21 21,20.11 21,19V5C21,3.89 20.11,3 19,3M9.5,11.5C9.5,12.33 8.83,13 8,13H7V15H5.5V9H8C8.83,9 9.5,9.67 9.5,10.5V11.5M14.5,13.5C14.5,14.33 13.83,15 13,15H10.5V9H13C13.83,9 14.5,9.67 14.5,10.5V13.5M18.5,10.5H17V11.5H18.5V13H17V15H15.5V9H18.5V10.5M12,10.5V13.5H13V10.5H12M7,10.5V11.5H8V10.5H7Z",
  "mdi:phone":
    "M6.62,10.79C8.06,13.62 10.38,15.94 13.21,17.38L15.41,15.18C15.69,14.9 16.08,14.82 16.43,14.93C17.55,15.3 18.75,15.5 20,15.5A1,1 0 0,1 21,16.5V20A1,1 0 0,1 20,21A17,17 0 0,1 3,4A1,1 0 0,1 4,3H7.5A1,1 0 0,1 8.5,4C8.5,5.25 8.7,6.45 9.07,7.57C9.18,7.92 9.1,8.31 8.82,8.59L6.62,10.79Z",
  "mdi:phone-outline":
    "M20,15.5C18.8,15.5 17.5,15.3 16.4,14.9C16.3,14.9 16.2,14.9 16.1,14.9C15.8,14.9 15.6,15 15.4,15.2L13.2,17.4C10.4,15.9 8,13.6 6.6,10.8L8.8,8.6C9.1,8.3 9.2,7.9 9,7.6C8.7,6.5 8.5,5.2 8.5,4C8.5,3.5 8,3 7.5,3H4C3.5,3 3,3.5 3,4C3,13.4 10.6,21 20,21C20.5,21 21,20.5 21,20V16.5C21,16 20.5,15.5 20,15.5M5,5H6.5C6.6,5.9 6.8,6.8 7,7.6L5.8,8.8C5.4,7.6 5.1,6.3 5,5M19,19C17.7,18.9 16.4,18.6 15.2,18.2L16.4,17C17.2,17.2 18.1,17.4 19,17.4V19Z",
  "mdi:web":
    "M16.36,14C16.44,13.34 16.5,12.68 16.5,12C16.5,11.32 16.44,10.66 16.36,10H19.74C19.9,10.64 20,11.31 20,12C20,12.69 19.9,13.36 19.74,14M14.59,19.56C15.19,18.45 15.65,17.25 15.97,16H18.92C17.96,17.65 16.43,18.93 14.59,19.56M14.34,14H9.66C9.56,13.34 9.5,12.68 9.5,12C9.5,11.32 9.56,10.65 9.66,10H14.34C14.43,10.65 14.5,11.32 14.5,12C14.5,12.68 14.43,13.34 14.34,14M12,19.96C11.17,18.76 10.5,17.43 10.09,16H13.91C13.5,17.43 12.83,18.76 12,19.96M8,8H5.08C6.03,6.34 7.57,5.06 9.4,4.44C8.8,5.55 8.35,6.75 8,8M5.08,16H8C8.35,17.25 8.8,18.45 9.4,19.56C7.57,18.93 6.03,17.65 5.08,16M4.26,14C4.1,13.36 4,12.69 4,12C4,11.31 4.1,10.64 4.26,10H7.64C7.56,10.66 7.5,11.32 7.5,12C7.5,12.68 7.56,13.34 7.64,14M12,4.03C12.83,5.23 13.5,6.57 13.91,8H10.09C10.5,6.57 11.17,5.23 12,4.03M18.92,8H15.97C15.65,6.75 15.19,5.55 14.59,4.44C16.43,5.07 17.96,6.34 18.92,8M12,2C6.47,2 2,6.5 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2Z",
  "mdi:calendar-end":
    "M19,19H5V8H19M16,1V3H8V1H6V3H5C3.89,3 3,3.89 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V5C21,3.89 20.1,3 19,3H18V1M17,12H13V10L9,13.5L13,17V15H17V12Z",
  "mdi:loading":
    "M12,4V2A10,10 0 0,0 2,12H4A8,8 0 0,1 12,4Z",
  "mdi:image-off-outline":
    "M22.11 21.46L2.39 1.73L1.11 3L3 4.89V19C3 20.11 3.9 21 5 21H19.11L20.84 22.73L22.11 21.46M5 19V6.89L12.11 14L9 17L6.5 14L5 16V19H5M8.82 5L6.82 3H19C20.1 3 21 3.9 21 5V17.18L19 15.18V5H8.82M14.5 11C13.67 11 13 10.33 13 9.5C13 8.67 13.67 8 14.5 8C15.33 8 16 8.67 16 9.5C16 10.33 15.33 11 14.5 11Z",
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
  "mdi:chevron-down":
    "M7.41,8.58L12,13.17L16.59,8.58L18,10L12,16L6,10L7.41,8.58Z",
  "mdi:file-document-multiple-outline":
    "M16,0H8C6.9,0 6,0.9 6,2V18C6,19.1 6.9,20 8,20H20C21.1,20 22,19.1 22,18V6L16,0M20,18H8V2H15V7H20V18M4,4V22H20V24H4C2.9,24 2,23.1 2,22V4H4M10,10V12H18V10H10M10,14V16H15V14H10Z",
  "mdi:arrow-u-left-top":
    "M20,13.5C20,17.09 17.09,20 13.5,20H6V18H13.5C16,18 18,16 18,13.5C18,11 16,9 13.5,9H7.83L10.91,12.09L9.5,13.5L4,8L9.5,2.5L10.92,3.91L7.83,7H13.5C17.09,7 20,9.91 20,13.5Z",
  "mdi:dots-horizontal":
    "M16,12A2,2 0 0,1 18,10A2,2 0 0,1 20,12A2,2 0 0,1 18,14A2,2 0 0,1 16,12M10,12A2,2 0 0,1 12,10A2,2 0 0,1 14,12A2,2 0 0,1 12,14A2,2 0 0,1 10,12M4,12A2,2 0 0,1 6,10A2,2 0 0,1 8,12A2,2 0 0,1 6,14A2,2 0 0,1 4,12Z",
  "mdi:trash-can-outline":
    "M9,3V4H4V6H5V19A2,2 0 0,0 7,21H17A2,2 0 0,0 19,19V6H20V4H15V3H9M7,6H17V19H7V6M9,8V17H11V8H9M13,8V17H15V8H13Z",
  "mdi:check":
    "M21,7L9,19L3.5,13.5L4.91,12.09L9,16.17L19.59,5.59L21,7Z",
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
  iconSize = null,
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
  const iconPx = iconSize || (size === "sm" ? 17 : size === "lg" ? 24 : 21);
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

  _isCurrentUserAdmin() {
    if (this._hass && this._hass.user) {
      return this._hass.user.is_admin === true;
    }
    return this.dataset.role !== "live-editor" && this.dataset.liveDrawer !== "true";
  }

  _isVisibleAdminUser() {
    return Boolean(this._hass && this._hass.user && this._hass.user.is_admin === true);
  }

  _isRestrictedNonAdmin() {
    return Boolean(this._config?.admin_lock ?? DEFAULT_CONFIG.admin_lock) && !this._isCurrentUserAdmin();
  }

  set hass(hass) {
    const prevIsAdmin = this._hass?.user?.is_admin;
    const prevUserId = this._hass?.user?.id;
    this._hass = hass;
    if (
      this._rendered &&
      (prevIsAdmin !== hass?.user?.is_admin || prevUserId !== hass?.user?.id)
    ) {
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
    this._syncControlsFromConfig();
    this._syncAdminVisibility();
  }

  _syncAdminVisibility() {
    if (!this._rendered) return;
    const showAdminRow = this._isVisibleAdminUser();
    const restrictedNonAdmin = this._isRestrictedNonAdmin();

    const adminLockRow = this.shadowRoot.querySelector('[data-role="admin-lock-row"]');
    if (adminLockRow) {
      adminLockRow.hidden = !showAdminRow;
    }

    for (const row of this.shadowRoot.querySelectorAll(".control-row[data-scope]")) {
      if (row.dataset.adminOnly === "true") {
        row.hidden = !showAdminRow;
      } else {
        const isUserScoped = row.dataset.scope === "user";
        row.hidden = restrictedNonAdmin && !isUserScoped;
      }
    }

    const footer = this.shadowRoot.querySelector('[data-role="editor-footer"]');
    if (footer) {
      footer.hidden = restrictedNonAdmin;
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
        ha-icon {
          --mdc-icon-size: 17px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .admin-lock-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 9px 11px;
          margin-bottom: 12px;
          border-radius: 9px;
          border: 1px solid var(--ha-card-border-color, var(--divider-color, rgba(0, 0, 0, 0.14)));
          background: var(--secondary-background-color, rgba(3, 169, 244, 0.08));
          background: color-mix(in srgb, var(--primary-color, #03a9f4) 9%, var(--secondary-background-color, #f5f5f5));
        }
        .admin-lock-row[hidden],
        .control-row[hidden],
        .editor-footer[hidden] {
          display: none !important;
        }
        .admin-lock-label {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          font-size: 13px;
          font-weight: 600;
          color: var(--primary-text-color, #212121);
          cursor: pointer;
        }
        .admin-lock-label ha-icon {
          color: var(--primary-color, #03a9f4);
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
          display: inline-flex;
          align-items: center;
          gap: 6px;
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
      <div class="admin-lock-row" data-role="admin-lock-row" hidden>
        <label
          class="admin-lock-label"
          for="ctrl-admin_lock"
          title="When checked, non-admin users cannot access card settings and the Settings Gear is hidden"
        >
          <ha-icon icon="mdi:shield-lock-outline" aria-hidden="true"></ha-icon>
          <span>Admin Lock</span>
        </label>
        <input
          type="checkbox"
          id="ctrl-admin_lock"
          data-key="admin_lock"
          data-role="admin-lock"
          data-haptic="light"
          aria-label="Admin Lock"
        />
      </div>
      <div class="editor-root" data-role="editor-controls"></div>
      <div class="editor-footer" data-role="editor-footer">
        <button
          type="button"
          class="reset-btn"
          data-role="reset-defaults"
          data-haptic="heavy"
          title="Reset card settings to defaults"
        >
          <ha-icon icon="mdi:restore" aria-hidden="true"></ha-icon>
          <span>Reset to Defaults</span>
        </button>
      </div>
    `;

    this._initHaptics();

    const adminLockInput = this.shadowRoot.querySelector('[data-role="admin-lock"]');
    adminLockInput.addEventListener("change", () => {
      if (!this._isCurrentUserAdmin()) {
        adminLockInput.checked = Boolean(this._config?.admin_lock ?? DEFAULT_CONFIG.admin_lock);
        return;
      }
      this._updateField("admin_lock", adminLockInput.checked);
      if (this._hass?.user?.is_admin === true && typeof this._hass?.callWS === "function") {
        Promise.resolve(
          this._hass.callWS({
            type: "paper_trail/mutate",
            action: "update_global_settings",
            payload: { admin_lock: adminLockInput.checked },
            op_id: makeOpId(),
          })
        ).catch(() => {});
      }
    });

    const container = this.shadowRoot.querySelector('[data-role="editor-controls"]');

    for (const field of EDITOR_SCHEMA) {
      const row = document.createElement("div");
      row.className = field.type === "boolean" ? "control-row inline" : "control-row";
      row.dataset.scope = field.scope === "user" ? "user" : "card";
      if (field.scope === "user") {
        row.dataset.userSetting = "true";
      }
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

    const adminLockControl = this.shadowRoot.querySelector('[data-role="admin-lock"]');
    if (adminLockControl) {
      adminLockControl.checked = Boolean(this._config.admin_lock ?? DEFAULT_CONFIG.admin_lock);
    }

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
    if (key === "admin_lock") {
      if (!this._isCurrentUserAdmin()) return;
    } else if (this._isRestrictedNonAdmin() && !USER_SPECIFIC_KEYS.has(key)) {
      return;
    }

    const nextConfig = {
      ...deepClone(this._config),
      [key]: value,
      type: normalizeCardType(this._config?.type, this._defaultTag),
    };
    this._config = nextConfig;
    if (key === "admin_lock") {
      this._syncAdminVisibility();
    }
    this._emitConfigChanged(nextConfig);
  }

  _resetToDefaults() {
    if (this._isRestrictedNonAdmin()) return;
    const preservedCardId = this._config?.card_id || generateUniqueCardId();
    const resetConfig = {
      ...deepClone(DEFAULT_CONFIG),
      type: normalizeCardType(this._config?.type, this._defaultTag),
      card_id: preservedCardId,
    };
    this._config = resetConfig;
    this._syncControlsFromConfig();
    this._syncAdminVisibility();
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
    this._adminLockOverride = null;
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

    // Backend & instant-hydration cache state
    this._backendHydrated = false;
    this._cacheHydrated = false;
    this._cachedUserId = null;
    this._backendSettled = false;
    this._lastRenderedDrawersSig = "";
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
    this._globalSettings = { admin_lock: true, admin_control_only: false };
    this._currency = "USD";

    // View & modal UI state
    this._searchQuery = "";
    this._groupingOverride = null;
    this._statusView = "active";
    this._collapsedGroups = new Set();
    this._activePurchaseId = null;
    this._detailMenuOpen = false;
    this._confirmDeletePurchaseId = null;
    this._confirmDeleteAttachmentId = null;
    this._editingAttachmentId = null;
    this._copiedSerialToast = false;
    this._noticeText = "";
    this._noticeKind = "info";
    this._modalPointerDownLayer = null;

    // Add/Edit Purchase modal state (transactional MD3 save/cancel)
    this._purchaseModalOpen = false;
    this._purchaseModalMode = "create";
    this._purchaseFormOriginal = null;
    this._purchaseFormError = "";
    this._purchaseFormSaving = false;
    this._purchaseFormDraft = null;

    // Documents & upload form state inside detail modal
    this._documentsExpanded = false;
    this._uploadPanelOpen = false;
    this._uploadError = "";
    this._uploadBusy = false;

    // Document viewer modal state
    this._viewerOpen = false;
    this._viewerAttachment = null;
    this._viewerPurchaseId = null;
    this._viewerSignedUrl = "";
    this._viewerSignedDownloadUrl = "";
    this._viewerScale = 1;
    this._viewerFitScale = 1;
    this._viewerFitWidthScale = 1;
    this._viewerMinScale = 0.05;
    this._viewerMaxScale = 8;
    this._viewerNatW = 0;
    this._viewerNatH = 0;
    this._viewerMode = "fit-all";
    this._viewerRetriedSign = false;
    this._viewerImgLoaded = false;
    this._viewerImgError = false;

    // Lifecycle timers & observers
    this._layoutRafId = null;
    this._resizeObserver = null;
    this._saveDebounceTimer = null;
    this._postLayoutTimer = null;
    this._toastTimer = null;
    this._holdTimer = null;
    this._coldLoadTimer = null;
    this._loadingAnnounceTimer = null;
    this._lastLoadingAnnouncement = "";
    this._boundWindowResize = () => this._handleViewportEnvironmentChange();
    this._boundVisibilityChange = () => this._handleVisibilityChange();

    this._resolveAssetUrl = (relPath) => resolveAssetUrl(relPath, this._hass);
  }

  _isCurrentUserAdmin() {
    if (this._hass && this._hass.user) {
      return this._hass.user.is_admin === true;
    }
    return true;
  }

  _isEffectiveAdminLocked() {
    if (typeof this._adminLockOverride === "boolean") {
      return this._adminLockOverride;
    }
    if (
      (this._backendHydrated || this._cacheHydrated) &&
      typeof this._globalSettings?.admin_lock === "boolean"
    ) {
      return this._globalSettings.admin_lock;
    }
    return Boolean(
      this._baseConfig?.admin_lock ?? this._config?.admin_lock ?? DEFAULT_CONFIG.admin_lock
    );
  }

  _syncSettingsGearVisibility() {
    if (!this._domBuilt) return;
    const gearBtn = this.shadowRoot?.querySelector('[data-role="settings-gear"]');
    if (!gearBtn) return;
    const isAdmin = this._isCurrentUserAdmin();
    const isLocked = this._isEffectiveAdminLocked();
    const hideGear = isLocked && !isAdmin && !HAS_USER_SPECIFIC_SETTINGS;
    gearBtn.hidden = hideGear;
    if (hideGear && this._drawerOpen) {
      this._toggleDrawer(false);
    }
  }

  _syncConfigToLiveEditorAndGear() {
    const liveEditor = this.shadowRoot?.querySelector('[data-role="live-editor"]');
    if (liveEditor && typeof liveEditor.setConfig === "function") {
      liveEditor.setConfig(this._config);
    }
    this._syncSettingsGearVisibility();
  }

  _resetCachedBackendState() {
    this._purchases = [];
    this._retailers = [];
    this._cachedAreaNames = null;
    this._integrationOptions = {
      expiring_soon_days: 60,
      max_upload_mb: 25,
      resize_images: true,
      max_image_dimension: 2000,
      signed_url_ttl_seconds: 300,
    };
    this._globalSettings = { admin_lock: true, admin_control_only: false };
    this._currency = this._hass?.config?.currency || "USD";
    this._cacheHydrated = false;
    this._cachedUserId = null;
    this._lastRenderedDrawersSig = "";
    if (this._adminLockOverride === null && this._config) {
      this._config = {
        ...this._config,
        admin_lock: Boolean(this._baseConfig?.admin_lock ?? DEFAULT_CONFIG.admin_lock),
      };
    }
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
    const lockEnv = inEditDialog
      ? null
      : readLocalAdminLockOverride(resolvedCardId, this._baseSig);
    this._adminLockOverride = lockEnv ? Boolean(lockEnv.admin_lock) : null;

    const localEnv = inEditDialog
      ? null
      : readLocalConfigOverride(resolvedCardId, this._baseSig);
    this._localOverrideUpdatedAt = localEnv ? localEnv.updated_at : 0;

    const isLocked = this._isEffectiveAdminLocked();
    const sanitizedLocal = localEnv?.config
      ? sanitizeOverrideForCaller(localEnv.config, isLocked, this._isCurrentUserAdmin())
      : {};

    const prevDefaultGrouping = this._config?.default_grouping;
    this._config = {
      ...deepClone(this._baseConfig),
      ...sanitizedLocal,
      admin_lock: isLocked,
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
        this._hydrateFromSnapshotCache(this._hass?.user?.id || null);
        this._armColdLoadFallbackTimer();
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

    let cacheChanged = false;
    if (!this._backendHydrated) {
      cacheChanged = this._hydrateFromSnapshotCache(hass?.user?.id || null);
      if (hass && typeof hass.callWS !== "function" && !this._cacheHydrated && !this._backendSettled) {
        this._backendSettled = true;
        this._clearColdLoadTimers();
        cacheChanged = true;
      }
    }

    if (currencyChanged && hass?.config?.currency && !this._backendHydrated && !this._cacheHydrated) {
      this._currency = hass.config.currency;
    }

    if (cacheChanged) {
      this._syncConfigToLiveEditorAndGear();
    } else if (userChanged) {
      this._syncSettingsGearVisibility();
    }

    if (userChanged) {
      this._hydrateUserConfigFromHass();
      this._ensureBackendSubscription();
    } else if (!this._wsUnsub && !this._wsSubscribing) {
      this._ensureBackendSubscription();
    }

    if (
      this._viewerOpen &&
      this._viewerPurchaseId &&
      this._viewerAttachment?.id &&
      typeof hass?.callWS === "function"
    ) {
      const isPdf = this._viewerAttachment.mime_type === "application/pdf";
      const missingViewerUrl = isPdf
        ? !this._viewerSignedDownloadUrl && !this._viewerSignedUrl
        : !this._viewerSignedUrl;
      if (userChanged || missingViewerUrl) {
        this._refreshViewerSignedUrl({ forceRender: true });
      }
    }

    if (areasChanged || currencyChanged || userChanged || cacheChanged) {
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
      this._adminLockOverride = null;
      this._config = deepClone(this._baseConfig);
    }

    this._lastRenderedDrawersSig = "";
    const cacheHydratedOnMount = this._hydrateFromSnapshotCache(this._hass?.user?.id || null);
    if (cacheHydratedOnMount) {
      this._syncConfigToLiveEditorAndGear();
    }
    this._armColdLoadFallbackTimer();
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
    this._clearColdLoadTimers();
    this._setLoadingAnnouncement("");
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
    this._closeAllModalDialogs();
  }

  _handleVisibilityChange() {
    if (!this.isConnected || this._pickerPreviewMode) return;
    if (typeof document !== "undefined" && !document.hidden) {
      if (this._viewerOpen && this._viewerPurchaseId && this._viewerAttachment?.id) {
        this._refreshViewerSignedUrl({ forceRender: !this._viewerImgLoaded });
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

    const openOverlay = this.shadowRoot?.querySelector(
      '.settings-drawer[data-open="true"], dialog.pt-dialog[open]'
    );
    if (
      openOverlay &&
      typeof openOverlay.matches === "function" &&
      openOverlay.matches(":focus-within") &&
      viewport.style.height
    ) {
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

  _isAwaitingInitialHydration() {
    return !this._backendHydrated && !this._cacheHydrated && !this._backendSettled;
  }

  _clearColdLoadTimers() {
    if (this._coldLoadTimer) {
      clearTimeout(this._coldLoadTimer);
      this._coldLoadTimer = null;
    }
    if (this._loadingAnnounceTimer) {
      clearTimeout(this._loadingAnnounceTimer);
      this._loadingAnnounceTimer = null;
    }
  }

  _setLoadingAnnouncement(message) {
    const statusEl = this.shadowRoot?.querySelector('[data-role="loading-status"]');
    if (!statusEl) return;
    if (!message) {
      statusEl.textContent = "";
      return;
    }
    let nextText = String(message);
    if (nextText === this._lastLoadingAnnouncement) {
      nextText += "\u00A0";
    }
    this._lastLoadingAnnouncement = nextText;
    statusEl.textContent = nextText;
  }

  _armColdLoadFallbackTimer() {
    if (!this._isAwaitingInitialHydration() || this._pickerPreviewMode) {
      this._clearColdLoadTimers();
      this._setLoadingAnnouncement("");
      return;
    }
    if (!this._loadingAnnounceTimer) {
      this._loadingAnnounceTimer = setTimeout(() => {
        this._loadingAnnounceTimer = null;
        if (this.isConnected && !this._pickerPreviewMode && this._isAwaitingInitialHydration()) {
          this._setLoadingAnnouncement("Loading purchases…");
        }
      }, CABINET_LOADING_ANNOUNCE_DELAY_MS);
    }
    if (!this._coldLoadTimer) {
      this._coldLoadTimer = setTimeout(() => {
        this._coldLoadTimer = null;
        if (this.isConnected && !this._pickerPreviewMode && this._isAwaitingInitialHydration()) {
          this._backendSettled = true;
          this._setLoadingAnnouncement("");
          this._renderCabinetContent();
        }
      }, CABINET_COLD_LOAD_FALLBACK_MS);
    }
  }

  _hydrateFromSnapshotCache(explicitUserId = null) {
    if (this._backendHydrated || this._pickerPreviewMode) {
      return false;
    }
    const normExplicit = normalizeCacheUserId(explicitUserId);
    if (this._cacheHydrated) {
      if (!normExplicit || this._cachedUserId === normExplicit) {
        return false;
      }
      // Active Home Assistant user differs from pre-hass cached user: reset all cached state cleanly
      this._resetCachedBackendState();
      if (this._viewerOpen) {
        this._closeViewerModal();
      }
      if (this._activePurchaseId) {
        this._closeDetailModal();
      }
      if (this._purchaseModalOpen && this._purchaseModalMode === "edit") {
        this._resetAndHidePurchaseModal();
      }
      const switched = this._hydrateFromSnapshotCache(normExplicit);
      if (!switched) {
        this._armColdLoadFallbackTimer();
      }
      return true;
    }

    const cached = readCabinetSnapshotCache(normExplicit || null);
    if (!cached || !Array.isArray(cached.snapshot?.purchases) || cached.snapshot.purchases.length === 0) {
      return false;
    }

    const snap = cached.snapshot;
    this._purchases = snap.purchases;
    if (Array.isArray(snap.retailers)) {
      this._retailers = snap.retailers;
    }
    if (snap.area_names && typeof snap.area_names === "object") {
      this._cachedAreaNames = snap.area_names;
    }
    if (snap.options && typeof snap.options === "object") {
      this._integrationOptions = {
        ...this._integrationOptions,
        ...snap.options,
      };
    }
    if (snap.global_settings && typeof snap.global_settings === "object") {
      this._globalSettings = {
        ...this._globalSettings,
        ...snap.global_settings,
      };
      if (
        typeof snap.global_settings.admin_lock === "boolean" &&
        this._adminLockOverride === null
      ) {
        this._config = {
          ...this._config,
          admin_lock: snap.global_settings.admin_lock,
        };
      }
    }
    if (typeof snap.currency === "string" && snap.currency.trim()) {
      this._currency = snap.currency.trim();
    } else if (this._hass?.config?.currency) {
      this._currency = this._hass.config.currency;
    }

    this._cacheHydrated = true;
    this._cachedUserId = cached.user_id;
    this._clearColdLoadTimers();
    this._setLoadingAnnouncement("");
    return true;
  }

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
        return;
      }
    } catch (err) {
      if (String(err?.code || "").toLowerCase() === "unknown_command") {
        clearCabinetSnapshotCache(this._hass?.user?.id || null);
        this._resetCachedBackendState();
        if (this._viewerOpen) {
          this._closeViewerModal();
        }
        if (this._activePurchaseId) {
          this._closeDetailModal();
        }
        if (this._purchaseModalOpen && this._purchaseModalMode === "edit") {
          this._resetAndHidePurchaseModal();
        }
        this._syncConfigToLiveEditorAndGear();
      }
    }

    if (!this._backendHydrated && !this._backendSettled) {
      this._backendSettled = true;
      this._clearColdLoadTimers();
      this._setLoadingAnnouncement("");
      this._renderCabinetContent();
      if (this._viewerOpen && this._viewerPurchaseId && this._viewerAttachment?.id) {
        this._refreshViewerSignedUrl({ forceRender: true });
      }
    }
  }

  _applyBackendSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== "object") return;
    this._backendHydrated = true;
    this._backendSettled = true;
    this._clearColdLoadTimers();
    this._setLoadingAnnouncement("");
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
      if (
        typeof snapshot.global_settings.admin_lock === "boolean" &&
        this._adminLockOverride === null
      ) {
        this._config = {
          ...this._config,
          admin_lock: snapshot.global_settings.admin_lock,
        };
        const liveEditor = this.shadowRoot?.querySelector('[data-role="live-editor"]');
        if (liveEditor && typeof liveEditor.setConfig === "function") {
          liveEditor.setConfig(this._config);
        }
      }
    }
    if (typeof snapshot.currency === "string" && snapshot.currency.trim()) {
      this._currency = snapshot.currency.trim();
    } else if (this._hass?.config?.currency) {
      this._currency = this._hass.config.currency;
    }

    const activeAreaNames = Object.fromEntries(this._getAreaMap().entries());
    this._cachedAreaNames = activeAreaNames;
    const activeUserId = this._hass?.user?.id || null;
    writeCabinetSnapshotCache(activeUserId, {
      purchases: this._purchases,
      retailers: this._retailers,
      options: this._integrationOptions,
      global_settings: this._globalSettings,
      currency: this._currency,
      area_names: activeAreaNames,
    });
    this._cacheHydrated = this._purchases.length > 0;
    this._cachedUserId = resolveTargetCacheUserId(activeUserId);

    let viewerNeedsRender = false;
    let viewerNeedsSignRefresh = false;

    // Guard reload hydration: reconcile open edit/detail/viewer dialogs against live backend snapshot
    if (this._backendHydrated) {
      if (
        this._purchaseModalOpen &&
        this._purchaseModalMode === "edit" &&
        this._purchaseFormDraft?.id &&
        !this._purchases.some((p) => p.id === this._purchaseFormDraft.id)
      ) {
        this._resetAndHidePurchaseModal();
      }
      if (
        this._activePurchaseId &&
        !this._purchases.some((p) => p.id === this._activePurchaseId)
      ) {
        this._closeDetailModal();
      }
      if (this._viewerOpen) {
        const liveViewerPurchase = this._purchases.find((p) => p.id === this._viewerPurchaseId);
        const liveViewerAtt = Array.isArray(liveViewerPurchase?.attachments)
          ? liveViewerPurchase.attachments.find((a) => a && a.id === this._viewerAttachment?.id)
          : null;
        if (!liveViewerPurchase || !liveViewerAtt) {
          this._closeViewerModal();
        } else {
          this._viewerAttachment = liveViewerAtt;
          const isPdf = liveViewerAtt.mime_type === "application/pdf";
          const wasMissingUrl = isPdf
            ? !this._viewerSignedDownloadUrl && !this._viewerSignedUrl
            : !this._viewerSignedUrl;
          const nextInline = resolveBackendPath(liveViewerAtt.signed_url || "", this._hass);
          const nextDownload = resolveBackendPath(
            liveViewerAtt.signed_download_url || liveViewerAtt.signed_url || "",
            this._hass
          );
          if (nextInline) {
            this._viewerSignedUrl = nextInline;
          }
          if (nextDownload) {
            this._viewerSignedDownloadUrl = nextDownload;
          }
          const nowHasUrl = isPdf
            ? Boolean(this._viewerSignedDownloadUrl || this._viewerSignedUrl)
            : Boolean(this._viewerSignedUrl);
          if ((wasMissingUrl || this._viewerImgError) && nowHasUrl) {
            this._viewerImgError = false;
            this._viewerImgLoaded = false;
            viewerNeedsRender = true;
          } else if (nowHasUrl) {
            const dlLink = this.shadowRoot?.querySelector('[data-role="viewer-download-link"]');
            const nextDlHref = this._viewerSignedDownloadUrl || this._viewerSignedUrl;
            if (dlLink && nextDlHref) {
              dlLink.href = nextDlHref;
              dlLink.removeAttribute("aria-disabled");
              dlLink.removeAttribute("tabindex");
            }
          } else {
            viewerNeedsSignRefresh = true;
          }
        }
      }
    }

    this._syncSettingsGearVisibility();
    this._renderCabinetContent();
    if (this._activePurchaseId) {
      this._renderDetailModal({ fromBackendPush: true });
    }
    if (viewerNeedsRender && this._viewerOpen) {
      this._renderViewerModal();
    } else if (viewerNeedsSignRefresh && this._viewerOpen) {
      this._refreshViewerSignedUrl({ forceRender: true });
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
      return map;
    }
    if (this._cachedAreaNames && typeof this._cachedAreaNames === "object") {
      for (const [id, name] of Object.entries(this._cachedAreaNames)) {
        if (id && typeof name === "string" && name.trim()) {
          map.set(id, name.trim());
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
          --pt-divider: var(--divider-color, rgba(0, 0, 0, 0.12));
          --pt-border: var(--divider-color, var(--ha-card-border-color, rgba(0, 0, 0, 0.12)));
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
        :host([data-picker-preview="true"]) .pt-dialog {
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

        /* Cold-Start Skeleton Loading State (Uncached First Visit Only) */
        .sr-only-status {
          position: absolute;
          width: 1px;
          height: 1px;
          padding: 0;
          margin: -1px;
          overflow: hidden;
          clip-path: inset(50%);
          white-space: nowrap;
          border: 0;
        }
        @keyframes pt-skeleton-shimmer {
          from {
            background-position: 140% 0;
          }
          to {
            background-position: -60% 0;
          }
        }
        .cabinet-body.is-skeleton[aria-busy="true"] {
          --skeleton-tone: var(--pt-border);
          --skeleton-tone: color-mix(in oklab, var(--pt-text) 12%, var(--pt-surface));
          --skeleton-highlight: var(--pt-bg);
          --skeleton-highlight: color-mix(in oklab, var(--pt-text) 4%, var(--pt-bg));
          pointer-events: none;
          user-select: none;
        }
        .cabinet-body.is-skeleton[aria-busy="true"] .cabinet-drawer-header,
        .cabinet-body.is-skeleton[aria-busy="true"] .folder-card {
          cursor: default;
        }
        .cabinet-body.is-skeleton[aria-busy="true"] .folder-card {
          border-top-color: var(--skeleton-tone);
        }
        .cabinet-body.is-skeleton[aria-busy="true"] .drawer-chevron {
          visibility: hidden;
        }
        .cabinet-body.is-skeleton[aria-busy="true"] :is(.drawer-group-title, .folder-name, .folder-price, .folder-sub) {
          --bar-height: 1.2cap;
          --bar-radius: calc(var(--bar-height) / 3);
          display: block;
          min-block-size: 1lh;
          max-block-size: 1lh;
          overflow: hidden;
          user-select: none;
          color: transparent;
          background-color: var(--skeleton-tone);
          border-radius: var(--bar-radius);
        }
        .cabinet-body.is-skeleton[aria-busy="true"] .drawer-group-title {
          inline-size: var(--sk-width, 11ch);
        }
        .cabinet-body.is-skeleton[aria-busy="true"] .folder-name {
          inline-size: var(--sk-width, 74%);
        }
        .cabinet-body.is-skeleton[aria-busy="true"] .folder-price {
          inline-size: 5.5ch;
        }
        .cabinet-body.is-skeleton[aria-busy="true"] .folder-sub {
          inline-size: var(--sk-sub-width, 58%);
        }
        .cabinet-body.is-skeleton[aria-busy="true"] :is(.drawer-handle, .drawer-count-badge, .mini-badge) {
          color: transparent;
          border-color: transparent;
          background-image: none;
          user-select: none;
          opacity: 1;
          background-color: var(--skeleton-tone);
        }
        @media (prefers-reduced-motion: no-preference) {
          .cabinet-body.is-skeleton[aria-busy="true"] :is(
            .drawer-handle,
            .drawer-group-title,
            .drawer-count-badge,
            .folder-name,
            .folder-price,
            .folder-sub,
            .mini-badge
          ) {
            background-image: linear-gradient(
              110deg,
              transparent 34%,
              var(--skeleton-highlight) 50%,
              transparent 66%
            );
            background-size: 220% 100%;
            background-attachment: fixed;
            animation: pt-skeleton-shimmer 1.35s linear infinite;
          }
        }
        @media (forced-colors: active) {
          .cabinet-body.is-skeleton[aria-busy="true"] {
            --skeleton-tone: GrayText;
            --skeleton-highlight: GrayText;
          }
          .cabinet-body.is-skeleton[aria-busy="true"] :is(
            .drawer-handle,
            .drawer-group-title,
            .drawer-count-badge,
            .folder-name,
            .folder-price,
            .folder-sub,
            .mini-badge
          ) {
            forced-color-adjust: none;
          }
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

        /* Native Top-Layer MD3 Dialogs (HTMLDialogElement.showModal(), WB-CONTAINER & MODAL-* compliant) */
        dialog.pt-dialog:not([open]) {
          display: none !important;
        }
        dialog.pt-dialog {
          box-sizing: border-box;
          padding: 0;
          margin: auto;
          width: min(640px, calc(100vw - 32px));
          max-width: calc(100vw - 32px);
          max-height: min(86vh, 780px);
          max-height: min(86dvh, 780px);
          border-radius: var(--ha-dialog-border-radius, 24px);
          border: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
          background: var(--card-background-color, var(--ha-card-background, #ffffff));
          color: var(--primary-text-color, #212121);
          box-shadow: 0 16px 40px rgba(0, 0, 0, 0.28);
          overflow: hidden;
        }
        dialog.pt-dialog[open] {
          display: flex;
          flex-direction: column;
        }
        dialog.pt-dialog::backdrop {
          background: var(--mdc-dialog-scrim-color, rgba(0, 0, 0, 0.5));
          backdrop-filter: blur(2px);
          -webkit-backdrop-filter: blur(2px);
        }
        dialog.pt-dialog[data-covered="true"]::backdrop {
          background: transparent;
          backdrop-filter: none;
          -webkit-backdrop-filter: none;
        }
        .modal-sheet {
          width: 100%;
          max-height: 100%;
          margin: 0;
          flex: 1 1 auto;
          min-height: 0;
          background: var(--card-background-color, var(--ha-card-background, #ffffff));
          color: var(--primary-text-color, #212121);
          display: flex;
          flex-direction: column;
          overflow: hidden;
          outline: none;
        }
        .modal-sheet:focus,
        .modal-sheet:focus-visible {
          outline: none;
        }
        .modal-header {
          position: relative;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 10px 12px;
          border-bottom: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
          flex-shrink: 0;
        }
        .modal-header-start,
        .modal-header-end {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          flex-shrink: 0;
        }
        .modal-header-main {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          justify-content: center;
          gap: 3px;
          min-width: 0;
          flex: 1;
          padding-inline: 2px;
        }
        .modal-title {
          max-width: 100%;
          font-size: 16px;
          font-weight: 600;
          line-height: 1.28;
          color: var(--primary-text-color, #212121);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        @media (max-width: 420px) {
          .modal-header {
            gap: 4px;
            padding: 10px 8px;
          }
          .modal-header-start,
          .modal-header-end {
            gap: 2px;
          }
          .icon-btn-ghost[data-size="sm"] {
            width: 30px;
            height: 30px;
          }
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
          background: var(--secondary-background-color, #f5f5f5);
          border: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
          color: var(--secondary-text-color, #727272);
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
          transition: color 0.15s ease, border-color 0.15s ease, background-color 0.15s ease, opacity 0.15s ease;
        }
        .icon-btn[data-size="sm"] {
          width: 32px;
          height: 32px;
          border-radius: 8px;
        }
        .icon-btn[data-size="lg"] {
          width: 48px;
          height: 48px;
          border-radius: 12px;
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
          opacity: 0.38;
          cursor: not-allowed;
        }
        .icon-btn-ghost {
          width: 40px;
          height: 40px;
          border-radius: 50%;
          border: none;
          background: transparent;
          color: var(--secondary-text-color, #727272);
        }
        .icon-btn-ghost[data-size="sm"] {
          width: 34px;
          height: 34px;
          border-radius: 50%;
        }
        .icon-btn-ghost:hover:not(:disabled),
        .icon-btn-ghost:active:not(:disabled),
        .icon-btn-ghost[aria-expanded="true"] {
          color: var(--primary-text-color, #212121);
          background: var(--secondary-background-color, rgba(0, 0, 0, 0.06));
          background: color-mix(in srgb, var(--primary-text-color, #212121) 8%, transparent);
        }
        .icon-btn-header-check {
          width: 38px;
          height: 38px;
          border-radius: 999px;
          border: none;
          background: var(--primary-color, #03a9f4);
          color: var(--text-primary-color, #ffffff);
        }
        .icon-btn-header-check:hover:not(:disabled) {
          background: color-mix(in srgb, var(--primary-color, #03a9f4) 88%, var(--primary-text-color, #000000));
        }
        .icon-btn-header-check:disabled {
          opacity: 0.36;
          cursor: not-allowed;
        }
        .icon-btn-ghost-outline {
          width: 34px;
          height: 34px;
          border-radius: 8px;
          border: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
          background: transparent;
          color: var(--secondary-text-color, #727272);
        }
        .icon-btn-ghost-outline:hover:not(:disabled),
        .icon-btn-ghost-outline:active:not(:disabled) {
          color: var(--primary-text-color, #212121);
          border-color: var(--secondary-text-color, #727272);
          background: color-mix(in srgb, var(--primary-text-color, #212121) 6%, transparent);
        }
        .icon-btn-primary {
          border: none;
          background: var(--primary-color, #03a9f4);
          color: var(--text-primary-color, #ffffff);
        }
        .icon-btn-secondary {
          border: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
          background: var(--card-background-color, var(--ha-card-background, #ffffff));
          color: var(--primary-text-color, #212121);
        }
        .icon-btn-secondary:hover:not(:disabled) {
          border-color: var(--primary-color, #03a9f4);
        }
        .icon-btn-danger {
          border: 1px solid var(--error-color, #db4437);
          border-color: color-mix(in srgb, var(--error-color, #db4437) 45%, transparent);
          background: color-mix(in srgb, var(--error-color, #db4437) 12%, transparent);
          color: var(--error-color, #db4437);
        }
        .icon-btn-danger:hover:not(:disabled) {
          background: color-mix(in srgb, var(--error-color, #db4437) 20%, transparent);
        }
        .header-overflow-wrap {
          position: relative;
          display: inline-flex;
          align-items: center;
        }
        .overflow-menu {
          display: none;
          position: absolute;
          top: calc(100% + 6px);
          inset-inline-end: 0;
          z-index: 24;
          min-width: 176px;
          padding: 6px 0;
          border-radius: 12px;
          border: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
          background: var(--card-background-color, var(--ha-card-background, #ffffff));
          box-shadow: 0 10px 28px rgba(0, 0, 0, 0.22);
          flex-direction: column;
        }
        .overflow-menu[data-open="true"] {
          display: flex;
        }
        .overflow-menu-item {
          appearance: none;
          width: 100%;
          box-sizing: border-box;
          border: none;
          background: transparent;
          padding: 10px 14px;
          display: flex;
          align-items: center;
          gap: 10px;
          font-size: 13.5px;
          font-weight: 500;
          text-align: start;
          cursor: pointer;
          color: var(--secondary-text-color, #727272);
          white-space: nowrap;
          transition: background-color 0.14s ease, color 0.14s ease;
        }
        .overflow-menu-item ha-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          line-height: 1;
          flex-shrink: 0;
          pointer-events: none;
        }
        .overflow-menu-item svg {
          fill: currentColor;
          display: block;
          flex-shrink: 0;
          pointer-events: none;
        }
        .overflow-menu-item[data-tone="archive"] {
          color: var(--warning-color, var(--secondary-text-color, #ffa600));
        }
        .overflow-menu-item[data-tone="archive"]:hover {
          background: color-mix(in srgb, var(--warning-color, #ffa600) 12%, transparent);
        }
        .overflow-menu-item[data-tone="danger"] {
          color: var(--error-color, #db4437);
        }
        .overflow-menu-item[data-tone="danger"]:hover,
        .overflow-menu-item[data-tone="danger"][data-confirming="true"] {
          background: color-mix(in srgb, var(--error-color, #db4437) 12%, transparent);
        }
        .overflow-menu-item[data-confirming="true"] {
          font-weight: 600;
        }
        .overflow-menu-divider {
          height: 1px;
          margin: 4px 0;
          background: var(--divider-color, rgba(0, 0, 0, 0.12));
        }
        .drawer-close-btn ha-icon,
        .settings-gear-btn ha-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          line-height: 1;
          pointer-events: none;
        }
        .drawer-close-btn svg {
          fill: currentColor;
          display: block;
          pointer-events: none;
        }
        .modal-body {
          container-type: inline-size;
          flex: 1 1 auto;
          overflow-y: auto;
          -webkit-overflow-scrolling: touch;
          overscroll-behavior: contain;
          padding: 14px 16px 18px;
          display: flex;
          flex-direction: column;
          gap: 12px;
          min-height: 0;
        }
        @media (max-width: 600px), ((max-height: 520px) and (pointer: coarse)) {
          dialog.pt-dialog,
          dialog.pt-dialog.viewer-dialog,
          dialog.pt-dialog.viewer-pdf-dialog {
            margin: 0;
            width: 100vw;
            max-width: 100vw;
            height: 100vh;
            height: 100dvh;
            max-height: 100vh;
            max-height: 100dvh;
            border-radius: 0;
            border: none;
            box-shadow: none;
          }
          dialog.pt-dialog .modal-header {
            padding-top: calc(10px + env(safe-area-inset-top, 0px));
            padding-inline-start: calc(10px + env(safe-area-inset-left, 0px));
            padding-inline-end: calc(10px + env(safe-area-inset-right, 0px));
          }
          dialog.pt-dialog .modal-body {
            padding-inline-start: calc(16px + env(safe-area-inset-left, 0px));
            padding-inline-end: calc(16px + env(safe-area-inset-right, 0px));
            padding-bottom: calc(20px + env(safe-area-inset-bottom, 0px));
          }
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
          align-items: stretch;
          gap: 10px;
          padding: 10px 12px;
          border-radius: 9px;
          background: var(--pt-surface);
          border: 1px solid var(--pt-border);
          box-sizing: border-box;
        }
        .warranty-pills-row {
          width: 100%;
          display: flex;
          align-items: center;
          justify-content: space-between;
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
          margin-inline-start: auto;
        }
        .warranty-status-pill[data-tone="healthy"] {
          color: var(--pt-ok);
          border-color: color-mix(in srgb, var(--pt-ok) 45%, transparent);
          background: color-mix(in srgb, var(--pt-ok) 12%, var(--pt-bg));
        }
        .warranty-status-pill[data-tone="warning"] {
          color: var(--pt-warn);
          color: color-mix(in srgb, var(--pt-warn) 82%, var(--pt-text));
          border-color: color-mix(in srgb, var(--pt-warn) 52%, transparent);
          background: color-mix(in srgb, var(--pt-warn) 14%, var(--pt-bg));
        }
        .warranty-status-pill[data-tone="expired"] {
          color: var(--pt-danger);
          border-color: color-mix(in srgb, var(--pt-danger) 45%, transparent);
          background: color-mix(in srgb, var(--pt-danger) 12%, var(--pt-bg));
        }
        .warranty-expiry-block {
          width: 100%;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .warranty-expiry-date-row {
          display: flex;
          align-items: center;
          gap: 7px;
          min-width: 0;
        }
        .warranty-expiry-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          color: var(--pt-muted);
          flex-shrink: 0;
          line-height: 1;
        }
        .warranty-expiry-icon ha-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          line-height: 1;
        }
        .warranty-expiry-icon svg {
          fill: currentColor;
          display: block;
        }
        .warranty-expiry-date {
          font-size: 13.5px;
          font-weight: 700;
          font-variant-numeric: tabular-nums;
          color: var(--pt-text);
          line-height: 1.25;
        }
        .warranty-expiry-date[data-empty="true"] {
          font-weight: 500;
          color: var(--pt-muted);
          opacity: 0.72;
        }
        .warranty-progress-row {
          width: 100%;
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .warranty-progress-track {
          flex: 1;
          min-width: 0;
          height: 6px;
          border-radius: 999px;
          background: var(--pt-bg);
          background: color-mix(in srgb, var(--pt-text) 10%, var(--pt-bg));
          overflow: hidden;
        }
        .warranty-progress-track[data-tone="expired"] {
          background: color-mix(in srgb, var(--pt-danger) 15%, var(--pt-bg));
        }
        .warranty-progress-fill {
          height: 100%;
          border-radius: 999px;
          background: var(--pt-ok);
          transition: width 0.2s ease, background-color 0.2s ease;
        }
        .warranty-progress-fill[data-tone="healthy"] {
          background: var(--pt-ok);
        }
        .warranty-progress-fill[data-tone="warning"] {
          background: var(--pt-warn);
        }
        .warranty-progress-fill[data-tone="expired"] {
          background: var(--pt-danger);
        }
        .warranty-progress-fill[data-tone="archived"] {
          background: var(--pt-muted);
          opacity: 0.55;
        }
        .warranty-days-left {
          font-size: 11.5px;
          font-weight: 600;
          font-variant-numeric: tabular-nums;
          color: var(--pt-muted);
          white-space: nowrap;
          flex-shrink: 0;
          text-align: end;
        }
        .warranty-days-left[data-tone="warning"] {
          color: var(--pt-warn);
          color: color-mix(in srgb, var(--pt-warn) 84%, var(--pt-text));
        }
        .warranty-days-left[data-tone="expired"] {
          color: var(--pt-danger);
        }
        .warranty-divider {
          width: 100%;
          height: 1px;
          background: var(--pt-border);
        }
        .warranty-support-section {
          width: 100%;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .warranty-support-grid {
          width: 100%;
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
        }
        .warranty-support-grid[data-count="1"] {
          grid-template-columns: minmax(0, 1fr);
        }
        .warranty-support-tile {
          display: flex;
          align-items: center;
          gap: 8px;
          min-width: 0;
          min-height: 38px;
          padding: 8px 10px;
          box-sizing: border-box;
          border-radius: 8px;
          background: var(--pt-bg);
          border: 1px solid var(--pt-border);
          color: var(--pt-text);
          text-decoration: none;
          font-size: 12.5px;
          font-weight: 500;
          transition: border-color 0.15s ease, background-color 0.15s ease;
        }
        .warranty-support-tile:hover {
          border-color: var(--pt-primary);
        }
        .warranty-support-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          color: var(--pt-primary);
          flex-shrink: 0;
          line-height: 1;
          pointer-events: none;
        }
        .warranty-support-icon ha-icon,
        .warranty-support-ext ha-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          line-height: 1;
        }
        .warranty-support-icon svg {
          fill: var(--pt-primary);
          display: block;
        }
        .warranty-support-text {
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          color: var(--pt-text);
        }
        .warranty-support-ext {
          margin-inline-start: auto;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          color: var(--pt-muted);
          opacity: 0.8;
          flex-shrink: 0;
          line-height: 1;
          pointer-events: none;
        }
        .warranty-support-ext svg {
          fill: currentColor;
          display: block;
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
        .documents-section {
          display: flex;
          flex-direction: column;
          align-items: stretch;
          gap: 10px;
          padding: 10px 12px;
          border-radius: 9px;
          background: var(--pt-surface);
          border: 1px solid var(--pt-border);
          box-sizing: border-box;
        }
        .documents-header-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          min-width: 0;
        }
        .documents-toggle-btn {
          appearance: none;
          border: none;
          background: transparent;
          color: var(--pt-muted);
          padding: 4px 2px;
          margin: 0;
          border-radius: 7px;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          cursor: pointer;
          flex: 1;
          min-width: 0;
          text-align: start;
        }
        .documents-toggle-btn:hover {
          color: var(--pt-text);
        }
        .documents-toggle-btn:hover .meta-label {
          color: var(--pt-text);
        }
        .documents-chevron,
        .documents-title-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          line-height: 1;
          color: var(--pt-muted);
          pointer-events: none;
        }
        .documents-title-icon {
          color: var(--pt-icon);
        }
        .documents-chevron {
          transition: transform 0.16s ease, color 0.15s ease;
        }
        .documents-section[data-collapsed="true"] .documents-chevron {
          transform: rotate(-90deg);
        }
        .documents-chevron ha-icon,
        .documents-title-icon ha-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          line-height: 1;
        }
        .documents-chevron svg,
        .documents-title-icon svg {
          fill: currentColor;
          display: block;
        }
        .documents-body {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .documents-section[data-collapsed="true"] .documents-body {
          display: none;
        }
        .documents-empty {
          padding: 9px 11px;
          border-radius: 8px;
          background: var(--pt-bg);
          border: 1px solid var(--pt-border);
          font-size: 12px;
          color: var(--pt-muted);
          line-height: 1.4;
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
          background: var(--pt-bg);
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
        .retailer-combo-wrap {
          position: relative;
          min-width: 0;
        }
        .retailer-suggestions {
          display: none;
          position: absolute;
          top: calc(100% + 4px);
          inset-inline: 0;
          z-index: 16;
          max-height: 168px;
          overflow-y: auto;
          overscroll-behavior: contain;
          border-radius: 8px;
          border: 1px solid var(--pt-border);
          background: var(--pt-bg);
          box-shadow: 0 8px 22px rgba(0, 0, 0, 0.24);
          padding: 4px;
          flex-direction: column;
          gap: 2px;
        }
        .retailer-suggestions[data-open="true"] {
          display: flex;
        }
        .retailer-suggestion-btn {
          appearance: none;
          border: none;
          background: transparent;
          color: var(--pt-text);
          font-size: 12.5px;
          font-weight: 500;
          text-align: start;
          padding: 6px 9px;
          border-radius: 6px;
          cursor: pointer;
          width: 100%;
          box-sizing: border-box;
        }
        .retailer-suggestion-btn:hover {
          background: var(--pt-surface);
          color: var(--pt-primary);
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
          background: var(--pt-bg);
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
        .pt-dialog.viewer-dialog {
          width: min(780px, calc(100vw - 32px));
          height: min(86vh, 780px);
          height: min(86dvh, 780px);
        }
        .pt-dialog.viewer-pdf-dialog {
          width: min(380px, calc(100vw - 32px));
          height: auto;
        }
        .modal-sheet.viewer-sheet {
          height: 100%;
        }
        .modal-sheet.viewer-pdf-sheet {
          height: auto;
        }
        .modal-body.viewer-body {
          position: relative;
          padding: 8px 10px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          flex: 1;
          min-height: 0;
        }
        .modal-body.viewer-pdf-body {
          padding: 22px 18px 24px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 14px;
          text-align: center;
        }
        .viewer-pdf-icon {
          width: 60px;
          height: 60px;
          border-radius: 14px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          background: var(--pt-surface);
          border: 1px solid var(--pt-border);
          color: var(--pt-danger);
        }
        .viewer-pdf-icon svg {
          fill: currentColor;
          display: block;
        }
        .viewer-pdf-meta {
          display: flex;
          align-items: center;
          justify-content: center;
          flex-wrap: wrap;
          gap: 6px;
          font-size: 12px;
          color: var(--pt-muted);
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
          opacity: 0;
          transition: opacity 0.14s ease;
        }
        .viewer-img[data-loaded="true"] {
          opacity: 1;
        }
        @keyframes pt-spin {
          to {
            transform: rotate(360deg);
          }
        }
        .viewer-spinner,
        .viewer-error-icon {
          position: absolute;
          inset: 8px 10px;
          display: flex;
          align-items: center;
          justify-content: center;
          pointer-events: none;
          z-index: 2;
        }
        .viewer-spinner[data-visible="false"],
        .viewer-error-icon[data-visible="false"] {
          display: none !important;
        }
        .viewer-spinner-glyph {
          box-sizing: border-box;
          width: 30px;
          height: 30px;
          border-radius: 50%;
          border: 3px solid rgba(3, 169, 244, 0.2);
          border-color: color-mix(in srgb, var(--pt-primary) 20%, transparent);
          border-top-color: var(--pt-primary);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          color: var(--pt-primary);
          animation: pt-spin 0.75s linear infinite;
        }
        .viewer-spinner-glyph ha-icon,
        .viewer-spinner-glyph svg {
          display: none;
        }
        .viewer-error-icon ha-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          line-height: 1;
        }
        .viewer-error-icon svg {
          fill: currentColor;
          display: block;
        }
        .viewer-error-icon {
          color: var(--pt-muted);
        }
        .viewer-pdf-body .viewer-error-icon {
          position: static;
          inset: auto;
          flex-direction: column;
          gap: 6px;
          font-size: 12.5px;
        }
        .icon-btn[aria-disabled="true"] {
          opacity: 0.45;
          pointer-events: none;
          cursor: default;
        }

        /* Live Settings Gear & Drawer */
        .settings-gear-btn {
          position: absolute;
          top: 12px;
          inset-inline-end: 12px;
          z-index: 6;
          width: 34px;
          height: 34px;
          padding: 0;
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
        .settings-gear-btn[hidden] {
          display: none !important;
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
        .settings-gear-btn ha-icon {
          --mdc-icon-size: 18px;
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
          inset-inline-end: -340px;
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
          transform: none;
          transition: inset-inline-end 0.22s cubic-bezier(0.16, 1, 0.3, 1), visibility 0s linear 0.22s;
        }
        .settings-drawer[data-open="true"] {
          inset-inline-end: 0;
          transform: none;
          box-shadow: -8px 0 28px rgba(0, 0, 0, 0.2);
          pointer-events: auto;
          visibility: visible;
          transition: inset-inline-end 0.22s cubic-bezier(0.16, 1, 0.3, 1), visibility 0s linear 0s;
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
          width: 32px;
          height: 32px;
          padding: 0;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          border: 1px solid var(--pt-border);
          background: transparent;
          color: var(--pt-muted);
          line-height: 1;
          border-radius: 6px;
          cursor: pointer;
        }
        .drawer-close-btn ha-icon {
          --mdc-icon-size: 18px;
        }
        .drawer-close-btn:hover {
          color: var(--pt-text);
          background: var(--pt-surface);
        }
        .drawer-body {
          flex: 1;
          overflow-y: auto;
          -webkit-overflow-scrolling: touch;
          overscroll-behavior: contain;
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
                title="Add Purchase"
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

            <p class="sr-only-status" role="status" data-role="loading-status"></p>
            <div class="cabinet-body" data-role="cabinet-body"></div>
          </div>

          <!-- Purchase Folder Detail Dialog (Top Layer) -->
          <dialog class="pt-dialog" data-role="detail-modal" data-open="false"></dialog>

          <!-- Add / Edit Purchase Dialog (Top Layer) -->
          <dialog class="pt-dialog" data-role="purchase-modal" data-open="false"></dialog>

          <!-- Document Viewer Lightbox Dialog (Top Layer) -->
          <dialog class="pt-dialog viewer-dialog" data-role="viewer-modal" data-open="false"></dialog>
        </div>

        <button
          type="button"
          class="settings-gear-btn"
          data-role="settings-gear"
          data-haptic="light"
          aria-label="Card Settings"
          title="Card Settings"
        >
          <ha-icon icon="mdi:cog" aria-hidden="true"></ha-icon>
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
              title="Close Settings"
            >
              <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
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
    const detailDialog = this.shadowRoot.querySelector('[data-role="detail-modal"]');
    const purchaseDialog = this.shadowRoot.querySelector('[data-role="purchase-modal"]');
    const viewerDialog = this.shadowRoot.querySelector('[data-role="viewer-modal"]');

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

    const isBackdropClick = (dialogEl, ev) => {
      if (ev.target !== dialogEl) return false;
      if (ev.clientX === 0 && ev.clientY === 0) return true;
      const rect = dialogEl.getBoundingClientRect();
      return (
        ev.clientX < rect.left ||
        ev.clientX > rect.right ||
        ev.clientY < rect.top ||
        ev.clientY > rect.bottom
      );
    };

    // Dismiss open overflow menu when clicking anywhere outside it inside detail-modal
    detailDialog.addEventListener("click", (ev) => {
      if (!this._detailMenuOpen) return;
      const inOverflow = ev
        .composedPath()
        .some((n) => n?.dataset?.role === "detail-overflow-wrap");
      if (!inOverflow) {
        this._setDetailMenuOpen(false);
        this._modalPointerDownLayer = null;
      }
    });

    // Note: `purchase-modal` intentionally ignores backdrop clicks so partially filled
    // forms are never dismissed accidentally by tapping outside the dialog.
    for (const [role, layer] of [
      ["detail-modal", detailDialog],
      ["viewer-modal", viewerDialog],
    ]) {
      layer.addEventListener("pointerdown", (ev) => {
        this._modalPointerDownLayer = isBackdropClick(layer, ev) ? layer : null;
      });
      layer.addEventListener("click", (ev) => {
        const startedOnBackdrop = this._modalPointerDownLayer === layer;
        this._modalPointerDownLayer = null;
        if (!startedOnBackdrop || !isBackdropClick(layer, ev)) return;
        if (role === "viewer-modal") {
          this._closeViewerModal();
        } else if (
          role === "detail-modal" &&
          !this._detailMenuOpen &&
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

    viewerDialog.addEventListener("cancel", (ev) => {
      ev.preventDefault();
      this._closeViewerModal();
    });

    purchaseDialog.addEventListener("cancel", (ev) => {
      ev.preventDefault();
      const openCombo = purchaseDialog.querySelector('.retailer-suggestions[data-open="true"]');
      if (openCombo) {
        openCombo.dataset.open = "false";
        return;
      }
      this._cancelPurchaseModal();
    });

    detailDialog.addEventListener("cancel", (ev) => {
      ev.preventDefault();
      if (this._detailMenuOpen) {
        this._setDetailMenuOpen(false);
        return;
      }
      this._closeDetailModal();
    });

    this.shadowRoot.addEventListener("keydown", (ev) => {
      if (ev.key !== "Escape") return;
      if (this._viewerOpen) {
        ev.preventDefault();
        ev.stopPropagation();
        this._closeViewerModal();
      } else if (this._purchaseModalOpen) {
        ev.preventDefault();
        ev.stopPropagation();
        const openCombo = purchaseDialog.querySelector('.retailer-suggestions[data-open="true"]');
        if (openCombo) {
          openCombo.dataset.open = "false";
          return;
        }
        this._cancelPurchaseModal();
      } else if (this._activePurchaseId) {
        ev.preventDefault();
        ev.stopPropagation();
        if (this._detailMenuOpen) {
          this._setDetailMenuOpen(false);
          return;
        }
        this._closeDetailModal();
      } else if (this._drawerOpen) {
        ev.preventDefault();
        ev.stopPropagation();
        this._toggleDrawer(false);
      }
    });

    this._domBuilt = true;
  }

  _syncDialogBackdropStack() {
    if (!this.shadowRoot) return;
    const detailDialog = this.shadowRoot.querySelector('[data-role="detail-modal"]');
    const purchaseDialog = this.shadowRoot.querySelector('[data-role="purchase-modal"]');
    const viewerDialog = this.shadowRoot.querySelector('[data-role="viewer-modal"]');
    const hasUpper = Boolean(purchaseDialog?.open || viewerDialog?.open);
    if (detailDialog) {
      detailDialog.dataset.covered = String(Boolean(detailDialog.open && hasUpper));
    }
    if (purchaseDialog) {
      purchaseDialog.dataset.covered = String(Boolean(purchaseDialog.open && viewerDialog?.open));
    }
  }

  _openModalDialog(dialog) {
    if (!dialog) return;
    dialog.dataset.open = "true";
    const sheet = dialog.querySelector(".modal-sheet");
    if (sheet) {
      sheet.tabIndex = -1;
      sheet.setAttribute("autofocus", "");
    }
    if (!dialog.open) {
      if (this.isConnected && typeof dialog.showModal === "function") {
        try {
          dialog.showModal();
        } catch (_) {
          dialog.setAttribute("open", "");
        }
      } else {
        dialog.setAttribute("open", "");
      }
    }
    this._syncDialogBackdropStack();
  }

  _closeModalDialog(dialog) {
    if (!dialog) return;
    dialog.dataset.open = "false";
    dialog.dataset.covered = "false";
    if (dialog.open) {
      if (typeof dialog.close === "function") {
        try {
          dialog.close();
        } catch (_) {
          dialog.removeAttribute("open");
        }
      } else {
        dialog.removeAttribute("open");
      }
    }
    this._syncDialogBackdropStack();
  }

  _closeAllModalDialogs() {
    if (!this.shadowRoot) return;
    for (const role of ["viewer-modal", "purchase-modal", "detail-modal"]) {
      const dlg = this.shadowRoot.querySelector(`[data-role="${role}"]`);
      if (dlg && dlg.open) {
        this._closeModalDialog(dlg);
      }
    }
  }

  _setDetailMenuOpen(open) {
    const next = Boolean(open);
    this._detailMenuOpen = next;
    if (!next) {
      this._confirmDeletePurchaseId = null;
    }
    const detailDialog = this.shadowRoot?.querySelector('[data-role="detail-modal"]');
    if (!detailDialog) return;
    const btn = detailDialog.querySelector('[data-role="detail-overflow-btn"]');
    const menu = detailDialog.querySelector('[data-role="detail-overflow-menu"]');
    if (btn) {
      btn.setAttribute("aria-expanded", String(next));
    }
    if (menu) {
      menu.dataset.open = String(next);
      if (!next) {
        this._syncDetailDeleteMenuItem(menu);
      }
    }
  }

  _syncDetailDeleteMenuItem(menu) {
    if (!menu) return;
    const purchaseId = this._activePurchaseId;
    const confirming = Boolean(purchaseId && this._confirmDeletePurchaseId === purchaseId);
    const delItem = menu.querySelector('[data-menu-item="delete"]');
    if (!delItem) return;
    delItem.dataset.confirming = String(confirming);
    delItem.dataset.role = confirming
      ? "confirm-delete-purchase-btn"
      : "delete-purchase-btn";
    if (confirming) {
      delItem.dataset.haptic = "heavy";
    } else {
      delete delItem.dataset.haptic;
    }
    const labelText = confirming ? "Confirm Delete" : "Delete";
    delItem.setAttribute("aria-label", labelText);
    delItem.title = labelText;
    const txtSpan = delItem.querySelector('[data-role="delete-menu-label"]');
    if (txtSpan) {
      txtSpan.textContent = labelText;
    }
  }

  _toggleDrawer(open) {
    const isAdmin = this._isCurrentUserAdmin();
    if (open && this._isEffectiveAdminLocked() && !isAdmin && !HAS_USER_SPECIFIC_SETTINGS) {
      this._drawerOpen = false;
      return;
    }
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
    const isAdmin = this._isCurrentUserAdmin();
    const prevGrouping = this._config?.default_grouping;
    const now = Date.now();

    if (isAdmin && typeof updated.admin_lock === "boolean") {
      this._adminLockOverride = updated.admin_lock;
      this._globalSettings = {
        ...this._globalSettings,
        admin_lock: updated.admin_lock,
      };
      writeLocalAdminLockOverride(cardId, updated.admin_lock, this._baseSig, now);
    }

    const effectiveLock = this._isEffectiveAdminLocked();
    if (effectiveLock && !isAdmin) {
      const allowedUserUpdates = sanitizeOverrideForCaller(updated, true, false);
      if (Object.keys(allowedUserUpdates).length === 0) {
        return;
      }
      this._config = {
        ...deepClone(this._config),
        ...allowedUserUpdates,
        admin_lock: true,
        type: normalizeCardType(updated.type, this._defaultTag),
        card_id: cardId,
      };
    } else {
      this._config = {
        ...deepClone(DEFAULT_CONFIG),
        ...deepClone(updated),
        admin_lock: effectiveLock,
        type: normalizeCardType(updated.type, this._defaultTag),
        card_id: cardId,
      };
    }

    if (prevGrouping !== this._config.default_grouping) {
      this._groupingOverride = null;
    }
    this._applyConfigToView();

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
        const isAdmin = this._isCurrentUserAdmin();
        const isLocked = this._isEffectiveAdminLocked();
        const sanitizedRemote = sanitizeOverrideForCaller(remoteEnv.config, isLocked, isAdmin);
        this._localOverrideUpdatedAt = remoteEnv.updated_at;
        this._config = {
          ...deepClone(this._baseConfig || DEFAULT_CONFIG),
          ...sanitizedRemote,
          admin_lock: isLocked,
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

    this._syncSettingsGearVisibility();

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

  _renderCabinetContent() {
    if (!this._domBuilt || this._pickerPreviewMode) return;

    const titleEl = this.shadowRoot.querySelector('[data-role="title-text"]');
    const subtitleEl = this.shadowRoot.querySelector('[data-role="subtitle-text"]');
    const addBtn = this.shadowRoot.querySelector('[data-role="add-purchase-btn"]');
    const groupingSelect = this.shadowRoot.querySelector('[data-role="grouping-select"]');
    const statusPills = this.shadowRoot.querySelector('[data-role="status-pills"]');
    const statusActiveBtn = this.shadowRoot.querySelector('[data-role="status-active"]');
    const statusArchivedBtn = this.shadowRoot.querySelector('[data-role="status-archived"]');

    const awaitingHydration = this._isAwaitingInitialHydration();
    const activeCount = this._purchases.filter((p) => p.status !== "archived").length;
    const archivedCount = this._purchases.filter((p) => p.status === "archived").length;
    const lookaheadDays = this._getEffectiveExpiringSoonDays();

    if (titleEl) {
      titleEl.textContent = String(this._config.title ?? DEFAULT_CONFIG.title);
    }
    if (subtitleEl) {
      const parts = awaitingHydration
        ? ["Loading cabinet…"]
        : [`${activeCount} active ${activeCount === 1 ? "folder" : "folders"}`];
      if (!awaitingHydration && archivedCount > 0) {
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
      statusActiveBtn.textContent = awaitingHydration ? "Active" : `Active (${activeCount})`;
    }
    if (statusArchivedBtn) {
      statusArchivedBtn.dataset.active = String(this._statusView === "archived");
      statusArchivedBtn.textContent = awaitingHydration
        ? "Archived"
        : `Archived (${archivedCount})`;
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
      if (strip.dataset.visible !== "false" || strip.childElementCount > 0) {
        strip.dataset.visible = "false";
        strip.replaceChildren();
      }
      this._lastRenderedAttentionSig = "";
      return;
    }

    const nextAttentionSig = JSON.stringify(
      expiring.map((item) => [
        item.purchase?.id || "",
        item.purchase?.name || "",
        item.attachment?.id || "",
        item.tone,
        item.dateTypeLabel,
        item.daysUntil,
      ])
    );
    if (
      strip.dataset.visible === "true" &&
      this._lastRenderedAttentionSig === nextAttentionSig &&
      strip.childElementCount === expiring.length
    ) {
      return;
    }
    this._lastRenderedAttentionSig = nextAttentionSig;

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

  _computeDrawersRenderSignature(sortedGroups, effectiveGrouping) {
    return JSON.stringify([
      "mode:drawers",
      todayIsoDate(),
      effectiveGrouping,
      this._currency || "USD",
      this._hass?.locale?.language || "",
      sortedGroups.map((grp) => [
        grp.key,
        grp.title,
        this._collapsedGroups.has(grp.key),
        grp.items.map((p) => [
          p.id || "",
          p.name || "",
          p.price ?? "",
          p.retailer || "",
          p.model_number || "",
          p.serial_number || "",
          p.category || "",
          p.area_id || "",
          p.purchase_date || "",
          p.status || "",
          p.warranty_provider || "",
          p.warranty_expiration_date || "",
          Array.isArray(p.attachments)
            ? p.attachments.map((a) => [
                a?.id || "",
                a?.date_type || "",
                a?.expiration_date || "",
              ])
            : [],
        ]),
      ]),
    ]);
  }

  _buildSkeletonDrawerNodes() {
    const specs = [
      {
        titleWidth: "11ch",
        cards: [
          { nameWidth: "72%", subWidth: "56%", hasPrice: true },
          { nameWidth: "64%", subWidth: "48%", hasPrice: true },
        ],
      },
      {
        titleWidth: "9ch",
        cards: [{ nameWidth: "68%", subWidth: "52%", hasPrice: false }],
      },
    ];

    return specs.map((drawerSpec) => {
      const section = createEl("section", "cabinet-drawer");
      section.dataset.role = "skeleton-drawer";

      const headerRow = createEl("div", "cabinet-drawer-header");
      const left = createEl("div", "drawer-label-group");
      const titleSpan = createEl("span", "drawer-group-title", "Loading");
      titleSpan.style.setProperty("--sk-width", drawerSpec.titleWidth);
      left.append(
        createEl("span", "drawer-handle"),
        titleSpan,
        createEl("span", "drawer-count-badge", String(drawerSpec.cards.length))
      );
      headerRow.append(left, createEl("span", "drawer-chevron", "\u25BE"));

      const grid = createEl("div", "folder-grid");
      for (const cardSpec of drawerSpec.cards) {
        const card = createEl("article", "folder-card");
        const titleRow = createEl("div", "folder-title-row");
        const nameEl = createEl("div", "folder-name", "Purchase folder");
        nameEl.style.setProperty("--sk-width", cardSpec.nameWidth);
        titleRow.appendChild(nameEl);
        if (cardSpec.hasPrice) {
          titleRow.appendChild(createEl("span", "folder-price", "$000"));
        }
        const subEl = createEl("div", "folder-sub", "Retailer · Model");
        subEl.style.setProperty("--sk-sub-width", cardSpec.subWidth);
        const badges = createEl("div", "folder-badges");
        badges.append(
          createEl("span", "mini-badge", "0000-00-00"),
          createEl("span", "mini-badge", "0 files")
        );
        card.append(titleRow, subEl, badges);
        grid.appendChild(card);
      }

      section.append(headerRow, grid);
      return section;
    });
  }

  _renderDrawersOnly() {
    const body = this.shadowRoot?.querySelector('[data-role="cabinet-body"]');
    if (!body) return;

    if (this._isAwaitingInitialHydration()) {
      body.classList.add("is-skeleton");
      body.setAttribute("aria-busy", "true");
      body.setAttribute("aria-hidden", "true");
      body.inert = true;
      if (this._lastRenderedDrawersSig !== "mode:skeleton" || body.childElementCount === 0) {
        this._lastRenderedDrawersSig = "mode:skeleton";
        body.replaceChildren(...this._buildSkeletonDrawerNodes());
      }
      return;
    }

    if (body.classList.contains("is-skeleton") || body.hasAttribute("aria-busy")) {
      body.classList.remove("is-skeleton");
      body.removeAttribute("aria-busy");
      body.removeAttribute("aria-hidden");
      body.inert = false;
    }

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
      const emptySig = JSON.stringify([
        "mode:empty",
        queryLower,
        this._statusView,
        effectiveGrouping,
        this._isWriteLockedForCurrentUser(),
      ]);
      if (this._lastRenderedDrawersSig !== emptySig || body.childElementCount === 0) {
        this._lastRenderedDrawersSig = emptySig;
        body.replaceChildren(this._buildEmptyStateNode(queryLower));
      }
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

    const nextDrawersSig = this._computeDrawersRenderSignature(
      sortedGroups,
      effectiveGrouping
    );
    if (this._lastRenderedDrawersSig === nextDrawersSig && body.childElementCount > 0) {
      return;
    }

    const prevScrollTop = body.scrollTop;
    this._lastRenderedDrawersSig = nextDrawersSig;
    const drawerNodes = sortedGroups.map((grp) => this._buildDrawerNode(grp));
    body.replaceChildren(...drawerNodes);
    if (prevScrollTop > 0) {
      body.scrollTop = prevScrollTop;
    }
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
    this._detailMenuOpen = false;
    this._documentsExpanded = false;
    this._confirmDeletePurchaseId = null;
    this._confirmDeleteAttachmentId = null;
    this._editingAttachmentId = null;
    this._uploadPanelOpen = false;
    this._uploadError = "";
    this._renderDetailModal();
  }

  _closeDetailModal() {
    this._activePurchaseId = null;
    this._detailMenuOpen = false;
    this._documentsExpanded = false;
    this._confirmDeletePurchaseId = null;
    this._confirmDeleteAttachmentId = null;
    this._editingAttachmentId = null;
    this._uploadPanelOpen = false;
    this._uploadError = "";
    const layer = this.shadowRoot?.querySelector('[data-role="detail-modal"]');
    if (layer) {
      this._closeModalDialog(layer);
      layer.replaceChildren();
    }
  }

  _renderDetailModal(options = {}) {
    const fromBackendPush = Boolean(options?.fromBackendPush);
    const layer = this.shadowRoot?.querySelector('[data-role="detail-modal"]');
    if (!layer) return;

    const purchase = this._purchases.find((p) => p.id === this._activePurchaseId);
    if (!purchase) {
      this._closeModalDialog(layer);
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

    const prevBodyScroll = layer.querySelector(".modal-body")?.scrollTop || 0;
    const writeLocked = this._isWriteLockedForCurrentUser();
    const isArchived = purchase.status === "archived";
    layer.setAttribute("aria-label", purchase.name);

    const sheet = createEl("div", "modal-sheet");

    // MD3 View Mode Header: [ mdi:close ] | Item Title + pills | [ mdi:pencil-outline ] [ mdi:dots-horizontal ]
    const header = createEl("div", "modal-header");
    const headerStart = createEl("div", "modal-header-start");
    const closeBtn = createIconBtn({
      icon: "mdi:close",
      label: "Close purchase details",
      variant: "ghost",
      haptic: "light",
      role: "detail-close-btn",
    });
    closeBtn.addEventListener("click", () => this._closeDetailModal());
    headerStart.appendChild(closeBtn);

    const headerMain = createEl("div", "modal-header-main");
    const detailTitleEl = createEl("div", "modal-title", purchase.name);
    detailTitleEl.title = purchase.name || "";
    headerMain.appendChild(detailTitleEl);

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
    if (writeLocked) {
      const roPill = createEl("span", "area-sub-pill", "Read-only");
      roPill.dataset.role = "detail-readonly-pill";
      roPill.title = "Read-only (Admin Control Lock active)";
      headerPills.appendChild(roPill);
    }
    headerMain.appendChild(headerPills);

    const headerEnd = createEl("div", "modal-header-end");
    if (!writeLocked) {
      const editBtn = createIconBtn({
        icon: "mdi:pencil-outline",
        label: "Edit purchase",
        variant: "ghost",
        haptic: "light",
        role: "edit-purchase-btn",
      });
      editBtn.addEventListener("click", () => {
        this._setDetailMenuOpen(false);
        this._openPurchaseModal(purchase);
      });
      headerEnd.appendChild(editBtn);

      const overflowWrap = createEl("div", "header-overflow-wrap");
      overflowWrap.dataset.role = "detail-overflow-wrap";

      const overflowBtn = createIconBtn({
        icon: "mdi:dots-horizontal",
        label: "More actions",
        variant: "ghost",
        haptic: "light",
        role: "detail-overflow-btn",
      });
      overflowBtn.setAttribute("aria-haspopup", "menu");
      overflowBtn.setAttribute("aria-expanded", String(Boolean(this._detailMenuOpen)));
      overflowBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this._setDetailMenuOpen(!this._detailMenuOpen);
      });

      const overflowMenu = createEl("div", "overflow-menu");
      overflowMenu.setAttribute("role", "menu");
      overflowMenu.dataset.role = "detail-overflow-menu";
      overflowMenu.dataset.open = String(Boolean(this._detailMenuOpen));

      const nextStatus = isArchived ? "active" : "archived";
      const archiveActionLabel = isArchived ? "Unarchive" : "Archive";
      const archiveItem = createEl("button", "overflow-menu-item");
      archiveItem.type = "button";
      archiveItem.setAttribute("role", "menuitem");
      archiveItem.dataset.tone = "archive";
      archiveItem.dataset.role = "archive-purchase-btn";
      archiveItem.dataset.haptic = "heavy";
      archiveItem.setAttribute("aria-label", `${archiveActionLabel} purchase`);
      archiveItem.title = `${archiveActionLabel} purchase`;
      archiveItem.append(
        createMdiIcon(
          isArchived ? "mdi:archive-arrow-up-outline" : "mdi:archive-arrow-down-outline",
          19
        ),
        createEl("span", "", archiveActionLabel)
      );
      archiveItem.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this._setDetailMenuOpen(false);
        this._handleToggleStatus(purchase.id, nextStatus);
      });

      const menuDivider = createEl("div", "overflow-menu-divider");
      menuDivider.setAttribute("role", "separator");

      const deleteItem = createEl("button", "overflow-menu-item");
      deleteItem.type = "button";
      deleteItem.setAttribute("role", "menuitem");
      deleteItem.dataset.tone = "danger";
      deleteItem.dataset.menuItem = "delete";
      const deleteLabelSpan = createEl("span", "", "Delete");
      deleteLabelSpan.dataset.role = "delete-menu-label";
      deleteItem.append(createMdiIcon("mdi:trash-can-outline", 19), deleteLabelSpan);
      this._syncDetailDeleteMenuItem(overflowMenu);
      // Sync immediately after appending deleteItem into overflowMenu
      overflowMenu.append(archiveItem, menuDivider, deleteItem);
      this._syncDetailDeleteMenuItem(overflowMenu);

      deleteItem.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (this._confirmDeletePurchaseId === purchase.id) {
          this._setDetailMenuOpen(false);
          this._handleDeletePurchase(purchase.id);
          return;
        }
        this._haptic("warning");
        this._confirmDeletePurchaseId = purchase.id;
        this._syncDetailDeleteMenuItem(overflowMenu);
      });

      overflowWrap.append(overflowBtn, overflowMenu);
      headerEnd.appendChild(overflowWrap);
    }

    header.append(headerStart, headerMain, headerEnd);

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
    // 1) Header Row: Warranty Type badge (left) + Status pill (right)
    // 2) Middle Section: muted mdi:calendar-end + bold expiration date, thin progress bar + remaining days
    // 3) Bottom Section: subtle divider + SUPPORT label + 2-column (or 100%-width single) sibling tiles
    const safeTel = sanitizeTelHref(purchase.support_phone || "");
    const safeUrl = sanitizeHttpUrl(purchase.support_url || "");
    const wpLabel = purchase.warranty_provider
      ? WARRANTY_PROVIDER_LABELS[purchase.warranty_provider] || purchase.warranty_provider
      : "";
    const hasExp = Boolean(
      purchase.warranty_expiration_date &&
        String(purchase.warranty_expiration_date).trim() !== ""
    );
    const warrantyDays = hasExp
      ? computeDaysUntil(purchase.warranty_expiration_date)
      : null;
    const expiringSoonDays = this._getEffectiveExpiringSoonDays();

    let warrantyTone = "healthy";
    let statusPillText = "Active";
    if (isArchived) {
      warrantyTone = "archived";
      statusPillText = "Archived";
    } else if (hasExp && warrantyDays !== null && warrantyDays < 0) {
      warrantyTone = "expired";
      statusPillText = "Expired";
    } else if (hasExp && warrantyDays !== null && warrantyDays <= expiringSoonDays) {
      warrantyTone = "warning";
      statusPillText = "Active";
    }

    const actionBar = createEl("div", "action-bar");
    actionBar.dataset.role = "warranty-section";

    const warrantyPillsRow = createEl("div", "warranty-pills-row");
    const warrantyTypePill = createEl(
      "span",
      "mini-badge",
      wpLabel ? `Warranty: ${wpLabel}` : "Warranty"
    );
    warrantyTypePill.dataset.role = "warranty-type-pill";

    const statusPill = createEl("span", "warranty-status-pill", statusPillText);
    statusPill.dataset.role = "warranty-status-pill";
    statusPill.dataset.status = isArchived ? "archived" : "active";
    statusPill.dataset.tone = warrantyTone;

    warrantyPillsRow.append(warrantyTypePill, statusPill);
    actionBar.appendChild(warrantyPillsRow);

    const expiryBlock = createEl("div", "warranty-expiry-block");
    expiryBlock.dataset.role = "warranty-expiry";

    const expiryDateRow = createEl("div", "warranty-expiry-date-row");
    const expiryIconWrap = createEl("span", "warranty-expiry-icon");
    expiryIconWrap.title = "Warranty expiration date";
    expiryIconWrap.appendChild(createMdiIcon("mdi:calendar-end", 17));
    const expiryDateSpan = createEl(
      "span",
      "warranty-expiry-date",
      hasExp ? String(purchase.warranty_expiration_date).trim() : "\u2014"
    );
    if (!hasExp) {
      expiryDateSpan.dataset.empty = "true";
    }
    expiryDateRow.append(expiryIconWrap, expiryDateSpan);
    expiryBlock.appendChild(expiryDateRow);

    if (hasExp && warrantyDays !== null) {
      const progressRow = createEl("div", "warranty-progress-row");
      progressRow.dataset.role = "warranty-progress-row";

      const totalSpanDays = computeDaysBetweenIsoDates(
        purchase.purchase_date,
        purchase.warranty_expiration_date
      );
      let fillPct = 0;
      if (warrantyDays >= 0) {
        const denom =
          totalSpanDays !== null && totalSpanDays > 0
            ? totalSpanDays
            : Math.max(365, warrantyDays || 365);
        const rawPct = (warrantyDays / denom) * 100;
        fillPct =
          warrantyDays === 0
            ? 4
            : Math.max(5, Math.min(100, Math.round(rawPct * 10) / 10));
      }

      const track = createEl("div", "warranty-progress-track");
      track.dataset.tone = warrantyTone;
      track.setAttribute("role", "progressbar");
      track.setAttribute("aria-label", "Warranty remaining");
      track.setAttribute("aria-valuemin", "0");
      track.setAttribute("aria-valuemax", "100");
      track.setAttribute(
        "aria-valuenow",
        String(warrantyDays < 0 ? 0 : Math.round(fillPct))
      );

      const fill = createEl("div", "warranty-progress-fill");
      fill.dataset.role = "warranty-progress-fill";
      fill.dataset.tone = warrantyTone;
      fill.style.width = warrantyDays < 0 ? "6px" : `${fillPct}%`;
      track.appendChild(fill);

      const remainingDays = Math.max(0, warrantyDays);
      const daysSpan = createEl("span", "warranty-days-left", `${remainingDays}d`);
      daysSpan.dataset.role = "warranty-days-left";
      daysSpan.dataset.tone = warrantyTone;

      progressRow.append(track, daysSpan);
      expiryBlock.appendChild(progressRow);
    }
    actionBar.appendChild(expiryBlock);

    if (safeTel || safeUrl) {
      const divider = createEl("div", "warranty-divider");
      divider.dataset.role = "warranty-divider";
      actionBar.appendChild(divider);

      const supportSection = createEl("div", "warranty-support-section");
      supportSection.dataset.role = "warranty-contacts";
      supportSection.appendChild(createEl("div", "meta-label", "SUPPORT"));

      const supportGrid = createEl("div", "warranty-support-grid");
      supportGrid.dataset.role = "warranty-support-grid";
      supportGrid.dataset.count = safeTel && safeUrl ? "2" : "1";

      if (safeTel) {
        const phoneText = String(purchase.support_phone || "").trim();
        const callLabel = `Call ${phoneText}`;
        const callTile = createEl("a", "warranty-support-tile");
        callTile.href = safeTel;
        callTile.dataset.haptic = "light";
        callTile.dataset.role = "warranty-call-link";
        callTile.setAttribute("aria-label", callLabel);
        callTile.title = phoneText;

        const phoneIcon = createEl("span", "warranty-support-icon");
        phoneIcon.appendChild(createMdiIcon("mdi:phone", 17));
        const phoneVal = createEl("span", "warranty-support-text", phoneText);
        callTile.append(phoneIcon, phoneVal);
        supportGrid.appendChild(callTile);
      }

      if (safeUrl) {
        const cleanDomain = extractCleanDomain(safeUrl);
        const webLabel = `Open ${cleanDomain}`;
        const webTile = createEl("a", "warranty-support-tile");
        webTile.href = safeUrl;
        webTile.target = "_blank";
        webTile.rel = "noopener noreferrer";
        webTile.dataset.haptic = "light";
        webTile.dataset.role = "warranty-web-link";
        webTile.setAttribute("aria-label", webLabel);
        webTile.title = safeUrl;

        const webIcon = createEl("span", "warranty-support-icon");
        webIcon.appendChild(createMdiIcon("mdi:web", 17));
        const webDomainSpan = createEl("span", "warranty-support-text", cleanDomain);
        const extIcon = createEl("span", "warranty-support-ext");
        extIcon.appendChild(createMdiIcon("mdi:open-in-new", 14));
        webTile.append(webIcon, webDomainSpan, extIcon);
        supportGrid.appendChild(webTile);
      }

      supportSection.appendChild(supportGrid);
      actionBar.appendChild(supportSection);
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

    // 4. Boxed Collapsible DOCUMENTS Section + Mobile-First Upload (MDI Icons, Collapsed by Default)
    const attachments = Array.isArray(purchase.attachments) ? purchase.attachments : [];
    const docsExpanded = Boolean(this._documentsExpanded);

    const docsSection = createEl("div", "documents-section");
    docsSection.dataset.role = "documents-section";
    docsSection.dataset.collapsed = String(!docsExpanded);

    const attHeader = createEl("div", "documents-header-row");
    const toggleDocsBtn = createEl("button", "documents-toggle-btn");
    toggleDocsBtn.type = "button";
    toggleDocsBtn.dataset.role = "toggle-documents-btn";
    toggleDocsBtn.dataset.haptic = "light";
    const toggleDocsTitle = docsExpanded ? "Collapse documents" : "Expand documents";
    toggleDocsBtn.setAttribute("aria-expanded", String(docsExpanded));
    toggleDocsBtn.setAttribute("aria-label", `${toggleDocsTitle} (${attachments.length})`);
    toggleDocsBtn.title = toggleDocsTitle;

    const chevronWrap = createEl("span", "documents-chevron");
    chevronWrap.appendChild(createMdiIcon("mdi:chevron-down", 17));

    const docIconWrap = createEl("span", "documents-title-icon");
    docIconWrap.appendChild(createMdiIcon("mdi:file-document-multiple-outline", 15));

    const docsLabel = createEl("span", "meta-label", "DOCUMENTS");
    docsLabel.dataset.role = "documents-heading-label";

    const docsCount = createEl("span", "drawer-count-badge", String(attachments.length));
    docsCount.dataset.role = "documents-count-badge";

    toggleDocsBtn.append(chevronWrap, docIconWrap, docsLabel, docsCount);
    toggleDocsBtn.addEventListener("click", () => {
      this._documentsExpanded = !this._documentsExpanded;
      if (!this._documentsExpanded) {
        this._uploadPanelOpen = false;
        this._uploadError = "";
        this._editingAttachmentId = null;
        this._confirmDeleteAttachmentId = null;
      }
      this._renderDetailModal();
    });
    attHeader.appendChild(toggleDocsBtn);

    if (!writeLocked) {
      const toggleUploadBtn = createIconBtn({
        icon: this._uploadPanelOpen ? "mdi:close" : "mdi:file-plus-outline",
        label: this._uploadPanelOpen ? "Close file upload" : "Add file",
        variant: "ghost-outline",
        iconSize: 18,
        haptic: "light",
        role: "toggle-upload-btn",
      });
      toggleUploadBtn.addEventListener("click", () => {
        const opening = !this._uploadPanelOpen;
        if (opening) {
          this._documentsExpanded = true;
        }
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

    const docsBody = createEl("div", "documents-body");
    docsBody.dataset.role = "documents-body";

    if (this._uploadPanelOpen && !writeLocked) {
      docsBody.appendChild(this._buildUploadPanelNode(purchase));
    }

    const attList = createEl("div", "attachments-list");
    if (attachments.length === 0) {
      attList.appendChild(
        createEl(
          "div",
          "documents-empty",
          "No files attached yet. Tap the add-file icon above to capture a receipt photo or upload a PDF manual."
        )
      );
    } else {
      for (const att of attachments) {
        attList.appendChild(this._buildAttachmentRowNode(purchase, att, writeLocked));
      }
    }
    docsBody.appendChild(attList);

    docsSection.append(attHeader, docsBody);
    body.appendChild(docsSection);

    sheet.append(header, body);
    layer.replaceChildren(sheet);
    this._openModalDialog(layer);
    if (prevBodyScroll > 0) {
      body.scrollTop = prevBodyScroll;
    }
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

    // Bottom bar of file edit view: View MDI icon on bottom-left, dirty-aware Return/Save MDI icon on bottom-right
    const footerRow = createEl("div", "attachment-edit-footer");

    const viewBtn = createIconBtn({
      icon: "mdi:eye-outline",
      label: `View ${displayName}`,
      variant: "secondary",
      haptic: "light",
      role: "attachment-edit-view-btn",
    });
    viewBtn.addEventListener("click", () => this._openViewerModal(purchaseId, att));

    const origDocType = String(att.doc_type || "other");
    const origDateType = String(att.date_type || "");
    const origExpDate = String(att.expiration_date || "");
    const isDirty = () =>
      docSelect.value !== origDocType ||
      dtSelect.value !== origDateType ||
      expInput.value !== origExpDate;

    const returnLabel = `Return without changes for ${displayName}`;
    const saveLabel = `Save metadata for ${displayName}`;

    const saveBtn = createIconBtn({
      icon: "mdi:arrow-u-left-top",
      label: returnLabel,
      variant: "secondary",
      haptic: "light",
      role: "attachment-save-btn",
    });
    saveBtn.dataset.dirty = "false";

    const syncActionBtnState = () => {
      const dirty = isDirty();
      if ((saveBtn.dataset.dirty === "true") === dirty) return;
      saveBtn.dataset.dirty = String(dirty);
      saveBtn.className = dirty
        ? "icon-btn icon-btn-primary"
        : "icon-btn icon-btn-secondary";
      const nextLabel = dirty ? saveLabel : returnLabel;
      const nextIcon = dirty ? "mdi:content-save-outline" : "mdi:arrow-u-left-top";
      saveBtn.setAttribute("aria-label", nextLabel);
      saveBtn.title = nextLabel;
      saveBtn.replaceChildren(createMdiIcon(nextIcon, 21));
    };

    for (const ctrl of [docSelect, dtSelect, expInput]) {
      ctrl.addEventListener("input", syncActionBtnState);
      ctrl.addEventListener("change", syncActionBtnState);
    }

    saveBtn.addEventListener("click", async () => {
      if (!isDirty()) {
        this._editingAttachmentId = null;
        this._confirmDeleteAttachmentId = null;
        this._renderDetailModal();
        return;
      }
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
    this._viewerImgLoaded = false;
    this._viewerImgError = false;
    this._viewerSignedUrl = resolveBackendPath(att.signed_url || "", this._hass);
    this._viewerSignedDownloadUrl = resolveBackendPath(
      att.signed_download_url || att.signed_url || "",
      this._hass
    );
    this._renderViewerModal();
    const isPdf = att.mime_type === "application/pdf";
    await this._refreshViewerSignedUrl({
      forceRender: isPdf ? !this._viewerSignedDownloadUrl : !this._viewerSignedUrl,
    });
  }

  async _refreshViewerSignedUrl({ forceRender = true } = {}) {
    if (!this._viewerOpen || !this._viewerPurchaseId || !this._viewerAttachment?.id) {
      return;
    }
    const targetPurchaseId = this._viewerPurchaseId;
    const targetAttachmentId = this._viewerAttachment.id;
    const isPdf = this._viewerAttachment?.mime_type === "application/pdf";
    const hasRequiredUrl = () =>
      isPdf
        ? Boolean(this._viewerSignedDownloadUrl || this._viewerSignedUrl)
        : Boolean(this._viewerSignedUrl);

    if (!this._hass || typeof this._hass.callWS !== "function") {
      if ((this._backendHydrated || this._backendSettled) && !hasRequiredUrl()) {
        this._viewerImgLoaded = false;
        this._viewerImgError = true;
        this._renderViewerModal();
      }
      return;
    }

    try {
      const res = await this._hass.callWS({
        type: "paper_trail/sign_file_url",
        purchase_id: targetPurchaseId,
        attachment_id: targetAttachmentId,
        download: isPdf,
      });
      if (
        !this._viewerOpen ||
        this._viewerPurchaseId !== targetPurchaseId ||
        this._viewerAttachment?.id !== targetAttachmentId
      ) {
        return;
      }
      const rawInlineUrl = res?.signed_url || res?.url || "";
      const rawDownloadUrl = res?.download_url || res?.signed_download_url || res?.url || "";
      if (rawInlineUrl || rawDownloadUrl) {
        const hadUrl = hasRequiredUrl();
        if (rawInlineUrl) {
          this._viewerSignedUrl = resolveBackendPath(rawInlineUrl, this._hass);
        }
        if (rawDownloadUrl) {
          this._viewerSignedDownloadUrl = resolveBackendPath(rawDownloadUrl, this._hass);
        }
        if (hasRequiredUrl()) {
          if (forceRender || !hadUrl) {
            this._viewerImgLoaded = false;
            this._viewerImgError = false;
            this._renderViewerModal();
          } else {
            const dlLink = this.shadowRoot?.querySelector('[data-role="viewer-download-link"]');
            const nextDlHref = this._viewerSignedDownloadUrl || this._viewerSignedUrl;
            if (dlLink && nextDlHref) {
              dlLink.href = nextDlHref;
              dlLink.removeAttribute("aria-disabled");
              dlLink.removeAttribute("tabindex");
            }
          }
          return;
        }
      }
      if (!hasRequiredUrl() || (forceRender && !this._viewerImgLoaded)) {
        this._viewerImgLoaded = false;
        this._viewerImgError = true;
        this._renderViewerModal();
      }
    } catch (_) {
      if (
        this._viewerOpen &&
        this._viewerPurchaseId === targetPurchaseId &&
        this._viewerAttachment?.id === targetAttachmentId &&
        (!hasRequiredUrl() || (forceRender && !this._viewerImgLoaded))
      ) {
        this._viewerImgLoaded = false;
        this._viewerImgError = true;
        this._renderViewerModal();
      }
    }
  }

  _closeViewerModal() {
    this._viewerOpen = false;
    this._viewerAttachment = null;
    this._viewerPurchaseId = null;
    this._viewerSignedUrl = "";
    this._viewerSignedDownloadUrl = "";
    this._viewerScale = 1;
    this._viewerNatW = 0;
    this._viewerNatH = 0;
    this._viewerMode = "fit-all";
    this._viewerImgLoaded = false;
    this._viewerImgError = false;
    const layer = this.shadowRoot?.querySelector('[data-role="viewer-modal"]');
    if (layer) {
      this._closeModalDialog(layer);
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

  _bindViewerGestures(canvas, img, spinner = null, errorIcon = null) {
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

    // Initialize exact natural receipt dimensions and hide spinner as soon as image decodes
    const initFromNaturalSize = () => {
      const natW = img.naturalWidth || 0;
      const natH = img.naturalHeight || 0;
      if (!natW || !natH) return;
      this._viewerNatW = natW;
      this._viewerNatH = natH;
      this._viewerImgLoaded = true;
      this._viewerImgError = false;
      img.dataset.loaded = "true";
      if (spinner) {
        spinner.dataset.visible = "false";
      }
      if (errorIcon) {
        errorIcon.dataset.visible = "false";
      }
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
      this._closeModalDialog(layer);
      layer.replaceChildren();
      return;
    }

    const att = this._viewerAttachment;
    const isPdf = att.mime_type === "application/pdf";
    const displayName = att.original_filename || (isPdf ? "document.pdf" : "Document Preview");
    layer.classList.toggle("viewer-pdf-dialog", isPdf);
    layer.classList.toggle("viewer-dialog", !isPdf);
    layer.setAttribute("aria-label", displayName);

    const sheet = createEl(
      "div",
      isPdf ? "modal-sheet viewer-pdf-sheet" : "modal-sheet viewer-sheet"
    );

    const header = createEl("div", "modal-header");
    const headerStart = createEl("div", "modal-header-start");
    const closeBtn = createIconBtn({
      icon: "mdi:close",
      label: "Close document viewer",
      variant: "ghost",
      haptic: "light",
      role: "viewer-close-btn",
    });
    closeBtn.addEventListener("click", () => this._closeViewerModal());
    headerStart.appendChild(closeBtn);

    const headerMain = createEl("div", "modal-header-main");
    const viewerTitleEl = createEl("div", "modal-title", displayName);
    viewerTitleEl.title = displayName;
    headerMain.appendChild(viewerTitleEl);

    if (isPdf) {
      header.append(headerStart, headerMain);
      const pdfBody = createEl("div", "modal-body viewer-pdf-body");
      const pdfIconTile = createEl("div", "viewer-pdf-icon");
      pdfIconTile.appendChild(createMdiIcon("mdi:file-pdf-box", 34));

      const pdfMeta = createEl("div", "viewer-pdf-meta");
      pdfMeta.append(
        createEl("span", "mini-badge", DOC_TYPE_LABELS[att.doc_type] || "Document"),
        createEl("span", "", formatByteSize(att.size_bytes)),
        createEl("span", "", "PDF")
      );

      const downloadHref = this._viewerSignedDownloadUrl || this._viewerSignedUrl;
      if (downloadHref) {
        const dlLink = createEl("a", "icon-btn icon-btn-primary");
        dlLink.dataset.size = "lg";
        dlLink.dataset.role = "viewer-download-link";
        dlLink.href = downloadHref;
        dlLink.setAttribute("download", displayName);
        dlLink.target = "_blank";
        dlLink.rel = "noopener noreferrer";
        dlLink.dataset.haptic = "light";
        dlLink.setAttribute("aria-label", `Download ${displayName}`);
        dlLink.title = `Download ${displayName}`;
        dlLink.appendChild(createMdiIcon("mdi:download", 24));
        pdfBody.append(pdfIconTile, pdfMeta, dlLink);
      } else if (this._viewerImgError) {
        const pdfError = createEl("div", "viewer-error-icon");
        pdfError.dataset.role = "viewer-error-icon";
        pdfError.dataset.visible = "true";
        pdfError.setAttribute("role", "alert");
        pdfError.setAttribute("aria-label", "Document unavailable");
        pdfError.title = "Document unavailable";
        pdfError.append(
          createMdiIcon("mdi:image-off-outline", 28),
          createEl("span", "", "Document unavailable")
        );
        pdfBody.append(pdfIconTile, pdfMeta, pdfError);
      } else {
        const pdfSpinner = createEl("div", "viewer-spinner-glyph");
        pdfSpinner.dataset.role = "viewer-spinner";
        pdfSpinner.setAttribute("role", "status");
        pdfSpinner.setAttribute("aria-label", "Loading download link");
        pdfSpinner.appendChild(createMdiIcon("mdi:loading", 26));
        pdfBody.append(pdfIconTile, pdfMeta, pdfSpinner);
      }

      sheet.append(header, pdfBody);
      layer.replaceChildren(sheet);
      this._openModalDialog(layer);
      return;
    }

    const headerPills = createEl("div", "detail-header-pills");
    const docTypePill = createEl(
      "span",
      "area-sub-pill",
      DOC_TYPE_LABELS[att.doc_type] || "Document"
    );
    const zoomReadout = createEl("span", "area-sub-pill", "100%");
    zoomReadout.dataset.role = "viewer-zoom-readout";
    zoomReadout.title = "Current zoom level";
    headerPills.append(docTypePill, zoomReadout);
    headerMain.appendChild(headerPills);

    const body = createEl("div", "modal-body viewer-body");
    const canvas = createEl("div", "viewer-canvas");
    canvas.dataset.role = "viewer-canvas";

    const headerEnd = createEl("div", "modal-header-end");
    const zoomOutBtn = createIconBtn({
      icon: "mdi:magnify-minus-outline",
      label: "Zoom out",
      variant: "ghost",
      size: "sm",
      iconSize: 19,
      haptic: "light",
      role: "viewer-zoom-out",
    });
    zoomOutBtn.addEventListener("click", () => {
      if (!this._viewerNatW) return;
      this._viewerMode = "custom";
      this._applyViewerScale(this._viewerScale / 1.35);
    });

    const zoomInBtn = createIconBtn({
      icon: "mdi:magnify-plus-outline",
      label: "Zoom in",
      variant: "ghost",
      size: "sm",
      iconSize: 19,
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
      variant: "ghost",
      size: "sm",
      iconSize: 19,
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
      variant: "ghost",
      size: "sm",
      iconSize: 19,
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

    const downloadHref = this._viewerSignedDownloadUrl || this._viewerSignedUrl;
    const dlLink = createEl("a", "icon-btn icon-btn-ghost");
    dlLink.dataset.size = "sm";
    dlLink.dataset.role = "viewer-download-link";
    dlLink.setAttribute("download", displayName);
    dlLink.target = "_blank";
    dlLink.rel = "noopener noreferrer";
    dlLink.dataset.haptic = "light";
    dlLink.setAttribute("aria-label", `Download ${displayName}`);
    dlLink.title = `Download ${displayName}`;
    dlLink.appendChild(createMdiIcon("mdi:download", 19));
    if (downloadHref) {
      dlLink.href = downloadHref;
    } else {
      dlLink.setAttribute("aria-disabled", "true");
      dlLink.tabIndex = -1;
    }

    headerEnd.append(zoomOutBtn, zoomInBtn, fitWidthBtn, fitPageBtn, dlLink);
    header.append(headerStart, headerMain, headerEnd);

    const spinner = createEl("div", "viewer-spinner");
    spinner.dataset.role = "viewer-spinner";
    spinner.dataset.visible =
      !this._viewerImgLoaded && !this._viewerImgError ? "true" : "false";
    spinner.setAttribute("role", "status");
    spinner.setAttribute("aria-label", "Loading image");
    const spinnerGlyph = createEl("div", "viewer-spinner-glyph");
    spinnerGlyph.appendChild(createMdiIcon("mdi:loading", 28));
    spinner.appendChild(spinnerGlyph);

    const errorIcon = createEl("div", "viewer-error-icon");
    errorIcon.dataset.role = "viewer-error-icon";
    errorIcon.dataset.visible = this._viewerImgError ? "true" : "false";
    errorIcon.setAttribute("role", "img");
    errorIcon.setAttribute("aria-label", "Image unavailable");
    errorIcon.title = "Image unavailable";
    errorIcon.appendChild(createMdiIcon("mdi:image-off-outline", 28));

    if (this._viewerSignedUrl) {
      const stage = createEl("div", "viewer-stage");
      const img = createEl("img", "viewer-img");
      img.dataset.role = "viewer-img";
      img.dataset.loaded = this._viewerImgLoaded ? "true" : "false";
      img.draggable = false;
      img.src = this._viewerSignedUrl;
      img.alt = displayName;
      img.addEventListener("error", () => {
        if (!this._viewerRetriedSign) {
          this._viewerRetriedSign = true;
          this._viewerImgLoaded = false;
          this._viewerImgError = false;
          spinner.dataset.visible = "true";
          errorIcon.dataset.visible = "false";
          this._refreshViewerSignedUrl({ forceRender: true });
        } else {
          this._viewerImgLoaded = false;
          this._viewerImgError = true;
          img.dataset.loaded = "false";
          spinner.dataset.visible = "false";
          errorIcon.dataset.visible = "true";
        }
      });
      stage.appendChild(img);
      canvas.appendChild(stage);
      this._bindViewerGestures(canvas, img, spinner, errorIcon);
    }
    body.append(canvas, spinner, errorIcon);

    sheet.append(header, body);
    layer.replaceChildren(sheet);
    this._openModalDialog(layer);
  }

  /* ----------------------- Add / Edit Purchase Modal ----------------------- */

  _isPurchaseDraftValid(draft = this._purchaseFormDraft) {
    if (!draft || typeof draft !== "object") return false;
    if (!String(draft.name || "").trim()) return false;
    if (!CATEGORY_LABELS[draft.category]) return false;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(draft.purchase_date || "").trim())) {
      return false;
    }
    const rawWarrantyExp = String(draft.warranty_expiration_date || "").trim();
    if (rawWarrantyExp && !/^\d{4}-\d{2}-\d{2}$/.test(rawWarrantyExp)) {
      return false;
    }
    const rawUrl = String(draft.support_url || "").trim();
    if (rawUrl && !sanitizeHttpUrl(rawUrl)) {
      return false;
    }
    const rawPrice = String(draft.price ?? "").trim();
    if (rawPrice !== "") {
      const num = Number(rawPrice);
      if (!Number.isFinite(num) || num < 0) {
        return false;
      }
    }
    return true;
  }

  _syncPurchaseSaveButtonState() {
    const layer = this.shadowRoot?.querySelector('[data-role="purchase-modal"]');
    if (!layer) return;
    const valid = this._isPurchaseDraftValid(this._purchaseFormDraft);
    const saveBtn = layer.querySelector('[data-role="purchase-save-btn"]');
    if (saveBtn) {
      saveBtn.disabled = Boolean(this._purchaseFormSaving || !valid);
    }
    if (valid && this._purchaseFormError) {
      this._purchaseFormError = "";
      const errBox = layer.querySelector('[data-role="purchase-form-error"]');
      if (errBox) {
        errBox.textContent = "";
        errBox.style.display = "none";
      }
    }
  }

  _openPurchaseModal(existingPurchase = null) {
    this._purchaseModalOpen = true;
    this._purchaseModalMode = existingPurchase ? "edit" : "create";
    this._purchaseFormOriginal = existingPurchase ? deepClone(existingPurchase) : null;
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
    this._purchaseModalOpen = false;
    this._purchaseFormOriginal = null;
    this._purchaseFormError = "";
    this._purchaseFormSaving = false;
    this._purchaseFormDraft = null;
    const layer = this.shadowRoot?.querySelector('[data-role="purchase-modal"]');
    if (layer) {
      this._closeModalDialog(layer);
      layer.replaceChildren();
    }
  }

  _cancelPurchaseModal() {
    if (!this._purchaseModalOpen) return;
    this._resetAndHidePurchaseModal();
  }

  _renderPurchaseModal() {
    const layer = this.shadowRoot?.querySelector('[data-role="purchase-modal"]');
    if (!layer) return;
    if (!this._purchaseModalOpen || !this._purchaseFormDraft) {
      this._closeModalDialog(layer);
      layer.replaceChildren();
      return;
    }

    const draft = this._purchaseFormDraft;
    const isEdit = this._purchaseModalMode === "edit";
    const modalTitleText = isEdit ? "Edit Purchase" : "New Purchase";
    layer.setAttribute("aria-label", modalTitleText);

    const sheet = createEl("form", "modal-sheet");
    sheet.noValidate = true;
    sheet.addEventListener("submit", (ev) => {
      ev.preventDefault();
      this._submitPurchaseForm();
    });

    // MD3 Edit & New Mode Header: [ mdi:close ] | Modal Title | [ mdi:check ]
    const header = createEl("div", "modal-header");
    const headerStart = createEl("div", "modal-header-start");
    const closeBtn = createIconBtn({
      icon: "mdi:close",
      label: "Cancel",
      variant: "ghost",
      haptic: "light",
      role: "purchase-close-btn",
    });
    closeBtn.addEventListener("click", () => this._cancelPurchaseModal());
    headerStart.appendChild(closeBtn);

    const headerMain = createEl("div", "modal-header-main");
    const purchaseTitleEl = createEl("div", "modal-title", modalTitleText);
    purchaseTitleEl.title = modalTitleText;
    headerMain.appendChild(purchaseTitleEl);

    const headerEnd = createEl("div", "modal-header-end");
    const saveLabel = this._purchaseFormSaving
      ? "Saving..."
      : isEdit
      ? "Save changes"
      : "Save purchase";
    const saveBtn = createIconBtn({
      icon: "mdi:check",
      label: saveLabel,
      variant: "header-check",
      haptic: "",
      role: "purchase-save-btn",
    });
    saveBtn.type = "submit";
    saveBtn.disabled = Boolean(this._purchaseFormSaving || !this._isPurchaseDraftValid(draft));
    headerEnd.appendChild(saveBtn);

    header.append(headerStart, headerMain, headerEnd);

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
      suggestions = null,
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
      if (step) inp.step = step;
      if (min !== "") inp.min = min;
      inp.value = String(draft[key] ?? "");

      if (typeof suggestions === "function") {
        inp.setAttribute("autocomplete", "off");
        const comboWrap = createEl("div", "retailer-combo-wrap");
        const menu = createEl("div", "retailer-suggestions");
        menu.dataset.role = `${key}-suggestions`;
        menu.dataset.open = "false";

        const renderSuggestions = () => {
          const pool = Array.isArray(suggestions()) ? suggestions() : [];
          const q = String(inp.value || "").trim().toLowerCase();
          const matches = pool.filter((item) => {
            const s = String(item || "").trim();
            if (!s) return false;
            if (!q) return true;
            const lower = s.toLowerCase();
            return lower.includes(q) && lower !== q;
          });
          if (matches.length === 0) {
            menu.dataset.open = "false";
            menu.replaceChildren();
            return;
          }
          const btns = matches.slice(0, 12).map((val) => {
            const b = createEl("button", "retailer-suggestion-btn", String(val));
            b.type = "button";
            b.dataset.haptic = "light";
            b.setAttribute("aria-label", `Select ${label} ${val}`);
            b.addEventListener("pointerdown", (ev) => {
              ev.preventDefault();
            });
            b.addEventListener("click", () => {
              inp.value = String(val);
              draft[key] = inp.value;
              menu.dataset.open = "false";
              menu.replaceChildren();
              this._syncPurchaseSaveButtonState();
            });
            return b;
          });
          menu.replaceChildren(...btns);
          menu.dataset.open = "true";
        };

        inp.addEventListener("focus", renderSuggestions);
        inp.addEventListener("input", () => {
          draft[key] = inp.value;
          renderSuggestions();
          this._syncPurchaseSaveButtonState();
        });
        inp.addEventListener("keydown", (ev) => {
          if (ev.key === "Escape" && menu.dataset.open === "true") {
            ev.preventDefault();
            ev.stopPropagation();
            menu.dataset.open = "false";
          }
        });
        comboWrap.addEventListener("focusout", (ev) => {
          const nextTarget = ev.relatedTarget;
          if (!nextTarget || !comboWrap.contains(nextTarget)) {
            menu.dataset.open = "false";
          }
        });

        comboWrap.append(inp, menu);
        wrap.append(lbl, comboWrap);
        return wrap;
      }

      inp.addEventListener("input", () => {
        draft[key] = inp.value;
        this._syncPurchaseSaveButtonState();
      });
      inp.addEventListener("change", () => {
        draft[key] = inp.value;
        this._syncPurchaseSaveButtonState();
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
        this._syncPurchaseSaveButtonState();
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
        suggestions: () => this._retailers,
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
      this._syncPurchaseSaveButtonState();
    });
    notesWrap.append(notesLbl, notesArea);
    grid.appendChild(notesWrap);

    body.appendChild(grid);
    sheet.append(header, body);
    layer.replaceChildren(sheet);
    this._openModalDialog(layer);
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
      const idleLabel =
        this._purchaseModalMode === "edit" ? "Save changes" : "Save purchase";
      saveBtn.disabled = !this._isPurchaseDraftValid(this._purchaseFormDraft);
      saveBtn.setAttribute("aria-label", idleLabel);
      saveBtn.title = idleLabel;
    }
  }

  async _submitPurchaseForm() {
    if (!this._purchaseFormDraft || this._purchaseFormSaving) return;

    const d = this._purchaseFormDraft;
    if (!String(d.name || "").trim()) {
      this._haptic("failure");
      this._setPurchaseFormErrorInline("Item is required.");
      return;
    }
    if (!CATEGORY_LABELS[d.category]) {
      this._haptic("failure");
      this._setPurchaseFormErrorInline("Select a valid Category.");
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
    const rawPrice = String(d.price ?? "").trim();
    if (rawPrice !== "") {
      const numPrice = Number(rawPrice);
      if (!Number.isFinite(numPrice) || numPrice < 0) {
        this._haptic("failure");
        this._setPurchaseFormErrorInline("Price must be a valid non-negative amount.");
        return;
      }
    }

    this._purchaseFormSaving = true;
    const saveBtn = this.shadowRoot?.querySelector('[data-role="purchase-save-btn"]');
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.setAttribute("aria-label", "Saving...");
      saveBtn.title = "Saving...";
    }

    const payload = {
      id: d.id || null,
      name: d.name.trim(),
      category: d.category,
      area_id: d.area_id || null,
      purchase_date: d.purchase_date.trim(),
      warranty_expiration_date: rawWarrantyExp || null,
      price: rawPrice === "" ? null : Number(rawPrice),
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
      if (saved?.id && this._activePurchaseId !== saved.id) {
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
