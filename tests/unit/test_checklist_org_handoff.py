"""CHECKLIST-01: catalog, preview and Event App handoff."""

from unittest.mock import Mock, patch


def test_checklist_page_keeps_public_tools_and_adds_handoff(client):
    resp = client.get("/projects/checklist-org")
    assert resp.status_code == 200
    html = resp.get_data(as_text=True)
    assert "Скачать PDF" in html
    assert "Печать" in html
    assert "Создать соревнование на основе чек-листа" in html
    assert 'id="judge-1-1"' in html
    assert 'id="partner-11-9"' in html
    assert "checklist-handoff.js" in html
    js = client.get("/static/js/checklist-handoff.js?v=checklist-01-review")
    assert js.status_code == 200
    body = js.get_data(as_text=True)
    assert "releaseIdempotencyKey" in body
    assert "sessionStorage.removeItem" in body


def test_catalog_endpoint_reports_73_items(client):
    resp = client.get("/api/checklist-org/catalog")
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["item_count"] == 73
    assert body["section_count"] == 11
    assert body["version"] == "2026.12.1"


def test_preview_marks_wishes_without_losing_items(client):
    resp = client.post(
        "/api/checklist-org/preview",
        json={"wished_item_ids": ["judge-1-1", "unknown-id"]},
    )
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["item_count"] == 73
    assert body["wished_count"] == 1
    wished = [item["id"] for item in body["items"] if item["wished"]]
    assert wished == ["judge-1-1"]


def test_import_without_event_app_keeps_site_available(client):
    resp = client.post(
        "/api/checklist-org/imports",
        json={"wished_item_ids": ["aqua-2-1"], "idempotency_key": "site-test-key-1"},
    )
    assert resp.status_code == 503
    page = client.get("/projects/checklist-org")
    assert page.status_code == 200


def test_import_proxies_to_event_app_without_pii(client, app):
    app.config["EVENT_APP_API_URL"] = "http://event-app.test"
    app.config["EVENT_APP_WEB_URL"] = "http://event-web.test"
    fake = Mock()
    fake.status_code = 201
    fake.json.return_value = {"import_id": "imp_demo_123", "reused": False}

    with patch("app.services.event_app_checklist_import.requests.post", return_value=fake) as posted:
        resp = client.post(
            "/api/checklist-org/imports",
            json={
                "wished_item_ids": ["judge-1-1", "aqua-2-1"],
                "idempotency_key": "site-test-key-2",
            },
        )

    assert resp.status_code == 201
    body = resp.get_json()
    assert body["redirect_url"] == "http://event-web.test/checklist-import?import_id=imp_demo_123"
    payload = posted.call_args.kwargs["json"]
    assert payload["wished_item_ids"] == ["judge-1-1", "aqua-2-1"]
    assert "token" not in payload
    assert "phone" not in payload
    assert "email" not in payload
