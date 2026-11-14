/**
 * Forma canónica de un correo: sin espacios alrededor y en minúsculas. Todos
 * los correos se guardan así (`users.email`, códigos de verificación, tokens
 * de recuperación, asignaciones de mentores), y toda búsqueda por correo
 * normaliza antes de consultar, para que `Ana@...` y `ana@...` sean la misma
 * cuenta.
 *
 * Sin "use server": src/lib/ nunca la lleva (ver CLAUDE.md).
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
