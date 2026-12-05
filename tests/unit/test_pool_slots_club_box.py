"""Club Box 2: pool slots from club.yaml weekly grid + capacity."""

from datetime import date, timedelta


def _next_weekday(weekday: int) -> str:
    """Nearest future date with given weekday (0=Mon)."""
    d = date.today() + timedelta(days=1)
    while d.weekday() != weekday:
        d += timedelta(days=1)
    return d.isoformat()


def test_pool_slots_from_club_weekly(app, monkeypatch):
    monkeypatch.setenv("CLUB_BOX_MODE", "1")
    previous_club = app.config.get("CLUB")
    previous_sheet = app.config.get("SPREADSHEET_ID")
    app.config["SPREADSHEET_ID"] = "test-sheet-id"
    app.config["CLUB"] = {
        "modules": {
            "booking_boat": False,
            "booking_pool": True,
            "shop": False,
            "blog": False,
            "reviews": False,
            "contacts": True,
            "projects": False,
        },
        "pool": {"venue_name": "Бассейн РГУФК", "group_size": 4, "water_minutes": 60},
        "schedules": {
            "weekly": {
                "monday": ["21:00", "22:00"],
                "tuesday": [],
                "wednesday": ["21:00", "22:00"],
                "thursday": [],
                "friday": ["21:00", "22:00"],
                "saturday": [],
                "sunday": ["11:00", "12:00"],
            }
        },
    }

    import app.routes.calendar_routes as cr

    monkeypatch.setattr(cr, "read_records", lambda *_a, **_k: [])

    try:
        monday = _next_weekday(0)
        with app.app_context():
            slots = cr.get_pool_slots(monday)
        assert [s["time"] for s in slots] == ["21:00", "22:00"]
        assert slots[0]["capacity"] == 4 and slots[0]["remaining"] == 4

        tuesday = _next_weekday(1)
        with app.app_context():
            assert cr.get_pool_slots(tuesday) == []
    finally:
        if previous_club is None:
            app.config.pop("CLUB", None)
        else:
            app.config["CLUB"] = previous_club
        if previous_sheet is None:
            app.config.pop("SPREADSHEET_ID", None)
        else:
            app.config["SPREADSHEET_ID"] = previous_sheet


def test_pool_service_card_when_module_on():
    from app.config.club_config import filter_services_config

    club = {
        "modules": {
            "booking_boat": False,
            "booking_pool": True,
            "shop": False,
            "blog": False,
            "reviews": False,
            "contacts": True,
            "projects": False,
        }
    }
    services = [
        {"service_id": "boat", "name": "Boat"},
        {"service_id": "pool", "name": "Pool"},
        {"service_id": "gym", "name": "Gym"},
    ]
    out = filter_services_config(services, club)
    assert [s["service_id"] for s in out] == ["pool"]


def test_pool_only_keeps_calendar_api_open():
    from app.config.club_config import path_blocked_by_disabled_module

    club = {
        "modules": {
            "booking_boat": False,
            "booking_pool": True,
            "shop": False,
            "blog": False,
            "reviews": False,
            "contacts": True,
            "projects": False,
        }
    }
    assert not path_blocked_by_disabled_module("/api/calendar/slots/2026-12-07", club)
    assert not path_blocked_by_disabled_module("/booking", club)
