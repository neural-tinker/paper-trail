"""Authenticated HTTP views for Paper Trail attachments and Forge HA media verification."""

from __future__ import annotations

from datetime import timedelta

from aiohttp import hdrs, web

from homeassistant.components.http import KEY_HASS, HomeAssistantView
from homeassistant.components.http.auth import async_sign_path
from homeassistant.core import HomeAssistant

from .const import (
    CONF_SIGNED_URL_TTL_SECONDS,
    DEFAULT_SIGNED_URL_TTL_SECONDS,
    IMAGE_API_SERVE_URL,
    IMAGE_API_UPLOAD_URL,
    PROBE_MAX_IMAGE_UPLOAD_BYTES,
    PROBE_MIME_BY_EXT,
)
from .http import (
    PaperTrailFileServeView,
    PaperTrailUploadView,
    async_sign_attachment_url,
    async_sign_purchase_attachments,
    async_sign_snapshot_attachments,
    get_store,
)
from .storage_files import VALID_PROBE_MEDIA_FILENAME_RE


def async_sign_probe_image_url(
    hass: HomeAssistant,
    filename: str,
    *,
    ttl_seconds: int = DEFAULT_SIGNED_URL_TTL_SECONDS,
    refresh_token_id: str | None = None,
) -> str:
    """Sign `/api/paper_trail/image/<filename>` with a short-lived per-caller `authSig`."""
    if not VALID_PROBE_MEDIA_FILENAME_RE.fullmatch(filename):
        return ""
    return async_sign_path(
        hass,
        f"{IMAGE_API_UPLOAD_URL}/{filename}",
        timedelta(seconds=max(60, min(3600, int(ttl_seconds)))),
        refresh_token_id=refresh_token_id,
    )


class PaperTrailImageUploadView(HomeAssistantView):
    """Authenticated media upload endpoint supporting Forge HA security verification."""

    url = IMAGE_API_UPLOAD_URL
    name = "api:paper_trail:image:upload"
    requires_auth = True

    async def post(self, request: web.Request) -> web.Response:
        """Accept multipart `file` upload and persist under `.storage/paper_trail_media/`."""
        hass: HomeAssistant = request.app[KEY_HASS]
        store = get_store(hass)
        if store is None:
            return self.json_message("Paper Trail integration is not loaded", status_code=404)

        request._client_max_size = PROBE_MAX_IMAGE_UPLOAD_BYTES + 65536  # noqa: SLF001
        form = await request.post()
        uploaded = form.get("file")
        file_obj = getattr(uploaded, "file", None)
        if file_obj is None:
            return self.json_message("Missing 'file' field in multipart upload", status_code=400)

        try:
            filename, _ = await store.file_manager.async_save_probe_image(file_obj)
        except ValueError as err:
            return self.json_message(str(err), status_code=400)

        ttl = int(
            store.get_options().get(
                CONF_SIGNED_URL_TTL_SECONDS, DEFAULT_SIGNED_URL_TTL_SECONDS
            )
        )
        refresh_token_id = request.get("hass_refresh_token_id")
        return self.json(
            {
                "image_id": filename,
                "url": async_sign_probe_image_url(
                    hass,
                    filename,
                    ttl_seconds=ttl,
                    refresh_token_id=refresh_token_id,
                ),
            }
        )


class PaperTrailImageServeView(HomeAssistantView):
    """Authenticated media serve endpoint supporting short-lived `async_sign_path` URLs."""

    url = IMAGE_API_SERVE_URL
    name = "api:paper_trail:image:serve"
    requires_auth = True

    async def get(self, request: web.Request, filename: str) -> web.StreamResponse:
        """Serve `.storage/paper_trail_media/<filename>` to authenticated/signed requests."""
        if not VALID_PROBE_MEDIA_FILENAME_RE.fullmatch(filename):
            raise web.HTTPBadRequest

        hass: HomeAssistant = request.app[KEY_HASS]
        store = get_store(hass)
        if store is None:
            raise web.HTTPNotFound

        target_file = store.file_manager.base_dir / filename
        exists = await hass.async_add_executor_job(target_file.is_file)
        if not exists:
            raise web.HTTPNotFound

        ext = filename.rsplit(".", 1)[-1].lower()
        content_type = PROBE_MIME_BY_EXT.get(ext, "application/octet-stream")
        ttl = int(
            store.get_options().get(
                CONF_SIGNED_URL_TTL_SECONDS, DEFAULT_SIGNED_URL_TTL_SECONDS
            )
        )
        return web.FileResponse(
            target_file,
            headers={
                hdrs.CACHE_CONTROL: f"private, max-age={ttl}",
                hdrs.CONTENT_TYPE: content_type,
                "X-Content-Type-Options": "nosniff",
            },
        )


__all__ = [
    "PaperTrailFileServeView",
    "PaperTrailImageServeView",
    "PaperTrailImageUploadView",
    "PaperTrailUploadView",
    "async_sign_attachment_url",
    "async_sign_purchase_attachments",
    "async_sign_snapshot_attachments",
]
