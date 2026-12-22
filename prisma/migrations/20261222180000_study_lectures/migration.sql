-- CreateEnum
CREATE TYPE "StudyMode" AS ENUM ('DATES', 'UNDATED');

-- CreateEnum
CREATE TYPE "StudyLinkedBy" AS ENUM ('AUTO', 'USER');

-- CreateTable
CREATE TABLE "StudyConnection" (
    "userId" TEXT NOT NULL,
    "baseUrl" TEXT NOT NULL,
    "readKey" TEXT NOT NULL,
    "lastAttemptAt" TIMESTAMP(3),
    "lastSuccessAt" TIMESTAMP(3),
    "lastError" TEXT,
    "progressAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudyConnection_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "StudySubject" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "remoteId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "normTitle" TEXT NOT NULL,
    "examDate" TEXT,
    "position" INTEGER NOT NULL,
    "courseId" TEXT,
    "mode" "StudyMode",
    "modeSetByUser" BOOLEAN NOT NULL DEFAULT false,
    "linkedBy" "StudyLinkedBy",

    CONSTRAINT "StudySubject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudyLecture" (
    "id" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "remoteId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "date" TEXT,
    "readingMinutes" INTEGER,
    "position" DOUBLE PRECISION NOT NULL,
    "readAt" TIMESTAMP(3),
    "pinUid" TEXT,
    "pinCarries" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "StudyLecture_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StudySubject_courseId_idx" ON "StudySubject"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX "StudySubject_userId_remoteId_key" ON "StudySubject"("userId", "remoteId");

-- CreateIndex
CREATE UNIQUE INDEX "StudyLecture_subjectId_remoteId_key" ON "StudyLecture"("subjectId", "remoteId");

-- AddForeignKey
ALTER TABLE "StudyConnection" ADD CONSTRAINT "StudyConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudySubject" ADD CONSTRAINT "StudySubject_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudySubject" ADD CONSTRAINT "StudySubject_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "UniCourse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudyLecture" ADD CONSTRAINT "StudyLecture_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "StudySubject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

