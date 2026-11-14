-- Espera y tope de envíos para la recuperación de contraseña (F11).
-- Escrita a mano: `migrate dev --create-only` no pudo correr porque la base de
-- desarrollo tiene pendiente 20261113235918_lowercase_emails (ver la nota del
-- commit). Equivale a lo que Prisma genera para los tres campos nuevos.

-- AlterTable
ALTER TABLE "password_reset_tokens" ADD COLUMN     "last_sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "send_count" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "window_started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
