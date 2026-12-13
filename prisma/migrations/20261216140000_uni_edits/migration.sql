-- AlterTable
ALTER TABLE "Todo" ADD COLUMN     "sourceEditedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "UniEvent" ADD COLUMN     "edited" BOOLEAN NOT NULL DEFAULT false;
