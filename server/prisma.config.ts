import path from 'node:path';
import { defineConfig } from 'prisma/config';

// Prisma 7 no longer reads .env on its own; load the repo-root .env if it exists.
try {
  process.loadEnvFile(path.resolve(import.meta.dirname, '../.env'));
} catch {
  /* no .env — fall back to the default below */
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DATABASE_URL ?? 'file:./hush.db' },
});
