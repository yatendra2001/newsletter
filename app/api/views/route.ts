import { NextResponse } from 'next/server'
import { and, eq, sql } from 'drizzle-orm'

import { siteConfig } from '@/config/site'
import { clientIpFromRequest } from '@/lib/client-ip'
import { getDb } from '@/lib/db'
import { posts } from '@/lib/db/schema'
import { recordPostView } from '@/lib/data/analytics'
import { maybePruneRateLimits, rateLimit } from '@/lib/rate-limit'
import { slugSchema } from '@/lib/validation'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Record one view of a published post.
 *
 * The body is a slug and nothing else: no identifier, no IP, no cookie. The
 * client fires this once per browser session, so the number is an honest
 * "how many times was this opened", not a unique-visitor estimate.
 */
export async function POST(request: Request) {
  /*
   * Insist on a JSON content type, and on the request coming from this site.
   *
   * Without the first check this endpoint is a CORS "simple request": a body
   * of `text/plain` needs no preflight, so any page anywhere could make each
   * of *its* visitors POST here from their own real address. Per-IP limiting
   * cannot help against that, because every request genuinely does come from
   * a different person.
   *
   * `Origin` is absent on same-origin fetches in some browsers, so a missing
   * one is allowed; a *wrong* one never is.
   */
  if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') {
    return NextResponse.json({ ok: false }, { status: 400 })
  }

  const origin = request.headers.get('origin')
  if (origin && origin !== siteConfig.url) {
    return NextResponse.json({ ok: false }, { status: 403 })
  }

  let slug: unknown

  try {
    const body = (await request.json()) as { slug?: unknown }
    slug = body.slug
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 })
  }

  const parsed = slugSchema.safeParse(slug)
  if (!parsed.success) return NextResponse.json({ ok: false }, { status: 400 })

  // Two database writes per request, unauthenticated: without a ceiling this
  // is a free way to exhaust the connection pool and inflate the counts. The
  // limit is generous enough that no real reader will ever meet it.
  const limit = await rateLimit(`views:${clientIpFromRequest(request)}`, 60, 60)
  // Always 204: whether a view was counted is not the caller's business.
  if (!limit.allowed) return new NextResponse(null, { status: 204 })
  maybePruneRateLimits()

  try {
    const db = await getDb()

    const [post] = await db
      .select({ id: posts.id })
      .from(posts)
      .where(
        and(
          eq(posts.slug, parsed.data),
          eq(posts.published, true),
          sql`${posts.publishedAt} < (unixepoch())`,
        ),
      )
      .limit(1)

    // Unknown or unpublished slugs are ignored, not reported, the endpoint
    // must not double as a way to discover drafts.
    if (post) await recordPostView(post.id)
  } catch (error) {
    console.error('[views] failed to record', error)
  }

  return new NextResponse(null, { status: 204 })
}
