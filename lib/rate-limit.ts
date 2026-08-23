import { lt, sql } from 'drizzle-orm'

import { getDb } from '@/lib/db'
import { rateLimits } from '@/lib/db/schema'

export type RateLimitResult = {
  allowed: boolean
  remaining: number
  /** Seconds until the current window resets. */
  retryAfter: number
  /**
   * True when the limiter itself failed and `allowed` is a guess rather than a
   * decision. Callers protecting a password must treat this as a denial;
   * callers protecting a signup form can let it through.
   */
  degraded: boolean
}

/**
 * Fixed-window rate limiter backed by D1.
 *
 * A single upsert does the whole job: it either starts a fresh window or
 * increments the current one, and returns the resulting count. `expires_at`
 * is epoch seconds so it compares directly against `unixepoch()`.
 */
export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const nowSeconds = Math.floor(Date.now() / 1000)
  const expiresAt = nowSeconds + windowSeconds

  try {
    const db = await getDb()

    const [row] = await db
      .insert(rateLimits)
      .values({ key, count: 1, expiresAt })
      .onConflictDoUpdate({
        target: rateLimits.key,
        set: {
          // A window that has already lapsed restarts at 1.
          count: sql`case when ${rateLimits.expiresAt} < ${nowSeconds} then 1 else ${rateLimits.count} + 1 end`,
          expiresAt: sql`case when ${rateLimits.expiresAt} < ${nowSeconds} then ${expiresAt} else ${rateLimits.expiresAt} end`,
        },
      })
      .returning({ count: rateLimits.count, expiresAt: rateLimits.expiresAt })

    if (!row) {
      return { allowed: true, remaining: limit - 1, retryAfter: 0, degraded: false }
    }

    return {
      allowed: row.count <= limit,
      remaining: Math.max(0, limit - row.count),
      retryAfter: Math.max(0, row.expiresAt - nowSeconds),
      degraded: false,
    }
  } catch (error) {
    console.error('[rate-limit] check failed', error)
    // Reported as allowed but flagged, so each caller can decide for itself
    // whether an outage here should open the door or close it.
    return { allowed: true, remaining: limit, retryAfter: 60, degraded: true }
  }
}

/**
 * Delete lapsed windows. Called opportunistically, roughly one request in
 * fifty, so the table stays small without a scheduled job.
 */
export async function pruneRateLimits(): Promise<void> {
  try {
    const db = await getDb()
    await db.delete(rateLimits).where(lt(rateLimits.expiresAt, Math.floor(Date.now() / 1000)))
  } catch {
    // Housekeeping only; failure is not worth surfacing.
  }
}

export function maybePruneRateLimits(): void {
  if (Math.random() < 0.02) void pruneRateLimits()
}
