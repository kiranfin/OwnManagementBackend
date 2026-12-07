# OwnManagementBackend

NestJS API for the OwnManagement MVP.

This app is intentionally isolated in its own folder `OwnManagementBackend` so it can later become its own `OwnManagementBackend` repository.

## Local Development

```bash
copy .env.example .env
npm install
npm run db:up
npm run prisma:generate
npm run prisma:deploy
npm run start:dev
```

### Database

The local PostgreSQL runs in Docker via `docker-compose.yml` (container `own_management_postgres`, volume `own_management_postgres_data`). It is published on host port **5433**, not the default 5432, so it does not collide with other local Postgres instances (for example other projects' Docker databases that already use 5432).

The container uses `restart: unless-stopped`, so it comes back automatically whenever Docker Desktop starts. Docker Desktop itself must be running before the backend starts, otherwise Prisma fails with `P1001: Can't reach database server at localhost:5433`.

```bash
npm run db:up     # start the database and wait until it is healthy
npm run db:down   # stop and remove the container (data stays in the volume)
npm run db:logs   # follow the database logs
```

Use `npm run prisma:migrate -- --name <change>` when you change `prisma/schema.prisma`, and `npm run prisma:deploy` to apply existing migrations to a fresh database.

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

`POST /api/todos` accepts an optional `externalKey` when the app takes over an entry from the device calendar (Samsung Calendar). The key is unique per user, so a second takeover of the same entry returns the existing todo, and the app hides calendar entries whose key already belongs to a todo.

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

## Transit

```http
GET /api/transit/active?latitude=48.7&longitude=9.1
GET /api/transit/overview
GET /api/transit/stops/search?query=Hauptbahnhof
GET /api/transit/places
POST /api/transit/places
PATCH /api/transit/places/:id
DELETE /api/transit/places/:id
POST /api/transit/places/:placeId/connections
PATCH /api/transit/connections/:id
DELETE /api/transit/connections/:id
```

Transit endpoints require an access token. Live data comes from the VVS EFA API (`src/transit/efa-*.ts`). A place can carry `walkMinutes` (0 to 120, `null` when not set): the minutes it takes to walk to its stops. The backend only stores it, the app subtracts it from the departure of each connection to show when to leave.

## Server

```http
GET /api/server/access
GET /api/server/overview
GET /api/server/metrics?type=cpu|network|disk&range=1h|24h|7d
GET /api/server/services
POST /api/server/services
POST /api/server/services/test
PATCH /api/server/services/:id
DELETE /api/server/services/:id
POST /api/server/services/:id/check
GET /api/server/discovered
POST /api/server/discovered/dismiss
```

Everything except `/access` is only for the emails in `OWNER_EMAILS`. Registration is open, and the health checks let the server call URLs inside its own network, so other accounts must not reach it. `/access` tells the app whether to show the module.

- **Hetzner data:** `HETZNER_API_TOKEN` (read-only) gives status, type, IP, traffic and the CPU, network and disk history. The backend caches it (server info 60 s, history 1 to 30 min), so the Hetzner limit of 3600 requests per hour is never close.
- **Local values:** RAM (`/proc/meminfo`), disk (`statfs /`), load and CPU are read on the machine the backend runs on. On the Hetzner server that is the server itself. On Windows some of them stay empty.
- **Backend checks:** every minute for all enabled entries in `MonitoredService`, results in `ServiceCheck`, kept for 7 days. A backend counts as offline after two failed checks in a row, or right away when its local port has no listening process. The OwnManagement backend adds itself on the first start.
- **Discovery:** without Docker the backend reads the listening ports from `/proc/net/tcp`, maps them to their process through `/proc/<pid>/fd` and tries `/api/health`, `/health`, `/healthz`, `/status`. The process name and folder are only visible for processes of the same Linux user. When a Docker socket is reachable (`DOCKER_HOST`, or `/var/run/docker.sock`), running containers with published ports are added too, with the labels `ownmanagement.name` and `ownmanagement.health`. Use a read-only socket proxy instead of mounting the socket directly.
