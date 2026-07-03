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
