"""Club Box canon: boat booking is Site-internal, external CRM (YCLIENTS) is never active."""


def test_default_prod_behavior_unchanged(monkeypatch):
    monkeypatch.delenv("CLUB_BOX_MODE", raising=False)
    monkeypatch.delenv("BOAT_PROVIDER", raising=False)
    monkeypatch.setenv("YCLIENTS_ENABLED", "1")
    monkeypatch.setenv("YCLIENTS_READ_ONLY_ENABLED", "1")
    monkeypatch.setenv("YCLIENTS_WRITE_ENABLED", "1")
    from app.config.booking_schedule import boat_provider
    from app.config.yclients_config import (
        is_yclients_enabled,
        is_yclients_read_enabled,
        is_yclients_write_enabled,
    )

    assert boat_provider() == "yclients"
    assert is_yclients_enabled() is True
    assert is_yclients_read_enabled() is True
    assert is_yclients_write_enabled() is True


def test_club_box_forces_internal_boat_provider(monkeypatch):
    monkeypatch.setenv("CLUB_BOX_MODE", "1")
    monkeypatch.setenv("BOAT_PROVIDER", "yclients")
    from app.config.booking_schedule import boat_provider

    assert boat_provider() == "calendar"


def test_club_box_disables_yclients_even_if_env_enables_it(monkeypatch):
    monkeypatch.setenv("CLUB_BOX_MODE", "1")
    monkeypatch.setenv("YCLIENTS_ENABLED", "1")
    monkeypatch.setenv("YCLIENTS_READ_ONLY_ENABLED", "1")
    monkeypatch.setenv("YCLIENTS_WRITE_ENABLED", "1")
    from app.config.yclients_config import (
        is_yclients_enabled,
        is_yclients_read_enabled,
        is_yclients_write_enabled,
    )

    assert is_yclients_enabled() is False
    assert is_yclients_read_enabled() is False
    assert is_yclients_write_enabled() is False


def test_club_box_boat_pipeline_does_not_use_yclients(monkeypatch):
    monkeypatch.setenv("CLUB_BOX_MODE", "1")
    monkeypatch.setenv("BOAT_PROVIDER", "yclients")
    monkeypatch.setenv("YCLIENTS_ENABLED", "1")
    monkeypatch.setenv("YCLIENTS_WRITE_ENABLED", "1")
    from app.services.booking.pipeline import _boat_uses_yclients

    assert _boat_uses_yclients() is False
