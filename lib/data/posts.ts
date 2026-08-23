import 'server-only'

import { and, asc, desc, eq, gt, lt, lte, ne, sql } from 'drizzle-orm'

import { getDb } from '@/lib/db'
import { posts, type Post } from '@/lib/db/schema'

/**
 * Read layer.
 *
 * There is deliberately no data-level cache here. On Workers, a D1 query in
 * the same region costs about as much as the KV round trip a cache would add,
 * so wrapping these in `unstable_cache` would buy latency rather than save it.
 * Caching happens one level up instead: the pages are ISR'd, and publishing
 * calls `revalidatePath` for every surface a post appears on.
 */

/** The public shape of a post in a list. Content is deliberately excluded. */
export type PostSummary = {
  id: string
  slug: string
  title: string
  excerpt: string
  publishedAt: Date
  readingTime: number
}

const summaryColumns = {
  id: posts.id,
  slug: posts.slug,
  title: posts.title,
  excerpt: posts.excerpt,
  publishedAt: posts.publishedAt,
  readingTime: posts.readingTime,
}

/**
 * Only rows that are both flagged published and dated no later than now.
 *
 * `published_at` is epoch seconds, so it compares directly against SQLite's
 * `unixepoch()` with no conversion on either side.
 *
 * `<=`, not `<`. Publishing stamps `published_at` with the current time and
 * immediately revalidates; with a strict comparison, a re-render landing in
 * that same whole second would not see the post and would cache a page without
 * it for the next hour.
 */
const isPublic = and(eq(posts.published, true), lte(posts.publishedAt, sql`(unixepoch())`))

/** Published posts, newest first. */
export async function getPublishedPosts(limit = 1000): Promise<PostSummary[]> {
  const db = await getDb()

  const rows = await db
    .select(summaryColumns)
    .from(posts)
    .where(isPublic)
    .orderBy(desc(posts.publishedAt))
    .limit(limit)

  return rows.filter((r): r is PostSummary => r.publishedAt !== null)
}

/** A single published post by slug, including its content. */
export async function getPublishedPostBySlug(slug: string): Promise<Post | null> {
  const db = await getDb()

  const [row] = await db
    .select()
    .from(posts)
    .where(and(isPublic, eq(posts.slug, slug)))
    .limit(1)

  return row ?? null
}

export type Adjacent = { previous: PostSummary | null; next: PostSummary | null }

/**
 * The posts either side of this one in publication order.
 *
 * "Previous" is the older post and "next" the newer, matching how a reader
 * moving backwards through an archive expects the arrows to behave.
 */
export async function getAdjacentPosts(
  postId: string,
  publishedAt: Date,
): Promise<Adjacent> {
  const db = await getDb()

  const [older, newer] = await Promise.all([
    db
      .select(summaryColumns)
      .from(posts)
      .where(and(isPublic, ne(posts.id, postId), lt(posts.publishedAt, publishedAt)))
      .orderBy(desc(posts.publishedAt))
      .limit(1),
    db
      .select(summaryColumns)
      .from(posts)
      .where(and(isPublic, ne(posts.id, postId), gt(posts.publishedAt, publishedAt)))
      .orderBy(asc(posts.publishedAt))
      .limit(1),
  ])

  const clean = (r: (typeof older)[number] | undefined): PostSummary | null =>
    r && r.publishedAt ? (r as PostSummary) : null

  return { previous: clean(older[0]), next: clean(newer[0]) }
}

/** Slugs for `generateStaticParams`. */
export async function getPublishedSlugs(): Promise<string[]> {
  const db = await getDb()

  const rows = await db
    .select({ slug: posts.slug })
    .from(posts)
    .where(isPublic)
    .orderBy(desc(posts.publishedAt))

  return rows.map((r) => r.slug)
}

/* --------------------------------------------------------------- admin -- */

/** Just the columns the admin list renders, never every post's full body. */
export type AdminPostRow = {
  id: string
  slug: string
  title: string
  published: boolean
  publishedAt: Date | null
  updatedAt: Date
  readingTime: number
}

export async function getAllPostsForAdmin(): Promise<AdminPostRow[]> {
  const db = await getDb()

  return db
    .select({
      id: posts.id,
      slug: posts.slug,
      title: posts.title,
      published: posts.published,
      publishedAt: posts.publishedAt,
      updatedAt: posts.updatedAt,
      readingTime: posts.readingTime,
    })
    .from(posts)
    .orderBy(desc(sql`coalesce(${posts.publishedAt}, ${posts.updatedAt})`))
}

export async function getPostById(id: string): Promise<Post | null> {
  const db = await getDb()
  const [row] = await db.select().from(posts).where(eq(posts.id, id)).limit(1)
  return row ?? null
}

export async function getPostBySlugAnyStatus(slug: string): Promise<Post | null> {
  const db = await getDb()
  const [row] = await db.select().from(posts).where(eq(posts.slug, slug)).limit(1)
  return row ?? null
}

/**
 * Append `-2`, `-3`, … until the slug is free.
 *
 * One query fetches every slug that could collide, rather than probing in a
 * loop, D1 charges per statement, and a round trip per attempt would be the
 * slowest thing in a save.
 */
export async function ensureUniqueSlug(
  base: string,
  excludePostId?: string,
): Promise<string> {
  const db = await getDb()

  const rows = await db
    .select({ id: posts.id, slug: posts.slug })
    .from(posts)
    .where(sql`${posts.slug} = ${base} or ${posts.slug} like ${`${base}-%`}`)

  const taken = new Set(
    rows.filter((r) => r.id !== excludePostId).map((r) => r.slug),
  )

  if (!taken.has(base)) return base

  for (let n = 2; n < 200; n++) {
    const candidate = `${base}-${n}`
    if (!taken.has(candidate)) return candidate
  }

  return `${base}-${Date.now()}`
}
