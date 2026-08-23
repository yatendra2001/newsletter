import 'server-only'

import { eq } from 'drizzle-orm'

import { absoluteUrl } from '@/config/site'
import { getDb } from '@/lib/db'
import { emailCampaigns, type Post } from '@/lib/db/schema'
import { getActiveSubscriberCount } from '@/lib/data/subscribers'

import { getResend } from './client'
import { renderMarkdownForEmail } from './render'
import { renderNewsletterEmail, renderNewsletterText } from './template'

/**
 * Resend substitutes this merge tag per recipient, which gives us a
 * one-click unsubscribe that stays in step with the audience without us
 * having to mint or manage tokens for broadcast sends.
 */
const RESEND_UNSUBSCRIBE_TAG = '{{{RESEND_UNSUBSCRIBE_URL}}}'

export type SendResult =
  | { ok: true; campaignId: string; recipientCount: number }
  | { ok: false; error: string; campaignId: string | null }

/**
 * Send a published post to the audience as a Resend broadcast.
 *
 * The campaign row is written *before* the network call, so a crash mid-send
 * leaves a visible `sending` record rather than silence, and so a second
 * attempt can be recognised instead of quietly double-sending.
 */
export async function sendPostToSubscribers(post: Post): Promise<SendResult> {
  const resend = await getResend()
  if (!resend) {
    return {
      ok: false,
      campaignId: null,
      error:
        'Resend is not configured. Set RESEND_API_KEY, RESEND_FROM_EMAIL and RESEND_AUDIENCE_ID.',
    }
  }

  const db = await getDb()

  if (!post.published || !post.publishedAt) {
    return { ok: false, campaignId: null, error: 'Only a published post can be sent.' }
  }

  // Refuse to send the same post twice.
  const existing = await db
    .select({ id: emailCampaigns.id, status: emailCampaigns.status })
    .from(emailCampaigns)
    .where(eq(emailCampaigns.postId, post.id))

  if (existing.some((c) => c.status === 'sent' || c.status === 'sending')) {
    return {
      ok: false,
      campaignId: existing[0]?.id ?? null,
      error: 'This post has already been sent to subscribers.',
    }
  }

  const recipientCount = await getActiveSubscriberCount()
  if (recipientCount === 0) {
    return { ok: false, campaignId: null, error: 'There are no active subscribers to send to.' }
  }

  const [campaign] = await db
    .insert(emailCampaigns)
    .values({
      postId: post.id,
      status: 'sending',
      subject: post.title,
      recipientCount,
    })
    .returning({ id: emailCampaigns.id })

  const campaignId = campaign?.id ?? null
  if (!campaignId) {
    return { ok: false, campaignId: null, error: 'Could not create the campaign record.' }
  }

  const fail = async (error: string): Promise<SendResult> => {
    await db
      .update(emailCampaigns)
      .set({ status: 'failed', error: error.slice(0, 1000) })
      .where(eq(emailCampaigns.id, campaignId))
    return { ok: false, campaignId, error }
  }

  try {
    const contentHtml = await renderMarkdownForEmail(post.content)

    const html = renderNewsletterEmail({
      title: post.title,
      contentHtml,
      publishedAt: post.publishedAt,
      slug: post.slug,
      unsubscribeUrl: RESEND_UNSUBSCRIBE_TAG,
    })

    const text = renderNewsletterText({
      title: post.title,
      markdown: post.content,
      slug: post.slug,
      publishedAt: post.publishedAt,
      unsubscribeUrl: RESEND_UNSUBSCRIBE_TAG,
    })

    const created = await resend.client.broadcasts.create({
      audienceId: resend.audienceId,
      from: resend.from,
      subject: post.title,
      name: `${post.title}, ${post.publishedAt.toISOString().slice(0, 10)}`,
      previewText: post.excerpt.slice(0, 140) || undefined,
      html,
      text,
    })

    if (created.error || !created.data?.id) {
      return fail(created.error?.message ?? 'Resend did not return a broadcast id.')
    }

    const broadcastId = created.data.id

    await db
      .update(emailCampaigns)
      .set({ resendBroadcastId: broadcastId })
      .where(eq(emailCampaigns.id, campaignId))

    const sent = await resend.client.broadcasts.send(broadcastId)
    if (sent.error) return fail(sent.error.message)

    await db
      .update(emailCampaigns)
      .set({ status: 'sent', sentAt: new Date(), error: null })
      .where(eq(emailCampaigns.id, campaignId))

    return { ok: true, campaignId, recipientCount }
  } catch (err) {
    return fail(err instanceof Error ? err.message : 'Unknown error while sending.')
  }
}

/**
 * Pull open and click rates for every sent campaign back from Resend.
 *
 * The rates are computed here from the raw counts rather than read from the
 * API's own `open_rate` / `click_rate` fields, because those are ambiguous:
 * a value of `0.8` could be 0.8% or 80%, and any heuristic that guesses gets
 * genuinely low rates wrong by a factor of a hundred. Counts have no such
 * ambiguity.
 */
export async function refreshCampaignStats(): Promise<{ updated: number }> {
  const resend = await getResend()
  if (!resend) return { updated: 0 }

  const db = await getDb()

  const rows = await db
    .select({
      id: emailCampaigns.id,
      broadcastId: emailCampaigns.resendBroadcastId,
      sentAt: emailCampaigns.sentAt,
    })
    .from(emailCampaigns)
    .where(eq(emailCampaigns.status, 'sent'))

  let updated = 0

  for (const row of rows) {
    if (!row.broadcastId || !row.sentAt) continue

    try {
      const startDate = new Date(row.sentAt.getTime() - 24 * 60 * 60 * 1000)
      const { data, error } = await resend.client.emails.metrics({
        broadcastId: [row.broadcastId],
        metrics: ['delivered', 'sent', 'unique_opened', 'unique_clicked'],
        startDate: startDate.toISOString(),
        endDate: new Date().toISOString(),
      })

      if (error || !data) continue

      const count = (value: number | undefined): number =>
        typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0

      const delivered = count(data.totals.delivered) || count(data.totals.sent)
      const opened = count(data.totals.unique_opened)
      const clicked = count(data.totals.unique_clicked)

      // One decimal place, and null rather than a misleading 0% when nothing
      // has been delivered yet.
      const rate = (part: number): number | null =>
        delivered > 0 ? Math.round((part / delivered) * 1000) / 10 : null

      await db
        .update(emailCampaigns)
        .set({
          openRate: rate(opened),
          clickRate: rate(clicked),
          ...(delivered > 0 ? { recipientCount: delivered } : {}),
        })
        .where(eq(emailCampaigns.id, row.id))

      updated++
    } catch {
      // One campaign failing to refresh must not stop the rest.
    }
  }

  return { updated }
}

/** Send a single copy of a post to one address, for checking it before a send. */
export async function sendTestEmail(
  post: Post,
  to: string,
): Promise<{ ok: boolean; error?: string }> {
  const resend = await getResend()
  if (!resend) return { ok: false, error: 'Resend is not configured.' }

  try {
    const contentHtml = await renderMarkdownForEmail(post.content)
    const publishedAt = post.publishedAt ?? new Date()
    const unsubscribeUrl = absoluteUrl('/unsubscribe')

    const { error } = await resend.client.emails.send({
      from: resend.from,
      to,
      subject: `[Test] ${post.title}`,
      html: renderNewsletterEmail({
        title: post.title,
        contentHtml,
        publishedAt,
        slug: post.slug,
        unsubscribeUrl,
      }),
      text: renderNewsletterText({
        title: post.title,
        markdown: post.content,
        slug: post.slug,
        publishedAt,
        unsubscribeUrl,
      }),
    })

    return error ? { ok: false, error: error.message } : { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unknown error.' }
  }
}
