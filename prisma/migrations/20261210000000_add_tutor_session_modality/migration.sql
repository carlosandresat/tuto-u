-- CreateEnum
CREATE TYPE "session_modality" AS ENUM ('ONLINE', 'IN_PERSON', 'BOTH');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "session_modality" "session_modality" NOT NULL DEFAULT 'BOTH';
