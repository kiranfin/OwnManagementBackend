-- AlterTable
ALTER TABLE "Server" ADD COLUMN     "connectCodeId" TEXT,
ADD COLUMN     "machineIdHash" TEXT;

-- CreateTable
CREATE TABLE "ServerConnectCode" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "serverId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "maxUses" INTEGER NOT NULL,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServerConnectCode_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ServerConnectCode_codeHash_key" ON "ServerConnectCode"("codeHash");

-- CreateIndex
CREATE INDEX "ServerConnectCode_userId_idx" ON "ServerConnectCode"("userId");

-- CreateIndex
CREATE INDEX "ServerConnectCode_serverId_idx" ON "ServerConnectCode"("serverId");

-- CreateIndex
CREATE INDEX "Server_connectCodeId_idx" ON "Server"("connectCodeId");

-- CreateIndex
CREATE UNIQUE INDEX "Server_userId_machineIdHash_key" ON "Server"("userId", "machineIdHash");

-- AddForeignKey
ALTER TABLE "Server" ADD CONSTRAINT "Server_connectCodeId_fkey" FOREIGN KEY ("connectCodeId") REFERENCES "ServerConnectCode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServerConnectCode" ADD CONSTRAINT "ServerConnectCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServerConnectCode" ADD CONSTRAINT "ServerConnectCode_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "Server"("id") ON DELETE CASCADE ON UPDATE CASCADE;

