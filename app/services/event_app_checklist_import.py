"""Server-side handoff from the public checklist to Event App."""

from __future__ import annotations

from typing import Any

import requests
from flask import current_app

from app.services.organizer_checklist_catalog import catalog_item_ids, load_catalog


class EventAppImportError(Exception):
    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def create_event_app_import(*, wished_item_ids: list[str], idempotency_key: str) -> dict[str, Any]:
    api_url = (current_app.config.get("EVENT_APP_API_URL") or "").rstrip("/")
    web_url = (current_app.config.get("EVENT_APP_WEB_URL") or "").rstrip("/")
    if not api_url or not web_url:
        raise EventAppImportError(
            "Кабинет соревнований сейчас недоступен. Бесплатный чек-лист продолжает работать.",
            503,
        )

    known = catalog_item_ids()
    cleaned = []
    for item_id in wished_item_ids:
        text = str(item_id).strip()
        if text in known and text not in cleaned:
            cleaned.append(text)

    catalog = load_catalog()
    payload = {
        "template_id": catalog["catalog_id"],
        "template_version": catalog["version"],
        "idempotency_key": idempotency_key,
        "wished_item_ids": cleaned,
        "source": "site_checklist",
    }
    try:
        response = requests.post(
            f"{api_url}/api/v1/checklist-imports",
            json=payload,
            timeout=8,
        )
    except requests.RequestException as exc:
        current_app.logger.warning("Event App import request failed: %s", exc.__class__.__name__)
        raise EventAppImportError(
            "Не удалось связаться с кабинетом соревнований. Попробуйте ещё раз.",
            503,
        ) from exc

    if response.status_code >= 400:
        raise EventAppImportError("Кабинет соревнований отклонил импорт.", 502)

    body = response.json()
    import_id = str(body.get("import_id") or "").strip()
    if not import_id:
        raise EventAppImportError("Кабинет соревнований не вернул идентификатор импорта.", 502)

    return {
        "import_id": import_id,
        "redirect_url": f"{web_url}/checklist-import?import_id={import_id}",
        "reused": bool(body.get("reused")),
        "item_count": 73,
        "wished_count": len(cleaned),
    }
