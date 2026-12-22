-- AlterTable
ALTER TABLE "users" ADD COLUMN "deleted_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "deleted_account_contacts" (
    "user_id" TEXT NOT NULL,
    "fullname" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deleted_account_contacts_pkey" PRIMARY KEY ("user_id")
);

-- CreateIndex
CREATE INDEX "deleted_account_contacts_expires_at_idx" ON "deleted_account_contacts"("expires_at");

-- AddForeignKey
ALTER TABLE "deleted_account_contacts" ADD CONSTRAINT "deleted_account_contacts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
