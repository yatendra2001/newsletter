import 'server-only'

import { and, desc, eq, gte, inArray, sql, sum } from 'drizzle-orm'

import { getDb } from '@/lib/db'
import { emailCampaigns, postViews, posts } from '@/lib/db/schema'

/**
 * Record one view of a post.
 *
 * Views are aggregated per post per day on write, so no per-visitor row,
 * and therefore no IP address, no cookie and no fingerprint, is ever stored.
 */
export async function recordPostView(postId: string): Promise<void> {
  const db = await getDb()
  const day = new Date().toISOString().slice(0, 10)

  await db
    .insert(postViews)
    .values({ postId, day, count: 1 })
    .onConflictDoUpdate({
      target: [postViews.postId, postViews.day],
      set: { count: sql`${postViews.count} + 1` },
    })
}

export async function getTotalViews(): Promise<number> {
  const db = await getDb()
  const [row] = await db.select({ value: sum(postViews.count) }).from(postViews)
  return Number(row?.value ?? 0)
}

export type PostPerformance = {
  id: string
  slug: string
  title: string
  published: boolean
  publishedAt: Date | null
  views: number
}

/** Every post with its lifetime view count, most-read first. */
export async function getPostPerformance(): Promise<PostPerformance[]> {
  const db = await getDb()

  const rows = await db
    .select({
      id: posts.id,
      slug: posts.slug,
      title: posts.title,
      published: posts.published,
      publishedAt: posts.publishedAt,
      views: sql<number>`coalesce(sum(${postViews.count}), 0)`,
    })
    .from(posts)
    .leftJoin(postViews, eq(postViews.postId, posts.id))
    .groupBy(posts.id, posts.slug, posts.title, posts.published, posts.publishedAt)
    .orderBy(desc(sql`coalesce(sum(${postViews.count}), 0)`))

  return rows.map((r) => ({ ...r, views: Number(r.views) }))
}

export type ViewsPoint = { day: string; views: number }

/** Site-wide daily views over a trailing window, gap-filled with zeroes. */
export async function getViewsOverTime(days = 30): Promise<ViewsPoint[]> {
  const db = await getDb()

  // The start of the first displayed day, so the query window and the
  // gap-filling loop below cover exactly the same range.
  const since = new Date(Date.now() - (days - 1) * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10)

  // `day` is already stored as `YYYY-MM-DD` text, so it groups and compares
  // lexicographically without any date function.
  const rows = await db
    .select({
      day: postViews.day,
      views: sql<number>`sum(${postViews.count})`,
    })
    .from(postViews)
    .where(gte(postViews.day, since))
    .groupBy(postViews.day)
    .orderBy(postViews.day)

  const byDay = new Map(rows.map((r) => [r.day, Number(r.views)]))
  const points: ViewsPoint[] = []

  for (let i = days - 1; i >= 0; i--) {
    const key = new Date(Date.now() - i * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10)
    points.push({ day: key, views: byDay.get(key) ?? 0 })
  }

  return points
}

export type CampaignRow = {
  id: string
  postId: string
  postTitle: string
  postSlug: string
  status: string
  subject: string
  sentAt: Date | null
  recipientCount: number
  openRate: number | null
  clickRate: number | null
  resendBroadcastId: string | null
  error: string | null
}

export async function getCampaigns(limit = 20): Promise<CampaignRow[]> {
  const db = await getDb()

  return db
    .select({
      id: emailCampaigns.id,
      postId: emailCampaigns.postId,
      postTitle: posts.title,
      postSlug: posts.slug,
      status: emailCampaigns.status,
      subject: emailCampaigns.subject,
      sentAt: emailCampaigns.sentAt,
      recipientCount: emailCampaigns.recipientCount,
      openRate: emailCampaigns.openRate,
      clickRate: emailCampaigns.clickRate,
      resendBroadcastId: emailCampaigns.resendBroadcastId,
      error: emailCampaigns.error,
    })
    .from(emailCampaigns)
    .innerJoin(posts, eq(posts.id, emailCampaigns.postId))
    .orderBy(desc(sql`coalesce(${emailCampaigns.sentAt}, ${emailCampaigns.createdAt})`))
    .limit(limit)
}

export type PostCounts = { total: number; published: number; drafts: number }

export async function getPostCounts(): Promise<PostCounts> {
  const db = await getDb()

  // `count(*) filter (where …)` is Postgres syntax; SQLite gets the same
  // result from a conditional sum.
  const [row] = await db
    .select({
      total: sql<number>`count(*)`,
      published: sql<number>`sum(case when ${posts.published} = 1 then 1 else 0 end)`,
    })
    .from(posts)

  const total = Number(row?.total ?? 0)
  const published = Number(row?.published ?? 0)
  return { total, published, drafts: total - published }
}

/**
 * How many times this post has actually gone out. Drives the publish UI's
 * "already sent" state.
 *
 * Failed campaigns are excluded on purpose: a send that errored left a row
 * behind but reached nobody, and counting it would make the post permanently
 * unsendable. This matches the duplicate guard in `sendPostToSubscribers`.
 */
export async function getCampaignCountForPost(postId: string): Promise<number> {
  const db = await getDb()

  const rows = await db
    .select({ id: emailCampaigns.id })
    .from(emailCampaigns)
    .where(
      and(
        eq(emailCampaigns.postId, postId),
        inArray(emailCampaigns.status, ['sent', 'sending']),
      ),
    )

  return rows.length
}
