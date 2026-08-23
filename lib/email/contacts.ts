import 'server-only'

import { getResend } from './client'

/**
 * Mirror a subscriber into the Resend audience.
 *
 * Resend is the source of truth for *delivery*; our database is the source of
 * truth for *the site*. These calls never throw: a subscriber whose contact
 * failed to sync is still subscribed here, and the next send reconciles them.
 */
export async function upsertContact(input: {
  email: string
  name?: string | null
}): Promise<{ contactId: string | null; error: string | null }> {
  const resend = await getResend()
  if (!resend) return { contactId: null, error: 'Resend is not configured' }

  const [firstName, ...rest] = (input.name ?? '').trim().split(/\s+/).filter(Boolean)

  try {
    const { data, error } = await resend.client.contacts.create({
      audienceId: resend.audienceId,
      email: input.email,
      firstName: firstName || undefined,
      lastName: rest.length ? rest.join(' ') : undefined,
      unsubscribed: false,
    })

    if (error) return { contactId: null, error: error.message }
    return { contactId: data?.id ?? null, error: null }
  } catch (err) {
    return {
      contactId: null,
      error: err instanceof Error ? err.message : 'Unknown error',
    }
  }
}

/** Flag a contact as unsubscribed in Resend, keeping both systems in step. */
export async function markContactUnsubscribed(email: string): Promise<void> {
  const resend = await getResend()
  if (!resend) return

  try {
    await resend.client.contacts.update({
      audienceId: resend.audienceId,
      email,
      unsubscribed: true,
    })
  } catch {
    // Best effort. The local status is what gates our own sends.
  }
}

/** Re-activate a contact who subscribes again after unsubscribing. */
export async function markContactSubscribed(email: string): Promise<void> {
  const resend = await getResend()
  if (!resend) return

  try {
    await resend.client.contacts.update({
      audienceId: resend.audienceId,
      email,
      unsubscribed: false,
    })
  } catch {
    // Best effort, as above.
  }
}
