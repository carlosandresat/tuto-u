import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';
import { assertLocalDatabase } from './tests/db/guard.mjs';

// Pruebas contra un Postgres real. Se corren con `pnpm test:db`, que crea la
// base; llamar a Vitest directamente con esta configuración se detiene aquí.
// No carga ningún .env a propósito: todos apuntan a bases remotas.
assertLocalDatabase(process.env);

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    include: ['tests/db/**/*.test.ts'],
    setupFiles: ['tests/db/setup.ts'],
    // Todas comparten la misma base: un archivo a la vez.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
