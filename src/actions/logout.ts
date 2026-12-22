"use server";

import { signOut } from "@/auth";

export async function logout() {
  // Destino explícito: por defecto vuelve a la página actual, el proxy la
  // redirige al login y la URL no cambia. El formulario de login haría entonces
  // POST a una ruta protegida sin sesión, y el proxy rompería esa acción.
  await signOut({ redirectTo: "/auth/login" });
}
