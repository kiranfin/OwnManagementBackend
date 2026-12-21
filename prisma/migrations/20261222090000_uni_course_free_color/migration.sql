-- Course colors may be any color picked in the app, the stored names stay as they are.
ALTER TABLE "UniCourse" ALTER COLUMN "color" TYPE TEXT USING "color"::text;

DROP TYPE "UniColor";
