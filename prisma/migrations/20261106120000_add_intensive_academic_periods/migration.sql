-- Periodos intensivos: term = 3, sin logro de mentor.

-- AlterTable
ALTER TABLE "academic_periods" ALTER COLUMN "achievement_id" DROP NOT NULL;

-- Prisma no modela CHECKs; este protege los valores válidos de `term`
-- (1 = "I", 2 = "II", 3 = intensivo) y que solo los semestres tengan logro.
ALTER TABLE "academic_periods" ADD CONSTRAINT "academic_periods_term_check"
  CHECK ("term" IN (1, 2, 3));
ALTER TABLE "academic_periods" ADD CONSTRAINT "academic_periods_achievement_check"
  CHECK (("term" = 3) = ("achievement_id" IS NULL));
