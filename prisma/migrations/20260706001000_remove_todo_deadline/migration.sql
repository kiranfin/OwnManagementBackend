DROP INDEX IF EXISTS "Todo_userId_deadline_idx";
ALTER TABLE "Todo" DROP COLUMN IF EXISTS "deadline";
