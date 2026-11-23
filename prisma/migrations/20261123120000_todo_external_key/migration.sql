-- Key of the device calendar event (Samsung Calendar) a todo was taken over from.
ALTER TABLE "Todo" ADD COLUMN "externalKey" TEXT;

CREATE UNIQUE INDEX "Todo_userId_externalKey_key" ON "Todo"("userId", "externalKey");
