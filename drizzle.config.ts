import { defineConfig } from 'drizzle-kit'

/**
 * Drizzle only *generates* SQL here; it never connects.
 *
 * Migrations are applied by wrangler, which owns the `d1_migrations` bookkeeping
 * table and knows how to reach both the local Miniflare database and the real
 * one:
 *
 *   npm run db:migrate            # local
 *   npm run db:migrate:remote     # production
 */
export default defineConfig({
  schema: './lib/db/schema.ts',
  out: './drizzle',
  dialect: 'sqlite',
  strict: true,
  verbose: true,
})
