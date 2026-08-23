import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { drizzle } from 'drizzle-orm/d1'
import { getPlatformProxy, unstable_readConfig } from 'wrangler'

import * as schema from '../../lib/db/schema'

export type ScriptDb = ReturnType<typeof drizzle<typeof schema>>

/**
 * Build a throwaway Wrangler config whose D1 binding is marked `remote`.
 *
 * `getPlatformProxy({ remoteBindings: true })` is not enough on its own: it
 * only opens a remote session for bindings that individually opt in with
 * `"remote": true`, and everything else silently falls back to the local
 * Miniflare database. Without this, `--remote` would appear to work and would
 * quietly read and write an empty local database instead of production.
 *
 * The flag is set here rather than in wrangler.jsonc on purpose, putting it
 * there would also point `next dev` and `next build` at the production
 * database, which is the last thing you want while writing.
 *
 * Only the `DB` binding is carried over; the scripts need nothing else, and
 * omitting the Durable Object keeps Wrangler from warning about a class the
 * worker has not been built with.
 */
async function writeRemoteConfig(): Promise<{ path: string; cleanup: () => Promise<void> }> {
  const config = unstable_readConfig({ config: 'wrangler.jsonc' })
  const db = config.d1_databases?.find(
    (d: { binding: string; database_name?: string; database_id?: string }) =>
      d.binding === 'DB',
  )

  if (!db) {
    throw new Error('No D1 binding named DB was found in wrangler.jsonc.')
  }

  const dir = await mkdtemp(join(tmpdir(), 'yaten-remote-'))
  const path = join(dir, 'wrangler.json')

  await writeFile(
    path,
    JSON.stringify(
      {
        name: config.name,
        compatibility_date: config.compatibility_date,
        compatibility_flags: config.compatibility_flags,
        d1_databases: [
          {
            binding: 'DB',
            database_name: db.database_name,
            database_id: db.database_id,
            remote: true,
          },
        ],
      },
      null,
      2,
    ),
  )

  return { path, cleanup: () => rm(dir, { recursive: true, force: true }) }
}

/**
 * A real D1 handle outside the Worker, for scripts.
 *
 * `getPlatformProxy` hands back the same bindings the Worker would get,
 * backed by the local Miniflare database by default, or by the real one when
 * `remote` is set. It is the only way to run Drizzle against D1 from Node
 * without duplicating the schema or shelling out to raw SQL.
 *
 * `dispose()` runs in a finally block because the process will not exit
 * without it.
 */
export async function withDb<T>(
  run: (db: ScriptDb) => Promise<T>,
  options: { remote?: boolean } = {},
): Promise<T> {
  const remote = options.remote ?? false
  const override = remote ? await writeRemoteConfig() : null

  // `remoteBindings` defaults to TRUE, which would reach for the real account
  // and fail without a login. Local is the default here instead.
  const proxy = await getPlatformProxy<CloudflareEnv>({
    remoteBindings: remote,
    ...(override ? { configPath: override.path } : {}),
  })

  try {
    if (!proxy.env.DB) {
      throw new Error('No D1 binding named DB was found. Check wrangler.jsonc.')
    }
    return await run(drizzle(proxy.env.DB, { schema }))
  } finally {
    await proxy.dispose()
    await override?.cleanup()
  }
}

/** True when the script was invoked with `--remote`. */
export function wantsRemote(): boolean {
  return process.argv.includes('--remote')
}
