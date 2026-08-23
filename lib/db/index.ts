import { getCloudflareContext } from '@opennextjs/cloudflare'
import { drizzle, type DrizzleD1Database } from 'drizzle-orm/d1'

import * as schema from './schema'

export type Database = DrizzleD1Database<typeof schema>

/**
 * The D1 handle for the current request.
 *
 * There is no module-level singleton here, and there cannot be: a binding
 * only exists inside a request (or inside the build-time platform proxy), so
 * the client has to be built from the ambient Cloudflare context each time.
 * Constructing it is trivial, `drizzle()` is a thin wrapper around the
 * binding, not a connection pool.
 *
 * The async form of `getCloudflareContext` is used everywhere on purpose. The
 * synchronous form relies on AsyncLocalStorage being populated, which is not
 * the case during `next build` or in some `next dev` paths, using it would
 * mean code that works in one and throws in the other.
 */
export async function getDb(): Promise<Database> {
  const { env } = await getCloudflareContext({ async: true })

  if (!env.DB) {
    throw new Error(
      'The D1 binding "DB" is missing. Check wrangler.jsonc, and make sure you are running `npm run dev` (which loads bindings) rather than a bare next dev.',
    )
  }

  return drizzle(env.DB, { schema })
}

export { schema }
