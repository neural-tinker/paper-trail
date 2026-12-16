"""Persistent metadata store, validation, catalog extraction, and pub/sub for Paper Trail."""

from __future__ import annotations

import asyncio
from collections import deque
from collections.abc import Callable
from contextlib import suppress
import copy
import datetime as dt
import math
from pathlib import Path
import re
import shutil
import time
from typing import Any
from urllib.parse import urlsplit
import uuid

from homeassistant.auth.models import User
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import Unauthorized
from homeassistant.helpers.storage import STORAGE_DIR, Store

from .config_flow import normalize_options
from .const import (
    ALLOWED_MIME_TYPES,
    CARD_SLUG,
    CATEGORIES,
    DATE_TYPES,
    DEFAULT_GLOBAL_SETTINGS,
    DEFAULT_OPTIONS,
    DOC_TYPES,
    DOMAIN,
    EVENT_PAPER_TRAIL_UPDATED,
    MAX_CARD_SETTINGS_ENTRIES,
    MAX_PROCESSED_OPS,
    ORPHAN_SWEEP_GRACE_SECONDS,
    STATUS_ACTIVE,
    STATUSES,
    STORAGE_KEY,
    STORAGE_VERSION,
    WARRANTY_PROVIDERS,
)
from .storage_files import (
    SAFE_STORED_FILENAME_RE,
    PaperTrailFileManager,
    get_media_storage_dir,
    sanitize_display_filename,
    validate_uuid,
)

SAFE_SLOT_RE = re.compile(r"[^a-zA-Z0-9_:-]+")
ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def _utc_now_iso() -> str:
    """Return current UTC timestamp in ISO 8601 format."""
    return dt.datetime.now(dt.UTC).replace(microsecond=0).isoformat()


def _now_ms() -> int:
    """Return current epoch milliseconds."""
    return int(time.time() * 1000)


def _sanitize_slot_id(raw: Any, fallback: str = "default") -> str:
    cleaned = SAFE_SLOT_RE.sub("_", str(raw or "").strip())[:80]
    return cleaned if cleaned else fallback


def validate_iso_date(raw_val: Any, field_name: str) -> str:
    """Validate strict `YYYY-MM-DD` calendar dates."""
    if not isinstance(raw_val, str):
        raise ValueError(f"Invalid {field_name}: expected ISO YYYY-MM-DD string")
    cleaned = raw_val.strip()
    if not ISO_DATE_RE.fullmatch(cleaned):
        raise ValueError(f"Invalid {field_name}: must match YYYY-MM-DD")
    try:
        dt.date.fromisoformat(cleaned)
    except ValueError as err:
        raise ValueError(f"Invalid {field_name}: {err}") from err
    return cleaned


def _normalize_optional_text(
    raw_val: Any,
    field_name: str,
    *,
    max_len: int = 240,
    allow_newlines: bool = False,
) -> str | None:
    """Normalize an optional text field to trimmed string or None."""
    if raw_val is None:
        return None
    if not isinstance(raw_val, str):
        raise ValueError(f"Invalid {field_name}: expected string or null")
    cleaned = raw_val.strip()
    if not cleaned:
        return None
    if CONTROL_CHARS_RE.search(cleaned):
        raise ValueError(f"Invalid {field_name}: contains disallowed control characters")
    if not allow_newlines and ("\n" in cleaned or "\r" in cleaned):
        cleaned = " ".join(cleaned.splitlines()).strip()
    if len(cleaned) > max_len:
        raise ValueError(f"Invalid {field_name}: exceeds {max_len} characters")
    return cleaned


def _normalize_optional_url(raw_val: Any) -> str | None:
    """Validate optional `http://` or `https://` support URL."""
    text = _normalize_optional_text(raw_val, "support_url", max_len=1024)
    if text is None:
        return None
    parsed = urlsplit(text)
    if parsed.scheme.lower() not in {"http", "https"} or not parsed.netloc:
        raise ValueError("Invalid support_url: must be a valid http:// or https:// URL")
    return text


def _normalize_optional_price(raw_val: Any) -> float | None:
    """Validate optional non-negative finite purchase price."""
    if raw_val is None or raw_val == "":
        return None
    if isinstance(raw_val, bool):
        raise ValueError("Invalid price: boolean is not a valid number")
    try:
        num = float(raw_val)
    except (TypeError, ValueError) as err:
        raise ValueError("Invalid price: must be a valid number") from err
    if not math.isfinite(num) or num < 0:
        raise ValueError("Invalid price: must be a finite non-negative number")
    return round(num, 2)


def validate_attachment_fields(
    *,
    doc_type: Any,
    date_type: Any = None,
    expiration_date: Any = None,
) -> tuple[str, str | None, str | None]:
    """Validate attachment enum and date dependencies."""
    if not isinstance(doc_type, str) or doc_type.strip() not in DOC_TYPES:
        raise ValueError(f"Invalid doc_type: must be one of {', '.join(DOC_TYPES)}")
    clean_doc_type = doc_type.strip()

    clean_date_type: str | None = None
    if date_type is not None and str(date_type).strip() != "":
        if not isinstance(date_type, str) or date_type.strip() not in DATE_TYPES:
            raise ValueError(
                f"Invalid date_type: must be one of {', '.join(DATE_TYPES)}"
            )
        clean_date_type = date_type.strip()

    clean_exp: str | None = None
    if expiration_date is not None and str(expiration_date).strip() != "":
        clean_exp = validate_iso_date(expiration_date, "expiration_date")

    if clean_exp is not None and clean_date_type is None:
        raise ValueError("date_type is required when expiration_date is set")

    return clean_doc_type, clean_date_type, clean_exp


def _sanitize_stored_attachment(raw_att: dict[str, Any]) -> dict[str, Any] | None:
    """Sanitize a stored attachment dict on load, stripping any transient URLs."""
    try:
        att_id = validate_uuid(raw_att.get("id"), "attachment.id")
        stored_filename = str(raw_att.get("stored_filename") or "").strip()
        if not SAFE_STORED_FILENAME_RE.fullmatch(stored_filename):
            return None
        mime_type = str(raw_att.get("mime_type") or "").strip().lower()
        if mime_type not in ALLOWED_MIME_TYPES:
            return None
        ext = ALLOWED_MIME_TYPES[mime_type]
        doc_type, date_type, exp_date = validate_attachment_fields(
            doc_type=raw_att.get("doc_type"),
            date_type=raw_att.get("date_type"),
            expiration_date=raw_att.get("expiration_date"),
        )
        size_bytes = max(0, int(raw_att.get("size_bytes") or 0))
    except (TypeError, ValueError):
        return None

    return {
        "id": att_id,
        "original_filename": sanitize_display_filename(
            raw_att.get("original_filename"), ext
        ),
        "stored_filename": stored_filename,
        "mime_type": mime_type,
        "size_bytes": size_bytes,
        "doc_type": doc_type,
        "date_type": date_type,
        "expiration_date": exp_date,
        "uploaded_at": str(raw_att.get("uploaded_at") or _utc_now_iso()),
    }


def _normalize_optional_iso_date(raw_val: Any, field_name: str) -> str | None:
    """Validate an optional strict `YYYY-MM-DD` date field (or None when empty)."""
    if raw_val is None:
        return None
    if not isinstance(raw_val, str):
        raise ValueError(
            f"Invalid {field_name}: expected ISO YYYY-MM-DD string or null"
        )
    cleaned = raw_val.strip()
    if not cleaned:
        return None
    return validate_iso_date(cleaned, field_name)


def _sanitize_stored_purchase(
    raw_id: str, raw_rec: dict[str, Any]
) -> dict[str, Any] | None:
    """Sanitize a stored purchase record on load and strip any transient fields."""
    try:
        pid = validate_uuid(raw_rec.get("id") or raw_id, "purchase.id")
        name = _normalize_optional_text(raw_rec.get("name"), "name", max_len=200)
        if not name:
            return None
        category = str(raw_rec.get("category") or "").strip()
        if category not in CATEGORIES:
            return None
        purchase_date = validate_iso_date(raw_rec.get("purchase_date"), "purchase_date")
        warranty_expiration_date = _normalize_optional_iso_date(
            raw_rec.get("warranty_expiration_date"), "warranty_expiration_date"
        )
        status = str(raw_rec.get("status") or STATUS_ACTIVE).strip()
        if status not in STATUSES:
            status = STATUS_ACTIVE
        warranty_raw = raw_rec.get("warranty_provider")
        warranty_provider: str | None = None
        if warranty_raw is not None and str(warranty_raw).strip() != "":
            wp_str = str(warranty_raw).strip()
            if wp_str in WARRANTY_PROVIDERS:
                warranty_provider = wp_str
        price = _normalize_optional_price(raw_rec.get("price"))
        support_url = _normalize_optional_url(raw_rec.get("support_url"))
        area_id = _normalize_optional_text(
            raw_rec.get("area_id"), "area_id", max_len=128
        )
        retailer = _normalize_optional_text(
            raw_rec.get("retailer"), "retailer", max_len=120
        )
        model_number = _normalize_optional_text(
            raw_rec.get("model_number"), "model_number", max_len=120
        )
        serial_number = _normalize_optional_text(
            raw_rec.get("serial_number"), "serial_number", max_len=160
        )
        support_phone = _normalize_optional_text(
            raw_rec.get("support_phone"), "support_phone", max_len=64
        )
        notes = _normalize_optional_text(
            raw_rec.get("notes"), "notes", max_len=4000, allow_newlines=True
        )
    except ValueError:
        return None

    attachments: list[dict[str, Any]] = []
    seen_att_ids: set[str] = set()
    for raw_att in raw_rec.get("attachments") or []:
        if not isinstance(raw_att, dict):
            continue
        clean_att = _sanitize_stored_attachment(raw_att)
        if clean_att and clean_att["id"] not in seen_att_ids:
            seen_att_ids.add(clean_att["id"])
            attachments.append(clean_att)

    now_iso = _utc_now_iso()
    return {
        "id": pid,
        "name": name,
        "category": category,
        "area_id": area_id,
        "retailer": retailer,
        "model_number": model_number,
        "serial_number": serial_number,
        "purchase_date": purchase_date,
        "warranty_expiration_date": warranty_expiration_date,
        "price": price,
        "warranty_provider": warranty_provider,
        "support_phone": support_phone,
        "support_url": support_url,
        "notes": notes,
        "status": status,
        "attachments": attachments,
        "created_at": str(raw_rec.get("created_at") or now_iso),
        "updated_at": str(raw_rec.get("updated_at") or now_iso),
    }


def _normalize_card_settings_map(raw_map: Any) -> dict[str, dict[str, Any]]:
    """Normalize bounded `card_settings` entries keyed by `<card_type>:<card_id>`."""
    if not isinstance(raw_map, dict):
        return {}
    normalized: dict[str, dict[str, Any]] = {}
    for raw_key, entry in raw_map.items():
        if not isinstance(entry, dict):
            continue
        card_type = _sanitize_slot_id(entry.get("card_type") or CARD_SLUG, CARD_SLUG)
        card_id = _sanitize_slot_id(
            entry.get("card_id")
            or (str(raw_key).split(":", 1)[1] if ":" in str(raw_key) else raw_key)
        )
        slot_key = f"{card_type}:{card_id}"
        settings = entry.get("settings")
        base_cfg = entry.get("base_config")
        normalized[slot_key] = {
            "card_type": card_type,
            "card_id": card_id,
            "updated_at": int(entry.get("updated_at") or _now_ms()),
            "settings": dict(settings) if isinstance(settings, dict) else {},
            "base_config": dict(base_cfg) if isinstance(base_cfg, dict) else {},
        }
    if len(normalized) > MAX_CARD_SETTINGS_ENTRIES:
        keep = set(
            sorted(
                normalized.keys(),
                key=lambda k: int(normalized[k].get("updated_at") or 0),
                reverse=True,
            )[:MAX_CARD_SETTINGS_ENTRIES]
        )
        normalized = {k: v for k, v in normalized.items() if k in keep}
    return normalized


def _remove_storage_paths_sync(json_store_path: Path, media_dir: Path) -> None:
    """Remove `.storage/paper_trail` and `.storage/paper_trail_media/` synchronously."""
    json_store_path.unlink(missing_ok=True)
    if media_dir.exists():
        shutil.rmtree(media_dir, ignore_errors=True)


async def async_remove_all_storage(hass: HomeAssistant) -> None:
    """Remove `.storage/paper_trail` and `.storage/paper_trail_media/` on entry removal."""
    store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, STORAGE_KEY)
    with suppress(Exception):
        await store.async_remove()
    json_path = Path(hass.config.path(STORAGE_DIR, STORAGE_KEY))
    media_dir = get_media_storage_dir(hass)
    await hass.async_add_executor_job(_remove_storage_paths_sync, json_path, media_dir)


class PaperTrailStore:
    """Manage serialized `.storage/paper_trail` persistence, catalogs, and events."""

    def __init__(
        self,
        hass: HomeAssistant,
        file_manager: PaperTrailFileManager,
    ) -> None:
        """Initialize the store wrapper."""
        self.hass = hass
        self.file_manager = file_manager
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self._lock = asyncio.Lock()
        self._loaded = False
        self._listeners: set[Callable[[], None]] = set()
        self._processed_ops: deque[str] = deque(maxlen=MAX_PROCESSED_OPS)
        self._data: dict[str, Any] = {
            "schema_version": STORAGE_VERSION,
            "revision": 1,
            "global_settings": dict(DEFAULT_GLOBAL_SETTINGS),
            "card_settings": {},
            "purchases": {},
            "processed_ops": [],
        }

    def get_options(self) -> dict[str, Any]:
        """Return active normalized integration options from the loaded ConfigEntry."""
        entries = self.hass.config_entries.async_entries(DOMAIN)
        if entries:
            return normalize_options(dict(entries[0].options))
        return dict(DEFAULT_OPTIONS)

    async def async_load(self) -> None:
        """Load persisted JSON state from `.storage/paper_trail` once."""
        if self._loaded:
            return
        async with self._lock:
            if self._loaded:
                return
            stored = await self._store.async_load()
            if isinstance(stored, dict):
                settings = dict(DEFAULT_GLOBAL_SETTINGS)
                if isinstance(stored.get("global_settings"), dict):
                    settings["admin_lock"] = bool(
                        stored["global_settings"].get("admin_lock", True)
                    )
                    settings["admin_control_only"] = bool(
                        stored["global_settings"].get("admin_control_only", False)
                    )

                purchases: dict[str, dict[str, Any]] = {}
                raw_purchases = stored.get("purchases")
                if isinstance(raw_purchases, dict):
                    for rid, rec in raw_purchases.items():
                        if isinstance(rec, dict):
                            clean = _sanitize_stored_purchase(str(rid), rec)
                            if clean:
                                purchases[clean["id"]] = clean
                elif isinstance(raw_purchases, list):
                    for rec in raw_purchases:
                        if isinstance(rec, dict) and rec.get("id"):
                            clean = _sanitize_stored_purchase(str(rec["id"]), rec)
                            if clean:
                                purchases[clean["id"]] = clean

                card_settings = _normalize_card_settings_map(
                    stored.get("card_settings")
                )
                ops = [
                    str(op)
                    for op in (stored.get("processed_ops") or [])
                    if isinstance(op, str)
                ][-MAX_PROCESSED_OPS:]
                self._processed_ops = deque(ops, maxlen=MAX_PROCESSED_OPS)
                self._data = {
                    "schema_version": STORAGE_VERSION,
                    "revision": int(stored.get("revision") or 1),
                    "global_settings": settings,
                    "card_settings": card_settings,
                    "purchases": purchases,
                    "processed_ops": list(self._processed_ops),
                }

            self._loaded = True
            await self.file_manager.async_sweep_orphans(
                self.collect_referenced_files(),
                ORPHAN_SWEEP_GRACE_SECONDS,
            )

    def collect_referenced_files(self) -> dict[str, set[str]]:
        """Return `{purchase_id: {stored_filename, ...}}` across all stored purchases."""
        refs: dict[str, set[str]] = {}
        for pid, rec in self._data.get("purchases", {}).items():
            files = {
                str(att["stored_filename"])
                for att in (rec.get("attachments") or [])
                if isinstance(att, dict) and att.get("stored_filename")
            }
            if files:
                refs[pid] = files
        return refs

    async def async_unload(self) -> None:
        """Detach active runtime listeners without deleting stored files."""
        self._listeners.clear()

    @callback
    def async_subscribe(self, listener: Callable[[], None]) -> Callable[[], None]:
        """Subscribe a listener and return an unsubscribe callback."""
        self._listeners.add(listener)

        @callback
        def _unsub() -> None:
            self._listeners.discard(listener)

        return _unsub

    @callback
    def notify_options_updated(self) -> None:
        """Broadcast options updates to connected cards and calendar listeners."""
        self._emit_updated()

    @callback
    def _emit_updated(self) -> None:
        """Fire `paper_trail_updated` on the HA event bus and notify WS subscribers."""
        self.hass.bus.async_fire(
            EVENT_PAPER_TRAIL_UPDATED,
            {"revision": self._data["revision"]},
        )
        for listener in list(self._listeners):
            listener()

    def _check_write_access(self, user: User | None) -> None:
        """Enforce optional admin-only write lock when enabled by an HA Admin."""
        if self._data["global_settings"].get("admin_control_only") and not bool(
            user and user.is_admin
        ):
            raise Unauthorized

    def extract_retailers(self) -> list[str]:
        """Extract case-insensitively deduplicated `retailers` list."""
        retailers_map: dict[str, str] = {}
        for rec in self._data.get("purchases", {}).values():
            retailer = rec.get("retailer")
            if isinstance(retailer, str) and retailer.strip():
                key = retailer.strip().casefold()
                if key not in retailers_map:
                    retailers_map[key] = retailer.strip()
        return sorted(retailers_map.values(), key=str.casefold)

    def list_purchases(self, status_filter: str | None = None) -> list[dict[str, Any]]:
        """Return deep-copied purchases sorted newest purchase_date first."""
        items: list[dict[str, Any]] = []
        norm_status = (
            status_filter.strip().lower()
            if isinstance(status_filter, str) and status_filter.strip()
            else None
        )
        if norm_status == "all":
            norm_status = None
        if norm_status is not None and norm_status not in STATUSES:
            raise ValueError(f"Invalid status filter: {status_filter}")

        for rec in self._data.get("purchases", {}).values():
            if norm_status and rec.get("status") != norm_status:
                continue
            items.append(copy.deepcopy(rec))

        items.sort(
            key=lambda r: (
                str(r.get("purchase_date") or ""),
                str(r.get("updated_at") or ""),
                str(r.get("name") or "").casefold(),
            ),
            reverse=True,
        )
        return items

    def get_purchase(self, purchase_id: str) -> dict[str, Any] | None:
        """Return a deep copy of a single purchase record or None."""
        try:
            clean_pid = validate_uuid(purchase_id, "purchase_id")
        except ValueError:
            return None
        rec = self._data.get("purchases", {}).get(clean_pid)
        return copy.deepcopy(rec) if isinstance(rec, dict) else None

    def get_attachment(
        self, purchase_id: str, attachment_id: str
    ) -> tuple[dict[str, Any], dict[str, Any]] | None:
        """Return `(purchase_copy, attachment_copy)` if found, else None."""
        clean_pid = validate_uuid(purchase_id, "purchase_id")
        clean_aid = validate_uuid(attachment_id, "attachment_id")
        rec = self._data.get("purchases", {}).get(clean_pid)
        if not isinstance(rec, dict):
            return None
        for att in rec.get("attachments") or []:
            if att.get("id") == clean_aid:
                return copy.deepcopy(rec), copy.deepcopy(att)
        return None

    def get_snapshot(self, status_filter: str | None = None) -> dict[str, Any]:
        """Return full unsigned state snapshot for WebSocket responses."""
        return {
            "revision": self._data["revision"],
            "currency": self.hass.config.currency or "USD",
            "options": self.get_options(),
            "global_settings": copy.deepcopy(self._data["global_settings"]),
            "card_settings": copy.deepcopy(self._data.get("card_settings", {})),
            "retailers": self.extract_retailers(),
            "purchases": self.list_purchases(status_filter=status_filter),
        }

    async def _async_commit_locked(self, op_id: str | None = None) -> None:
        """Increment revision, record `op_id`, and save `.storage/paper_trail`."""
        self._data["revision"] = int(self._data["revision"]) + 1
        if op_id:
            self._processed_ops.append(op_id)
            self._data["processed_ops"] = list(self._processed_ops)
        await self._store.async_save(self._data)

    async def async_upsert_purchase(
        self,
        payload: dict[str, Any],
        *,
        user: User | None = None,
        op_id: str | None = None,
    ) -> dict[str, Any]:
        """Create or update a purchase record atomically."""
        await self.async_load()
        async with self._lock:
            self._check_write_access(user)
            if op_id and op_id in self._processed_ops:
                existing_id = payload.get("id")
                if isinstance(existing_id, str) and existing_id.strip():
                    existing = self._data["purchases"].get(existing_id.strip().lower())
                    if existing:
                        return copy.deepcopy(existing)

            raw_id = payload.get("id")
            if raw_id is not None and str(raw_id).strip() != "":
                pid = validate_uuid(raw_id, "id")
            else:
                pid = str(uuid.uuid4())

            existing_rec = self._data["purchases"].get(pid)

            name = _normalize_optional_text(payload.get("name"), "name", max_len=200)
            if not name:
                raise ValueError("Purchase 'name' is required")

            raw_category = payload.get("category")
            if not isinstance(raw_category, str) or raw_category.strip() not in CATEGORIES:
                raise ValueError(
                    f"Invalid category: must be one of {', '.join(CATEGORIES)}"
                )
            category = raw_category.strip()

            purchase_date = validate_iso_date(
                payload.get("purchase_date"), "purchase_date"
            )
            warranty_expiration_date = _normalize_optional_iso_date(
                payload.get("warranty_expiration_date"), "warranty_expiration_date"
            )

            raw_status = payload.get(
                "status",
                existing_rec["status"] if existing_rec else STATUS_ACTIVE,
            )
            if not isinstance(raw_status, str) or raw_status.strip() not in STATUSES:
                raise ValueError(f"Invalid status: must be one of {', '.join(STATUSES)}")
            status = raw_status.strip()

            raw_wp = payload.get("warranty_provider")
            warranty_provider: str | None = None
            if raw_wp is not None and str(raw_wp).strip() != "":
                if not isinstance(raw_wp, str) or raw_wp.strip() not in WARRANTY_PROVIDERS:
                    raise ValueError(
                        f"Invalid warranty_provider: must be one of {', '.join(WARRANTY_PROVIDERS)}"
                    )
                warranty_provider = raw_wp.strip()

            area_id = _normalize_optional_text(
                payload.get("area_id"), "area_id", max_len=128
            )
            retailer = _normalize_optional_text(
                payload.get("retailer"), "retailer", max_len=120
            )
            model_number = _normalize_optional_text(
                payload.get("model_number"), "model_number", max_len=120
            )
            serial_number = _normalize_optional_text(
                payload.get("serial_number"), "serial_number", max_len=160
            )
            price = _normalize_optional_price(payload.get("price"))
            support_phone = _normalize_optional_text(
                payload.get("support_phone"), "support_phone", max_len=64
            )
            support_url = _normalize_optional_url(payload.get("support_url"))
            notes = _normalize_optional_text(
                payload.get("notes"), "notes", max_len=4000, allow_newlines=True
            )

            now_iso = _utc_now_iso()
            record: dict[str, Any] = {
                "id": pid,
                "name": name,
                "category": category,
                "area_id": area_id,
                "retailer": retailer,
                "model_number": model_number,
                "serial_number": serial_number,
                "purchase_date": purchase_date,
                "warranty_expiration_date": warranty_expiration_date,
                "price": price,
                "warranty_provider": warranty_provider,
                "support_phone": support_phone,
                "support_url": support_url,
                "notes": notes,
                "status": status,
                "attachments": copy.deepcopy(existing_rec["attachments"])
                if existing_rec
                else [],
                "created_at": existing_rec["created_at"] if existing_rec else now_iso,
                "updated_at": now_iso,
            }

            self._data["purchases"][pid] = record
            await self._async_commit_locked(op_id=op_id)
            saved = copy.deepcopy(record)

        self._emit_updated()
        return saved

    async def async_set_status(
        self,
        purchase_id: str,
        status: str,
        *,
        user: User | None = None,
        op_id: str | None = None,
    ) -> dict[str, Any]:
        """Set a purchase status to `active` or `archived`."""
        await self.async_load()
        clean_pid = validate_uuid(purchase_id, "purchase_id")
        if not isinstance(status, str) or status.strip() not in STATUSES:
            raise ValueError(f"Invalid status: must be one of {', '.join(STATUSES)}")
        clean_status = status.strip()

        async with self._lock:
            self._check_write_access(user)
            rec = self._data["purchases"].get(clean_pid)
            if rec is None:
                raise KeyError(f"Purchase '{clean_pid}' not found")
            rec["status"] = clean_status
            rec["updated_at"] = _utc_now_iso()
            await self._async_commit_locked(op_id=op_id)
            saved = copy.deepcopy(rec)

        self._emit_updated()
        return saved

    async def async_delete_purchase(
        self,
        purchase_id: str,
        *,
        user: User | None = None,
        op_id: str | None = None,
    ) -> dict[str, Any]:
        """Delete a purchase record and immediately delete its attachment directory."""
        await self.async_load()
        clean_pid = validate_uuid(purchase_id, "purchase_id")

        async with self._lock:
            self._check_write_access(user)
            removed = self._data["purchases"].pop(clean_pid, None)
            if removed is None:
                raise KeyError(f"Purchase '{clean_pid}' not found")
            await self._async_commit_locked(op_id=op_id)
            await self.file_manager.async_delete_purchase_files(clean_pid)
            deleted_copy = copy.deepcopy(removed)

        self._emit_updated()
        return deleted_copy

    async def async_add_uploaded_attachment(
        self,
        *,
        purchase_id: str,
        original_filename: str,
        raw_bytes: bytes,
        declared_mime: str | None,
        doc_type: Any,
        date_type: Any = None,
        expiration_date: Any = None,
        user: User | None = None,
    ) -> dict[str, Any]:
        """Validate, write attachment file to disk, and append metadata atomically."""
        await self.async_load()
        clean_pid = validate_uuid(purchase_id, "purchase_id")
        clean_doc_type, clean_date_type, clean_exp = validate_attachment_fields(
            doc_type=doc_type,
            date_type=date_type,
            expiration_date=expiration_date,
        )

        opts = self.get_options()
        att_id = str(uuid.uuid4())

        async with self._lock:
            self._check_write_access(user)
            rec = self._data["purchases"].get(clean_pid)
            if rec is None:
                raise KeyError(f"Purchase '{clean_pid}' not found")

            stored_filename, mime_type, size_bytes = (
                await self.file_manager.async_save_attachment(
                    purchase_id=clean_pid,
                    attachment_id=att_id,
                    raw_bytes=raw_bytes,
                    declared_mime=declared_mime,
                    max_upload_mb=int(opts["max_upload_mb"]),
                    resize_images=bool(opts["resize_images"]),
                    max_image_dimension=int(opts["max_image_dimension"]),
                )
            )

            ext = ALLOWED_MIME_TYPES[mime_type]
            now_iso = _utc_now_iso()
            attachment: dict[str, Any] = {
                "id": att_id,
                "original_filename": sanitize_display_filename(original_filename, ext),
                "stored_filename": stored_filename,
                "mime_type": mime_type,
                "size_bytes": size_bytes,
                "doc_type": clean_doc_type,
                "date_type": clean_date_type,
                "expiration_date": clean_exp,
                "uploaded_at": now_iso,
            }

            try:
                rec["attachments"].append(attachment)
                rec["updated_at"] = now_iso
                await self._async_commit_locked()
            except Exception:
                # Roll back in-memory mutation and remove newly written file if save fails
                rec["attachments"] = [
                    a for a in rec["attachments"] if a.get("id") != att_id
                ]
                await self.file_manager.async_delete_attachment_file(
                    clean_pid, stored_filename
                )
                raise

            saved_att = copy.deepcopy(attachment)

        self._emit_updated()
        return saved_att

    async def async_update_attachment(
        self,
        *,
        purchase_id: str,
        attachment_id: str,
        doc_type: Any,
        date_type: Any = None,
        expiration_date: Any = None,
        user: User | None = None,
        op_id: str | None = None,
    ) -> dict[str, Any]:
        """Update an attachment's `doc_type`, `date_type`, or `expiration_date`."""
        await self.async_load()
        clean_pid = validate_uuid(purchase_id, "purchase_id")
        clean_aid = validate_uuid(attachment_id, "attachment_id")
        clean_doc_type, clean_date_type, clean_exp = validate_attachment_fields(
            doc_type=doc_type,
            date_type=date_type,
            expiration_date=expiration_date,
        )

        async with self._lock:
            self._check_write_access(user)
            rec = self._data["purchases"].get(clean_pid)
            if rec is None:
                raise KeyError(f"Purchase '{clean_pid}' not found")

            target_att: dict[str, Any] | None = None
            for att in rec["attachments"]:
                if att.get("id") == clean_aid:
                    target_att = att
                    break
            if target_att is None:
                raise KeyError(f"Attachment '{clean_aid}' not found")

            target_att["doc_type"] = clean_doc_type
            target_att["date_type"] = clean_date_type
            target_att["expiration_date"] = clean_exp
            rec["updated_at"] = _utc_now_iso()
            await self._async_commit_locked(op_id=op_id)
            updated_copy = copy.deepcopy(target_att)

        self._emit_updated()
        return updated_copy

    async def async_delete_attachment(
        self,
        *,
        purchase_id: str,
        attachment_id: str,
        user: User | None = None,
        op_id: str | None = None,
    ) -> dict[str, Any]:
        """Remove an attachment record and immediately delete its file from disk."""
        await self.async_load()
        clean_pid = validate_uuid(purchase_id, "purchase_id")
        clean_aid = validate_uuid(attachment_id, "attachment_id")

        async with self._lock:
            self._check_write_access(user)
            rec = self._data["purchases"].get(clean_pid)
            if rec is None:
                raise KeyError(f"Purchase '{clean_pid}' not found")

            removed_att: dict[str, Any] | None = None
            remaining: list[dict[str, Any]] = []
            for att in rec["attachments"]:
                if att.get("id") == clean_aid and removed_att is None:
                    removed_att = att
                else:
                    remaining.append(att)

            if removed_att is None:
                raise KeyError(f"Attachment '{clean_aid}' not found")

            rec["attachments"] = remaining
            rec["updated_at"] = _utc_now_iso()
            await self._async_commit_locked(op_id=op_id)
            await self.file_manager.async_delete_attachment_file(
                clean_pid, str(removed_att["stored_filename"])
            )
            deleted_copy = copy.deepcopy(removed_att)

        self._emit_updated()
        return deleted_copy

    async def async_mutate(
        self,
        *,
        user: User | None,
        action: str,
        payload: dict[str, Any],
        op_id: str | None = None,
    ) -> tuple[dict[str, Any], dict[str, Any]]:
        """Execute shared `global_settings` / `card_settings` or CRUD mutations."""
        await self.async_load()
        is_admin = bool(user and user.is_admin)

        if action == "upsert_purchase":
            rec = await self.async_upsert_purchase(payload, user=user, op_id=op_id)
            snap = self.get_snapshot()
            return snap, {"revision": snap["revision"], "purchase": rec}
        if action == "set_status":
            rec = await self.async_set_status(
                str(payload.get("purchase_id") or ""),
                str(payload.get("status") or ""),
                user=user,
                op_id=op_id,
            )
            snap = self.get_snapshot()
            return snap, {"revision": snap["revision"], "purchase": rec}
        if action == "delete_purchase":
            await self.async_delete_purchase(
                str(payload.get("purchase_id") or ""),
                user=user,
                op_id=op_id,
            )
            snap = self.get_snapshot()
            return snap, {"revision": snap["revision"]}

        async with self._lock:
            if op_id and op_id in self._processed_ops:
                return (
                    self.get_snapshot(),
                    {"deduplicated": True, "op_id": op_id},
                )

            if action == "update_global_settings":
                if not is_admin:
                    raise Unauthorized
                if "admin_lock" in payload:
                    self._data["global_settings"]["admin_lock"] = bool(
                        payload["admin_lock"]
                    )
                if "admin_control_only" in payload:
                    self._data["global_settings"]["admin_control_only"] = bool(
                        payload["admin_control_only"]
                    )
            elif action == "update_card_settings":
                if (
                    self._data["global_settings"].get("admin_lock", True)
                    or self._data["global_settings"].get("admin_control_only", False)
                ) and not is_admin:
                    raise Unauthorized
                self._check_write_access(user)
                card_type = _sanitize_slot_id(
                    payload.get("card_type") or CARD_SLUG, CARD_SLUG
                )
                card_id = _sanitize_slot_id(payload.get("card_id") or "default")
                slot_key = f"{card_type}:{card_id}"
                raw_settings = payload.get("settings")
                raw_base = payload.get("base_config")
                card_map = self._data.setdefault("card_settings", {})
                card_map[slot_key] = {
                    "card_type": card_type,
                    "card_id": card_id,
                    "updated_at": _now_ms(),
                    "settings": dict(raw_settings)
                    if isinstance(raw_settings, dict)
                    else {},
                    "base_config": dict(raw_base) if isinstance(raw_base, dict) else {},
                }
                if len(card_map) > MAX_CARD_SETTINGS_ENTRIES:
                    oldest_keys = sorted(
                        card_map.keys(),
                        key=lambda k: int(card_map[k].get("updated_at") or 0),
                    )[: len(card_map) - MAX_CARD_SETTINGS_ENTRIES]
                    for old_key in oldest_keys:
                        card_map.pop(old_key, None)
            else:
                raise ValueError(f"Unsupported mutation action: {action}")

            await self._async_commit_locked(op_id=op_id)
            snapshot = self.get_snapshot()

        self._emit_updated()
        return snapshot, {"revision": snapshot["revision"]}
