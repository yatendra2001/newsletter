'use server'

import { eq } from 'drizzle-orm'

import { getDb } from '@/lib/db'
import { subscribers } from '@/lib/db/schema'
import { markContactUnsubscribed } from '@/lib/email/contacts'

export type UnsubscribeResult = 'done' | 'already' | 'invalid'

/**
 * Unsubscribe by token.
 *
 * The token is a random uuid tied to one subscriber, so the link works
 * without asking anyone to confirm who they are, and knowing someone's
 * email address is not enough to unsubscribe them.
 */
export async function unsubscribeByToken(token: string): Promise<UnsubscribeResult> {
  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)
  if (!isUuid) return 'invalid'

  try {
    const db = await getDb()

    const [row] = await db
      .select({
        id: subscribers.id,
        email: subscribers.email,
        status: subscribers.status,
      })
      .from(subscribers)
      .where(eq(subscribers.unsubscribeToken, token))
      .limit(1)

    if (!row) return 'invalid'
    if (row.status === 'unsubscribed') return 'already'

    await db
      .update(subscribers)
      .set({ status: 'unsubscribed', unsubscribedAt: new Date() })
      .where(eq(subscribers.id, row.id))

    // No `revalidatePath` here, and it must not come back.
    //
    // The unsubscribe page calls this during its own render, and Next throws
    // outright if a revalidation is requested in the render phase. The throw
    // landed in the catch below, so every genuine unsubscriber was told "that
    // link didn't work, reply and I'll take you off by hand", after they had
    // already been taken off. The only visible consequence of leaving it out
    // is that the homepage's subscriber line, which is banded rather than
    // exact, refreshes on its own schedule instead of instantly.
    await markContactUnsubscribed(row.email)

    return 'done'
  } catch (error) {
    console.error('[unsubscribe] failed', error)
    return 'invalid'
  }
}
