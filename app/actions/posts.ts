'use server'

import { eq } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

import { requireSession } from '@/lib/auth/session'
import { getDb } from '@/lib/db'
import { posts } from '@/lib/db/schema'
import {
  ensureUniqueSlug,
  getAdjacentPosts,
  getPostById,
  type Adjacent,
} from '@/lib/data/posts'
import { renderForStorage } from '@/lib/markdown/precompute'
import { sendPostToSubscribers, sendTestEmail } from '@/lib/email/broadcast'
import { calculateReadingTime, deriveExcerpt, slugify } from '@/lib/markdown/utils'
import { postSchema } from '@/lib/validation'

import type { PostActionState, PublishState, TestEmailState } from './state'

/**
 * Invalidate every cached surface a post appears on.
 *
 * Paths rather than tags: the data layer is uncached on D1, so the only thing
 * holding stale content is the page cache itself.
 *
 * `neighbours` matters more than it looks. Publishing a post changes the
 * prev/next links on the articles either side of it, and those pages are
 * cached independently, without this, an existing article keeps showing
 * "Next →" pointing at the wrong post, or no link at all, until its own hour
 * elapses.
 */
async function revalidatePublic(slug?: string, neighbours?: Adjacent) {
  revalidatePath('/')
  revalidatePath('/writing')
  revalidatePath('/rss.xml')
  revalidatePath('/sitemap.xml')
  if (slug) revalidatePath(`/${slug}`)
  if (neighbours?.previous) revalidatePath(`/${neighbours.previous.slug}`)
  if (neighbours?.next) revalidatePath(`/${neighbours.next.slug}`)
}

function readPostForm(formData: FormData) {
  const title = String(formData.get('title') ?? '').trim()
  const rawSlug = String(formData.get('slug') ?? '').trim()

  return postSchema.safeParse({
    title,
    slug: rawSlug ? slugify(rawSlug) : slugify(title || 'untitled'),
    excerpt: String(formData.get('excerpt') ?? '').trim(),
    content: String(formData.get('content') ?? ''),
    seoDescription: String(formData.get('seoDescription') ?? '').trim(),
    coverImage: String(formData.get('coverImage') ?? '').trim(),
  })
}

/**
 * Create or update a post. Never changes published state, that is a separate,
 * explicit action, so saving a draft can never put it on the internet.
 */
export async function savePostAction(
  _prev: PostActionState,
  formData: FormData,
): Promise<PostActionState> {
  try {
    await requireSession()
  } catch {
    return { status: 'error', message: 'Your session expired. Sign in again.' }
  }

  const parsed = readPostForm(formData)
  if (!parsed.success) {
    return { status: 'error', message: parsed.error.issues[0]?.message ?? 'That did not save.' }
  }

  const id = String(formData.get('id') ?? '').trim() || null
  const data = parsed.data

  const values = {
    title: data.title,
    excerpt: data.excerpt || deriveExcerpt(data.content),
    content: data.content,
    // Highlighting is the most expensive thing this app does. Doing it here,
    // once per save, keeps it off every read entirely.
    contentHtml: await renderForStorage(data.content),
    readingTime: calculateReadingTime(data.content),
    // The editor has no field for these two, so they are only ever set outside
    // it. A form that does not mention one must leave it alone, not clear it.
    ...(formData.has('seoDescription') ? { seoDescription: data.seoDescription || null } : {}),
    ...(formData.has('coverImage') ? { coverImage: data.coverImage || null } : {}),
    updatedAt: new Date(),
  }

  try {
    const db = await getDb()

    if (id) {
      const existing = await getPostById(id)
      if (!existing) return { status: 'error', message: 'That post no longer exists.' }

      const slug = await ensureUniqueSlug(data.slug, id)
      await db.update(posts).set({ ...values, slug }).where(eq(posts.id, id))

      revalidatePath(`/admin/posts/${id}`)
      if (existing.published) await revalidatePublic(slug)
      if (existing.slug !== slug) await revalidatePublic(existing.slug)

      return {
        status: 'saved',
        message: 'Saved.',
        postId: id,
        saved: { slug, excerpt: values.excerpt },
      }
    }

    const slug = await ensureUniqueSlug(data.slug)
    const [created] = await db
      .insert(posts)
      .values({ ...values, slug, published: false })
      .returning({ id: posts.id })

    if (!created) return { status: 'error', message: 'Could not create that post.' }

    revalidatePath('/admin/posts')
    return {
      status: 'saved',
      message: 'Saved as a draft.',
      postId: created.id,
      saved: { slug, excerpt: values.excerpt },
    }
  } catch (error) {
    console.error('[savePost] failed', error)
    return { status: 'error', message: 'Something went wrong while saving.' }
  }
}

/**
 * Publish a post, and optionally send it.
 *
 * The website always goes live first. If the email then fails, the post stays
 * published and the failure is reported, a post on the site with no email is
 * recoverable; an email about a post that isn't there is not.
 */
export async function publishPostAction(
  _prev: PublishState,
  formData: FormData,
): Promise<PublishState> {
  try {
    await requireSession()
  } catch {
    return { status: 'error', message: 'Your session expired. Sign in again.' }
  }

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { status: 'error', message: 'Missing post id.' }

  // Unchecked checkboxes are absent from FormData, so this defaults to off.
  const sendEmail = formData.get('sendEmail') === 'on'

  try {
    const db = await getDb()

    const post = await getPostById(id)
    if (!post) return { status: 'error', message: 'That post no longer exists.' }
    if (!post.title.trim()) return { status: 'error', message: 'Give it a title first.' }
    if (!post.content.trim()) return { status: 'error', message: 'There is nothing to publish yet.' }

    const alreadyPublished = post.published
    const publishedAt = post.publishedAt ?? new Date()

    if (!alreadyPublished) {
      await db
        .update(posts)
        .set({ published: true, publishedAt, updatedAt: new Date() })
        .where(eq(posts.id, id))
    }

    // Fetched after the update, so the post itself is in the ordering and the
    // neighbours are the ones whose prev/next links actually changed.
    const neighbours = await getAdjacentPosts(post.id, publishedAt)
    await revalidatePublic(post.slug, neighbours)
    revalidatePath(`/admin/posts/${id}`)

    if (!sendEmail) {
      return {
        status: 'success',
        message: alreadyPublished ? 'Already live.' : 'Published.',
      }
    }

    const result = await sendPostToSubscribers({ ...post, published: true, publishedAt })
    revalidatePath('/admin')

    if (!result.ok) {
      return {
        status: 'partial',
        message: `Published, but the email did not send: ${result.error}`,
      }
    }

    return {
      status: 'success',
      message: `Published and sent to ${result.recipientCount} ${
        result.recipientCount === 1 ? 'subscriber' : 'subscribers'
      }.`,
    }
  } catch (error) {
    console.error('[publishPost] failed', error)
    return { status: 'error', message: 'Something went wrong while publishing.' }
  }
}

export async function unpublishPostAction(formData: FormData): Promise<void> {
  await requireSession()

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return

  const post = await getPostById(id)
  if (!post) return

  const db = await getDb()
  const neighbours = post.publishedAt
    ? await getAdjacentPosts(post.id, post.publishedAt)
    : undefined

  await db.update(posts).set({ published: false, updatedAt: new Date() }).where(eq(posts.id, id))

  await revalidatePublic(post.slug, neighbours)
  revalidatePath(`/admin/posts/${id}`)
}

export async function deletePostAction(formData: FormData): Promise<void> {
  await requireSession()

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return

  const post = await getPostById(id)
  if (!post) return

  const neighbours = post.publishedAt
    ? await getAdjacentPosts(post.id, post.publishedAt)
    : undefined

  // Campaign and view rows cascade from the foreign keys.
  const db = await getDb()
  await db.delete(posts).where(eq(posts.id, id))

  await revalidatePublic(post.slug, neighbours)
  revalidatePath('/admin/posts')
  redirect('/admin/posts')
}

export async function sendTestEmailAction(
  _prev: TestEmailState,
  formData: FormData,
): Promise<TestEmailState> {
  let session
  try {
    session = await requireSession()
  } catch {
    return { status: 'error', message: 'Your session expired. Sign in again.' }
  }

  const id = String(formData.get('id') ?? '').trim()
  const post = id ? await getPostById(id) : null
  if (!post) return { status: 'error', message: 'That post no longer exists.' }

  // Always to the admin's own address, never to an address from the form.
  const result = await sendTestEmail(post, session.email)

  return result.ok
    ? { status: 'sent', message: `Test sent to ${session.email}.` }
    : { status: 'error', message: result.error ?? 'The test email did not send.' }
}

/**
 * Render Markdown with the exact pipeline the published page uses, so the
 * preview is the article rather than an approximation of it.
 */
export async function previewMarkdownAction(markdown: string): Promise<string> {
  await requireSession()
  const { renderMarkdown } = await import('@/lib/markdown/render')
  return renderMarkdown(markdown)
}

export type RefreshStatsState = { status: 'idle' | 'done' | 'error'; message: string }

/**
 * Pull the latest open and click rates from Resend.
 *
 * A server action rather than a fetch to the cron route: actions carry Next's
 * built-in origin check and this one asserts the session itself, so it cannot
 * be triggered by a cross-site request the way a cookie-authorised GET could.
 */
export async function refreshStatsAction(): Promise<RefreshStatsState> {
  try {
    await requireSession()
  } catch {
    return { status: 'error', message: 'Your session expired. Sign in again.' }
  }

  try {
    const { refreshCampaignStats } = await import('@/lib/email/broadcast')
    const { updated } = await refreshCampaignStats()

    revalidatePath('/admin')
    return {
      status: 'done',
      message: updated === 0 ? 'Nothing to update.' : `Updated ${updated}.`,
    }
  } catch (error) {
    console.error('[refreshStats] failed', error)
    return { status: 'error', message: 'Could not reach Resend.' }
  }
}
