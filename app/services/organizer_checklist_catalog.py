"""Versioned organizer checklist catalog used by the public site."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

CATALOG_PATH = Path(__file__).resolve().parents[2] / "content" / "checklists" / "organizer-checklist.v1.json"


@lru_cache
def load_catalog() -> dict[str, Any]:
    data = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    if int(data.get("item_count") or 0) != 73 or len(data.get("items") or []) != 73:
        raise RuntimeError("Organizer catalog must contain 73 items")
    return data


def catalog_item_ids() -> set[str]:
    return {item["id"] for item in load_catalog()["items"]}


def preview_payload(wished_item_ids: list[str] | None = None) -> dict[str, Any]:
    catalog = load_catalog()
    wished = {item_id for item_id in (wished_item_ids or []) if item_id in catalog_item_ids()}
    items = [
        {
            "id": item["id"],
            "title": item["title"],
            "section_title": item["section_title"],
            "priority": item["priority"],
            "wished": item["id"] in wished,
        }
        for item in catalog["items"]
    ]
    return {
        "catalog_id": catalog["catalog_id"],
        "version": catalog["version"],
        "item_count": catalog["item_count"],
        "wished_count": sum(1 for item in items if item["wished"]),
        "items": items,
        "note": (
            "Отметки localStorage передаются как исходные пожелания. "
            "Они не подтверждают выполнение и не являются юридическими требованиями."
        ),
    }
