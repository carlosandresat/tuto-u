import { configDefaults, defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';
import dotenv from 'dotenv';

// Load environment variables for testing
dotenv.config({ path: '.env.test' });

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    // Necesitan un Postgres real: corren aparte, con `pnpm test:db`.
    exclude: [...configDefaults.exclude, 'tests/db/**'],
  },
});
