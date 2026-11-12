ALTER TABLE "WatchItem" ADD COLUMN "coverUrl" TEXT;

CREATE TABLE "WatchCover" (
    "watchItemId" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WatchCover_pkey" PRIMARY KEY ("watchItemId")
);

ALTER TABLE "WatchCover" ADD CONSTRAINT "WatchCover_watchItemId_fkey" FOREIGN KEY ("watchItemId") REFERENCES "WatchItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
