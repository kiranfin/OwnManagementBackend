-- AlterTable
ALTER TABLE "WatchItem" ADD COLUMN     "autoSync" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "externalId" TEXT,
ADD COLUMN     "nextEpisodeAt" TIMESTAMP(3),
ADD COLUMN     "nextEpisodeLabel" TEXT,
ADD COLUMN     "syncedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "WatchEpisode" ADD COLUMN     "synced" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "WatchItem_autoSync_status_idx" ON "WatchItem"("autoSync", "status");

