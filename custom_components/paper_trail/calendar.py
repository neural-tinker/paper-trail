"""Native Home Assistant CalendarEntity surfacing Paper Trail return and warranty deadlines."""

from __future__ import annotations

import datetime as dt
from typing import Any

from homeassistant.components.calendar import CalendarEntity, CalendarEvent
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.util import dt as dt_util

from .const import (
    DATE_TYPE_LABELS,
    DOC_TYPE_LABELS,
    DOMAIN,
    EVENT_PAPER_TRAIL_UPDATED,
    INTEGRATION_TITLE,
    STATUS_ACTIVE,
    WARRANTY_PROVIDER_LABELS,
)
from .store import PaperTrailStore

_WARRANTY_SUMMARY_BY_PROVIDER: dict[str, str] = {
    "manufacturer": "Manufacturer Warranty",
    "extended_plan": "Extended Warranty",
    "retailer": "Retailer Warranty",
    "credit_card": "Credit Card Warranty",
}


def _append_purchase_context_lines(lines: list[str], purchase: dict[str, Any]) -> None:
    """Append shared purchase metadata lines to a calendar event description."""
    if purchase.get("model_number"):
        lines.append(f"Model #: {purchase['model_number']}")
    if purchase.get("serial_number"):
        lines.append(f"Serial #: {purchase['serial_number']}")
    if purchase.get("retailer"):
        lines.append(f"Retailer: {purchase['retailer']}")
    if purchase.get("purchase_date"):
        lines.append(f"Purchase Date: {purchase['purchase_date']}")
    wp = str(purchase.get("warranty_provider") or "").strip()
    if wp and wp in WARRANTY_PROVIDER_LABELS:
        lines.append(f"Warranty Provider: {WARRANTY_PROVIDER_LABELS[wp]}")
    if purchase.get("support_phone"):
        lines.append(f"Support Phone: {purchase['support_phone']}")
    if purchase.get("support_url"):
        lines.append(f"Support URL: {purchase['support_url']}")


def _build_purchase_warranty_description(purchase: dict[str, Any]) -> str:
    """Build structured multi-line description for a purchase warranty expiration event."""
    lines: list[str] = []
    _append_purchase_context_lines(lines, purchase)
    if purchase.get("notes"):
        lines.append(f"Notes: {purchase['notes']}")
    return "\n".join(lines)


def _build_event_description(
    purchase: dict[str, Any], attachment: dict[str, Any]
) -> str:
    """Build structured multi-line description for an attachment deadline calendar event."""
    lines: list[str] = []
    doc_type_key = str(attachment.get("doc_type") or "other")
    doc_label = DOC_TYPE_LABELS.get(doc_type_key, "Document")
    orig_name = str(attachment.get("original_filename") or "").strip()
    if orig_name:
        lines.append(f"Attachment: {doc_label} ({orig_name})")
    else:
        lines.append(f"Attachment: {doc_label}")

    _append_purchase_context_lines(lines, purchase)
    return "\n".join(lines)


def build_active_calendar_events(store: PaperTrailStore) -> list[CalendarEvent]:
    """Build sorted all-day `CalendarEvent` objects across active purchases."""
    events: list[CalendarEvent] = []
    for purchase in store.list_purchases(status_filter=STATUS_ACTIVE):
        if purchase.get("status") != STATUS_ACTIVE:
            continue
        purchase_name = str(purchase.get("name") or "Purchase").strip()
        pid = str(purchase.get("id") or "")

        raw_w_exp = purchase.get("warranty_expiration_date")
        if isinstance(raw_w_exp, str) and raw_w_exp.strip():
            try:
                w_exp_date = dt.date.fromisoformat(raw_w_exp.strip())
            except ValueError:
                w_exp_date = None
            if w_exp_date is not None:
                wp_key = str(purchase.get("warranty_provider") or "").strip()
                w_label = _WARRANTY_SUMMARY_BY_PROVIDER.get(
                    wp_key, "Warranty Expiration"
                )
                events.append(
                    CalendarEvent(
                        start=w_exp_date,
                        end=w_exp_date + dt.timedelta(days=1),
                        summary=f"{w_label}: {purchase_name}",
                        description=_build_purchase_warranty_description(purchase),
                        uid=f"{pid}:warranty",
                    )
                )

        for attachment in purchase.get("attachments") or []:
            if not isinstance(attachment, dict):
                continue
            raw_exp = attachment.get("expiration_date")
            if not isinstance(raw_exp, str) or not raw_exp.strip():
                continue
            try:
                exp_date = dt.date.fromisoformat(raw_exp.strip())
            except ValueError:
                continue

            date_type_key = str(attachment.get("date_type") or "other")
            date_label = DATE_TYPE_LABELS.get(date_type_key, "Other")
            aid = str(attachment.get("id") or "")

            events.append(
                CalendarEvent(
                    start=exp_date,
                    end=exp_date + dt.timedelta(days=1),
                    summary=f"{date_label}: {purchase_name}",
                    description=_build_event_description(purchase, attachment),
                    uid=f"{pid}:{aid}",
                )
            )

    events.sort(key=lambda ev: (ev.start, ev.summary.casefold(), ev.uid or ""))
    return events


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up the `calendar.paper_trail` entity from a config entry."""
    store: PaperTrailStore = hass.data[DOMAIN]["store"]
    await store.async_load()
    async_add_entities([PaperTrailCalendarEntity(store)], update_before_add=True)


class PaperTrailCalendarEntity(CalendarEntity):
    """Calendar entity exposing return windows and warranty expirations on active purchases."""

    _attr_has_entity_name = False
    _attr_name = INTEGRATION_TITLE
    _attr_unique_id = DOMAIN
    _attr_icon = "mdi:file-cabinet"

    def __init__(self, store: PaperTrailStore) -> None:
        """Initialize `calendar.paper_trail`."""
        self._store = store
        self.entity_id = f"calendar.{DOMAIN}"

    @property
    def event(self) -> CalendarEvent | None:
        """Return the next active or upcoming deadline event (or None)."""
        today = dt_util.now().date()
        for ev in build_active_calendar_events(self._store):
            if isinstance(ev.end, dt.date) and ev.end > today:
                return ev
        return None

    async def async_get_events(
        self,
        hass: HomeAssistant,
        start_date: dt.datetime,
        end_date: dt.datetime,
    ) -> list[CalendarEvent]:
        """Return all-day deadline events on active purchases overlapping `[start_date, end_date)`."""
        await self._store.async_load()
        local_tz = dt_util.get_default_time_zone()
        start_local = dt_util.as_local(start_date)
        end_local = dt_util.as_local(end_date)

        matched: list[CalendarEvent] = []
        for ev in build_active_calendar_events(self._store):
            assert isinstance(ev.start, dt.date)
            assert isinstance(ev.end, dt.date)
            ev_start_dt = dt.datetime.combine(ev.start, dt.time.min, tzinfo=local_tz)
            ev_end_dt = dt.datetime.combine(ev.end, dt.time.min, tzinfo=local_tz)
            if ev_end_dt > start_local and ev_start_dt < end_local:
                matched.append(ev)
        return matched

    async def async_added_to_hass(self) -> None:
        """Refresh calendar state immediately when `paper_trail_updated` fires."""
        await super().async_added_to_hass()

        @callback
        def _handle_updated(_event: Event) -> None:
            self.async_write_ha_state()

        self.async_on_remove(
            self.hass.bus.async_listen(EVENT_PAPER_TRAIL_UPDATED, _handle_updated)
        )
