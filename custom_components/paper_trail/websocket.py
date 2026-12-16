"""WebSocket API commands for Paper Trail supporting real-time sync for household users."""

from __future__ import annotations

import copy
from typing import Any

from homeassistant.components import websocket_api
from homeassistant.components.websocket_api import ActiveConnection
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import Unauthorized
import voluptuous as vol

from .const import CONF_SIGNED_URL_TTL_SECONDS, DEFAULT_SIGNED_URL_TTL_SECONDS
from .http import (
    async_sign_attachment_url,
    async_sign_purchase_attachments,
    async_sign_snapshot_attachments,
    get_store,
)


@callback
def async_register_websocket_commands(hass: HomeAssistant) -> None:
    """Register Paper Trail WebSocket commands (available to all authenticated users)."""
    websocket_api.async_register_command(hass, ws_list)
    websocket_api.async_register_command(hass, ws_upsert)
    websocket_api.async_register_command(hass, ws_set_status)
    websocket_api.async_register_command(hass, ws_delete)
    websocket_api.async_register_command(hass, ws_update_attachment)
    websocket_api.async_register_command(hass, ws_delete_attachment)
    websocket_api.async_register_command(hass, ws_sign_file_url)
    websocket_api.async_register_command(hass, ws_subscribe)
    websocket_api.async_register_command(hass, ws_get_state)
    websocket_api.async_register_command(hass, ws_mutate)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "paper_trail/list",
        vol.Optional("status"): vol.Any(str, None),
    }
)
@websocket_api.async_response
async def ws_list(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Return purchases, options, HA currency, and deduplicated Retailer catalog."""
    store = get_store(hass)
    if store is None:
        connection.send_error(
            msg["id"],
            websocket_api.ERR_UNKNOWN_COMMAND,
            "Paper Trail integration is not loaded.",
        )
        return
    await store.async_load()
    try:
        snapshot = store.get_snapshot(status_filter=msg.get("status"))
    except ValueError as err:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
        return

    signed = async_sign_snapshot_attachments(
        hass,
        snapshot,
        refresh_token_id=connection.refresh_token_id,
    )
    connection.send_result(msg["id"], signed)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "paper_trail/get_state",
    }
)
@websocket_api.async_response
async def ws_get_state(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Return full signed household state for non-admin sync and verification."""
    store = get_store(hass)
    if store is None:
        connection.send_error(
            msg["id"],
            websocket_api.ERR_UNKNOWN_COMMAND,
            "Paper Trail integration is not loaded.",
        )
        return
    await store.async_load()
    signed = async_sign_snapshot_attachments(
        hass,
        store.get_snapshot(),
        refresh_token_id=connection.refresh_token_id,
    )
    connection.send_result(msg["id"], signed)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "paper_trail/upsert",
        vol.Optional("purchase"): dict,
        vol.Optional("purchase_id"): vol.Any(str, None),
        vol.Optional("name"): str,
        vol.Optional("category"): str,
        vol.Optional("area_id"): vol.Any(str, None),
        vol.Optional("retailer"): vol.Any(str, None),
        vol.Optional("model_number"): vol.Any(str, None),
        vol.Optional("serial_number"): vol.Any(str, None),
        vol.Optional("purchase_date"): str,
        vol.Optional("warranty_expiration_date"): vol.Any(str, None),
        vol.Optional("price"): vol.Any(int, float, str, None),
        vol.Optional("warranty_provider"): vol.Any(str, None),
        vol.Optional("support_phone"): vol.Any(str, None),
        vol.Optional("support_url"): vol.Any(str, None),
        vol.Optional("notes"): vol.Any(str, None),
        vol.Optional("status"): str,
        vol.Optional("op_id"): vol.Any(str, None),
    }
)
@websocket_api.async_response
async def ws_upsert(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Create or update a purchase record."""
    store = get_store(hass)
    if store is None:
        connection.send_error(
            msg["id"],
            websocket_api.ERR_UNKNOWN_COMMAND,
            "Paper Trail integration is not loaded.",
        )
        return

    payload = (
        dict(msg["purchase"])
        if isinstance(msg.get("purchase"), dict)
        else {k: v for k, v in msg.items() if k not in {"id", "type", "op_id", "purchase_id"}}
    )
    if "purchase_id" in msg and "id" not in payload:
        payload["id"] = msg["purchase_id"]

    try:
        saved = await store.async_upsert_purchase(
            payload,
            user=connection.user,
            op_id=msg.get("op_id"),
        )
    except Unauthorized:
        connection.send_error(
            msg["id"],
            websocket_api.ERR_UNAUTHORIZED,
            "You do not have permission to modify purchases.",
        )
        return
    except ValueError as err:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
        return

    ttl = int(
        store.get_options().get(
            CONF_SIGNED_URL_TTL_SECONDS, DEFAULT_SIGNED_URL_TTL_SECONDS
        )
    )
    signed_rec = async_sign_purchase_attachments(
        hass,
        saved,
        ttl_seconds=ttl,
        refresh_token_id=connection.refresh_token_id,
    )
    connection.send_result(msg["id"], signed_rec)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "paper_trail/set_status",
        vol.Required("purchase_id"): str,
        vol.Required("status"): str,
        vol.Optional("op_id"): vol.Any(str, None),
    }
)
@websocket_api.async_response
async def ws_set_status(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Toggle a purchase between `active` and `archived`."""
    store = get_store(hass)
    if store is None:
        connection.send_error(
            msg["id"],
            websocket_api.ERR_UNKNOWN_COMMAND,
            "Paper Trail integration is not loaded.",
        )
        return

    try:
        saved = await store.async_set_status(
            msg["purchase_id"],
            msg["status"],
            user=connection.user,
            op_id=msg.get("op_id"),
        )
    except Unauthorized:
        connection.send_error(
            msg["id"],
            websocket_api.ERR_UNAUTHORIZED,
            "You do not have permission to modify purchases.",
        )
        return
    except KeyError as err:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, str(err))
        return
    except ValueError as err:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
        return

    ttl = int(
        store.get_options().get(
            CONF_SIGNED_URL_TTL_SECONDS, DEFAULT_SIGNED_URL_TTL_SECONDS
        )
    )
    signed_rec = async_sign_purchase_attachments(
        hass,
        saved,
        ttl_seconds=ttl,
        refresh_token_id=connection.refresh_token_id,
    )
    connection.send_result(msg["id"], signed_rec)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "paper_trail/delete",
        vol.Required("purchase_id"): str,
        vol.Optional("op_id"): vol.Any(str, None),
    }
)
@websocket_api.async_response
async def ws_delete(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Permanently delete a purchase record and all associated files on disk."""
    store = get_store(hass)
    if store is None:
        connection.send_error(
            msg["id"],
            websocket_api.ERR_UNKNOWN_COMMAND,
            "Paper Trail integration is not loaded.",
        )
        return

    try:
        removed = await store.async_delete_purchase(
            msg["purchase_id"],
            user=connection.user,
            op_id=msg.get("op_id"),
        )
    except Unauthorized:
        connection.send_error(
            msg["id"],
            websocket_api.ERR_UNAUTHORIZED,
            "You do not have permission to delete purchases.",
        )
        return
    except KeyError as err:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, str(err))
        return
    except ValueError as err:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
        return

    connection.send_result(
        msg["id"],
        {"deleted": True, "purchase_id": removed["id"]},
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "paper_trail/update_attachment",
        vol.Required("purchase_id"): str,
        vol.Required("attachment_id"): str,
        vol.Required("doc_type"): str,
        vol.Optional("date_type"): vol.Any(str, None),
        vol.Optional("expiration_date"): vol.Any(str, None),
        vol.Optional("op_id"): vol.Any(str, None),
    }
)
@websocket_api.async_response
async def ws_update_attachment(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Update an attachment's `doc_type`, `date_type`, or `expiration_date`."""
    store = get_store(hass)
    if store is None:
        connection.send_error(
            msg["id"],
            websocket_api.ERR_UNKNOWN_COMMAND,
            "Paper Trail integration is not loaded.",
        )
        return

    try:
        updated = await store.async_update_attachment(
            purchase_id=msg["purchase_id"],
            attachment_id=msg["attachment_id"],
            doc_type=msg["doc_type"],
            date_type=msg.get("date_type"),
            expiration_date=msg.get("expiration_date"),
            user=connection.user,
            op_id=msg.get("op_id"),
        )
    except Unauthorized:
        connection.send_error(
            msg["id"],
            websocket_api.ERR_UNAUTHORIZED,
            "You do not have permission to modify attachments.",
        )
        return
    except KeyError as err:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, str(err))
        return
    except ValueError as err:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
        return

    ttl = int(
        store.get_options().get(
            CONF_SIGNED_URL_TTL_SECONDS, DEFAULT_SIGNED_URL_TTL_SECONDS
        )
    )
    signed_att = copy.deepcopy(updated)
    signed_att["signed_url"] = async_sign_attachment_url(
        hass,
        msg["purchase_id"],
        signed_att["id"],
        ttl_seconds=ttl,
        refresh_token_id=connection.refresh_token_id,
    )
    signed_att["signed_download_url"] = async_sign_attachment_url(
        hass,
        msg["purchase_id"],
        signed_att["id"],
        ttl_seconds=ttl,
        refresh_token_id=connection.refresh_token_id,
        download=True,
    )
    connection.send_result(msg["id"], signed_att)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "paper_trail/delete_attachment",
        vol.Required("purchase_id"): str,
        vol.Required("attachment_id"): str,
        vol.Optional("op_id"): vol.Any(str, None),
    }
)
@websocket_api.async_response
async def ws_delete_attachment(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Remove an attachment record and immediately delete its physical file."""
    store = get_store(hass)
    if store is None:
        connection.send_error(
            msg["id"],
            websocket_api.ERR_UNKNOWN_COMMAND,
            "Paper Trail integration is not loaded.",
        )
        return

    try:
        removed = await store.async_delete_attachment(
            purchase_id=msg["purchase_id"],
            attachment_id=msg["attachment_id"],
            user=connection.user,
            op_id=msg.get("op_id"),
        )
    except Unauthorized:
        connection.send_error(
            msg["id"],
            websocket_api.ERR_UNAUTHORIZED,
            "You do not have permission to delete attachments.",
        )
        return
    except KeyError as err:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, str(err))
        return
    except ValueError as err:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
        return

    connection.send_result(
        msg["id"],
        {
            "deleted": True,
            "purchase_id": msg["purchase_id"].strip().lower(),
            "attachment_id": removed["id"],
        },
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "paper_trail/sign_file_url",
        vol.Required("purchase_id"): str,
        vol.Required("attachment_id"): str,
        vol.Optional("download", default=False): bool,
    }
)
@websocket_api.async_response
async def ws_sign_file_url(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Return freshly signed inline and download URLs (`async_sign_path`) for an attachment."""
    store = get_store(hass)
    if store is None:
        connection.send_error(
            msg["id"],
            websocket_api.ERR_UNKNOWN_COMMAND,
            "Paper Trail integration is not loaded.",
        )
        return
    await store.async_load()

    try:
        found = store.get_attachment(msg["purchase_id"], msg["attachment_id"])
    except ValueError as err:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
        return

    if found is None:
        connection.send_error(
            msg["id"],
            websocket_api.ERR_NOT_FOUND,
            "Requested purchase or attachment was not found.",
        )
        return

    _, attachment = found
    ttl = int(
        store.get_options().get(
            CONF_SIGNED_URL_TTL_SECONDS, DEFAULT_SIGNED_URL_TTL_SECONDS
        )
    )
    inline_url = async_sign_attachment_url(
        hass,
        msg["purchase_id"],
        attachment["id"],
        ttl_seconds=ttl,
        refresh_token_id=connection.refresh_token_id,
    )
    download_url = async_sign_attachment_url(
        hass,
        msg["purchase_id"],
        attachment["id"],
        ttl_seconds=ttl,
        refresh_token_id=connection.refresh_token_id,
        download=True,
    )
    primary_url = download_url if bool(msg.get("download")) else inline_url
    connection.send_result(
        msg["id"],
        {
            "url": primary_url,
            "signed_url": inline_url,
            "download_url": download_url,
            "signed_download_url": download_url,
            "ttl_seconds": ttl,
            "mime_type": attachment["mime_type"],
            "original_filename": attachment["original_filename"],
        },
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "paper_trail/subscribe",
    }
)
@websocket_api.async_response
async def ws_subscribe(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Subscribe to real-time `paper_trail_updated` pushes with per-subscriber signed URLs."""
    store = get_store(hass)
    if store is None:
        connection.send_error(
            msg["id"],
            websocket_api.ERR_UNKNOWN_COMMAND,
            "Paper Trail integration is not loaded.",
        )
        return
    await store.async_load()
    msg_id = msg["id"]
    caller_refresh_token_id = connection.refresh_token_id

    @callback
    def _push_update() -> None:
        signed_state = async_sign_snapshot_attachments(
            hass,
            store.get_snapshot(),
            refresh_token_id=caller_refresh_token_id,
        )
        connection.send_message(websocket_api.event_message(msg_id, signed_state))

    connection.subscriptions[msg_id] = store.async_subscribe(_push_update)
    connection.send_result(msg_id)
    _push_update()


@websocket_api.websocket_command(
    {
        vol.Required("type"): "paper_trail/mutate",
        vol.Required("action"): str,
        vol.Optional("payload", default={}): dict,
        vol.Optional("op_id"): vol.Any(str, None),
    }
)
@websocket_api.async_response
async def ws_mutate(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Execute shared `global_settings` / `card_settings` or CRUD mutations."""
    store = get_store(hass)
    if store is None:
        connection.send_error(
            msg["id"],
            websocket_api.ERR_UNKNOWN_COMMAND,
            "Paper Trail integration is not loaded.",
        )
        return
    try:
        state, meta = await store.async_mutate(
            user=connection.user,
            action=msg["action"],
            payload=msg.get("payload") or {},
            op_id=msg.get("op_id"),
        )
    except Unauthorized:
        connection.send_error(
            msg["id"],
            websocket_api.ERR_UNAUTHORIZED,
            "You do not have permission for this action.",
        )
        return
    except KeyError as err:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, str(err))
        return
    except ValueError as err:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
        return

    signed_state = async_sign_snapshot_attachments(
        hass,
        state,
        refresh_token_id=connection.refresh_token_id,
    )
    connection.send_result(msg["id"], {"state": signed_state, "meta": meta})
