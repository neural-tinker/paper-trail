"""The Paper Trail Purchase File Cabinet Home Assistant Custom Integration."""

from __future__ import annotations

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType

from .const import DOMAIN
from .frontend import (
    async_register_lovelace_resource,
    async_register_static_path,
    async_unregister_lovelace_resource,
)
from .http_views import (
    PaperTrailFileServeView,
    PaperTrailImageServeView,
    PaperTrailImageUploadView,
    PaperTrailUploadView,
)
from .storage_files import PaperTrailFileManager
from .store import PaperTrailStore, async_remove_all_storage
from .websocket import async_register_websocket_commands

PLATFORMS: list[Platform] = [Platform.CALENDAR]
_ROUTES_REGISTERED_KEY = f"{DOMAIN}_routes_registered"

CONFIG_SCHEMA = cv.empty_config_schema(DOMAIN)


async def _async_ensure_runtime(
    hass: HomeAssistant, *, from_yaml: bool = False
) -> PaperTrailStore:
    """Initialize `.storage/paper_trail`, file manager, HTTP views, WS commands, and card JS."""
    domain_data = hass.data.setdefault(DOMAIN, {})
    if from_yaml:
        domain_data["yaml_configured"] = True
    if domain_data.get("initialized") and isinstance(
        domain_data.get("store"), PaperTrailStore
    ):
        return domain_data["store"]

    file_manager = PaperTrailFileManager(hass)
    store = PaperTrailStore(hass, file_manager)
    await store.async_load()
    domain_data["file_manager"] = file_manager
    domain_data["store"] = store
    domain_data["manager"] = store

    if not hass.data.get(_ROUTES_REGISTERED_KEY):
        await async_register_static_path(hass)
        hass.http.register_view(PaperTrailUploadView)
        hass.http.register_view(PaperTrailFileServeView)
        hass.http.register_view(PaperTrailImageUploadView)
        hass.http.register_view(PaperTrailImageServeView)
        async_register_websocket_commands(hass)
        hass.data[_ROUTES_REGISTERED_KEY] = True

    await async_register_lovelace_resource(hass)
    domain_data["initialized"] = True
    return store


async def _async_options_updated(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Broadcast updated Options Flow settings to open cards immediately."""
    domain_data = hass.data.get(DOMAIN)
    if isinstance(domain_data, dict):
        store = domain_data.get("store")
        if isinstance(store, PaperTrailStore):
            store.notify_options_updated()


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Set up Paper Trail if referenced in configuration.yaml."""
    if DOMAIN in config:
        await _async_ensure_runtime(hass, from_yaml=True)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up Paper Trail from a UI config entry."""
    await _async_ensure_runtime(hass)
    entry.async_on_unload(entry.add_update_listener(_async_options_updated))
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Unload `calendar.paper_trail` and runtime references without deleting user files."""
    unload_ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if not unload_ok:
        return False

    domain_data = hass.data.get(DOMAIN)
    if isinstance(domain_data, dict) and not domain_data.get("yaml_configured"):
        store: PaperTrailStore | None = domain_data.get("store")
        if store is not None:
            await store.async_unload()
        hass.data.pop(DOMAIN, None)
    return True


async def async_remove_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Cleanly remove Lovelace resource, `.storage/paper_trail`, and `.storage/paper_trail_media/`."""
    await async_unregister_lovelace_resource(hass)
    await async_remove_all_storage(hass)
