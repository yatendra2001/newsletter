import { defineCloudflareConfig } from '@opennextjs/cloudflare'
import r2IncrementalCache from '@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache'
import { withRegionalCache } from '@opennextjs/cloudflare/overrides/incremental-cache/regional-cache'
import doQueue from '@opennextjs/cloudflare/overrides/queue/do-queue'
import d1NextTagCache from '@opennextjs/cloudflare/overrides/tag-cache/d1-next-tag-cache'

/**
 * How the site caches on Workers.
 *
 * - Pages are stored in R2, the ISR cache. Without it `export const
 *   revalidate` does nothing and every request re-renders. KV is the other
 *   option and is deliberately not used: it is eventually consistent, and
 *   OpenNext warns it can leave stale pages served indefinitely.
 * - `withRegionalCache` puts a colo-local layer in front of R2, so a reader in
 *   Sydney is not paying a round trip to wherever the bucket lives.
 * - `revalidatePath` is implemented inside Next as a tag operation, so it
 *   needs a tag cache. D1 is used rather than another binding because the
 *   database already exists; it just gains a `revalidations` table.
 * - The Durable Object queue de-duplicates background revalidations, which the
 *   in-memory alternative cannot do across isolates.
 */
export default defineCloudflareConfig({
  incrementalCache: withRegionalCache(r2IncrementalCache, { mode: 'long-lived' }),
  tagCache: d1NextTagCache,
  queue: doQueue,
  enableCacheInterception: true,
})
