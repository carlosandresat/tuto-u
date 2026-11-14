-- Correos sin distinguir mayúsculas (F10). Desde este cambio la app guarda y
-- busca todos los correos con trim() + lower() (src/lib/email.ts); aquí se
-- normalizan las filas que ya existían.
--
-- A propósito NO hay ningún DELETE: si dos filas solo difieren en mayúsculas,
-- la restricción única hace fallar la migración y el duplicado se resuelve a
-- mano antes de volver a desplegar. Las filas ya normalizadas no se tocan.

-- users.email es @unique.
UPDATE "users"
SET "email" = lower(btrim("email"))
WHERE "email" IS NOT NULL
  AND "email" <> lower(btrim("email"));

-- email_verification_codes.email es @unique (un código vivo por correo).
UPDATE "email_verification_codes"
SET "email" = lower(btrim("email"))
WHERE "email" <> lower(btrim("email"));

-- password_reset_tokens es único en (email, token); los tokens son UUID
-- aleatorios, así que aquí no puede haber choque.
UPDATE "password_reset_tokens"
SET "email" = lower(btrim("email"))
WHERE "email" <> lower(btrim("email"));
