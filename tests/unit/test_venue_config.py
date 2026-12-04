"""P10: location, prices and boat timing from club.yaml."""

from pathlib import Path

import pytest

from app.config.club_config import (
    active_prices_from_club,
    boat_timing_from_club,
    public_venue_from_club,
    weekly_slots_from_club,
)

CLUB_BOX_ROOT = Path(__file__).resolve().parents[3] / "NEW2026" / "Club Box"
EXAMPLE = CLUB_BOX_ROOT / "club.example.yaml"


def test_public_venue_uses_location_name():
    club = {
        "location": {"name": "Demo Wake Location", "address": "Указать адрес", "map_url": "https://example.com/map"},
        "branding": {"brand_name": "Club B Demo"},
    }
    venue = public_venue_from_club(club)
    assert venue["name"] == "Demo Wake Location"
    assert venue["location_label"] == "Указать адрес"
    assert venue["map_url"] == "https://example.com/map"


def test_empty_club_does_not_override_venue():
    assert public_venue_from_club(None) is None
    assert public_venue_from_club({}) is None


def test_boat_timing_and_prices_from_example_shape():
    club = {
        "boats": [{"id": "boat_1", "name": "Main Boat", "active": True, "slot_minutes": 30, "ride_minutes": 25}],
        "pricing": {"services": [{"id": "ride_30", "name": "Сет 30 минут", "price": 0, "active": True}]},
        "schedules": {"weekly": {"tuesday": ["10:00", "10:30"]}},
    }
    assert boat_timing_from_club(club)["ride_minutes"] == 25
    assert active_prices_from_club(club)[0]["name"] == "Сет 30 минут"
    assert weekly_slots_from_club(club)["tuesday"] == ["10:00", "10:30"]


def test_home_renders_yaml_location(monkeypatch):
    if not EXAMPLE.is_file():
        pytest.skip("club.example.yaml not found")
    monkeypatch.setenv("CLUB_CONFIG_PATH", str(EXAMPLE))
    from app import create_app
    from app.config.booking_schedule import boat_seance_minutes, boat_slot_duration_minutes

    app = create_app("testing")
    with app.test_client() as client:
        html = client.get("/").get_data(as_text=True)
    assert 'data-mw-venue-name="Demo Wake Location"' in html
    with app.app_context():
        assert boat_slot_duration_minutes() == 30
        assert boat_seance_minutes() == 25


def test_home_keeps_mywave_venue_without_club(monkeypatch):
    monkeypatch.delenv("CLUB_CONFIG_PATH", raising=False)
    from app import create_app

    app = create_app("testing")
    with app.test_client() as client:
        html = client.get("/").get_data(as_text=True)
    assert 'data-mw-venue-name="MyWave Wake"' in html
