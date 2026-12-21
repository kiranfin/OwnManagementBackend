-- CreateEnum
CREATE TYPE "SleepSourceMode" AS ENUM ('AUTO', 'PHONE', 'WATCH');

-- CreateEnum
CREATE TYPE "SleepSource" AS ENUM ('PHONE', 'HEALTH_CONNECT', 'MANUAL');

-- CreateEnum
CREATE TYPE "SleepConfidence" AS ENUM ('OK', 'UNSURE');

-- AlterTable
ALTER TABLE "NutritionProfile" ADD COLUMN     "sleepGoalMin" INTEGER NOT NULL DEFAULT 480,
ADD COLUMN     "sleepLatencyMin" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "sleepSource" "SleepSourceMode" NOT NULL DEFAULT 'AUTO';

-- CreateTable
CREATE TABLE "SleepNight" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "bedAt" TIMESTAMP(3) NOT NULL,
    "wakeAt" TIMESTAMP(3) NOT NULL,
    "asleepMin" INTEGER NOT NULL,
    "awakeMin" INTEGER NOT NULL,
    "awakenings" JSONB NOT NULL DEFAULT '[]',
    "source" "SleepSource" NOT NULL,
    "stages" JSONB,
    "preSleepMin" INTEGER,
    "preSleepApps" JSONB,
    "firstApp" TEXT,
    "confidence" "SleepConfidence" NOT NULL DEFAULT 'OK',
    "ignored" BOOLEAN NOT NULL DEFAULT false,
    "corrected" BOOLEAN NOT NULL DEFAULT false,
    "clientId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SleepNight_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SleepNight_userId_day_key" ON "SleepNight"("userId", "day");

-- AddForeignKey
ALTER TABLE "SleepNight" ADD CONSTRAINT "SleepNight_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
