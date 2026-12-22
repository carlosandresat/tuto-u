// Datos que identifican al responsable de Tuto-U en los Términos y la Política
// de Privacidad (src/app/terms, src/app/privacy). La LOPDP exige identificar al
// responsable del tratamiento y dar un canal para ejercer los derechos.
//
// Cuando exista una entidad legal (p. ej. una SAS), cambia LEGAL_CONTROLLER_*
// aquí y actualiza las fechas de ambos documentos.
//
// Los textos se redactaron sin revisión legal: que un abogado los revise antes
// de tratarlos como definitivos.

export const LEGAL_CONTROLLER_NAME = "Carlos Andrés Arévalo Torres";
export const LEGAL_CONTROLLER_DESCRIPTION =
  "persona natural, que opera la plataforma bajo el nombre Tuto-U";
export const LEGAL_CONTACT_EMAIL = "carlosarevalodev@gmail.com";

// Versión conjunta de ambos documentos; se guarda en `User.termsVersion` al
// aceptar. Cambiarla vuelve a pedir la aceptación a TODAS las cuentas: hazlo
// cuando el cambio sea de fondo, no por una errata. Usa la fecha (AAAA-MM-DD) y
// no repitas un valor anterior. El texto de cada versión queda en git.
export const TERMS_VERSION = "2026-12-21";

// Al cambiar el contenido de un documento, actualiza su fecha.
export const TERMS_LAST_UPDATED = "21 de diciembre de 2026";
export const PRIVACY_LAST_UPDATED = "22 de diciembre de 2026";
