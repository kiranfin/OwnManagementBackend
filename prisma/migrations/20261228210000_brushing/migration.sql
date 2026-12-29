-- CreateEnum
CREATE TYPE "BrushingSource" AS ENUM ('BRUSH', 'MANUAL');

-- AlterTable
ALTER TABLE "NutritionProfile" ADD COLUMN     "brushGoalSec" INTEGER NOT NULL DEFAULT 120,
ADD COLUMN     "brushPerDay" INTEGER NOT NULL DEFAULT 2;

-- CreateTable
CREATE TABLE "BrushingSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "durationSec" INTEGER NOT NULL,
    "source" "BrushingSource" NOT NULL,
    "highPressureSec" INTEGER,
    "lowPressureSec" INTEGER,
    "avgPressureMn" INTEGER,
    "maxPressureMn" INTEGER,
    "mode" INTEGER,
    "batteryEnd" INTEGER,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrushingSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BrushingSession_userId_day_idx" ON "BrushingSession"("userId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "BrushingSession_userId_clientId_key" ON "BrushingSession"("userId", "clientId");

-- AddForeignKey
ALTER TABLE "BrushingSession" ADD CONSTRAINT "BrushingSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

