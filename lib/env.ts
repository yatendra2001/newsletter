import 'server-only'

import { getCloudflareContext } from '@opennextjs/cloudflare'

/**
 * Configuration, read from Worker bindings.
 *
 * On Workers there is no ambient `process.env` at module scope, secrets and
 * vars arrive on the request's `env`. Everything here is therefore a function
 * rather than a constant, and falls back to `process.env` so the same code
 * works under `next dev` and in scripts.
 */

export type AppEnv = {
  BETTER_AUTH_SECRET?: string
  BETTER_AUTH_URL?: string
  RESEND_API_KEY?: string
  RESEND_FROM_EMAIL?: string
  RESEND_AUDIENCE_ID?: string
  RESEND_WEBHOOK_SECRET?: string
  CRON_SECRET?: string
  NEXT_PUBLIC_SITE_URL?: string
}

export async function appEnv(): Promise<AppEnv> {
  try {
    const { env } = await getCloudflareContext({ async: true })
    // Bindings win; process.env covers `next dev` and node scripts.
    return { ...(process.env as AppEnv), ...(env as AppEnv) }
  } catch {
    return process.env as AppEnv
  }
}

/**
 * True when Resend is configured well enough to send anything at all.
 * Everything email-related degrades gracefully when this is false.
 */
export async function isEmailConfigured(): Promise<boolean> {
  const env = await appEnv()
  return Boolean(env.RESEND_API_KEY && env.RESEND_FROM_EMAIL && env.RESEND_AUDIENCE_ID)
}
