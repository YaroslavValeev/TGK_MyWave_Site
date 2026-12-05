"""Club Box: Safari/Checklist и раздел Проекты скрыты через modules.projects=false."""

from pathlib import Path

import pytest

from app.config.club_config import path_blocked_by_disabled_module

CLUB_BOX_ROOT = Path(__file__).resolve().parents[3] / "NEW2026" / "Club Box"
EXAMPLE = CLUB_BOX_ROOT / "club.example.yaml"


def test_projects_path_blocked_when_module_off():
    club = {
        "modules": {
            "booking_boat": True,
            "shop": True,
            "blog": True,
            "reviews": True,
            "contacts": True,
            "projects": False,
        }
    }
    assert path_blocked_by_disabled_module("/projects", club)
    assert path_blocked_by_disabled_module("/projects/wakesurf-safari", club)
    assert path_blocked_by_disabled_module("/projects/checklist-org", club)
    assert not path_blocked_by_disabled_module("/", club)
    assert not path_blocked_by_disabled_module("/booking", club)


def test_club_example_hides_safari_checklist_and_projects_section(monkeypatch):
    if not EXAMPLE.is_file():
        pytest.skip("club.example.yaml not found")
    monkeypatch.setenv("CLUB_CONFIG_PATH", str(EXAMPLE))
    monkeypatch.setenv("CLUB_BOX_MODE", "1")
    from app import create_app

    app = create_app("testing")
    client = app.test_client()

    home = client.get("/")
    assert home.status_code == 200
    html = home.get_data(as_text=True)
    assert 'id="projects"' not in html
    assert "wakesurf-safari" not in html
    assert "checklist-org" not in html
    assert "WakeSurf Safari" not in html
    assert "project-card--spotmap" not in html
    assert "project-card-checklist" not in html

    assert client.get("/projects").status_code == 404
    assert client.get("/projects/wakesurf-safari").status_code == 404
    assert client.get("/projects/checklist-org").status_code == 404


def test_mywave_default_still_shows_projects(monkeypatch):
    monkeypatch.delenv("CLUB_CONFIG_PATH", raising=False)
    monkeypatch.delenv("CLUB_BOX_MODE", raising=False)
    from app import create_app

    app = create_app("testing")
    client = app.test_client()
    home = client.get("/")
    assert home.status_code == 200
    html = home.get_data(as_text=True)
    assert 'id="projects"' in html
    assert "WakeSurf Safari" in html or "wakesurf-safari" in html
    assert client.get("/projects").status_code == 200
