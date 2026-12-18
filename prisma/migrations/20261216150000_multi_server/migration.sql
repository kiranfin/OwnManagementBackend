-- CreateTable
CREATE TABLE "Server" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "short" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT 'blue',
    "provider" TEXT,
    "location" TEXT,
    "address" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "agentTokenHash" TEXT,
    "agentVersion" TEXT,
    "lastSeenAt" TIMESTAMP(3),
    "info" JSONB,
    "trafficMonth" TEXT,
    "trafficInBytes" BIGINT NOT NULL DEFAULT 0,
    "trafficOutBytes" BIGINT NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Server_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServerSample" (
    "serverId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "cpu" DOUBLE PRECISION,
    "memUsed" DOUBLE PRECISION,
    "memTotal" DOUBLE PRECISION,
    "diskUsed" DOUBLE PRECISION,
    "diskTotal" DOUBLE PRECISION,
    "netIn" DOUBLE PRECISION,
    "netOut" DOUBLE PRECISION,
    "load1" DOUBLE PRECISION,

    CONSTRAINT "ServerSample_pkey" PRIMARY KEY ("serverId","at")
);

-- CreateTable
CREATE TABLE "ServiceUptimeDay" (
    "serviceId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "checks" INTEGER NOT NULL DEFAULT 0,
    "okChecks" INTEGER NOT NULL DEFAULT 0,
    "slowChecks" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ServiceUptimeDay_pkey" PRIMARY KEY ("serviceId","day")
);

-- CreateIndex
CREATE UNIQUE INDEX "Server_agentTokenHash_key" ON "Server"("agentTokenHash");

-- CreateIndex
CREATE INDEX "ServerSample_at_idx" ON "ServerSample"("at");

-- CreateIndex
CREATE INDEX "ServiceUptimeDay_day_idx" ON "ServiceUptimeDay"("day");

-- AddForeignKey
ALTER TABLE "ServerSample" ADD CONSTRAINT "ServerSample_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "Server"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceUptimeDay" ADD CONSTRAINT "ServiceUptimeDay_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "MonitoredService"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Everything that was monitored until now ran on the one machine of the backend: it becomes the first server.
INSERT INTO "Server" ("id", "name", "short", "color", "sortOrder", "updatedAt")
VALUES ('server-1', 'Server 1', 'S1', 'blue', 0, CURRENT_TIMESTAMP);

-- AlterTable
ALTER TABLE "MonitoredService" ADD COLUMN "serverId" TEXT;
UPDATE "MonitoredService" SET "serverId" = 'server-1';
ALTER TABLE "MonitoredService" ALTER COLUMN "serverId" SET NOT NULL;

-- CreateIndex
CREATE INDEX "MonitoredService_serverId_idx" ON "MonitoredService"("serverId");

-- AddForeignKey
ALTER TABLE "MonitoredService" ADD CONSTRAINT "MonitoredService_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "Server"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The 30 day bars start with the 7 days of checks that exist. Days are cut in Europe/Berlin like APP_TIME_ZONE's default.
INSERT INTO "ServiceUptimeDay" ("serviceId", "day", "checks", "okChecks", "slowChecks")
SELECT "serviceId",
       (("checkedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Berlin')::date,
       COUNT(*)::int,
       COUNT(*) FILTER (WHERE "ok")::int,
       COUNT(*) FILTER (WHERE "ok" AND "slow")::int
FROM "ServiceCheck"
GROUP BY 1, 2;

-- Dismissed discoveries are per server now.
UPDATE "DismissedDiscovery" SET "key" = 'server-1:' || "key";
