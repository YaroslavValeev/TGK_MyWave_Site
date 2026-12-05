"""Club Box: booking.hero_service overrides MyWave off-season gym hero."""

from pathlib import Path

import pytest

from app.config.club_config import hero_booking_service_from_club

CLUB_BOX_ROOT = Path(__file__).resolve().parents[3] / "NEW2026" / "Club Box"
EXAMPLE = CLUB_BOX_ROOT / "club.example.yaml"


def test_hero_service_from_club_boat():
    assert hero_booking_service_from_club({"booking": {"hero_service": "boat"}}) == "boat"


def test_hero_service_from_club_pool():
    assert hero_booking_service_from_club({"booking": {"hero_service": "pool"}}) == "pool"


def test_hero_service_from_club_empty_without_section():
    assert hero_booking_service_from_club({}) == ""
    assert hero_booking_service_from_club(None) == ""


def test_hero_service_rejects_unknown():
    assert hero_booking_service_from_club({"booking": {"hero_service": "camp"}}) == ""


def test_home_injects_hero_booking_service_attr(monkeypatch):
    if not EXAMPLE.is_file():
        pytest.skip("club.example.yaml not found")
    monkeypatch.setenv("CLUB_CONFIG_PATH", str(EXAMPLE))
    from app import create_app

    app = create_app("testing")
    with app.test_client() as client:
        html = client.get("/").get_data(as_text=True)
    assert 'data-mw-hero-booking-service="boat"' in html
    assert 'id="openBookingBtn"' in html
    assert 'data-service="boat"' in html


def test_home_without_club_keeps_gym_hero_attr(monkeypatch):
    monkeypatch.delenv("CLUB_CONFIG_PATH", raising=False)
    from app import create_app

    app = create_app("testing")
    with app.test_client() as client:
        html = client.get("/").get_data(as_text=True)
    assert "data-mw-hero-booking-service" not in html
    assert 'id="openBookingBtn"' in html
    assert 'data-service="gym"' in html
