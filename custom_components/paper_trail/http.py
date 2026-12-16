"""Authenticated HTTP multipart upload and signed-URL inline download views for Paper Trail."""

from __future__ import annotations

import copy
from datetime import timedelta
from typing import Any

from aiohttp import hdrs, web

from homeassistant.components.http import KEY_HASS, HomeAssistantView
from homeassistant.components.http.auth import async_sign_path
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import Unauthorized

from .const import (
    ALLOWED_MIME_TYPES,
    CONF_MAX_UPLOAD_MB,
    CONF_SIGNED_URL_TTL_SECONDS,
    DEFAULT_MAX_UPLOAD_MB,
    DEFAULT_SIGNED_URL_TTL_SECONDS,
    DOMAIN,
    FILE_SERVE_API_URL,
    UPLOAD_API_URL,
)
from .storage_files import ascii_content_disposition_filename, validate_uuid
from .store import PaperTrailStore


def get_store(hass: HomeAssistant) -> PaperTrailStore | None:
    """Return the active `PaperTrailStore` instance if loaded."""
    domain_data = hass.data.get(DOMAIN)
    if not isinstance(domain_data, dict) or not domain_data.get("initialized"):
        return None
    store = domain_data.get("store")
    return store if isinstance(store, PaperTrailStore) else None


def canonical_file_path(purchase_id: str, attachment_id: str) -> str:
    """Return canonical unsigned `/api/paper_trail/files/<purchase_id>/<attachment_id>` path."""
    clean_pid = validate_uuid(purchase_id, "purchase_id")
    clean_aid = validate_uuid(attachment_id, "attachment_id")
    return f"/api/{DOMAIN}/files/{clean_pid}/{clean_aid}"


def async_sign_attachment_url(
    hass: HomeAssistant,
    purchase_id: str,
    attachment_id: str,
    *,
    ttl_seconds: int = DEFAULT_SIGNED_URL_TTL_SECONDS,
    refresh_token_id: str | None = None,
    download: bool = False,
) -> str:
    """Issue a short-lived per-caller `async_sign_path` URL for an attachment."""
    path = canonical_file_path(purchase_id, attachment_id)
    if download:
        path = f"{path}?download=1"
    safe_ttl = max(60, min(3600, int(ttl_seconds or DEFAULT_SIGNED_URL_TTL_SECONDS)))
    return async_sign_path(
        hass,
        path,
        timedelta(seconds=safe_ttl),
        refresh_token_id=refresh_token_id,
    )


def async_sign_purchase_attachments(
    hass: HomeAssistant,
    purchase: dict[str, Any],
    *,
    ttl_seconds: int = DEFAULT_SIGNED_URL_TTL_SECONDS,
    refresh_token_id: str | None = None,
) -> dict[str, Any]:
    """Return a copy of `purchase` with `signed_url` and `signed_download_url` populated on every attachment."""
    signed_rec = copy.deepcopy(purchase)
    pid = str(signed_rec.get("id") or "")
    for att in signed_rec.get("attachments") or []:
        if not isinstance(att, dict) or not att.get("id"):
            continue
        aid = str(att["id"])
        att["signed_url"] = async_sign_attachment_url(
            hass,
            pid,
            aid,
            ttl_seconds=ttl_seconds,
            refresh_token_id=refresh_token_id,
        )
        att["signed_download_url"] = async_sign_attachment_url(
            hass,
            pid,
            aid,
            ttl_seconds=ttl_seconds,
            refresh_token_id=refresh_token_id,
            download=True,
        )
    return signed_rec


def async_sign_snapshot_attachments(
    hass: HomeAssistant,
    snapshot: dict[str, Any],
    *,
    refresh_token_id: str | None = None,
) -> dict[str, Any]:
    """Return a copy of `snapshot` with per-caller signed URLs attached in memory."""
    signed = copy.deepcopy(snapshot)
    ttl = int(
        (signed.get("options") or {}).get(
            CONF_SIGNED_URL_TTL_SECONDS, DEFAULT_SIGNED_URL_TTL_SECONDS
        )
    )
    purchases = signed.get("purchases")
    if isinstance(purchases, list):
        signed["purchases"] = [
            async_sign_purchase_attachments(
                hass,
                rec,
                ttl_seconds=ttl,
                refresh_token_id=refresh_token_id,
            )
            for rec in purchases
            if isinstance(rec, dict)
        ]
    return signed


def _read_upload_stream_bounded(file_obj: object, max_bytes: int) -> bytes:
    """Read up to `max_bytes + 1` bytes from a multipart file field."""
    reader = getattr(file_obj, "read", None)
    if not callable(reader):
        raise ValueError("Invalid multipart file stream.")
    data = reader(max_bytes + 1)
    if not isinstance(data, (bytes, bytearray)):
        raise ValueError("Invalid upload byte payload.")
    return bytes(data)


class PaperTrailUploadView(HomeAssistantView):
    """Authenticated multipart upload view for purchase receipts, manuals, and warranties."""

    url = UPLOAD_API_URL
    name = "api:paper_trail:upload"
    requires_auth = True

    async def post(self, request: web.Request) -> web.Response:
        """Accept multipart `purchase_id`, `file`, `doc_type`, `date_type`, `expiration_date`."""
        hass: HomeAssistant = request.app[KEY_HASS]
        store = get_store(hass)
        if store is None:
            return self.json_message("Paper Trail integration is not loaded.", status_code=404)

        options = store.get_options()
        max_mb = int(options.get(CONF_MAX_UPLOAD_MB, DEFAULT_MAX_UPLOAD_MB))
        max_bytes = max(1, max_mb) * 1024 * 1024
        ttl_seconds = int(
            options.get(CONF_SIGNED_URL_TTL_SECONDS, DEFAULT_SIGNED_URL_TTL_SECONDS)
        )

        # Allow multipart headers/form fields overhead on top of max_bytes so we can
        # inspect and reject oversized payloads cleanly with a structured 400 error.
        request._client_max_size = max_bytes + 262144  # noqa: SLF001
        try:
            form = await request.post()
        except web.HTTPRequestEntityTooLarge:
            return self.json_message(
                f"File exceeds maximum allowed size ({max_mb} MB).",
                status_code=413,
            )

        purchase_id = str(form.get("purchase_id") or "").strip()
        if not purchase_id:
            return self.json_message("Missing 'purchase_id' field.", status_code=400)

        uploaded = form.get("file")
        file_obj = getattr(uploaded, "file", None)
        if file_obj is None:
            return self.json_message("Missing 'file' field in multipart upload.", status_code=400)

        original_filename = str(getattr(uploaded, "filename", "") or "document")
        declared_mime = str(getattr(uploaded, "content_type", "") or "").strip() or None
        doc_type = form.get("doc_type")
        date_type = form.get("date_type")
        expiration_date = form.get("expiration_date")

        try:
            raw_bytes = await hass.async_add_executor_job(
                _read_upload_stream_bounded, file_obj, max_bytes
            )
            if len(raw_bytes) > max_bytes:
                return self.json_message(
                    f"File exceeds maximum allowed size ({max_mb} MB).",
                    status_code=413,
                )
            attachment = await store.async_add_uploaded_attachment(
                purchase_id=purchase_id,
                original_filename=original_filename,
                raw_bytes=raw_bytes,
                declared_mime=declared_mime,
                doc_type=doc_type,
                date_type=date_type,
                expiration_date=expiration_date,
                user=request.get("hass_user"),
            )
        except Unauthorized:
            return self.json_message(
                "You do not have permission to upload attachments.",
                status_code=403,
            )
        except KeyError as err:
            return self.json_message(str(err), status_code=404)
        except ValueError as err:
            return self.json_message(str(err), status_code=400)

        refresh_token_id = request.get("hass_refresh_token_id")
        signed_url = async_sign_attachment_url(
            hass,
            purchase_id,
            attachment["id"],
            ttl_seconds=ttl_seconds,
            refresh_token_id=refresh_token_id,
        )
        signed_download_url = async_sign_attachment_url(
            hass,
            purchase_id,
            attachment["id"],
            ttl_seconds=ttl_seconds,
            refresh_token_id=refresh_token_id,
            download=True,
        )
        return self.json(
            {
                **attachment,
                "signed_url": signed_url,
                "signed_download_url": signed_download_url,
            }
        )


class PaperTrailFileServeView(HomeAssistantView):
    """Authenticated view serving purchase attachments inline or as download via `async_sign_path`."""

    url = FILE_SERVE_API_URL
    name = "api:paper_trail:files:serve"
    requires_auth = True

    async def get(
        self,
        request: web.Request,
        purchase_id: str,
        attachment_id: str,
    ) -> web.StreamResponse:
        """Serve `/api/paper_trail/files/{purchase_id}/{attachment_id}` with inline or attachment disposition."""
        try:
            clean_pid = validate_uuid(purchase_id, "purchase_id")
            clean_aid = validate_uuid(attachment_id, "attachment_id")
        except ValueError as err:
            raise web.HTTPBadRequest(reason="Invalid purchase or attachment identifier") from err

        hass: HomeAssistant = request.app[KEY_HASS]
        store = get_store(hass)
        if store is None:
            raise web.HTTPNotFound

        found = store.get_attachment(clean_pid, clean_aid)
        if found is None:
            raise web.HTTPNotFound

        _, attachment = found
        stored_filename = str(attachment.get("stored_filename") or "")
        try:
            target_file = await store.file_manager.async_get_existing_file(
                clean_pid, stored_filename
            )
        except ValueError as err:
            raise web.HTTPBadRequest from err

        if target_file is None:
            raise web.HTTPNotFound

        mime_type = str(attachment.get("mime_type") or "application/octet-stream")
        ext = ALLOWED_MIME_TYPES.get(mime_type, "bin")
        safe_disp_name = ascii_content_disposition_filename(
            str(attachment.get("original_filename") or stored_filename),
            ext,
        )
        ttl_seconds = int(
            store.get_options().get(
                CONF_SIGNED_URL_TTL_SECONDS, DEFAULT_SIGNED_URL_TTL_SECONDS
            )
        )
        force_download = str(request.query.get("download") or "").strip().lower() in {
            "1",
            "true",
            "yes",
        }
        disp_type = "attachment" if force_download else "inline"

        return web.FileResponse(
            target_file,
            headers={
                hdrs.CACHE_CONTROL: f"private, max-age={ttl_seconds}",
                hdrs.CONTENT_TYPE: mime_type,
                hdrs.CONTENT_DISPOSITION: f'{disp_type}; filename="{safe_disp_name}"',
                "X-Content-Type-Options": "nosniff",
            },
        )
