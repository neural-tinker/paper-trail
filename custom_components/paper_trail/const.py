"""Constants, fixed enums, and option bounds for the Paper Trail integration."""

from __future__ import annotations

from typing import Final

DOMAIN: Final = "paper_trail"
VERSION: Final = "1.0.0"
CARD_SLUG: Final = "paper-trail"
CARD_ALIAS_SLUG: Final = "paper-trail-card"
INTEGRATION_TITLE: Final = "Paper Trail"

STORAGE_VERSION: Final = 1
STORAGE_KEY: Final = "paper_trail"
MEDIA_STORAGE_SUBDIR: Final = "paper_trail_media"

STATIC_URL_BASE: Final = "/paper_trail_static"
FRONTEND_SCRIPT_URL: Final = f"{STATIC_URL_BASE}/{CARD_SLUG}.js?v={VERSION}"

EVENT_PAPER_TRAIL_UPDATED: Final = "paper_trail_updated"

UPLOAD_API_URL: Final = "/api/paper_trail/upload"
FILE_SERVE_API_URL: Final = "/api/paper_trail/files/{purchase_id}/{attachment_id}"
IMAGE_API_UPLOAD_URL: Final = "/api/paper_trail/image"
IMAGE_API_SERVE_URL: Final = "/api/paper_trail/image/{filename}"

ORPHAN_SWEEP_GRACE_SECONDS: Final = 3600
MAX_CARD_SETTINGS_ENTRIES: Final = 128
MAX_PROCESSED_OPS: Final = 256
PROBE_MAX_IMAGE_UPLOAD_BYTES: Final = 5 * 1024 * 1024

CATEGORIES: Final[tuple[str, ...]] = (
    "appliances",
    "electronics",
    "furniture",
    "home_hvac",
    "tools",
    "personal",
    "outdoor",
    "other",
)

CATEGORY_LABELS: Final[dict[str, str]] = {
    "appliances": "Appliances",
    "electronics": "Electronics",
    "furniture": "Furniture",
    "home_hvac": "Home & HVAC",
    "tools": "Tools",
    "personal": "Personal",
    "outdoor": "Outdoor",
    "other": "Other",
}

DOC_TYPES: Final[tuple[str, ...]] = (
    "receipt",
    "warranty",
    "manual",
    "serial_plate",
    "other",
)

DOC_TYPE_LABELS: Final[dict[str, str]] = {
    "receipt": "Receipt",
    "warranty": "Warranty",
    "manual": "Manual",
    "serial_plate": "Serial Plate",
    "other": "Other",
}

DATE_TYPES: Final[tuple[str, ...]] = (
    "return_window",
    "manufacturer_warranty",
    "extended_warranty",
    "other",
)

DATE_TYPE_LABELS: Final[dict[str, str]] = {
    "return_window": "Return Window",
    "manufacturer_warranty": "Manufacturer Warranty",
    "extended_warranty": "Extended Warranty",
    "other": "Other",
}

WARRANTY_PROVIDERS: Final[tuple[str, ...]] = (
    "manufacturer",
    "extended_plan",
    "retailer",
    "credit_card",
    "other",
)

WARRANTY_PROVIDER_LABELS: Final[dict[str, str]] = {
    "manufacturer": "Manufacturer",
    "extended_plan": "Extended Plan",
    "retailer": "Retailer",
    "credit_card": "Credit Card",
    "other": "Other",
}

STATUS_ACTIVE: Final = "active"
STATUS_ARCHIVED: Final = "archived"
STATUSES: Final[tuple[str, ...]] = (STATUS_ACTIVE, STATUS_ARCHIVED)

ALLOWED_MIME_TYPES: Final[dict[str, str]] = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "application/pdf": "pdf",
}

EXT_TO_MIME: Final[dict[str, str]] = {
    "jpg": "image/jpeg",
    "png": "image/png",
    "webp": "image/webp",
    "pdf": "application/pdf",
}

PROBE_MIME_BY_EXT: Final[dict[str, str]] = {
    "jpg": "image/jpeg",
    "png": "image/png",
    "gif": "image/gif",
    "webp": "image/webp",
}

CONF_EXPIRING_SOON_DAYS: Final = "expiring_soon_days"
CONF_MAX_UPLOAD_MB: Final = "max_upload_mb"
CONF_RESIZE_IMAGES: Final = "resize_images"
CONF_MAX_IMAGE_DIMENSION: Final = "max_image_dimension"
CONF_SIGNED_URL_TTL_SECONDS: Final = "signed_url_ttl_seconds"

DEFAULT_EXPIRING_SOON_DAYS: Final = 60
MIN_EXPIRING_SOON_DAYS: Final = 7
MAX_EXPIRING_SOON_DAYS: Final = 365

DEFAULT_MAX_UPLOAD_MB: Final = 25
MIN_MAX_UPLOAD_MB: Final = 1
MAX_MAX_UPLOAD_MB: Final = 100

DEFAULT_RESIZE_IMAGES: Final = True

DEFAULT_MAX_IMAGE_DIMENSION: Final = 2000
MIN_MAX_IMAGE_DIMENSION: Final = 800
MAX_MAX_IMAGE_DIMENSION: Final = 4000

DEFAULT_SIGNED_URL_TTL_SECONDS: Final = 300
MIN_SIGNED_URL_TTL_SECONDS: Final = 60
MAX_SIGNED_URL_TTL_SECONDS: Final = 3600

DEFAULT_OPTIONS: Final[dict[str, int | bool]] = {
    CONF_EXPIRING_SOON_DAYS: DEFAULT_EXPIRING_SOON_DAYS,
    CONF_MAX_UPLOAD_MB: DEFAULT_MAX_UPLOAD_MB,
    CONF_RESIZE_IMAGES: DEFAULT_RESIZE_IMAGES,
    CONF_MAX_IMAGE_DIMENSION: DEFAULT_MAX_IMAGE_DIMENSION,
    CONF_SIGNED_URL_TTL_SECONDS: DEFAULT_SIGNED_URL_TTL_SECONDS,
}

DEFAULT_GLOBAL_SETTINGS: Final[dict[str, object]] = {
    "admin_control_only": False,
}
