# OwnManagementBackend

NestJS API of the [OwnManagement app](https://github.com/kiranfin/OwnManagementApp), with PostgreSQL and Prisma. Everyone hosts it for themselves: it stores todos, household routines, shopping lists, notes, birthdays, health data and more, reads weather, transit, canteen, news and calendar feeds for the app, monitors your servers and hands out updates of the Windows app.

Conventions are in `AGENTS.md`, changes per version in `CHANGELOG.md`.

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

### Configuration

Everything is set in `.env`, `.env.example` explains each value. `DATABASE_URL`, `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` are required, a module with an empty value is switched off.

| Variable | Used for |
| --- | --- |
| `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` | Lifetime of the tokens (`15m`, `7d`) |
| `ALLOW_REGISTRATION` | Allows new accounts, off by default |
| `PUBLIC_BASE_URL` | Invite links and the command that connects a server |
| `APP_TIME_ZONE` | Calendar steps of repeating things (`Europe/Berlin`) |
| `COC_API_URL`, `COC_APP_KEY`, `TT_API_URL` | Clash of Clans and Tischtennis |
| `STUDY_ALLOWED_HOSTS` | Lectures |
| `DESKTOP_RELEASE_TOKEN`, `DESKTOP_RELEASE_DIR` | Updates of the Windows app |
| `API_PORT` | Host port in production (`4002`) |
| `POSTGRES_PASSWORD` | Database password, production only |

## Deployment

`docker-compose.prod.yml` runs PostgreSQL and the API. The migrations are applied at every start.

1. Copy `.env.example` to `.env`, set `POSTGRES_PASSWORD`, two long random JWT secrets and `PUBLIC_BASE_URL`.
2. Start it with `docker compose -f docker-compose.prod.yml up -d --build`. The API listens on `127.0.0.1:4002`.
3. Put a reverse proxy with `https` in front. It has to forward `/api/` and `/join/`, pass `Host` and `X-Forwarded-Proto`, allow WebSocket upgrades on `/api/live` and, for Windows updates, take bodies of 100 MB.
4. For your account set `ALLOW_REGISTRATION=true`, run step 2 again, register in the app, then switch it off and run step 2 once more.

To update, pull and run step 2 again.

### Tests

```bash
npm test           # unit tests
npm run test:e2e   # e2e tests against the real API, needs npm run db:up
npm run lint       # ESLint with type aware rules, zero warnings allowed
```

The e2e tests use their own database `own_management_e2e` in the same Docker container (created on the first run), so the development data stays untouched. Point them elsewhere with `E2E_DATABASE_URL`; the database name must contain `e2e`. GitHub Actions runs typecheck, lint, unit tests, build, e2e tests and a Docker build on every push to `main` and `dev` and on pull requests (`.github/workflows/ci.yml`).

The API uses the global prefix `/api`. `GET /api/health` needs no login and answers `{ status, timestamp }` when the database is reachable.

## Auth

```http
POST /api/auth/register
POST /api/auth/login
POST /api/auth/refresh
POST /api/auth/logout
GET /api/auth/me
PATCH /api/auth/me
POST /api/auth/me/avatar
DELETE /api/auth/me/avatar
GET /api/users/:id/avatar
```

**Several devices.** Register and login start a session (`UserSession`, one per signed in device) and both tokens carry its id (`sid`). `POST /api/auth/refresh` replaces the refresh token of that session only and a used token is refused, `POST /api/auth/logout` ends only the session of the access token. Expired sessions of the user are removed on login. A refresh token from before sessions (stored in `User.refreshTokenHash`) is accepted once and becomes a session, so nobody is signed out by the update. Run `npm run prisma:deploy` for the migration `20261228230000_user_sessions`.

`PATCH /api/auth/me` sets the display name (`{ "displayName": "Lea" }`, 1 to 40 characters), which the other household member sees, and `pushSharedEnabled` (`true` by default) for push messages about the other member's changes. Both fields are optional, the response is the user with both.

**Profile picture.** `POST /api/auth/me/avatar` takes a multipart upload (field `file`, JPEG, PNG or WebP, up to 2 MB; the app sends a 256 px square JPEG) and answers the user. `DELETE /api/auth/me/avatar` removes it and answers the user. The user, every `PersonRef` (todo, routine, market entries) and the household members carry `avatarUrl` (`/api/users/<id>/avatar?v=<ms>`, the query changes with every new picture so clients reload). `GET /api/users/:id/avatar` answers the bytes with `Cache-Control: private, max-age=86400` for the user and for members of the same household, 404 for everyone else and for users without a picture (the same answer, so it does not reveal who has one). The bytes live in `UserAvatar` (one row per user, deleted with the user); run `npm run prisma:deploy` for the migration `20261220090000_user_avatar`.

`/api/auth/logout` and `/api/auth/me` require an access token:

```txt
Authorization: Bearer <accessToken>
```

`POST /api/auth/register` only works while `ALLOW_REGISTRATION=true`, otherwise it answers 403. Keep it off and switch it on just long enough to create an account. `POST /api/auth/login` allows 20 tries per IP in ten minutes, then 429.

## Clash of Clans and Tischtennis

The app only knows this backend. The two other backends are configured here, so their addresses and the CoC key never end up in the app:

| Variable | Meaning |
| --- | --- |
| `COC_API_URL` | Address of the CoC Tracker backend |
| `COC_APP_KEY` | Its `APP_KEY`, sent as `X-App-Key` |
| `TT_API_URL` | Address of the MyTTR Tracker backend |

`GET /api/coc/v1/...` (players, clan war, CWL) and `GET /api/tischtennis/...` (club search, teams, schedule) need a login and pass the answer through. A backend that is not set answers 503 with `{ "error": { "code": "notConfigured" } }`. A refused key answers 502, never 401.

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
PATCH /api/todos/:id/skip
POST /api/todos/:id/subtasks
PATCH /api/todos/subtasks/:id
DELETE /api/todos/subtasks/:id
PUT /api/todos/:id/subtasks/order
```

`GET /api/todos` supports `status`, `area`, `priorityLane`, `categoryId`, `from`, and `to` query filters.

Every todo answer carries `subtasks` (ordered by `position`). `PATCH` only changes the fields that are sent, `null` clears one.

**Repeating todos.** `recurrenceType` (`DAILY`, `WEEKLY`, `MONTHLY`, `YEARLY`, `CUSTOM_INTERVAL` with `recurrenceInterval` in days), `recurrenceWeekdays` (1 = Monday to 7 = Sunday, only for `WEEKLY`, empty means every 7 days) and `recurrenceUntil` turn a todo into a series. A repeating todo needs `startAt` (400 otherwise). Only the open occurrence exists, editing it edits the series, `seriesId` is the id of the first one. Calendar steps run in `APP_TIME_ZONE` (default `Europe/Berlin`), so a 10:00 todo stays at 10:00 across a daylight saving change, and a monthly todo on the 31st lands on the last day of shorter months and returns to the 31st.
- `PATCH /api/todos/:id/complete` marks the todo done and creates the next occurrence in the same transaction (first rule date after the scheduled start that is later than now, end and reminder keep their distance, the subtasks are copied unchecked, nothing after `recurrenceUntil`). The answer is the completed todo plus `next` (the new todo, or `null` when the todo does not repeat or the series ended).
- `PATCH /api/todos/:id/reopen` also deletes the follow-up created from it while that one is still open, so undo works.
- `PATCH /api/todos/:id/skip` does the same as complete but deletes the current occurrence. Answer `{ success, next }`. 400 for todos that do not repeat.
- `DELETE /api/todos/:id?series=true` ends the series: the open occurrence is deleted, done ones stay as history.

**Subtasks.** `POST /api/todos` accepts `subtasks: string[]`. Up to 30 per todo, titles up to 200 characters. `POST /api/todos/:id/subtasks` `{ title }`, `PATCH /api/todos/subtasks/:id` `{ title?, done? }`, `DELETE /api/todos/subtasks/:id`, `PUT /api/todos/:id/subtasks/order` `{ ids }` (every subtask id of the todo, new order, answers the list). All of them are scoped through the todo's owner.

`POST /api/todos` accepts an optional `externalKey` when the app takes over an entry from the device calendar (Samsung Calendar). The key is unique per user, so a second takeover of the same entry returns the existing todo, and the app hides calendar entries whose key already belongs to a todo.

## Birthdays

`GET/POST /api/birthdays`, `PATCH/DELETE /api/birthdays/:id`. A birthday has `name`, `day`, `month`, an optional `year` and `note`, and `leadDays` for the early reminder (`null` = the app's default, `0` = none, up to 30). Every answer carries `giftIdeas` ordered by `position`.
- Gift ideas: `POST /api/birthdays/:id/gifts` `{ title, note?, url?, priceCents? }` (up to 50 per person, `url` must be http or https), `PATCH /api/birthdays/gifts/:id` (the same fields plus `done`, `null` clears note, url and price, `doneAt` is set with `done`), `DELETE /api/birthdays/gifts/:id`, `DELETE /api/birthdays/:id/gifts?done=true` removes the bought ideas.
- `POST /api/birthdays/import` `{ entries: [{ name, day, month, year? }] }` takes 1 to 200 people at once, for example from the phone's contacts. A person that exists already (same name ignoring case, day and month, also within the list) is skipped. Answer `{ created, skipped, invalid }`, `invalid` counts dates that do not exist (30 February).
- All of it is scoped through the owner of the birthday.

## Uni

Timetable, exams and submission deadlines from the personal iCal feeds of C@MPUS and ILIAS (Uni Stuttgart). All routes are under `/api/uni` and scoped to the user.
- Setup (done in the app, never paste the links anywhere else): in C@MPUS open the calendar export and copy the subscription link (host `campus.uni-stuttgart.de`). In ILIAS open the calendar, choose "Subscribe", take the personal feed with an unlimited link and copy it (host `ilias3.uni-stuttgart.de`, path `calendar.php`, with a `token`). The link is the only credential: the server stores it, never logs or returns it, and only talks to these two hosts (no redirects, 2 MB, 15 s).
- `GET /api/uni/feeds` lists the feeds with `{ source, host, urlHint, lastSuccessAt, lastError, lastEventCount, failingSince }`. `PUT /api/uni/feeds/:source` (`CAMPUS` or `ILIAS`) `{ url }` validates, saves and syncs at once, answers with that feed. `DELETE` removes the feed and keeps todos and dates. `POST /api/uni/sync` syncs all feeds, 429 within 5 minutes after the last sync.
- A timer syncs every feed that was not tried for 4 hours. A feed that fails, is not a calendar or is suddenly empty changes nothing and only records `lastError`. After 24 hours of failures the user gets one push saying that the Uni sync does not work.
- C@MPUS dates become courses (by the stable course id, an exam joins the lecture of the same title) and dates (past dates stay). ILIAS entries of the last 14 days become objects (`exc:4663205`) with a suggested course (`SURE` or `GUESS`; a sure suggestion is assigned when `autoAssign` is on). Submission deadlines (entries ILIAS marks as such in their title) become todos (`externalKey ilias:<UID>`, area UNI, lane UNI_WORK, reminder from the settings). A changed title or time updates the todo, its status is never touched, a vanished open deadline gets `sourceMissingAt`. Every exam date (C@MPUS, promoted from ILIAS or added by hand) also becomes a todo (`externalKey exam:<uid>`, title `<title>` plus the German word for exam, start and end of the exam, the room as note, area UNI, lane UNI_WORK, reminder from the settings), kept in line after every sync and every exam change: a moved exam moves the todo, a vanished exam deletes the open todo, a title or time the user edited stays. These todos are no submissions and are not counted in `deadlineCount` or `deadlines` of Today. A deadline relative to the course start (year 1970 in the feed) gets no todo, the course shows the flag `RELATIVE_DEADLINE`. New deadlines after the first sync send a push (Android channel `uni`).
- `GET/PATCH /api/uni/settings` `{ autoAssign, reminder (EVENING_BEFORE | DAY_BEFORE | THREE_HOURS | OFF), pushNewDeadline, pushSyncProblem }`.
- `GET /api/uni/courses`: courses with `abbreviation, color` (`BLUE`, `PLUM`, `AMBER`, `TEAL`, `RED`, `STONE`, `GREEN` or any `#RRGGBB`), `kinds, slots, exam, deadlineCount, openDeadlineCount, iliasObjects, flags` (`NO_DEADLINES_FROM_ILIAS`, `RELATIVE_DEADLINE`, `NO_EXAM`). `PATCH /api/uni/courses/:id` `{ title (1 to 120 characters), abbreviation (1 to 4 characters), color, noDeadlines, archived }`. `POST /api/uni/courses/:id/merge` `{ intoId }` folds a course (for example the exercise that C@MPUS lists next to its lecture) into another one: dates, ILIAS objects and submissions move over, the course is deleted, and the target remembers its C@MPUS id and title (`mergedCampusIds`, `mergedNormTitles`) so the next sync keeps filling the target. A rename never changes the matching title. `POST /api/uni/courses` `{ title, abbreviation?, color? }` adds a course by hand (a deleted course with the same title comes back, a duplicate is a 400). `POST /api/uni/courses/:id/exams` `{ startAt, endAt, location? }` adds an exam by hand (uid `manual:<uuid>`, kind EXAM, marked as edited; the sync never lists or deletes such dates) and answers with the course. `DELETE /api/uni/courses/:id` deletes it: its dates go, its ILIAS objects wait for a course again, its todos stay without one. A course that came from C@MPUS is only hidden (`archivedAt`), so the next sync does not create it again and skips its dates.
- `GET /api/uni/events?from&to` (ISO times, at most 62 days) answers `{ events, examCandidates }`, events carry the course tile and the ILIAS session `topic`. `PATCH /api/uni/events/:id` `{ kind: "EXAM" }`, `{ dismissed }`, or for an exam `{ startAt, endAt, location }` (an edit is remembered, the sync keeps it; the end must be after the start). Editing the title or due time of an imported ILIAS todo through `PATCH /api/todos/:id` is remembered too (`sourceEditedAt`), the sync no longer overwrites those two.
- `GET /api/uni/ilias-links` lists the ILIAS objects to assign, `PUT /api/uni/ilias-links` `{ objectKeys, courseId | null, ignored }` assigns them (`assignedBy USER`) and moves their todos and dates.
- `GET /api/uni/today` for Today: `{ todayEvents, nextEvent, deadlines, nextExam, upcomingExams, openAssignments, status }`.
- `POST /api/todos` accepts `uniCourseId` (must be a course of the user) for a submission added by hand. Todo answers carry `uniCourseId` and `sourceMissingAt`.

## Lectures

The module "Lectures" shows which lectures of the own KiranfinStudy server are still unread, on the lecture dates of
the Uni module. All routes need the access token. Every route except the dates answers with the whole view
(`connection`, `courses`, `subjects` with `slots` and `undated` lectures). The read key is never returned.

| Route | Does |
| --- | --- |
| `GET /api/lectures` | The stored view, never waits for Study |
| `POST /api/lectures/sync` | Reads Study (at most every 15 s), then the view. A failure is in `connection.lastError` |
| `PUT /api/lectures/connection` | `{ url, key }`, saved only when Study could be read |
| `DELETE /api/lectures/connection` | Removes the connection, the subjects and the lectures |
| `PATCH /api/lectures/subjects/:id` | `{ courseId?, mode? }`, `courseId: null` means no course, `mode` is `DATES` or `UNDATED` |
| `GET /api/lectures/subjects/:id/dates` | Lecture dates of the course in this semester |
| `PATCH /api/lectures/items/:id/pin` | `{ uid, carries? }` moves a lecture to another date, `uid: null` removes the pin |

Setup: list the host of the Study server in `STUDY_ALLOWED_HOSTS` (empty means nobody can connect) and set
`READ_API_KEY` on the Study server (backend 0.4.0 or newer). The lecture dates come from the C@MPUS events of kind
lecture, so a course C@MPUS lists as a seminar has none. A slot with `endAt: null` is a day from Study without a
C@MPUS date.

## Dashboard

```http
GET /api/dashboard/today
```

The Today dashboard requires an access token and returns the open todos by lane (with overdue and due today), the routines due today and overdue that are yours to do, a shopping preview (five markets with five open items each) and up to ten pinned notes. The `integrations` fields are always `null`, the app loads those modules from their own routes.

## Weather

```http
GET /api/weather/forecast?latitude=48.7758&longitude=9.1829&forecastHours=48
GET /api/weather/locations/search?query=Stuttgart
```

Weather endpoints require an access token. The backend proxies Open-Meteo and normalizes current conditions, hourly forecasts, daily summaries, UV index, precipitation, wind, and weather labels so the app never talks to the external weather provider directly. Forecasts are cached in memory for 10 minutes per place (coordinates rounded to two decimals) and forecast length.

## Canteen

```http
GET /api/canteen/locations
GET /api/canteen/menu?locationId=&date=
GET /api/canteen/upcoming?locationId=&date=
```

Menus of the canteens of the Studierendenwerk Stuttgart, read from its MaxManager pages and cached for 30 minutes. `upcoming` answers the next day with a menu from `date` on, looking at most 10 days ahead. All routes need an access token.

## News

```http
GET /api/news?feed=top
GET /api/news/article?url=
```

Headlines and articles of the Tagesschau API, an article comes as simple blocks. Feeds are cached for 15 minutes, articles for an hour, and the backend keeps to an hourly request budget. Both routes need an access token.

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

Household tasks support `DAILY`, `WEEKLY`, `MONTHLY`, `YEARLY`, and `CUSTOM_INTERVAL` recurrence (shared rules in `src/common/recurrence.ts`). Completing a task sets `lastCompletedAt` and `lastCompletedById`, calculates the next `nextDueAt` and adds a history entry. `GET /api/household/:id/completions` returns the history newest first as `{ id, completedAt, user: { id, displayName } | null }[]`; for the next page send the id of the last entry as `cursor`.

Every task response has `householdId`, `shared`, `assignee` (`{ id, displayName }` or null for both), `rotate` and `lastCompletedBy`. See "Shared household" below for sharing, assignment and rotation.

## Watchlist

Movies, series and anime with seasons and episodes (`/api/watchlist`, entries, `seasons/:id`, `episodes/:id`, `genres`, `import`, `:id/cover`). `GET /api/watchlist/lookup?q=` searches IMDb (movies), TVMaze (series) and AniList (anime) without a key, `lookup/details` adds genres and the release date of a picked movie.

**Sync.** An entry keeps the id of the picked result in `externalId` (`TVMAZE:44933`, `ANILIST:21`, `IMDB:tt0111161`, accepted by `POST /api/watchlist`, which syncs the new entry before it answers; if the source is down the entry is still created and the timer retries). The id must fit the media type (series TVMaze, anime AniList, movie IMDb), 400 otherwise.
- `POST /api/watchlist/:id/link` `{ externalId, mediaType?, platform?, releaseDate?, totalEpisodes?, genres?, coverUrl? }` sets or changes the id of an older entry and syncs at once. The app sends the picked search result and the entry takes it over like a new entry would: the media type is switched to the result's first, then platform, release date (a day like `2020-05-01` is fine), total episodes, genres and cover are overwritten with what the result has (an uploaded cover is deleted, fields the result lacks stay). Title, notes, status, rating, progress and watched episodes are never touched. Genres of an IMDb result are read from the lookup details when the app did not send them, a failing genre lookup is logged and the link still works.
- `POST /api/watchlist/:id/sync` syncs now (a second call within a minute answers the entry without asking the source). 400 without a link, 502 when the source is down. Both answer the entry with seasons and episodes.
- Series: TVMaze `/shows/:id/episodes` (season, number, title, air time). Anime: AniList upcoming episodes with air time plus the aired ones without a date (none for long runners above 200 episodes), always season 1. Movies: the release date while it is unknown or still ahead.
- Merge rules: episodes are matched by season and number. New ones are created with `synced: true`, only `synced` episodes get title and date updated, manual episodes are never touched, `watched` is never changed and nothing is deleted. `totalEpisodes` follows the source, `nextEpisodeAt` and `nextEpisodeLabel` (German labels for episode 7, or season 2 episode 7) name the next episode that airs.
- A timer ticks hourly and syncs every entry with `externalId`, `autoSync` (switch it with `PATCH`) and the status PLANNED, WATCHING or PAUSED that was not synced for 12 hours, one entry every 2.5 seconds (TVMaze allows 20 calls per 10 seconds, AniList 30 per minute). An error is logged per entry and does not stop the round. The timer does not run in the e2e tests.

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
# Lecture notes

## Math

- Hand in sheet 3
- [ ] Revise the definitions

| Topic | Status |
| --- | --- |
| Linear algebra | open |
| Analysis | done |

![Blackboard](https://example.com/blackboard.jpg)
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
PUT /api/shopping-lists/order
DELETE /api/shopping-lists/:id/items?checked=true
POST /api/shopping-lists/:id/items/restore
```

Shopping lists and items require an access token. Open shopping items appear in the Today dashboard shopping preview. `order` takes `{ ids }` and sets the order of the markets, `DELETE .../items` empties a market (with `checked=true` only the checked items), `restore` brings deleted items back in their old order for undo.

Market responses have `householdId` and `shared`, item responses have `createdBy`, `checkedBy` (`{ id, displayName }` or null) and `checkedAt`. `PATCH /api/shopping-lists/:id` accepts `shared`.

## Shared household

Two people can share routines (Household) and markets (Shopping). They form a household group.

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
- `GET /api/households/invites/:code` returns `{ inviterName, expiresAt }` so the joining person can check the code. 404 (code invalid or expired) for unknown, used or expired codes.
- `POST /api/households/join` with `{ "code": "ABC234" }` (case insensitive) adds the user. Preview and join together allow 10 attempts per user and 10 minutes (in memory, one backend instance), then 429 (too many attempts, wait a few minutes)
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
  - items added to a shared market: one message per person and market, sent 2 minutes after the last item (in German, "Lea added 3 entries to Rewe", one item: "Lea added milk to Rewe"). The waiting messages are kept in memory (one backend instance) and are lost on a restart;
  - a routine completed by the other person ("Lea completed Clean the bathroom");
  - a routine handed to you by rotation or assignment ("Your turn: Clean the bathroom");
  - the other person joins or leaves the household.
- The data of a message is `{ module: "shopping" | "household", id? }`, the app opens the matching screen from it.
- Needs once, by hand: FCM credentials for `com.ownmanagement.app` uploaded to EAS (`eas credentials`) and a new dev build of the app. Without them the app cannot get a push token and nothing is sent.

Manual checks against a local backend with two accounts: create invite, preview, join; a third account gets 409; expired and used codes give 404; user B sees A's shared entries but never A's private ones, also not by direct id (404); switching to private as the non-creator gives 403; leave and rejoin; the last member leaving turns shared entries private for them.

## Nutrition

The Health module (calories, water, weight, goals, steps, sleep, toothbrushing). The folder and routes are called `nutrition` because `/api/health` is the health check. Health data is private and never shared with the household.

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
GET    /api/nutrition/sleep?from=&to=
PUT    /api/nutrition/sleep/:day
DELETE /api/nutrition/sleep/:day
GET    /api/nutrition/brushing?from=&to=
POST   /api/nutrition/brushing
DELETE /api/nutrition/brushing/:id
GET    /api/nutrition/stats?from=&to=
```

- **Days** are `YYYY-MM-DD` strings in the phone's local time. The server never works out the day itself (it runs in UTC).
- **Foods** live in one table: about 150 basic foods (`basic-foods.json`, USDA FoodData Central, upserted at startup), Open Food Facts products (stored when they are logged, favorited, used in a combo or looked up by barcode) and own foods. Diary entries store a snapshot of the values, so history never changes when a food does.
- **Idempotency:** every create (entry, canteen entry, water, combo log, brushing) carries a `clientId` from the app. A replayed offline operation returns the stored entry instead of creating a second one.
- `GET /day/:day` returns goal, activity, meals with entries, water and totals in one call (diary, Today widget and homescreen widgets).
- **Search** returns own and basic foods first, then Open Food Facts (`{ items, hasMore, offError }`). An Open Food Facts product that is not stored has `id: null` and an `offCode`; use `offCode` (or `off:<code>` for favorites) to log it.
- **Goals** (`goals.ts`): Mifflin-St Jeor BMR times the activity factor (1.2, 1.5, 1.7, 1.9), minus or plus the weekly rate times 7700 / 7 for LOSE and GAIN, at least 1200 kcal, rounded to 10. `kcalOverride` wins. Without body data the goal is 2000 kcal and `computed.missing` lists what is missing. The day budget adds the active kcal when `addActivityKcal` is set. The hot day water bonus is added by the app (it owns the location).
- **Steps**: the profile keeps `stepGoal` (default 10000), `stepLengthCm` (null: 41.5 % of the height, else 72 cm) and `stepGoalNotify`. The day sends `goal.steps`, `goal.stepLengthCm` and `goal.stepGoalNotify`. `GET /activity` lists `{ day, steps, activeKcal }` of a range (both bounds required, at most 400 days), oldest first; days without data are left out.
- **Sleep**: one `SleepNight` per wake day (`day`), `GET /sleep` lists `{ day, bedAt, wakeAt, asleepMin, awakeMin, awakenings, source, stages, preSleepMin, preSleepApps, firstApp, phoneBedAt, phoneWakeAt, confidence, ignored, corrected }` of a range (both bounds required, at most 400 days, oldest first). The app works the night out from phone usage (`source` `PHONE`), takes a Health Connect session when a watch wrote one (`HEALTH_CONNECT`) or stores the user's own times (`MANUAL`). `PUT /sleep/:day` is an upsert that answers the stored night; it keeps the stored one when the user corrected or ignored it (`corrected`, an ignored night counts as corrected), when a phone estimate arrives for a Health Connect night, and on a replay of the same `clientId` (`sleep/sleep-merge.ts`). `phoneBedAt` and `phoneWakeAt` hold what the phone worked out alone, sent along with a watch night or a correction, so the app can compare both (null without). `DELETE` removes the night, so the next sync may detect it again. Only summaries are stored, never the raw usage events. The profile has `sleepGoalMin` (default 480), `sleepLatencyMin` (default 0, subtracted from a phone night by the app) and `sleepSource` (`AUTO`, `PHONE`, `WATCH`).
- **Brushing**: one `BrushingSession` per brushing, `day` comes from the app (before 05:00 counts for the day before). `GET /brushing` lists `{ id, clientId, day, startedAt, durationSec, source, highPressureSec, lowPressureSec, avgPressureMn, maxPressureMn, mode, batteryEnd }` of a range (both bounds required, at most 400 days, oldest first), without deleted ones. `source` is `BRUSH` (read from the toothbrush by the app) or `MANUAL` (pressure values null). `POST /brushing` answers `{ session, replacedId }`: a known `clientId` only takes over a longer duration with its pressure values (the brush can report a session again after it went on), and `session` is null when the user deleted it before. A new session of the brush deletes the closest typed entry that starts within 15 minutes of it and names it in `replacedId` (`brushing/brushing-merge.ts`). `DELETE /brushing/:id` only sets `deletedAt`, so the brush cannot bring the session back. The profile has `brushGoalSec` (default 120) and `brushPerDay` (default 2).
- **Stats** return per day `{ kcal, goal, waterMl, protein, carbs, fat, inGoal }`, averages and the streak counted back from `to`. A day is in goal between 90 % and 105 % of its budget.
- **Open Food Facts:** search runs on `search.openfoodfacts.org` (the cgi search needs an account), products on `world.openfoodfacts.org`. Searches are cached for 24 hours, products for 7 days, at most 8 searches and 90 product reads per minute, 9 second timeout. Data is ODbL: the app names Open Food Facts as the source.

## Desktop (updates of the Windows app)

The installers of the Windows app lie in `DESKTOP_RELEASE_DIR` (default `data/desktop`, in production a volume). The newest three are kept, there is no database table.

- `GET /api/desktop/update?current_version=0.31.6` (login): `204` when up to date, else `{ version, notes, pub_date, url, signature }` for the Tauri updater
- `GET /api/desktop/download/:file` (login): the installer of a release
- `POST /api/desktop/releases` (`Authorization: Bearer <DESKTOP_RELEASE_TOKEN>`): multipart with `file` (at most 100 MB), `version`, `signature` and optional `notes`. A release of the same version is replaced. `503` while no token is set

The reverse proxy has to take request bodies of that size (nginx: `client_max_body_size 100m;`). The app only installs a file with a valid signature of the updater key, the backend does not check it.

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

Every account can connect its own servers (as many as it likes), one `om-agent` on each. The agent measures the machine and checks the backends on it, and pushes the values to this backend (no open port on the server, it also works behind NAT). The backend never calls an agent.

```http
GET /api/server/overview
POST /api/server/connect/check
POST /api/server/connect
GET /api/server/connect/:connectId
DELETE /api/server/connect/:connectId
PATCH /api/server/servers/:id
DELETE /api/server/servers/:id
PUT /api/server/servers/order
GET /api/server/servers/:id/metrics?range=1h|24h|7d
GET /api/server/servers/:id/discovered
POST /api/server/discovered/dismiss
GET /api/server/services
POST /api/server/services
POST /api/server/services/bulk
POST /api/server/services/test
PATCH /api/server/services/:id
DELETE /api/server/services/:id
POST /api/server/services/:id/check
```

All routes need a login and only see the servers of the signed in user, together with their backends, history and findings. The id of someone else's server or backend answers 404. A user can read nothing of another account, and the backend never calls a URL given by a user: the health checks run on the agent of that user's own machine.

- **Overview:** `GET /api/server/overview` is the one call for the module page and the Today tile: `servers` (name, tag, provider, location, agent state with `sharedWithOtherAccounts` (the agent also reports for another account, only that fact), host info, live values, month traffic, counts), `services` (with `serverId`), `summary`, 30 `days` for the status bars and `lastIncidentAt`. Server names, provider and location are free text, nothing is tied to one provider.
- **Connect a server:** the app first asks `POST /api/server/connect/check { address }` for what it should show under the address field: `{ kind, normalized, resolved, private, found }`. `kind` is `ipv4`, `ipv6`, `hostname` or `invalid` (ports, schemes and paths are not accepted), a host name is resolved with DNS only (3 s limit), the backend never connects to the address. Then `POST /api/server/connect { name, address }` answers `{ connectId, code, command, expiresAt }`: the command is `curl -fsSL <address>/api/agent/i/<code> | sudo bash`, the code has 8 characters (`7KQ4-MZ2P`, no `0 O 1 I L`), it is single use and valid 60 minutes. A new command with the same name replaces the old one, other names live side by side. With `{ serverId }` ("Reconnect") it belongs to that server (name and address come from it) and gives it a new token. The address is `PUBLIC_BASE_URL`, or the address of the request when it is not set (the reverse proxy must pass `Host` and `X-Forwarded-Proto`, `trust proxy` is set to 1). A proxy that serves the backend under a prefix needs `PUBLIC_BASE_URL=https://example.com/ownmanagement`, because the request address does not know the prefix and the command would miss the route. Only the sha256 of a code is stored, someone else's `connectId` or `serverId` answers 404. Servers are only created this way, there is no form and no token to copy, and no server exists before its agent enrolled. Deleting a server also deletes its backends, history and dismissed finds.
- **Connect stages:** a command is `open`, then `started` (the script was fetched), `failed` (the script reported an error, the same command can be run again), `enrolled` (token handed out, a `discover` command is queued) and `reporting` (first report). `GET /api/server/connect/:connectId` answers `{ expiresAt, servers: [{ id, name }], stage, failReason, addressMatch }` as the fallback for polling. `failReason` is German text for a fixed set of keys (`no_root`, `no_systemd`, `unsupported_arch`, `node_download`, ...). `addressMatch` is `{ matches, from }` when the install came from another address than the entered public one (nothing to compare for a private address), it is kept in memory only. `GET /api/server/overview` has `pending: [{ connectId, name, address, expiresAt, stage }]`, the live commands no server used yet.
- **Cancel a command:** `DELETE /api/server/connect/:connectId` (204) withdraws a command in the stage `open`, `started` or `failed`. Someone else's or an unknown id answers 404, a command that is `enrolled` or `reporting` answers 409 (the server exists then and is removed as a server). The overview is pushed at once, also after `POST /api/server/connect`, so the waiting row appears and disappears without a poll. A script that runs after the cancel gets the usual "expired or unknown" answer.
- **Names of found services:** every found service has `name` and `nameSource` (`docker`, `package`, `env`, `systemd`, `health`, `path` or `port`, a missing field from agents before 1.3.0 is guessed). The agent takes the first usable name in this order: Docker label `ownmanagement.name` or container name, `name` of `package.json` (read through `/proc/<pid>/root<cwd>`, so `ProtectHome` does not hide it), `npm_package_name` or pm2 `name` from the process environment (only these two keys are read), the systemd service of the process (generic units like `user@1000.service`, `session-*.scope` and `pm2-*.service` are skipped), a short `name`, `service`, `app` or `title` field of the JSON health answer or the HTML `<title>`, the last folder of the script path or working directory that is not generic (`dist`, `src`, `home`, ...), else a German placeholder for "service on port N" with `nameSource: "port"`. Names are made readable (`tt-tracker` becomes `TT Tracker`).
- **Live socket:** `ws(s)://<address>/api/live`. The first message must be `{ "type": "auth", "token": "<access token>" }` within 5 seconds, the token never goes in the URL. The answer is `{ "type": "ready" }`, a bad token closes the socket with code 4401. Server events: `connect.progress { connectId, stage, failReason, addressMatch, server }` at once for every stage change and `server.overview { overview }` (the same body as `GET /api/server/overview`) after a report or a change, at most one per user and 5 seconds and only while that user has a socket open. The backend pings every 30 seconds and drops sockets that do not answer. The reverse proxy must pass WebSocket upgrades on `/api/live` (Caddy does by default, nginx needs `proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade"; proxy_http_version 1.1;`). Without a socket the app falls back to polling.
- **Enroll:** `GET /api/agent/i/<code>` (public, 20 tries per IP and 10 minutes, together with enroll and progress) serves the install script with address and code filled in and moves the command to `started`. A code that is unknown or expired gets a tiny script that prints the German reason and exits 1. `POST /api/agent/progress { code, stage: "failed", reason }` (public, same limit) lets the script say why it stopped. `POST /api/agent/enroll { code, machineId, existingToken?, info, hints }` (public, the code is the proof) trades the code for `{ serverId, name, token }`. The token belongs to the agent of the machine (`ServerAgent`, one per machine), a server (one per account and machine) points to it. The script sends `existingToken` (the `OM_TOKEN` of the old `agent.env`, only when its `OM_URL` is the same backend): an agent whose token matches is shared, so a second account gets a server of its own on the same agent instead of replacing it, and both stay online. Without a matching token only the same account on the same machine id (only its sha256 is stored) finds its agent again, a machine id alone never links to another account's agent. A bound code moves its server to the found agent (or a new one, the dead agent is removed when it has no server left) and leaves its name alone, else the account's server on that agent is reconnected, else a server is created with the entered name and address, the next free tag letters and color and the provider guessed from the DMI vendor or the Raspberry Pi model. The agent's token rotates on every enroll, all its servers keep working because the script writes it once. A bound code answers 409 when the account already has another server on that agent. An expired or used up code answers 410.
- **Bulk add:** `POST /api/server/services/bulk { serverId, items: [{ name, kind, target }] }` (1 to 20) adds the backends picked after connecting (source `discovered`) and answers the created ones. Targets the server already monitors (same kind and target) are skipped.
- **Kinds:** a backend is created with `{ serverId, name, kind, target, options?, expect?, timeoutMs? }`, `POST /services/test` takes the same without `name`. `kind` is `http` (`target` is an http or https URL, `expect` decides what counts as online), `minecraft` (`host:port`, a Server List Ping), `tcp` (`host:port`, connect only), `systemd` (unit name, `.service` is added by the agent) or `docker` (container name). A target that does not fit its kind answers 400 with a German reason. `options` are kept per kind, everything else is dropped: `http` `followRedirects` (default off) and `certWarnDays` (default 14, 0 is off), `minecraft` `trackPlayers` (default on, only the 24 hour history), `systemd` and `docker` `restartWarnPerHour` (default 3). The kind of a backend cannot be changed with `PATCH`. A service has `kind`, `target`, `options` (defaults filled in), `details` (what the newest check found: `players { online, max, sample }`, `version`, `motd`, `certExpiresAt`, `restarts`, `memoryBytes`, `activeSince`, `redirectedTo`), `warning` (`cert_expiring`, `full` or `restarting`) and `players24h` (Minecraft only, 24 hourly maxima, oldest first). Status `warning` means online with a warning, the overview counts it as slow. Kinds besides `http` need agent 1.4.0: an older agent is not told about them, their status is `unknown` with reason `agent_outdated`, and `test` and `check` answer 409 (agent too old).
- **Docker checks:** the agent reads the state of a container from two sources, the first that works wins. One: the Docker API, when the agent can reach it (`DOCKER_HOST` in `agent.env`, a read-only socket proxy, or a socket it may open). Two: Docker's own files, `<data-root>/containers/<id>/config.v2.json` (`data-root` from `/etc/docker/daemon.json`, default `/var/lib/docker`) with `Name`, `State.Running`, `StartedAt`, `RestartCount` and `State.Health`, plus the memory from the cgroup. Source two needs no new rights, only the `CAP_DAC_READ_SEARCH` the agent has anyway. The agent is never put in the `docker` group and never gets the socket, both are root equivalent. If neither source can be read the reason is `docker_unreadable`.
- **Agent:** `POST /api/agent/report` every 15 seconds (header `Authorization: Bearer <token>`, no JWT) with stats, check results and answers to commands. The answer lists the backends to check, `checkEverySeconds`, `discoverEverySeconds` and `latestVersion`. `GET /api/agent/commands` is a long poll (held up to 25 s) for `test`, `check` and `discover` requests of the app. `GET /api/agent/install.sh` (update and remove only, no code) and `GET /api/agent/bundle` are public (no secret inside) and serve the installer and the built agent from `agent/`. The agent source is in `agent/`, it is built by `npm run build` and shipped in the Docker image.
- **Install:** `curl -fsSL <address>/api/agent/i/<code> | sudo bash`, the command from the app. The script needs root and systemd. It uses Node 20 or newer when the server has one (not under `/home` or `/root`), else it downloads Node 22 for x64, arm64 or armv7l from nodejs.org into `/opt/om-agent/node` and checks the SHA256. It creates the system user `om-agent`, installs `/opt/om-agent`, runs `node index.js enroll <address> <code>` as root (reads `/etc/machine-id`, DMI vendor and product name or the Raspberry Pi model) which writes `/etc/om-agent/agent.env` (mode 600, a `DOCKER_HOST` line stays), then starts a systemd unit that runs as `om-agent` with `CAP_SYS_PTRACE` and `CAP_DAC_READ_SEARCH` (to map listening ports to processes), `NoNewPrivileges`, `ProtectSystem=strict` and `ProtectHome=yes`, and prints that it is connected under the server name. When the script stops (no root, no systemd, Node or agent download failed, enroll refused, service not running) it tells `POST /api/agent/progress` why with a reason key, best effort, so the app shows it. The agent scans for backends once right at its start and sends the result with its second report. `curl -fsSL <address>/api/agent/install.sh | sudo bash` updates an installed agent and keeps its connection, `... | sudo bash -s -- --remove` removes unit, files, user and the downloaded Node. For Docker discovery set `DOCKER_HOST` in `agent.env` to a read-only socket proxy, the agent user is not in the `docker` group. `API_PORT` (default 4002) is only the host port that `docker-compose.prod.yml` publishes.
- **History:** one `ServerSample` row per server and minute (mean of that minute's reports, CPU and RAM in percent, network in bytes per second), kept 7 days. `metrics?range=` buckets them: `1h` raw minutes, `24h` 15 minutes, `7d` 2 hours. Month traffic counters restart when the month changes.
- **Backend checks:** run by the agent on the server the backend belongs to, every 60 s, so `localhost` addresses and the "process missing" detection mean that machine (for `http`, `minecraft` and `tcp`). Results go to `ServiceCheck` (7 days) and `ServiceUptimeDay` (35 days, feeds the 30 day bars). A backend counts as offline after two failed checks in a row, or right away when its local port has no listening process. When the agent of its server was not seen for 3 minutes the status is `unknown` with reason `agent_offline`. `POST /services/test` and `/services/:id/check` wait up to 20 s for the agent and answer 504 (the agent on that server did not answer) otherwise.
- **Discovery:** the agent scans its machine every 2 minutes: listening ports from `/proc/net/tcp`, mapped to their process through `/proc/<pid>/fd`, tried on `/api/health`, `/health`, `/healthz`, `/status`. The process name and folder are only visible for processes of the agent's Linux user. When a Docker socket is reachable (`DOCKER_HOST` in `agent.env`, or `/var/run/docker.sock`), running containers with published ports are added too, with the labels `ownmanagement.name` and `ownmanagement.health`. Use a read-only socket proxy instead of mounting the socket directly. A listening port that does not speak HTTP gets one Server List Ping and becomes a `minecraft` find when it answers. The database ports 5432, 3306, 6379, 27017 and 11211 become `tcp` finds (named Postgres, MySQL, Redis, MongoDB, Memcached) and are never probed with HTTP. Running containers whose ports are found anyway are left out, the others become `docker` finds (from the Docker API, else from Docker's files). Units are not listed (too noisy), the form takes a unit name. The backend hides what is monitored already (by port, or by container name) and what was dismissed (keys are `<serverId>:port:<n>` and `<serverId>:docker:<name>`).
