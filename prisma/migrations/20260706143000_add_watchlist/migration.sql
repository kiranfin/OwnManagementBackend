CREATE TYPE "MediaType" AS ENUM ('ANIME', 'MOVIE', 'SERIES');

CREATE TYPE "WatchStatus" AS ENUM ('PLANNED', 'WATCHING', 'COMPLETED', 'PAUSED', 'DROPPED');

CREATE TABLE "WatchItem" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "mediaType" "MediaType" NOT NULL,
    "status" "WatchStatus" NOT NULL DEFAULT 'PLANNED',
    "platform" TEXT,
    "progress" INTEGER,
    "totalEpisodes" INTEGER,
    "rating" INTEGER,
    "notes" TEXT,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WatchItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "WatchItem_userId_status_idx" ON "WatchItem"("userId", "status");

CREATE INDEX "WatchItem_userId_mediaType_idx" ON "WatchItem"("userId", "mediaType");

ALTER TABLE "WatchItem" ADD CONSTRAINT "WatchItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
