-- AlterEnum
ALTER TYPE "RecurrenceType" ADD VALUE 'YEARLY';

-- AlterTable
ALTER TABLE "Todo" ADD COLUMN     "previousTodoId" TEXT,
ADD COLUMN     "recurrenceAnchorDay" INTEGER,
ADD COLUMN     "recurrenceInterval" INTEGER,
ADD COLUMN     "recurrenceType" "RecurrenceType",
ADD COLUMN     "recurrenceUntil" TIMESTAMP(3),
ADD COLUMN     "recurrenceWeekdays" INTEGER[],
ADD COLUMN     "seriesId" TEXT;

-- CreateTable
CREATE TABLE "TodoSubtask" (
    "id" TEXT NOT NULL,
    "todoId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TodoSubtask_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TodoSubtask_todoId_position_idx" ON "TodoSubtask"("todoId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "Todo_previousTodoId_key" ON "Todo"("previousTodoId");

-- CreateIndex
CREATE INDEX "Todo_seriesId_idx" ON "Todo"("seriesId");

-- AddForeignKey
ALTER TABLE "Todo" ADD CONSTRAINT "Todo_previousTodoId_fkey" FOREIGN KEY ("previousTodoId") REFERENCES "Todo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TodoSubtask" ADD CONSTRAINT "TodoSubtask_todoId_fkey" FOREIGN KEY ("todoId") REFERENCES "Todo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

