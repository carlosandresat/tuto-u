import { config as loadEnv } from 'dotenv';

// Same precedence as Next.js: .env.local (Neon "dev" branch) takes priority
// over .env. Without this, the Prisma CLI read only .env, which points at
// production, while `pnpm dev` used .env.local. On Vercel neither file exists
// and the build's process.env wins: dotenv never overrides existing variables.
loadEnv({ path: ['.env.local', '.env'], quiet: true });
import { defineConfig, env } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: env('POSTGRES_PRISMA_URL'),
    // @ts-ignore - Prisma 7 typings are missing directUrl but CLI supports it
    directUrl: env('POSTGRES_URL_NON_POOLING'),
  },
});
