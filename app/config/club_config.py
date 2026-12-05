"""Site adapter for Club Box club.yaml (P6)."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from flask import Flask, abort, request

MODULE_KEYS = ("booking_boat", "booking_pool", "shop", "blog", "reviews", "contacts", "projects")

SERVICE_ID_TO_MODULE: dict[str, str] = {
    "boat": "booking_boat",
    "pool": "booking_pool",
}

# Booking surfaces shared by boat + pool. Blocked only when ALL booking modules are off.
BOOKING_MODULES = ("booking_boat", "booking_pool")
SHARED_BOOKING_PREFIXES: tuple[str, ...] = (
    "/book",
    "/booking",
    "/calendar",
    "/schedule",
    "/api/calendar",
    "/api/booking",
    "/api/bookings",
    "/services/book",
)

# Path prefixes blocked when module is disabled (club.yaml modules section present).
# Keep longest/common prefixes; exact match and prefix+"/" are handled in the guard.
MODULE_ROUTE_PREFIXES: dict[str, tuple[str, ...]] = {
    "booking_boat": (),  # shared prefixes — see SHARED_BOOKING_PREFIXES
    "booking_pool": (),
    "shop": ("/shop",),
    "blog": ("/blog", "/api/blog"),
    "reviews": ("/reviews",),
    "contacts": ("/contact", "/contacts"),
    # MyWave-only showcases (Safari, Checklist, Challenge, Camp, SpotMap). Club Box: off.
    "projects": ("/projects",),
}


def _truthy_env(name: str) -> bool:
    return os.environ.get(name, "").strip().lower() in ("1", "true", "yes", "on")


def _explicit_club_config_path_env() -> str:
    return (os.environ.get("CLUB_CONFIG_PATH") or "").strip()


def _club_config_path() -> Path | None:
    raw = _explicit_club_config_path_env() or "./club.yaml"
    path = Path(raw)
    if not path.is_absolute():
        path = Path.cwd() / path
    return path if path.is_file() else None


def _schema_path() -> Path | None:
    raw = (os.environ.get("CLUB_SCHEMA_PATH") or "").strip()
    if not raw:
        return None
    path = Path(raw)
    if not path.is_absolute():
        path = Path.cwd() / path
    return path if path.is_file() else None


def _deny_all_modules_club() -> dict[str, Any]:
    """Fail-closed shell when club.yaml was required but could not be loaded."""
    return {"modules": {key: False for key in MODULE_KEYS}}


def load_club_yaml(*, validate: bool = False) -> dict[str, Any] | None:
    path = _club_config_path()
    if path is None:
        return None
    try:
        import yaml
    except ImportError:
        return None
    try:
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
    except Exception:
        return None
    if not isinstance(data, dict):
        return None
    if validate:
        schema = _schema_path()
        if schema:
            try:
                import jsonschema

                schema_obj = json.loads(schema.read_text(encoding="utf-8"))
                jsonschema.Draft202012Validator(schema_obj).validate(data)
            except Exception:
                return None
    return data


def club_has_module_config(club: dict[str, Any] | None) -> bool:
    return bool(club and isinstance(club.get("modules"), dict))


def get_enabled_modules(club: dict[str, Any] | None) -> dict[str, bool] | None:
    """None = no filtering (MyWave default without club.yaml modules)."""
    if not club_has_module_config(club):
        return None
    mods = club.get("modules") or {}
    return {key: bool(mods.get(key, False)) for key in MODULE_KEYS}


def is_module_enabled(module: str, club: dict[str, Any] | None = None) -> bool:
    enabled = get_enabled_modules(club)
    if enabled is None:
        return True
    return bool(enabled.get(module, False))


def filter_services_config(services: list[dict[str, Any]], club: dict[str, Any] | None) -> list[dict[str, Any]]:
    enabled = get_enabled_modules(club)
    if enabled is None:
        return services
    out: list[dict[str, Any]] = []
    for item in services:
        sid = (item.get("service_id") or "").strip()
        mod = SERVICE_ID_TO_MODULE.get(sid)
        if mod is None:
            continue
        if enabled.get(mod):
            out.append(item)
    return out


def path_blocked_by_disabled_module(path: str, club: dict[str, Any] | None) -> bool:
    """True if request path should 404 because its module is disabled."""
    enabled = get_enabled_modules(club)
    if enabled is None:
        return False
    path = path or ""
    any_booking = any(enabled.get(m) for m in BOOKING_MODULES)
    if not any_booking:
        for prefix in SHARED_BOOKING_PREFIXES:
            if path == prefix or path.startswith(prefix + "/"):
                return True
    for module, prefixes in MODULE_ROUTE_PREFIXES.items():
        if enabled.get(module):
            continue
        for prefix in prefixes:
            if path == prefix or path.startswith(prefix + "/"):
                return True
    return False


def public_venue_from_club(club: dict[str, Any] | None) -> dict[str, Any] | None:
    """Location overlay for templates. None keeps MyWave venue defaults."""
    if not isinstance(club, dict) or not club:
        return None
    location = club.get("location") if isinstance(club.get("location"), dict) else {}
    branding = club.get("branding") if isinstance(club.get("branding"), dict) else {}
    meta = club.get("club") if isinstance(club.get("club"), dict) else {}
    contacts = club.get("contacts") if isinstance(club.get("contacts"), dict) else {}
    name = str(location.get("name") or branding.get("brand_name") or meta.get("name") or "").strip()
    if not name:
        return None
    address = str(location.get("address") or "").strip()
    return {
        "name": name,
        "location_label": address or name,
        "map_url": str(location.get("map_url") or "").strip(),
        "latitude": location.get("latitude"),
        "longitude": location.get("longitude"),
        "phone": str(contacts.get("phone") or "").strip(),
    }


def boat_timing_from_club(club: dict[str, Any] | None) -> dict[str, Any] | None:
    if not isinstance(club, dict):
        return None
    boats = club.get("boats")
    if not isinstance(boats, list):
        return None
    active = next((b for b in boats if isinstance(b, dict) and b.get("active", True)), None)
    if not active:
        return None
    try:
        slot = max(1, int(active.get("slot_minutes") or 30))
        ride = max(1, int(active.get("ride_minutes") or 25))
    except (TypeError, ValueError):
        return None
    return {"slot_minutes": slot, "ride_minutes": ride, "boat_name": str(active.get("name") or "").strip()}


def active_prices_from_club(club: dict[str, Any] | None) -> list[dict[str, Any]]:
    if not isinstance(club, dict):
        return []
    pricing = club.get("pricing") if isinstance(club.get("pricing"), dict) else {}
    services = pricing.get("services")
    if not isinstance(services, list):
        return []
    return [item for item in services if isinstance(item, dict) and item.get("active", True)]


def hero_booking_service_from_club(club: dict[str, Any] | None) -> str:
    """Optional override for hero «Записаться» (e.g. Club B → always boat).

    Empty string = keep MyWave season logic in booking.js (gym off-season).
    """
    if not isinstance(club, dict) or not club:
        return ""
    booking = club.get("booking") if isinstance(club.get("booking"), dict) else {}
    raw = str(booking.get("hero_service") or "").strip().lower()
    if not raw:
        return ""
    # Allow only known booking modal services for now.
    if raw in ("boat", "gym", "pool"):
        return raw
    return ""


def pool_settings_from_club(club: dict[str, Any] | None) -> dict[str, Any]:
    """Pool/winch settings from club.yaml. Empty dict if absent."""
    if not isinstance(club, dict):
        return {}
    pool = club.get("pool") if isinstance(club.get("pool"), dict) else {}
    group_size = pool.get("group_size", 4)
    try:
        group_size = int(group_size)
    except (TypeError, ValueError):
        group_size = 4
    water = pool.get("water_minutes", 60)
    try:
        water = int(water)
    except (TypeError, ValueError):
        water = 60
    return {
        "venue_name": str(pool.get("venue_name") or "").strip(),
        "group_size": max(1, group_size),
        "water_minutes": max(10, water),
    }


def weekly_slots_from_club(club: dict[str, Any] | None) -> dict[str, list[str]]:
    if not isinstance(club, dict):
        return {}
    schedules = club.get("schedules") if isinstance(club.get("schedules"), dict) else {}
    weekly = schedules.get("weekly")
    if not isinstance(weekly, dict):
        return {}
    out: dict[str, list[str]] = {}
    for day, slots in weekly.items():
        if isinstance(slots, list):
            out[str(day)] = [str(s) for s in slots]
    return out


def load_club_config_into_app(app: Flask) -> None:
    validate = _truthy_env("CLUB_CONFIG_VALIDATE")
    explicit = bool(_explicit_club_config_path_env())
    path = _club_config_path()

    if explicit and path is None:
        app.config["CLUB"] = _deny_all_modules_club()
        app.config["CLUB_CONFIG_ERROR"] = "missing_file"
        app.logger.error(
            "club_config_missing_file path=%s — fail-closed (all gated modules off)",
            _explicit_club_config_path_env(),
        )
        return

    club = load_club_yaml(validate=validate)
    if explicit and club is None:
        app.config["CLUB"] = _deny_all_modules_club()
        app.config["CLUB_CONFIG_ERROR"] = "invalid_or_unreadable"
        app.logger.error(
            "club_config_invalid path=%s — fail-closed (all gated modules off)",
            _explicit_club_config_path_env(),
        )
        return

    app.config["CLUB"] = club
    app.config.pop("CLUB_CONFIG_ERROR", None)


def register_club_module_guards(app: Flask) -> None:
    @app.before_request
    def _club_box_module_guard():
        club = app.config.get("CLUB")
        if path_blocked_by_disabled_module(request.path or "", club):
            abort(404)
        return None

    @app.context_processor
    def _inject_club_context():
        club = app.config.get("CLUB") or {}
        branding = club.get("branding") or {}
        brand_name = branding.get("brand_name") or (club.get("club") or {}).get("name") or ""
        primary = (branding.get("primary_color") or "").strip() or "#35C0CD"
        secondary = (branding.get("secondary_color") or "").strip() or "#111111"
        venue = public_venue_from_club(club) or {}
        timing = boat_timing_from_club(club) or {}
        return {
            "club_config": club,
            "club_modules": get_enabled_modules(club),
            "club_brand_name": brand_name,
            "club_primary_color": primary,
            "club_secondary_color": secondary,
            "club_venue_name": venue.get("name") or "",
            "club_prices": active_prices_from_club(club),
            "club_weekly_slots": weekly_slots_from_club(club),
            "club_boat_slot_minutes": timing.get("slot_minutes") or "",
            "hero_booking_service": hero_booking_service_from_club(club),
        }
