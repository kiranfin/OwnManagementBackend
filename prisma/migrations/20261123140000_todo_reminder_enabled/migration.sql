-- false = no notification for this todo. Existing todos keep notifying as before.
ALTER TABLE "Todo" ADD COLUMN "reminderEnabled" BOOLEAN NOT NULL DEFAULT true;
