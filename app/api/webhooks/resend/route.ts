import { createHmac, timingSafeEqual } from 'node:crypto'

import { sql } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'

import { getDb } from '@/lib/db'
import { subscribers } from '@/lib/db/schema'
import { appEnv } from '@/lib/env'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Verify a Svix signature, which is what Resend uses for webhooks.
 *
 * The signed payload is "<id>.<timestamp>.<body>", and the header may carry
 * several space-separated signatures during a secret rotation.
 */
function verifySignature(
  secret: string,
  headers: Headers,
  body: string,
): boolean {
  const id = headers.get('svix-id')
  const timestamp = headers.get('svix-timestamp')
  const signatureHeader = headers.get('svix-signature')
  if (!id || !timestamp || !signatureHeader) return false

  // Reject anything older than five minutes, to blunt replay attempts.
  const age = Math.abs(Date.now() / 1000 - Number(timestamp))
  if (!Number.isFinite(age) || age > 300) return false

  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64')
  const expected = createHmac('sha256', key)
    .update(`${id}.${timestamp}.${body}`)
    .digest('base64')
  const expectedBuffer = Buffer.from(expected)

  return signatureHeader
    .split(' ')
    .map((part) => part.split(',')[1])
    .some((candidate) => {
      if (!candidate) return false
      const provided = Buffer.from(candidate)
      return (
        provided.length === expectedBuffer.length &&
        timingSafeEqual(provided, expectedBuffer)
      )
    })
}

type ResendEvent = {
  type?: string
  data?: {
    email?: string
    to?: string | string[]
    /** Present on contact events; the contact's actual opt-out state. */
    unsubscribed?: boolean
  }
}

/** Pull the affected address out of whichever field this event type uses. */
function emailFrom(event: ResendEvent): string | null {
  const raw = event.data?.email ?? event.data?.to
  const value = Array.isArray(raw) ? raw[0] : raw
  return typeof value === 'string' && value.includes('@') ? value.toLowerCase() : null
}

/**
 * Keep local subscriber status in step with Resend.
 *
 * Optional: without RESEND_WEBHOOK_SECRET the site works fine, the
 * unsubscribe count just reflects only our own unsubscribe links.
 */
export async function POST(request: Request) {
  const secret = (await appEnv()).RESEND_WEBHOOK_SECRET
  if (!secret) return NextResponse.json({ ok: true, skipped: 'not configured' })

  const body = await request.text()
  if (!verifySignature(secret, request.headers, body)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  }

  let event: ResendEvent
  try {
    event = JSON.parse(body) as ResendEvent
  } catch {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
  }

  const email = emailFrom(event)
  if (!email) return NextResponse.json({ ok: true })

  /**
   * `contact.updated` fires on *any* change to a contact, including the
   * `unsubscribed: false` update this app makes when someone re-subscribes.
   * Deriving the status from the event type alone would therefore unsubscribe
   * the very people who just signed up, so the payload's own flag decides.
   */
  const nextStatus = ((): 'active' | 'unsubscribed' | 'bounced' | 'complained' | null => {
    switch (event.type) {
      case 'contact.updated':
        return event.data?.unsubscribed === true ? 'unsubscribed' : 'active'
      case 'contact.deleted':
        return 'unsubscribed'
      case 'email.bounced':
        return 'bounced'
      case 'email.complained':
        return 'complained'
      default:
        return null
    }
  })()

  if (!nextStatus) return NextResponse.json({ ok: true })

  try {
    const db = await getDb()

    if (nextStatus === 'active') {
      // Only ever bring back someone who had unsubscribed. A spam complaint is
      // never undone by a contact edit.
      await db
        .update(subscribers)
        .set({ status: 'active', unsubscribedAt: null })
        .where(
          sql`lower(${subscribers.email}) = ${email} and ${subscribers.status} = 'unsubscribed'`,
        )
    } else {
      await db
        .update(subscribers)
        .set({
          status: nextStatus,
          // Only an actual opt-out carries an opt-out timestamp.
          ...(nextStatus === 'unsubscribed' ? { unsubscribedAt: new Date() } : {}),
        })
        .where(sql`lower(${subscribers.email}) = ${email}`)
    }

    revalidatePath('/')
  } catch (error) {
    console.error('[resend webhook] failed to apply', error)
  }

  return NextResponse.json({ ok: true })
}
