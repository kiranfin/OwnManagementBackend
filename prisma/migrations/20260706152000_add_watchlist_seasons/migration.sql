ALTER TABLE "WatchItem" ADD COLUMN "releaseDate" TIMESTAMP(3);

CREATE TABLE "WatchSeason" (
    "id" TEXT NOT NULL,
    "seasonNumber" INTEGER NOT NULL,
    "title" TEXT,
    "releaseDate" TIMESTAMP(3),
    "watchItemId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WatchSeason_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WatchEpisode" (
    "id" TEXT NOT NULL,
    "episodeNumber" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "releaseDate" TIMESTAMP(3),
    "watched" BOOLEAN NOT NULL DEFAULT false,
    "watchedAt" TIMESTAMP(3),
    "seasonId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WatchEpisode_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "WatchItem_userId_releaseDate_idx" ON "WatchItem"("userId", "releaseDate");

CREATE UNIQUE INDEX "WatchSeason_watchItemId_seasonNumber_key" ON "WatchSeason"("watchItemId", "seasonNumber");

CREATE INDEX "WatchSeason_watchItemId_idx" ON "WatchSeason"("watchItemId");

CREATE UNIQUE INDEX "WatchEpisode_seasonId_episodeNumber_key" ON "WatchEpisode"("seasonId", "episodeNumber");

CREATE INDEX "WatchEpisode_seasonId_watched_idx" ON "WatchEpisode"("seasonId", "watched");

ALTER TABLE "WatchSeason" ADD CONSTRAINT "WatchSeason_watchItemId_fkey" FOREIGN KEY ("watchItemId") REFERENCES "WatchItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WatchEpisode" ADD CONSTRAINT "WatchEpisode_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "WatchSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE;
