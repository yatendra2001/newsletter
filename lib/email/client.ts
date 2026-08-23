import 'server-only'

import { Resend } from 'resend'

import { appEnv } from '@/lib/env'

export type ResendConfig = {
  client: Resend
  from: string
  audienceId: string
}

/**
 * The Resend client, or null when email is not configured.
 *
 * Every caller handles null. The site is fully usable, writing, reading,
 * RSS, analytics, before a Resend key exists; only sending is unavailable.
 *
 * A fresh client per call, because the API key comes from the request's
 * bindings. `Resend` is a thin fetch wrapper, so this costs nothing.
 */
export async function getResend(): Promise<ResendConfig | null> {
  const env = await appEnv()

  if (!env.RESEND_API_KEY || !env.RESEND_FROM_EMAIL || !env.RESEND_AUDIENCE_ID) {
    return null
  }

  return {
    client: new Resend(env.RESEND_API_KEY),
    from: env.RESEND_FROM_EMAIL,
    audienceId: env.RESEND_AUDIENCE_ID,
  }
}
