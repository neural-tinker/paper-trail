"""Protected filesystem manager for Paper Trail purchase attachments."""

from __future__ import annotations

from contextlib import suppress
import io
import os
from pathlib import Path
import re
import secrets
import shutil
import time
from urllib.parse import unquote
import uuid

from PIL import Image, ImageOps, UnidentifiedImageError

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import STORAGE_DIR

from .const import (
    ALLOWED_MIME_TYPES,
    MEDIA_STORAGE_SUBDIR,
    ORPHAN_SWEEP_GRACE_SECONDS,
    PROBE_MAX_IMAGE_UPLOAD_BYTES,
)

VALID_PROBE_MEDIA_FILENAME_RE = re.compile(r"^[0-9a-f]{32}\.(?:jpg|png|gif|webp)$")
SAFE_STORED_FILENAME_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png|webp|pdf)$"
)


def get_media_storage_dir(hass: HomeAssistant) -> Path:
    """Return `<config>/.storage/paper_trail_media`."""
    return Path(hass.config.path(STORAGE_DIR, MEDIA_STORAGE_SUBDIR))


def validate_uuid(raw_id: object, field_name: str = "id") -> str:
    """Validate a strict canonical UUID string and reject traversal attempts."""
    if not isinstance(raw_id, str):
        raise ValueError(f"Invalid {field_name}: expected UUID string")
    cleaned = raw_id.strip().lower()
    if not cleaned:
        raise ValueError(f"Invalid {field_name}: empty UUID")
    try:
        parsed = uuid.UUID(cleaned)
    except ValueError as err:
        raise ValueError(f"Invalid {field_name}: malformed UUID") from err
    if str(parsed) != cleaned:
        raise ValueError(f"Invalid {field_name}: non-canonical UUID")
    return cleaned


def sanitize_display_filename(raw_name: object, fallback_ext: str) -> str:
    """Sanitize an original filename strictly for display and Content-Disposition."""
    raw_str = unquote(str(raw_name or "").strip())
    # Strip any directory components cleanly without trusting client separators
    leaf = raw_str.replace("\\", "/").rsplit("/", 1)[-1]
    cleaned = re.sub(r"[\x00-\x1f\x7f]+", "", leaf).strip()
    if not cleaned or cleaned in {".", ".."}:
        return f"document.{fallback_ext}"
    return cleaned[:180]


def ascii_content_disposition_filename(display_name: str, fallback_ext: str) -> str:
    """Return a safe quoted-string ASCII filename for Content-Disposition headers."""
    safe = re.sub(r'[^A-Za-z0-9._ -]+', "_", display_name).strip(" .")
    if not safe:
        safe = f"document.{fallback_ext}"
    return safe[:140]


def detect_attachment_format(
    data: bytes, declared_mime: str | None = None
) -> tuple[str, str]:
    """Inspect magic bytes + declared MIME and return `(mime_type, ext)`."""
    if not data:
        raise ValueError("Uploaded file is empty.")

    detected_mime: str | None = None
    if data.startswith(b"\xff\xd8\xff"):
        detected_mime = "image/jpeg"
    elif data.startswith(b"\x89PNG\r\n\x1a\n"):
        detected_mime = "image/png"
    elif len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        detected_mime = "image/webp"
    elif data.startswith(b"%PDF-"):
        detected_mime = "application/pdf"

    if detected_mime is None or detected_mime not in ALLOWED_MIME_TYPES:
        raise ValueError(
            "Unsupported file type. Allowed formats are JPEG, PNG, WebP, and PDF."
        )

    norm_declared = (declared_mime or "").split(";", 1)[0].strip().lower()
    if norm_declared == "image/jpg":
        norm_declared = "image/jpeg"

    if norm_declared and norm_declared != "application/octet-stream":
        if norm_declared not in ALLOWED_MIME_TYPES:
            raise ValueError(
                f"Disallowed MIME type '{norm_declared}'. Allowed formats are JPEG, PNG, WebP, and PDF."
            )
        if norm_declared != detected_mime:
            raise ValueError(
                f"File signature ({detected_mime}) does not match declared MIME type ({norm_declared})."
            )

    return detected_mime, ALLOWED_MIME_TYPES[detected_mime]


def detect_probe_image_format(data: bytes) -> tuple[str, str] | None:
    """Inspect magic bytes for standalone `/api/paper_trail/image` security probes."""
    if data.startswith(b"\xff\xd8\xff"):
        return ("jpg", "image/jpeg")
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return ("png", "image/png")
    if data.startswith((b"GIF87a", b"GIF89a")):
        return ("gif", "image/gif")
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ("webp", "image/webp")
    return None


def _process_image_bytes(
    raw_bytes: bytes,
    mime_type: str,
    *,
    resize_images: bool,
    max_dimension: int,
) -> bytes:
    """Verify image integrity and optionally downscale/compress oversized images."""
    try:
        with Image.open(io.BytesIO(raw_bytes)) as probe_img:
            probe_img.verify()
    except (UnidentifiedImageError, OSError, ValueError) as err:
        raise ValueError("Uploaded image data is corrupted or invalid.") from err

    if not resize_images:
        return raw_bytes

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            transposed = ImageOps.exif_transpose(img)
            width, height = transposed.size
            if max(width, height) <= max_dimension:
                return raw_bytes

            working = transposed.copy()
            working.thumbnail((max_dimension, max_dimension), Image.Resampling.LANCZOS)
            out_buf = io.BytesIO()
            if mime_type == "image/jpeg":
                if working.mode not in ("RGB", "L"):
                    working = working.convert("RGB")
                working.save(out_buf, format="JPEG", quality=85, optimize=True)
            elif mime_type == "image/png":
                working.save(out_buf, format="PNG", optimize=True)
            elif mime_type == "image/webp":
                working.save(out_buf, format="WEBP", quality=85)
            else:
                return raw_bytes
            return out_buf.getvalue()
    except (UnidentifiedImageError, OSError, ValueError) as err:
        raise ValueError("Failed processing uploaded image.") from err


class PaperTrailFileManager:
    """Manage protected purchase attachment files under `.storage/paper_trail_media/`."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Initialize the file manager."""
        self.hass = hass

    @property
    def base_dir(self) -> Path:
        """Return `<config>/.storage/paper_trail_media`."""
        return get_media_storage_dir(self.hass)

    def _resolve_purchase_dir_sync(self, purchase_id: str) -> Path:
        """Return validated purchase subdirectory inside `base_dir`."""
        clean_pid = validate_uuid(purchase_id, "purchase_id")
        base_resolved = self.base_dir.resolve()
        candidate = (base_resolved / clean_pid).resolve()
        if candidate == base_resolved or not candidate.is_relative_to(base_resolved):
            raise ValueError("Invalid purchase directory path")
        return candidate

    def _resolve_attachment_path_sync(
        self, purchase_id: str, stored_filename: str
    ) -> Path:
        """Return validated attachment file path inside `<base_dir>/<purchase_id>/`."""
        purchase_dir = self._resolve_purchase_dir_sync(purchase_id)
        if not isinstance(stored_filename, str) or not SAFE_STORED_FILENAME_RE.fullmatch(
            stored_filename
        ):
            raise ValueError("Invalid stored attachment filename")
        candidate = (purchase_dir / stored_filename).resolve()
        if not candidate.is_relative_to(purchase_dir):
            raise ValueError("Attachment path escapes purchase directory")
        return candidate

    def _save_attachment_sync(
        self,
        *,
        purchase_id: str,
        attachment_id: str,
        raw_bytes: bytes,
        declared_mime: str | None,
        max_upload_mb: int,
        resize_images: bool,
        max_image_dimension: int,
    ) -> tuple[str, str, int]:
        """Validate, optionally resize, and atomically write `<attachment_id>.<ext>`."""
        clean_pid = validate_uuid(purchase_id, "purchase_id")
        clean_aid = validate_uuid(attachment_id, "attachment_id")

        max_bytes = max(1, int(max_upload_mb)) * 1024 * 1024
        if not raw_bytes:
            raise ValueError("Uploaded file is empty.")
        if len(raw_bytes) > max_bytes:
            raise ValueError(
                f"File exceeds maximum allowed size ({max_upload_mb} MB)."
            )

        mime_type, ext = detect_attachment_format(raw_bytes, declared_mime)
        final_bytes = (
            _process_image_bytes(
                raw_bytes,
                mime_type,
                resize_images=resize_images,
                max_dimension=max_image_dimension,
            )
            if mime_type.startswith("image/")
            else raw_bytes
        )

        stored_filename = f"{clean_aid}.{ext}"
        purchase_dir = self._resolve_purchase_dir_sync(clean_pid)
        created_dir = not purchase_dir.exists()
        purchase_dir.mkdir(parents=True, exist_ok=True)
        tmp_path = purchase_dir / f".tmp_{stored_filename}"
        final_path = purchase_dir / stored_filename

        try:
            with tmp_path.open("wb") as handle:
                handle.write(final_bytes)
            os.replace(tmp_path, final_path)
        except Exception:
            with suppress(OSError):
                tmp_path.unlink(missing_ok=True)
            if created_dir:
                with suppress(OSError):
                    purchase_dir.rmdir()
            raise

        return stored_filename, mime_type, len(final_bytes)

    async def async_save_attachment(
        self,
        *,
        purchase_id: str,
        attachment_id: str,
        raw_bytes: bytes,
        declared_mime: str | None,
        max_upload_mb: int,
        resize_images: bool,
        max_image_dimension: int,
    ) -> tuple[str, str, int]:
        """Validate, optionally downscale, and persist an uploaded attachment atomically."""
        return await self.hass.async_add_executor_job(
            lambda: self._save_attachment_sync(
                purchase_id=purchase_id,
                attachment_id=attachment_id,
                raw_bytes=raw_bytes,
                declared_mime=declared_mime,
                max_upload_mb=max_upload_mb,
                resize_images=resize_images,
                max_image_dimension=max_image_dimension,
            )
        )

    def _get_existing_file_sync(
        self, purchase_id: str, stored_filename: str
    ) -> Path | None:
        """Return resolved Path if the attachment exists on disk, else None."""
        path = self._resolve_attachment_path_sync(purchase_id, stored_filename)
        return path if path.is_file() else None

    async def async_get_existing_file(
        self, purchase_id: str, stored_filename: str
    ) -> Path | None:
        """Resolve and verify an existing attachment file on disk."""
        return await self.hass.async_add_executor_job(
            self._get_existing_file_sync, purchase_id, stored_filename
        )

    def _delete_attachment_file_sync(
        self, purchase_id: str, stored_filename: str
    ) -> None:
        """Delete a single attachment file and prune its directory if empty."""
        with suppress(ValueError, OSError):
            target = self._resolve_attachment_path_sync(purchase_id, stored_filename)
            target.unlink(missing_ok=True)
            parent = target.parent
            if parent.is_dir() and not any(parent.iterdir()):
                parent.rmdir()

    async def async_delete_attachment_file(
        self, purchase_id: str, stored_filename: str
    ) -> None:
        """Delete a single attachment file from disk."""
        await self.hass.async_add_executor_job(
            self._delete_attachment_file_sync, purchase_id, stored_filename
        )

    def _delete_purchase_dir_sync(self, purchase_id: str) -> None:
        """Delete `<base_dir>/<purchase_id>/` and all contained files."""
        purchase_dir = self._resolve_purchase_dir_sync(purchase_id)
        if purchase_dir.exists():
            shutil.rmtree(purchase_dir, ignore_errors=True)

    async def async_delete_purchase_files(self, purchase_id: str) -> None:
        """Remove all attachment files and the directory for `purchase_id`."""
        await self.hass.async_add_executor_job(
            self._delete_purchase_dir_sync, purchase_id
        )

    def _save_probe_image_sync(self, file_obj: object) -> tuple[str, str]:
        """Validate and persist a standalone `<32-hex>.<ext>` probe image atomically."""
        reader = getattr(file_obj, "read", None)
        if not callable(reader):
            raise ValueError("Invalid upload stream")

        raw_bytes = reader(PROBE_MAX_IMAGE_UPLOAD_BYTES + 1)
        if not isinstance(raw_bytes, (bytes, bytearray)) or len(raw_bytes) == 0:
            raise ValueError("Empty image upload")
        if len(raw_bytes) > PROBE_MAX_IMAGE_UPLOAD_BYTES:
            raise ValueError("Image exceeds maximum allowed size (5 MB)")

        detected = detect_probe_image_format(bytes(raw_bytes))
        if detected is None:
            raise ValueError("Only JPEG, PNG, GIF, and WebP images are supported")

        ext, content_type = detected
        filename = f"{secrets.token_hex(16)}.{ext}"
        media_dir = self.base_dir
        media_dir.mkdir(parents=True, exist_ok=True)
        tmp_path = media_dir / f".tmp_{filename}"
        final_path = media_dir / filename
        try:
            with tmp_path.open("wb") as handle:
                handle.write(raw_bytes)
            os.replace(tmp_path, final_path)
        finally:
            if tmp_path.exists():
                tmp_path.unlink(missing_ok=True)

        return filename, content_type

    async def async_save_probe_image(self, file_obj: object) -> tuple[str, str]:
        """Save a standalone probe image inside `.storage/paper_trail_media/`."""
        return await self.hass.async_add_executor_job(
            self._save_probe_image_sync, file_obj
        )

    def _sweep_orphans_sync(
        self,
        referenced_by_purchase: dict[str, set[str]],
        grace_seconds: int = ORPHAN_SWEEP_GRACE_SECONDS,
    ) -> None:
        """Clean up unreferenced files/directories older than `grace_seconds`."""
        media_dir = self.base_dir
        if not media_dir.is_dir():
            return
        cutoff = time.time() - max(0, grace_seconds)
        for entry in list(media_dir.iterdir()):
            if entry.is_file():
                if entry.name.startswith(".tmp_") or VALID_PROBE_MEDIA_FILENAME_RE.fullmatch(
                    entry.name
                ):
                    with suppress(OSError):
                        if entry.stat().st_mtime <= cutoff:
                            entry.unlink(missing_ok=True)
                continue

            if not entry.is_dir():
                continue

            pid = entry.name.lower()
            if pid not in referenced_by_purchase:
                with suppress(OSError):
                    if entry.stat().st_mtime <= cutoff:
                        shutil.rmtree(entry, ignore_errors=True)
                continue

            valid_files = referenced_by_purchase[pid]
            for sub in list(entry.iterdir()):
                if sub.is_file() and sub.name not in valid_files:
                    with suppress(OSError):
                        if sub.stat().st_mtime <= cutoff:
                            sub.unlink(missing_ok=True)
            with suppress(OSError):
                if not any(entry.iterdir()):
                    entry.rmdir()

    async def async_sweep_orphans(
        self,
        referenced_by_purchase: dict[str, set[str]],
        grace_seconds: int = ORPHAN_SWEEP_GRACE_SECONDS,
    ) -> None:
        """Sweep unreferenced attachment files and directories on startup."""
        await self.hass.async_add_executor_job(
            self._sweep_orphans_sync, referenced_by_purchase, grace_seconds
        )
