"""P8: club branding from club.yaml in HTML context."""

from pathlib import Path

import pytest

CLUB_BOX_ROOT = Path(__file__).resolve().parents[3] / "NEW2026" / "Club Box"
EXAMPLE = CLUB_BOX_ROOT / "club.example.yaml"


def test_home_footer_uses_club_brand_name(monkeypatch):
    if not EXAMPLE.is_file():
        pytest.skip("club.example.yaml not found")
    monkeypatch.setenv("CLUB_CONFIG_PATH", str(EXAMPLE))
    from app import create_app

    app = create_app("testing")
    with app.test_client() as client:
        resp = client.get("/")
    assert resp.status_code == 200
    html = resp.get_data(as_text=True)
    assert "Club B Demo" in html
    assert "© 2026 Club B Demo" in html


def test_branding_css_vars_injected(monkeypatch):
    if not EXAMPLE.is_file():
        pytest.skip("club.example.yaml not found")
    monkeypatch.setenv("CLUB_CONFIG_PATH", str(EXAMPLE))
    from app import create_app

    app = create_app("testing")
    with app.test_client() as client:
        html = client.get("/").get_data(as_text=True)
    assert "--mw-brand: #35C0CD" in html or "--mw-brand:#35C0CD" in html
    assert 'name="theme-color" content="#35C0CD"' in html


def test_default_branding_without_club_yaml(monkeypatch):
    monkeypatch.delenv("CLUB_CONFIG_PATH", raising=False)
    from app import create_app

    app = create_app("testing")
    with app.test_client() as client:
        html = client.get("/").get_data(as_text=True)
    assert "© 2026 MyWave" in html
