# OwnManagementBackend

NestJS API for the OwnManagement MVP.

This app is intentionally isolated in its own folder `OwnManagementBackend` so it can later become its own `OwnManagementBackend` repository.

Answers above 1 KB are sent gzipped to clients that send `Accept-Encoding: gzip` (`src/app.setup.ts`). A reverse proxy in front does not need to compress `/api/` again.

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

### Tests

```bash
npm test           # unit tests
npm run test:e2e   # e2e tests against the real API, needs npm run db:up
npm run lint       # ESLint with type aware rules, zero warnings allowed
```

The e2e tests use their own database `own_management_e2e` in the same Docker container (created on the first run), so the development data stays untouched. Point them elsewhere with `E2E_DATABASE_URL`; the database name must contain `e2e`. GitHub Actions runs typecheck, lint, unit tests, build, e2e tests and a Docker build on every push to `main` and `dev` and on pull requests (`.github/workflows/ci.yml`).

The API uses the global prefix `/api`. The first endpoint is `GET /api/health`.

## Auth

```http
POST /api/auth/register
POST /api/auth/login
POST /api/auth/refresh
POST /api/auth/logout
GET /api/auth/me
PATCH /api/auth/me
```

`PATCH /api/auth/me` sets the display name (`{ "displayName": "Lea" }`, 1 to 40 characters), which the other household member sees, and `pushSharedEnabled` (`true` by default) for push messages about the other member's changes. Both fields are optional, the response is the user with both.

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
GET /api/household/:id/completions?limit=20&cursor=
```

Household tasks support `DAILY`, `WEEKLY`, `MONTHLY`, and `CUSTOM_INTERVAL` recurrence. Completing a task sets `lastCompletedAt` and `lastCompletedById`, calculates the next `nextDueAt` and adds a history entry. `GET /api/household/:id/completions` returns the history newest first as `{ id, completedAt, user: { id, displayName } | null }[]`; for the next page send the id of the last entry as `cursor`.

Every task response has `householdId`, `shared`, `assignee` (`{ id, displayName }` or null for both), `rotate` and `lastCompletedBy`. See "Geteilter Haushalt" below for sharing, assignment and rotation.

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

Market responses have `householdId` and `shared`, item responses have `createdBy`, `checkedBy` (`{ id, displayName }` or null) and `checkedAt`. `PATCH /api/shopping-lists/:id` accepts `shared`.

## Geteilter Haushalt

Two people can share routines (Haushalt) and markets (Einkauf). They form a household group.

```http
GET /api/households/me
POST /api/households/invites
GET /api/households/invites/:code
POST /api/households/join
POST /api/households/leave
DELETE /api/households/members/:userId
```

- `GET /api/households/me` returns `{ id, members: [{ id, displayName, email, role }] }` or `null`.
- `POST /api/households/invites` creates the household when needed and returns `{ code, expiresAt, link }`. The code has 6 characters (no `0 O 1 I L`), is valid for 48 hours and works once. Only the newest code of a household is valid. The database stores only its hash. `link` is `<PUBLIC_BASE_URL>/join/<code>` (clickable in chats), or `ownmanagement://join/<code>` when `PUBLIC_BASE_URL` is not set. 409 when the household already has two members.
- `GET /api/households/invites/:code` returns `{ inviterName, expiresAt }` so the joining person can check the code. 404 `Code ungültig oder abgelaufen` for unknown, used or expired codes.
- `POST /api/households/join` with `{ "code": "ABC234" }` (case insensitive) adds the user. Preview and join together allow 10 attempts per user and 10 minutes (in memory, one backend instance), then 429 `Zu viele Versuche. Warte ein paar Minuten.`
- `POST /api/households/leave` and `DELETE /api/households/members/:userId` (owner only) remove a member.

Rules:

- Each routine and each market is **private** (`householdId` null, only the creator sees it) or **shared** (visible and editable for both). New entries are shared by default while the user is in a household. `PATCH` with `shared` switches it. Only the creator can make a shared entry private again (403), and sharing needs a household (400). Items stay in a market when it becomes private.
- The order of shared markets is shared, reordering changes it for both.
- Routines can be assigned to a member (`assigneeId`, null = both) and can rotate (`rotate: true`): after each completion the routine goes to the member who did not complete it, so doing someone else's turn passes it back. Both only work on shared routines, rotation needs exactly two members. The dashboard only lists routines assigned to the user or to both.
- Leaving: shared routines and markets stay with the household, routines assigned to the leaver become "both" and rotation is switched off. If the owner leaves, the other member becomes owner. If nobody is left, the household is deleted and its shared entries become private entries of the last member.
- Limits: one household per user, at most two members (the data model allows more), push messages go to Android devices only.

`GET /join/<code>` (no `/api` prefix, no login) is the page behind the invite link. It tries to open the app through `ownmanagement://join/<code>` and shows the code for people without the app. It does not look the code up. The reverse proxy must forward `/join/` to the backend next to `/api/`, and `PUBLIC_BASE_URL` (for example `https://your-server.example.com`) must be set in `.env`.

### Push notifications

```text
PUT    /api/push/devices         { "token": "ExponentPushToken[...]", "platform": "android" }
DELETE /api/push/devices/:token
```

- The app registers its Expo push token after login and removes it on logout. A token belongs to one user: registering it again moves it to the signed in user.
- Messages go out through the Expo push API (`https://exp.host/--/api/v2/push/send`, batches of 100, plain `fetch`, no extra dependency) on the Android channel `shared-household`. Tokens the push service reports as `DeviceNotRegistered` are deleted. Tokens are never logged, and a failed push never fails the request behind it.
- Messages for the other member of a household, only for shared entries and never for your own action, and only when their `pushSharedEnabled` is true:
  - items added to a shared market: one message per person and market, sent 2 minutes after the last item ("Lea hat 3 Einträge zu Rewe hinzugefügt", one item: "Lea hat Milch zu Rewe hinzugefügt"). The waiting messages are kept in memory (one backend instance) and are lost on a restart;
  - a routine completed by the other person ("Lea hat Bad putzen erledigt");
  - a routine handed to you by rotation or assignment ("Du bist dran: Bad putzen");
  - the other person joins or leaves the household.
- The data of a message is `{ module: "shopping" | "household", id? }`, the app opens the matching screen from it.
- Needs once, by hand: FCM credentials for `com.ownmanagement.app` uploaded to EAS (`eas credentials`) and a new dev build of the app. Without them the app cannot get a push token and nothing is sent.

Manual checks against a local backend with two accounts: create invite, preview, join; a third account gets 409; expired and used codes give 404; user B sees A's shared entries but never A's private ones, also not by direct id (404); switching to private as the non-creator gives 403; leave and rejoin; the last member leaving turns shared entries private for them.

## Nutrition

The Health module (calories, water, weight, goals). The folder and routes are called `nutrition` because `/api/health` is the health check. Health data is private and never shared with the household.

```http
GET    /api/nutrition/day/:day
POST   /api/nutrition/entries
PATCH  /api/nutrition/entries/:id
DELETE /api/nutrition/entries/:id
POST   /api/nutrition/entries/copy
DELETE /api/nutrition/day/:day/meals/:meal
POST   /api/nutrition/entries/canteen
POST   /api/nutrition/water
DELETE /api/nutrition/water/:id
GET    /api/nutrition/foods/search?q=&page=
GET    /api/nutrition/foods/barcode/:code
GET    /api/nutrition/foods/recent?limit=20
GET    /api/nutrition/foods/favorites
PUT    /api/nutrition/foods/:id/favorite
DELETE /api/nutrition/foods/:id/favorite
GET    /api/nutrition/foods/custom
POST   /api/nutrition/foods
PATCH  /api/nutrition/foods/:id
DELETE /api/nutrition/foods/:id
GET    /api/nutrition/combos
POST   /api/nutrition/combos
PATCH  /api/nutrition/combos/:id
DELETE /api/nutrition/combos/:id
POST   /api/nutrition/combos/:id/log
GET    /api/nutrition/profile
PUT    /api/nutrition/profile
GET    /api/nutrition/weight?from=&to=&limit=
PUT    /api/nutrition/weight/:day
DELETE /api/nutrition/weight/:day
GET    /api/nutrition/activity?from=&to=
PUT    /api/nutrition/activity/:day
GET    /api/nutrition/stats?from=&to=
```

- **Days** are `YYYY-MM-DD` strings in the phone's local time. The server never works out the day itself (it runs in UTC).
- **Foods** live in one table: about 150 basic foods (`basic-foods.json`, USDA FoodData Central, upserted at startup), Open Food Facts products (stored when they are logged, favorited, used in a combo or looked up by barcode) and own foods. Diary entries store a snapshot of the values, so history never changes when a food does.
- **Idempotency:** every create (entry, canteen entry, water, combo log) carries a `clientId` from the app. A replayed offline operation returns the stored entry instead of creating a second one.
- `GET /day/:day` returns goal, activity, meals with entries, water and totals in one call (diary, Heute widget and homescreen widgets).
- **Search** returns own and basic foods first, then Open Food Facts (`{ items, hasMore, offError }`). An Open Food Facts product that is not stored has `id: null` and an `offCode`; use `offCode` (or `off:<code>` for favorites) to log it.
- **Goals** (`goals.ts`): Mifflin-St Jeor BMR times the activity factor (1.2, 1.5, 1.7, 1.9), minus or plus the weekly rate times 7700 / 7 for LOSE and GAIN, at least 1200 kcal, rounded to 10. `kcalOverride` wins. Without body data the goal is 2000 kcal and `computed.missing` lists what is missing. The day budget adds the active kcal when `addActivityKcal` is set. The hot day water bonus is added by the app (it owns the location).
- **Steps**: the profile keeps `stepGoal` (default 10000), `stepLengthCm` (null: 41.5 % of the height, else 72 cm) and `stepGoalNotify`. The day sends `goal.steps`, `goal.stepLengthCm` and `goal.stepGoalNotify`. `GET /activity` lists `{ day, steps, activeKcal }` of a range (both bounds required, at most 400 days), oldest first; days without data are left out.
- **Stats** return per day `{ kcal, goal, waterMl, protein, carbs, fat, inGoal }`, averages and the streak counted back from `to`. A day is in goal between 90 % and 105 % of its budget.
- **Open Food Facts:** search runs on `search.openfoodfacts.org` (the cgi search needs an account), products on `world.openfoodfacts.org`. Searches are cached for 24 hours, products for 7 days, at most 8 searches and 90 product reads per minute, 9 second timeout. Data is ODbL: the app shows "Daten von Open Food Facts".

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
