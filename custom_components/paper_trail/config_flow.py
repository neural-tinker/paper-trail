"""Config Flow and Options Flow for the Paper Trail integration."""

from __future__ import annotations

from typing import Any

from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlow,
    ConfigFlowResult,
    OptionsFlow,
)
from homeassistant.core import callback
import voluptuous as vol

from .const import (
    CONF_EXPIRING_SOON_DAYS,
    CONF_MAX_IMAGE_DIMENSION,
    CONF_MAX_UPLOAD_MB,
    CONF_RESIZE_IMAGES,
    CONF_SIGNED_URL_TTL_SECONDS,
    DEFAULT_EXPIRING_SOON_DAYS,
    DEFAULT_MAX_IMAGE_DIMENSION,
    DEFAULT_MAX_UPLOAD_MB,
    DEFAULT_OPTIONS,
    DEFAULT_RESIZE_IMAGES,
    DEFAULT_SIGNED_URL_TTL_SECONDS,
    DOMAIN,
    INTEGRATION_TITLE,
    MAX_EXPIRING_SOON_DAYS,
    MAX_MAX_IMAGE_DIMENSION,
    MAX_MAX_UPLOAD_MB,
    MAX_SIGNED_URL_TTL_SECONDS,
    MIN_EXPIRING_SOON_DAYS,
    MIN_MAX_IMAGE_DIMENSION,
    MIN_MAX_UPLOAD_MB,
    MIN_SIGNED_URL_TTL_SECONDS,
)


def normalize_options(raw_options: dict[str, Any] | None) -> dict[str, Any]:
    """Return validated integration options merged with defaults."""
    src = raw_options if isinstance(raw_options, dict) else {}

    def _clamp_int(key: str, default: int, lo: int, hi: int) -> int:
        val = src.get(key, default)
        if isinstance(val, bool):
            return default
        try:
            parsed = int(val)
        except (TypeError, ValueError):
            return default
        return max(lo, min(hi, parsed))

    return {
        CONF_EXPIRING_SOON_DAYS: _clamp_int(
            CONF_EXPIRING_SOON_DAYS,
            DEFAULT_EXPIRING_SOON_DAYS,
            MIN_EXPIRING_SOON_DAYS,
            MAX_EXPIRING_SOON_DAYS,
        ),
        CONF_MAX_UPLOAD_MB: _clamp_int(
            CONF_MAX_UPLOAD_MB,
            DEFAULT_MAX_UPLOAD_MB,
            MIN_MAX_UPLOAD_MB,
            MAX_MAX_UPLOAD_MB,
        ),
        CONF_RESIZE_IMAGES: bool(src.get(CONF_RESIZE_IMAGES, DEFAULT_RESIZE_IMAGES)),
        CONF_MAX_IMAGE_DIMENSION: _clamp_int(
            CONF_MAX_IMAGE_DIMENSION,
            DEFAULT_MAX_IMAGE_DIMENSION,
            MIN_MAX_IMAGE_DIMENSION,
            MAX_MAX_IMAGE_DIMENSION,
        ),
        CONF_SIGNED_URL_TTL_SECONDS: _clamp_int(
            CONF_SIGNED_URL_TTL_SECONDS,
            DEFAULT_SIGNED_URL_TTL_SECONDS,
            MIN_SIGNED_URL_TTL_SECONDS,
            MAX_SIGNED_URL_TTL_SECONDS,
        ),
    }


def _parse_strict_int(value: Any) -> int | None:
    """Parse an integer while rejecting booleans and non-integral floats."""
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        return int(value) if value.is_integer() else None
    if isinstance(value, str) and value.strip():
        try:
            return int(value.strip())
        except ValueError:
            return None
    return None


class PaperTrailConfigFlow(ConfigFlow, domain=DOMAIN):
    """Handle single-instance UI setup for Paper Trail."""

    VERSION = 1

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> PaperTrailOptionsFlow:
        """Return the Options Flow handler for Paper Trail."""
        return PaperTrailOptionsFlow()

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Handle the single confirmation step triggered by the user."""
        await self.async_set_unique_id(DOMAIN)
        self._abort_if_unique_id_configured()

        if user_input is not None:
            return self.async_create_entry(
                title=INTEGRATION_TITLE,
                data={},
                options=dict(DEFAULT_OPTIONS),
            )

        return self.async_show_form(step_id="user", data_schema=vol.Schema({}))


class PaperTrailOptionsFlow(OptionsFlow):
    """Manage Paper Trail integration options with inline validation."""

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Manage Paper Trail options."""
        current = normalize_options(dict(self.config_entry.options))
        errors: dict[str, str] = {}

        if user_input is not None:
            exp_days = _parse_strict_int(user_input.get(CONF_EXPIRING_SOON_DAYS))
            if (
                exp_days is None
                or exp_days < MIN_EXPIRING_SOON_DAYS
                or exp_days > MAX_EXPIRING_SOON_DAYS
            ):
                errors[CONF_EXPIRING_SOON_DAYS] = "invalid_expiring_soon_days"

            max_mb = _parse_strict_int(user_input.get(CONF_MAX_UPLOAD_MB))
            if (
                max_mb is None
                or max_mb < MIN_MAX_UPLOAD_MB
                or max_mb > MAX_MAX_UPLOAD_MB
            ):
                errors[CONF_MAX_UPLOAD_MB] = "invalid_max_upload_mb"

            max_dim = _parse_strict_int(user_input.get(CONF_MAX_IMAGE_DIMENSION))
            if (
                max_dim is None
                or max_dim < MIN_MAX_IMAGE_DIMENSION
                or max_dim > MAX_MAX_IMAGE_DIMENSION
            ):
                errors[CONF_MAX_IMAGE_DIMENSION] = "invalid_max_image_dimension"

            ttl_sec = _parse_strict_int(user_input.get(CONF_SIGNED_URL_TTL_SECONDS))
            if (
                ttl_sec is None
                or ttl_sec < MIN_SIGNED_URL_TTL_SECONDS
                or ttl_sec > MAX_SIGNED_URL_TTL_SECONDS
            ):
                errors[CONF_SIGNED_URL_TTL_SECONDS] = "invalid_signed_url_ttl_seconds"

            resize_flag = bool(
                user_input.get(CONF_RESIZE_IMAGES, current[CONF_RESIZE_IMAGES])
            )

            if not errors:
                return self.async_create_entry(
                    title="",
                    data={
                        CONF_EXPIRING_SOON_DAYS: exp_days,
                        CONF_MAX_UPLOAD_MB: max_mb,
                        CONF_RESIZE_IMAGES: resize_flag,
                        CONF_MAX_IMAGE_DIMENSION: max_dim,
                        CONF_SIGNED_URL_TTL_SECONDS: ttl_sec,
                    },
                )

            current = {
                CONF_EXPIRING_SOON_DAYS: user_input.get(
                    CONF_EXPIRING_SOON_DAYS, current[CONF_EXPIRING_SOON_DAYS]
                ),
                CONF_MAX_UPLOAD_MB: user_input.get(
                    CONF_MAX_UPLOAD_MB, current[CONF_MAX_UPLOAD_MB]
                ),
                CONF_RESIZE_IMAGES: resize_flag,
                CONF_MAX_IMAGE_DIMENSION: user_input.get(
                    CONF_MAX_IMAGE_DIMENSION, current[CONF_MAX_IMAGE_DIMENSION]
                ),
                CONF_SIGNED_URL_TTL_SECONDS: user_input.get(
                    CONF_SIGNED_URL_TTL_SECONDS, current[CONF_SIGNED_URL_TTL_SECONDS]
                ),
            }

        schema = vol.Schema(
            {
                vol.Required(
                    CONF_EXPIRING_SOON_DAYS,
                    default=current[CONF_EXPIRING_SOON_DAYS],
                ): vol.Any(int, float, str),
                vol.Required(
                    CONF_MAX_UPLOAD_MB,
                    default=current[CONF_MAX_UPLOAD_MB],
                ): vol.Any(int, float, str),
                vol.Required(
                    CONF_RESIZE_IMAGES,
                    default=current[CONF_RESIZE_IMAGES],
                ): bool,
                vol.Required(
                    CONF_MAX_IMAGE_DIMENSION,
                    default=current[CONF_MAX_IMAGE_DIMENSION],
                ): vol.Any(int, float, str),
                vol.Required(
                    CONF_SIGNED_URL_TTL_SECONDS,
                    default=current[CONF_SIGNED_URL_TTL_SECONDS],
                ): vol.Any(int, float, str),
            }
        )

        return self.async_show_form(
            step_id="init",
            data_schema=schema,
            errors=errors,
        )
