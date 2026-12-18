-- No default server: every server that never had an agent goes, with its backends, checks, samples and uptime days
-- (all of them cascade). The ignored discoveries are keyed by server id and are removed first.
DELETE FROM "DismissedDiscovery" AS d
USING "Server" AS s
WHERE s."machineIdHash" IS NULL
  AND s."agentTokenHash" IS NULL
  AND d."key" LIKE s."id" || ':%';

DELETE FROM "Server" WHERE "machineIdHash" IS NULL AND "agentTokenHash" IS NULL;

-- Open codes have no name and address and would be many use, they are replaced by named single use codes.
DELETE FROM "ServerConnectCode" WHERE "serverId" IS NULL;

-- AlterTable
ALTER TABLE "ServerConnectCode" ADD COLUMN     "address" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "failReason" TEXT,
ADD COLUMN     "name" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "resolved" TEXT[],
ADD COLUMN     "stage" TEXT NOT NULL DEFAULT 'open';

-- A bound code ("Erneut verbinden") that is still around belongs to a server that enrolled, it shows that server's name.
UPDATE "ServerConnectCode" AS c
SET "name" = s."name", "address" = COALESCE(s."address", ''), "resolved" = ARRAY[]::TEXT[]
FROM "Server" AS s
WHERE c."serverId" = s."id";

ALTER TABLE "ServerConnectCode" ALTER COLUMN "address" DROP DEFAULT,
ALTER COLUMN "name" DROP DEFAULT;
