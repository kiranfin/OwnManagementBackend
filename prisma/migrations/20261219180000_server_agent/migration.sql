-- CreateTable
CREATE TABLE "ServerAgent" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT,
    "machineIdHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServerAgent_pkey" PRIMARY KEY ("id")
);

-- One agent per existing server, with the server's id as agent id. Two rows of the same machine stay two agents, the
-- dead one heals on its next "Erneut verbinden".
INSERT INTO "ServerAgent" ("id", "tokenHash", "machineIdHash")
SELECT "id", "agentTokenHash", "machineIdHash" FROM "Server";

-- AlterTable
ALTER TABLE "Server" ADD COLUMN "agentId" TEXT;
UPDATE "Server" SET "agentId" = "id";
ALTER TABLE "Server" ALTER COLUMN "agentId" SET NOT NULL;

-- DropIndex
DROP INDEX "Server_agentTokenHash_key";
DROP INDEX "Server_userId_machineIdHash_key";

-- AlterTable
ALTER TABLE "Server" DROP COLUMN "agentTokenHash",
DROP COLUMN "machineIdHash";

-- CreateIndex
CREATE UNIQUE INDEX "ServerAgent_tokenHash_key" ON "ServerAgent"("tokenHash");

-- CreateIndex
CREATE INDEX "ServerAgent_machineIdHash_idx" ON "ServerAgent"("machineIdHash");

-- CreateIndex
CREATE INDEX "Server_agentId_idx" ON "Server"("agentId");

-- CreateIndex
CREATE UNIQUE INDEX "Server_userId_agentId_key" ON "Server"("userId", "agentId");

-- AddForeignKey
ALTER TABLE "Server" ADD CONSTRAINT "Server_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "ServerAgent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
