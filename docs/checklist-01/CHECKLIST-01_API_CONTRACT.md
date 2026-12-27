# CHECKLIST-01 API contract

## Каталог

`GET /api/v1/checklist-templates/organizer` — Event App  
`GET /api/checklist-org/catalog` — Site, краткая карточка каталога

Ответ каталога содержит `catalog_id=organizer-checklist`, `version=2026.12.1`, 73 пункта со стабильными ID.

Контракт чтения для MyWave Knowledge (предложение, ждёт согласования):

- Knowledge публикует версию каталога.
- Site и Event App читают одну и ту же версию.
- ID существующих пунктов не переименовываются.

## Импорт

### Site

`POST /api/checklist-org/preview`

```json
{ "wished_item_ids": ["judge-1-1"] }
```

`POST /api/checklist-org/imports`

```json
{
  "wished_item_ids": ["judge-1-1", "aqua-2-1"],
  "idempotency_key": "site-...."
}
```

Ответ:

```json
{
  "import_id": "opaque",
  "redirect_url": "https://event.example/checklist-import?import_id=opaque",
  "reused": false
}
```

В URL нет токена, телефона, email и паспорта.

### Event App

`POST /api/v1/checklist-imports` — без авторизации, без ПДн. Повтор `idempotency_key` возвращает тот же `import_id`.

`GET /api/v1/checklist-imports/{import_id}` — предпросмотр 73 пунктов.

`POST /api/v1/checklist-imports/{import_id}/consume` — Bearer organizer+. Повтор возвращает тот же `event_id`.

## Экземпляр соревнования

`GET /api/v1/events/{id}/organizer-checklist`  
`PATCH /api/v1/events/{id}/organizer-checklist/{item_pk}`  
`POST /api/v1/events/{id}/organizer-checklist/custom`

Поля пункта: `item_id`, `status`, `assignee`, `due_at`, `comment`, `evidence`, `not_applicable_reason`, `imported_wish`.

Статусы: `not_started` | `in_progress` | `in_review` | `confirmed` | `not_applicable`.

Старый контракт `/api/v1/events/{id}/checklist` не меняется.

## Предпросмотры

`GET /api/v1/events/{id}/previews/official`  
`GET /api/v1/events/{id}/previews/sport`  
`GET /api/v1/events/{id}/previews/spectator`

Зрительский предпросмотр помечает скрытыми: medical, contacts, closed_tariffs, documents, unpublished_results.
