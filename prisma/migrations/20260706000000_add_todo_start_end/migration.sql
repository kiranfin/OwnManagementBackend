ALTER TABLE "Todo" ADD COLUMN "startAt" TIMESTAMP(3);
ALTER TABLE "Todo" ADD COLUMN "endAt" TIMESTAMP(3);

CREATE INDEX "Todo_userId_startAt_idx" ON "Todo"("userId", "startAt");
