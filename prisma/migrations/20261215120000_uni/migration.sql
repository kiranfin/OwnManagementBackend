-- CreateEnum
CREATE TYPE "UniFeedSource" AS ENUM ('CAMPUS', 'ILIAS');

-- CreateEnum
CREATE TYPE "UniEventKind" AS ENUM ('LECTURE', 'EXERCISE', 'SEMINAR', 'EXAM', 'OTHER');

-- CreateEnum
CREATE TYPE "UniColor" AS ENUM ('BLUE', 'PLUM', 'AMBER', 'TEAL', 'RED', 'STONE', 'GREEN');

-- CreateEnum
CREATE TYPE "UniReminder" AS ENUM ('EVENING_BEFORE', 'DAY_BEFORE', 'THREE_HOURS', 'OFF');

-- CreateEnum
CREATE TYPE "UniSuggestion" AS ENUM ('SURE', 'GUESS');

-- CreateEnum
CREATE TYPE "UniAssignedBy" AS ENUM ('USER', 'AUTO');

-- AlterTable
ALTER TABLE "Todo" ADD COLUMN     "sourceMissingAt" TIMESTAMP(3),
ADD COLUMN     "uniCourseId" TEXT,
ADD COLUMN     "uniObjectKey" TEXT;

-- CreateTable
CREATE TABLE "UniFeed" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "source" "UniFeedSource" NOT NULL,
    "url" TEXT NOT NULL,
    "lastAttemptAt" TIMESTAMP(3),
    "lastSuccessAt" TIMESTAMP(3),
    "lastError" TEXT,
    "lastEventCount" INTEGER,
    "failingSince" TIMESTAMP(3),
    "failurePushedAt" TIMESTAMP(3),
    "firstSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UniFeed_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UniSettings" (
    "userId" TEXT NOT NULL,
    "autoAssign" BOOLEAN NOT NULL DEFAULT true,
    "reminder" "UniReminder" NOT NULL DEFAULT 'EVENING_BEFORE',
    "pushNewDeadline" BOOLEAN NOT NULL DEFAULT true,
    "pushSyncProblem" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "UniSettings_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "UniCourse" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "campusId" TEXT,
    "title" TEXT NOT NULL,
    "normTitle" TEXT NOT NULL,
    "abbreviation" TEXT NOT NULL,
    "color" "UniColor" NOT NULL,
    "noDeadlines" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "UniCourse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UniEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "courseId" TEXT,
    "source" "UniFeedSource" NOT NULL,
    "uid" TEXT NOT NULL,
    "kind" "UniEventKind" NOT NULL,
    "title" TEXT NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "location" TEXT,
    "groupName" TEXT,
    "iliasObject" TEXT,
    "dismissed" BOOLEAN NOT NULL DEFAULT false,
    "possibleDeadline" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "UniEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IliasLink" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "objectKey" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "courseId" TEXT,
    "ignored" BOOLEAN NOT NULL DEFAULT false,
    "assignedBy" "UniAssignedBy",
    "suggestedCourseId" TEXT,
    "suggestion" "UniSuggestion",
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "hasRelativeDeadline" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "IliasLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UniFeed_userId_source_key" ON "UniFeed"("userId", "source");

-- CreateIndex
CREATE INDEX "UniCourse_userId_idx" ON "UniCourse"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "UniCourse_userId_campusId_key" ON "UniCourse"("userId", "campusId");

-- CreateIndex
CREATE INDEX "UniEvent_userId_startAt_idx" ON "UniEvent"("userId", "startAt");

-- CreateIndex
CREATE INDEX "UniEvent_courseId_idx" ON "UniEvent"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX "UniEvent_userId_uid_key" ON "UniEvent"("userId", "uid");

-- CreateIndex
CREATE INDEX "IliasLink_courseId_idx" ON "IliasLink"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX "IliasLink_userId_objectKey_key" ON "IliasLink"("userId", "objectKey");

-- CreateIndex
CREATE INDEX "Todo_userId_uniObjectKey_idx" ON "Todo"("userId", "uniObjectKey");

-- CreateIndex
CREATE INDEX "Todo_uniCourseId_idx" ON "Todo"("uniCourseId");

-- AddForeignKey
ALTER TABLE "Todo" ADD CONSTRAINT "Todo_uniCourseId_fkey" FOREIGN KEY ("uniCourseId") REFERENCES "UniCourse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UniFeed" ADD CONSTRAINT "UniFeed_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UniSettings" ADD CONSTRAINT "UniSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UniCourse" ADD CONSTRAINT "UniCourse_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UniEvent" ADD CONSTRAINT "UniEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UniEvent" ADD CONSTRAINT "UniEvent_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "UniCourse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IliasLink" ADD CONSTRAINT "IliasLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IliasLink" ADD CONSTRAINT "IliasLink_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "UniCourse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

