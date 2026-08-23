import 'server-only'

import { count, eq, gte, sql } from 'drizzle-orm'

import { getDb } from '@/lib/db'
import { subscribers } from '@/lib/db/schema'

// Re-exported so callers have one place to import subscriber concerns from.
export { describeSubscriberCount } from '@/lib/subscriber-count'

/** Number of subscribers currently receiving email. */
export async function getActiveSubscriberCount(): Promise<number> {
  const db = await getDb()

  const [row] = await db
    .select({ value: count() })
    .from(subscribers)
    .where(eq(subscribers.status, 'active'))

  return row?.value ?? 0
}

/* --------------------------------------------------------------- admin -- */

export type SubscriberStats = {
  active: number
  unsubscribed: number
  bounced: number
  complained: number
  last7Days: number
  last30Days: number
}

export async function getSubscriberStats(): Promise<SubscriberStats> {
  const db = await getDb()

  const since = (days: number) =>
    Math.floor((Date.now() - days * 24 * 60 * 60 * 1000) / 1000)

  const [byStatus, recent] = await Promise.all([
    db
      .select({ status: subscribers.status, value: count() })
      .from(subscribers)
      .groupBy(subscribers.status),
    // Conditional sums rather than Postgres's `filter (where …)`.
    db
      .select({
        last7: sql<number>`sum(case when ${subscribers.createdAt} >= ${since(7)} then 1 else 0 end)`,
        last30: sql<number>`sum(case when ${subscribers.createdAt} >= ${since(30)} then 1 else 0 end)`,
      })
      .from(subscribers)
      .where(eq(subscribers.status, 'active')),
  ])

  const find = (s: string) => byStatus.find((r) => r.status === s)?.value ?? 0

  return {
    active: find('active'),
    unsubscribed: find('unsubscribed'),
    bounced: find('bounced'),
    complained: find('complained'),
    last7Days: Number(recent[0]?.last7 ?? 0),
    last30Days: Number(recent[0]?.last30 ?? 0),
  }
}

export type GrowthPoint = { day: string; total: number; cumulative: number }

/**
 * Daily signups over a trailing window, plus a running total, enough for a
 * small sparkline, and nothing more.
 */
export async function getSubscriberGrowth(days = 30): Promise<GrowthPoint[]> {
  const db = await getDb()

  // Both halves of this calculation must split the timeline at the same
  // instant. The loop below emits whole UTC days, so the cutoff is the start
  // of the first displayed day, not "now minus N days", which would leave
  // signups on the boundary day counted by neither half.
  const firstDay = new Date(Date.now() - (days - 1) * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10)
  const since = new Date(`${firstDay}T00:00:00.000Z`)
  const sinceSeconds = Math.floor(since.getTime() / 1000)

  const [rows, [before]] = await Promise.all([
    db
      .select({
        // created_at is epoch seconds, so it needs the 'unixepoch' modifier.
        day: sql<string>`strftime('%Y-%m-%d', ${subscribers.createdAt}, 'unixepoch')`,
        total: count(),
      })
      .from(subscribers)
      .where(gte(subscribers.createdAt, since))
      .groupBy(sql`1`)
      .orderBy(sql`1`),
    db
      .select({ value: count() })
      .from(subscribers)
      .where(sql`${subscribers.createdAt} < ${sinceSeconds}`),
  ])

  const byDay = new Map(rows.map((r) => [r.day, Number(r.total)]))
  const points: GrowthPoint[] = []
  let cumulative = before?.value ?? 0

  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(Date.now() - i * 24 * 60 * 60 * 1000)
    const key = date.toISOString().slice(0, 10)
    const total = byDay.get(key) ?? 0
    cumulative += total
    points.push({ day: key, total, cumulative })
  }

  return points
}

export type SubscriberRow = {
  id: string
  email: string
  name: string | null
  status: string
  createdAt: Date
}

export async function getRecentSubscribers(limit = 25): Promise<SubscriberRow[]> {
  const db = await getDb()

  return db
    .select({
      id: subscribers.id,
      email: subscribers.email,
      name: subscribers.name,
      status: subscribers.status,
      createdAt: subscribers.createdAt,
    })
    .from(subscribers)
    .orderBy(sql`${subscribers.createdAt} desc`)
    .limit(limit)
}

/** Every active subscriber's email, used only when sending a broadcast. */
export async function getActiveSubscriberEmails(): Promise<string[]> {
  const db = await getDb()

  const rows = await db
    .select({ email: subscribers.email })
    .from(subscribers)
    .where(eq(subscribers.status, 'active'))

  return rows.map((r) => r.email)
}
