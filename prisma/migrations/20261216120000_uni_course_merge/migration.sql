-- AlterTable
ALTER TABLE "UniCourse" ADD COLUMN     "mergedCampusIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "mergedNormTitles" TEXT[] DEFAULT ARRAY[]::TEXT[];
