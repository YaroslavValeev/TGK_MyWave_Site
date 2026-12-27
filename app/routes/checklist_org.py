"""Public organizer checklist catalog and Event App handoff."""

from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from app.services.event_app_checklist_import import EventAppImportError, create_event_app_import
from app.services.organizer_checklist_catalog import load_catalog, preview_payload

checklist_org_bp = Blueprint("checklist_org", __name__)


@checklist_org_bp.get("/api/checklist-org/catalog")
def catalog():
    data = load_catalog()
    return jsonify(
        {
            "catalog_id": data["catalog_id"],
            "version": data["version"],
            "item_count": data["item_count"],
            "section_count": data["section_count"],
            "event_app_configured": bool(current_app.config.get("EVENT_APP_API_URL")),
        }
    )


@checklist_org_bp.post("/api/checklist-org/preview")
def preview():
    body = request.get_json(silent=True) or {}
    wished = body.get("wished_item_ids") or []
    if not isinstance(wished, list):
        return jsonify({"error": "wished_item_ids must be a list"}), 400
    return jsonify(preview_payload([str(item) for item in wished]))


@checklist_org_bp.post("/api/checklist-org/imports")
def create_import():
    body = request.get_json(silent=True) or {}
    wished = body.get("wished_item_ids") or []
    idempotency_key = str(body.get("idempotency_key") or "").strip()
    if not isinstance(wished, list):
        return jsonify({"error": "wished_item_ids must be a list"}), 400
    if len(idempotency_key) < 8:
        return jsonify({"error": "idempotency_key is required"}), 400
    try:
        result = create_event_app_import(
            wished_item_ids=[str(item) for item in wished],
            idempotency_key=idempotency_key,
        )
    except EventAppImportError as exc:
        return jsonify({"error": exc.message}), exc.status_code
    return jsonify(result), 201
