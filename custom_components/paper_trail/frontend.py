"""Static path serving and automatic Lovelace resource registration for Paper Trail."""

from __future__ import annotations

from contextlib import suppress
from pathlib import Path

from homeassistant.components import frontend
from homeassistant.components.http import StaticPathConfig
from homeassistant.components.lovelace.const import LOVELACE_DATA
from homeassistant.core import HomeAssistant

from .const import CARD_SLUG, DOMAIN, FRONTEND_SCRIPT_URL, STATIC_URL_BASE

_STATIC_REGISTERED_KEY = f"{DOMAIN}_static_registered"


async def async_register_static_path(hass: HomeAssistant) -> None:
    """Mount `/paper_trail_static` serving `custom_components/paper_trail/frontend/` once."""
    if hass.data.get(_STATIC_REGISTERED_KEY):
        return
    frontend_dir = Path(__file__).parent / "frontend"
    await hass.http.async_register_static_paths(
        [
            StaticPathConfig(
                STATIC_URL_BASE,
                str(frontend_dir),
                cache_headers=False,
            )
        ]
    )
    hass.data[_STATIC_REGISTERED_KEY] = True


async def async_register_lovelace_resource(hass: HomeAssistant) -> bool:
    """Register or update `/paper_trail_static/paper-trail.js?v=...` in Lovelace resources."""
    with suppress(KeyError):
        frontend.add_extra_js_url(hass, FRONTEND_SCRIPT_URL)

    lovelace_data = hass.data.get(LOVELACE_DATA)
    resources = getattr(lovelace_data, "resources", None)
    if resources is None or not hasattr(resources, "async_create_item"):
        return False

    if not getattr(resources, "loaded", False):
        await resources.async_load()
        resources.loaded = True

    canonical_base = f"{STATIC_URL_BASE}/{CARD_SLUG}.js"
    matches = [
        item
        for item in (resources.async_items() or [])
        if str(item.get("url") or "").split("?", 1)[0].rstrip("/") == canonical_base
    ]

    if not matches:
        await resources.async_create_item(
            {"res_type": "module", "url": FRONTEND_SCRIPT_URL}
        )
    else:
        primary = matches[0]
        if (
            primary.get("url") != FRONTEND_SCRIPT_URL
            or primary.get("type") != "module"
        ):
            await resources.async_update_item(
                primary["id"],
                {"res_type": "module", "url": FRONTEND_SCRIPT_URL},
            )
        for duplicate in matches[1:]:
            with suppress(Exception):
                await resources.async_delete_item(duplicate["id"])
    return True


async def async_unregister_lovelace_resource(hass: HomeAssistant) -> None:
    """Remove Paper Trail JS module from extra JS URLs and Lovelace storage resources."""
    extra_urls = hass.data.get(frontend.DATA_EXTRA_MODULE_URL)
    if hasattr(extra_urls, "discard"):
        extra_urls.discard(FRONTEND_SCRIPT_URL)

    lovelace_data = hass.data.get(LOVELACE_DATA)
    resources = getattr(lovelace_data, "resources", None)
    if resources is None or not hasattr(resources, "async_delete_item"):
        return

    if not getattr(resources, "loaded", False):
        await resources.async_load()
        resources.loaded = True

    canonical_base = f"{STATIC_URL_BASE}/{CARD_SLUG}.js"
    for item in list(resources.async_items() or []):
        if str(item.get("url") or "").split("?", 1)[0].rstrip("/") == canonical_base:
            with suppress(Exception):
                await resources.async_delete_item(item["id"])
