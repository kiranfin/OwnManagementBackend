# OwnManagementBackend

NestJS API for the OwnManagement MVP.

This app is intentionally isolated under `apps/OwnManagementBackend` so it can later become its own `OwnManagementBackend` repository.

## Local Development

```bash
copy .env.example .env
pnpm prisma:generate
pnpm prisma:migrate -- --name init
pnpm --filter @own-management/backend start:dev
```

The API uses the global prefix `/api`. The first endpoint is `GET /api/health`.

## Auth

```http
POST /api/auth/register
POST /api/auth/login
POST /api/auth/refresh
POST /api/auth/logout
GET /api/auth/me
```

`/api/auth/logout` and `/api/auth/me` require an access token:

```txt
Authorization: Bearer <accessToken>
```

## Categories

```http
GET /api/categories
POST /api/categories
PATCH /api/categories/:id
DELETE /api/categories/:id
```

All category endpoints require an access token.

## Todos

```http
GET /api/todos
GET /api/todos/:id
POST /api/todos
PATCH /api/todos/:id
DELETE /api/todos/:id
PATCH /api/todos/:id/complete
PATCH /api/todos/:id/reopen
```

`GET /api/todos` supports `status`, `area`, `priorityLane`, `categoryId`, `from`, and `to` query filters.

## Dashboard

```http
GET /api/dashboard/today
```

The Today dashboard requires an access token and returns grouped todos, household placeholders, shopping preview, pinned notes, and integration placeholders.

## Weather

```http
GET /api/weather/forecast?latitude=48.7758&longitude=9.1829&forecastHours=48
GET /api/weather/locations/search?query=Stuttgart
```

Weather endpoints require an access token. The backend proxies Open-Meteo and normalizes current conditions, hourly forecasts, daily summaries, UV index, precipitation, wind, and weather labels so the app never talks to the external weather provider directly.

## Household

```http
GET /api/household
GET /api/household/:id
POST /api/household
PATCH /api/household/:id
DELETE /api/household/:id
PATCH /api/household/:id/complete
```

Household tasks support `DAILY`, `WEEKLY`, `MONTHLY`, and `CUSTOM_INTERVAL` recurrence. Completing a task sets `lastCompletedAt` and calculates the next `nextDueAt`.

## Notes

```http
GET /api/notes
GET /api/notes/:id
POST /api/notes
PATCH /api/notes/:id
DELETE /api/notes/:id
PATCH /api/notes/:id/pin
PATCH /api/notes/:id/unpin
```

`GET /api/notes` supports `search` and `tag` query filters. Pinned notes appear in `GET /api/dashboard/today`.

Note `content` is stored as Markdown, so clients can render headings, lists, checklists, code blocks, blockquotes, links, tables, and image URLs.

```md
# Uni Mitschrift

## Mathe

- Blatt 3 abgeben
- [ ] Definitionen wiederholen

| Thema | Status |
| --- | --- |
| Lineare Algebra | offen |
| Analysis | erledigt |

![Tafelbild](https://example.com/tafelbild.jpg)
```

Uploaded images should be added later through a dedicated attachment/file module. Until then, notes can reference external image URLs in Markdown.

## Shopping

```http
GET /api/shopping-lists
POST /api/shopping-lists
GET /api/shopping-lists/:id
PATCH /api/shopping-lists/:id
DELETE /api/shopping-lists/:id
POST /api/shopping-lists/:id/items
PATCH /api/shopping-items/:id
DELETE /api/shopping-items/:id
PATCH /api/shopping-items/:id/check
PATCH /api/shopping-items/:id/uncheck
```

Shopping lists and items require an access token. Open shopping items appear in the Today dashboard shopping preview.
