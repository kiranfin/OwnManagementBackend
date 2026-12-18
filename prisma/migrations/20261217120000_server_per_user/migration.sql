-- The server module was owner only and global. Every server belongs to one user now.
ALTER TABLE "Server" ADD COLUMN "userId" TEXT;

-- What exists belongs to the oldest account, the one who used the module until now.
UPDATE "Server" SET "userId" = (SELECT "id" FROM "User" ORDER BY "createdAt" ASC LIMIT 1);

-- Without any account (a fresh database) the first server of the multi server migration has no owner: drop it.
-- Its backends, samples and checks go with it (ON DELETE CASCADE).
DELETE FROM "Server" WHERE "userId" IS NULL;

ALTER TABLE "Server" ALTER COLUMN "userId" SET NOT NULL;

-- CreateIndex
CREATE INDEX "Server_userId_idx" ON "Server"("userId");

-- AddForeignKey
ALTER TABLE "Server" ADD CONSTRAINT "Server_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The backend no longer watches itself on its own: the entry is an ordinary one now, a user can remove it.
UPDATE "MonitoredService" SET "source" = 'manual' WHERE "source" = 'self';
