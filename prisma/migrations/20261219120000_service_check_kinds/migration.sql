-- A backend is no longer only a web address: it has a kind (http, minecraft, tcp, systemd, docker). The column
-- "healthUrl" keeps its name and now holds the target of every kind, so nothing moves.
ALTER TABLE "MonitoredService" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'http';
ALTER TABLE "MonitoredService" ADD COLUMN "options" JSONB;
ALTER TABLE "ServiceCheck" ADD COLUMN "details" JSONB;
