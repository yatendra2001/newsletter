'use server'

import { and, eq, isNull, sql } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { after } from 'next/server'

import { clientIp } from '@/lib/client-ip'
import { getDb } from '@/lib/db'
import { subscribers } from '@/lib/db/schema'
import { markContactSubscribed, upsertContact } from '@/lib/email/contacts'
import { sendWelcomeEmail } from '@/lib/email/welcome'
import { maybePruneRateLimits, rateLimit } from '@/lib/rate-limit'
import { subscribeSchema } from '@/lib/validation'
import type { SubscribeState } from './state'

/**
 * Said back whatever actually happened.
 *
 * The same string for a new address, one already on the list, and one coming
 * back after unsubscribing, so the form cannot be used to test whether a
 * given address is subscribed. It has to be true in all three cases, which
 * rules out anything that claims something just changed.
 */
const CONFIRMATION = "Thank you for joining me on this. I'm glad you're here."

/**
 * Subscribe an email address.
 *
 * Deliberately says the same thing whether the address is new, already
 * subscribed, or returning after unsubscribing, so the form cannot be used
 * to test whether a given address is on the list.
 */
export async function subscribeAction(
  _prev: SubscribeState,
  formData: FormData,
): Promise<SubscribeState> {
  const parsed = subscribeSchema.safeParse({
    email: formData.get('email') ?? '',
    name: formData.get('name') ?? undefined,
    website: formData.get('website') ?? '',
  })

  if (!parsed.success) {
    return {
      status: 'error',
      message: parsed.error.issues[0]?.message ?? 'Please check that address.',
    }
  }

  const { email, name } = parsed.data
  const source = String(formData.get('source') ?? 'site').slice(0, 32)

  // Counted before the honeypot check, so a bot that trips it still burns
  // through its allowance rather than getting unlimited free attempts.
  const limit = await rateLimit(`subscribe:${await clientIp()}`, 5, 60 * 60)
  if (!limit.allowed) {
    return {
      status: 'error',
      message: 'Too many attempts. Try again in a little while.',
    }
  }
  maybePruneRateLimits()

  // Honeypot filled in, accept silently, so the bot learns nothing and no
  // row is written.
  if (parsed.data.website) {
    return { status: 'success', message: CONFIRMATION }
  }

  try {
    const db = await getDb()

    const [row] = await db
      .insert(subscribers)
      .values({ email, name, source })
      .onConflictDoUpdate({
        target: subscribers.email,
        set: {
          // Re-subscribing reactivates, except for an address that filed a
          // spam complaint, which nobody should be able to put back on the
          // list by typing it into a public form.
          status: sql`case when ${subscribers.status} = 'complained' then ${subscribers.status} else 'active' end`,
          unsubscribedAt: sql`case when ${subscribers.status} = 'complained' then ${subscribers.unsubscribedAt} else null end`,
          name: sql`coalesce(${subscribers.name}, ${name})`,
        },
      })
      .returning({
        id: subscribers.id,
        email: subscribers.email,
        name: subscribers.name,
        status: subscribers.status,
        resendContactId: subscribers.resendContactId,
        unsubscribeToken: subscribers.unsubscribeToken,
      })

    // The subscriber count is rendered on the homepage and nowhere else.
    //
    // This one stays on the response path deliberately. The action's reply
    // carries a freshly rendered payload for `/`, so revalidating after it
    // had already been sent would show the reader a count taken before their
    // own row landed.
    revalidatePath('/')

    // Everything Resend touches happens after the reply has gone out. None of
    // it changes what the reader is told, and all of it is a network round
    // trip they would otherwise sit and watch, which is most of why the
    // button used to feel stuck.
    if (row && row.status === 'active') {
      const subscriber = row
      try {
        after(() => followUp(subscriber))
      } catch (error) {
        // `after` throws synchronously if nothing provided a `waitUntil`.
        // That is a deployment problem, not this reader's problem: their row
        // is committed either way, so record it and still confirm.
        console.error('[subscribe] could not defer follow-up work', error)
      }
    }

    // The same reply either way: a different message would turn this form into
    // a way to test whether a given address is on the list.
    return { status: 'success', message: CONFIRMATION }
  } catch (error) {
    console.error('[subscribe] failed', error)
    return {
      status: 'error',
      message: 'Something went wrong on my end. Try again in a moment.',
    }
  }
}

/** What one new subscriber is worth doing once nobody is waiting on it. */
type NewSubscriber = {
  id: string
  email: string
  name: string | null
  resendContactId: string | null
  unsubscribeToken: string
}

/**
 * Mirror the subscriber into Resend, then send the welcome note.
 *
 * Runs inside `after()`, so the reader already has their confirmation and
 * there is nobody left to report a failure to. Each half is isolated: a
 * Resend contact that will not sync must not cost this person their welcome.
 */
async function followUp(subscriber: NewSubscriber): Promise<void> {
  const db = await getDb()

  try {
    if (subscriber.resendContactId) {
      await markContactSubscribed(subscriber.email)
    } else {
      const { contactId } = await upsertContact({
        email: subscriber.email,
        name: subscriber.name,
      })
      if (contactId) {
        await db
          .update(subscribers)
          .set({ resendContactId: contactId })
          .where(eq(subscribers.id, subscriber.id))
      }
    }
  } catch (error) {
    console.error('[subscribe] resend sync failed', error)
  }

  try {
    // Claim the note before sending it, not after. The form is public and
    // takes anyone's address, so without this a stranger could type someone
    // else's and press the button repeatedly to mail-bomb them. Two requests
    // racing here both see a null column, but only one UPDATE matches it, and
    // only that one sends.
    const claimed = await db
      .update(subscribers)
      .set({ welcomeSentAt: new Date() })
      .where(and(eq(subscribers.id, subscriber.id), isNull(subscribers.welcomeSentAt)))
      .returning({ id: subscribers.id })

    if (claimed.length === 0) return

    const result = await sendWelcomeEmail({
      to: subscriber.email,
      unsubscribeToken: subscriber.unsubscribeToken,
    })

    // Release the claim only when the send might succeed on a later attempt.
    // A momentary Resend outage should not cost this address the one welcome
    // it will ever get; email simply not being configured should not make
    // every future subscribe retry it forever.
    if (result === 'failed') {
      await db
        .update(subscribers)
        .set({ welcomeSentAt: null })
        .where(eq(subscribers.id, subscriber.id))
    }
  } catch (error) {
    console.error('[subscribe] welcome note failed', error)
  }
}
