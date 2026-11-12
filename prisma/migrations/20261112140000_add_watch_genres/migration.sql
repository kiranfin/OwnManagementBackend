CREATE TABLE "WatchGenre" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mediaType" "MediaType" NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WatchGenre_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WatchGenre_userId_mediaType_name_key" ON "WatchGenre"("userId", "mediaType", "name");

ALTER TABLE "WatchGenre" ADD CONSTRAINT "WatchGenre_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
