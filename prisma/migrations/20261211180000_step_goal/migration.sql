-- AlterTable
ALTER TABLE "NutritionProfile" ADD COLUMN     "stepGoal" INTEGER NOT NULL DEFAULT 10000,
ADD COLUMN     "stepLengthCm" INTEGER,
ADD COLUMN     "stepGoalNotify" BOOLEAN NOT NULL DEFAULT true;
