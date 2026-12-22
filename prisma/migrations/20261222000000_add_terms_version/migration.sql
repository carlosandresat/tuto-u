-- AlterTable
ALTER TABLE "users" ADD COLUMN     "terms_version" TEXT;

-- Quien ya aceptó vio la única versión publicada hasta ahora.
UPDATE "users" SET "terms_version" = '2026-12-21' WHERE "terms_accepted_at" IS NOT NULL;
