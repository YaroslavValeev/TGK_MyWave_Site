"""Карточка MyWave Club Box на витрине: видна на MyWave, скрыта на сайтах клубов (режим Club Box)."""
from app.services import showcases


def _ids(app):
    with app.test_request_context():
        return [c["id"] for c in showcases.get_project_cards()]


def test_club_box_card_visible_on_mywave(app, monkeypatch):
    monkeypatch.delenv("CLUB_BOX_MODE", raising=False)
    assert "club_box" in _ids(app)


def test_club_box_card_hidden_in_club_box_mode(app, monkeypatch):
    monkeypatch.setenv("CLUB_BOX_MODE", "1")
    ids = _ids(app)
    assert "club_box" not in ids
    assert ids, "остальные карточки не должны пропасть"


def test_club_box_card_fields_and_honest_status(app, monkeypatch):
    monkeypatch.delenv("CLUB_BOX_MODE", raising=False)
    with app.test_request_context():
        card = next(c for c in showcases.get_project_cards() if c["id"] == "club_box")
        assert card["name"] == "MyWave Club Box"
        assert card["cover"], "нужна обложка (допустим fallback)"
        assert card.get("wizard_open") is True
        text = " ".join(card["checklist"])
        assert "в разработке" in text and "в планах" in text  # не обещаем лишнего
        assert showcases.get_showcase("club_box").status == "preview"


def test_club_box_wizard_assets_on_home(client, monkeypatch):
    monkeypatch.delenv("CLUB_CONFIG_PATH", raising=False)
    monkeypatch.delenv("CLUB_BOX_MODE", raising=False)
    html = client.get("/").get_data(as_text=True)
    assert "modalClubBoxWizard" in html
    assert "data-open-club-box-wizard" in html
    assert "club_box_wizard/wizard.js" in html


def test_club_box_schema_is_software_without_event_fields(app, monkeypatch):
    monkeypatch.delenv("CLUB_BOX_MODE", raising=False)
    with app.test_request_context():
        graph = showcases.get_projects_graph()
        node = next(n for n in graph["@graph"] if n.get("identifier") == "club-box")
        assert node["@type"] == "SoftwareApplication"
        assert "startDate" not in node and "eventStatus" not in node
