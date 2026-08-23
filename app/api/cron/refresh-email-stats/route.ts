import { NextResponse } from 'next/server'

import { refreshCampaignStats } from '@/lib/email/broadcast'
import { appEnv } from '@/lib/env'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Pull the latest open and click rates from Resend.
 *
 * Bearer token only. There is deliberately no session-cookie path: this makes
 * outbound API calls and database writes, and a cookie-authorised GET would be
 * drivable from any page the admin happened to visit. The admin dashboard uses
 * `refreshStatsAction` instead, which carries Next's origin check.
 *
 * Nothing calls this automatically. Cloudflare cron triggers require the
 * Worker to export a `scheduled()` handler, and the Worker that OpenNext
 * generates exports only `fetch`, so a declared trigger would silently never
 * fire. Point any external scheduler at this URL with:
 *
 *   Authorization: Bearer $CRON_SECRET
 *
 * or just use the button on the dashboard.
 */
export async function GET(request: Request) {
  const secret = (await appEnv()).CRON_SECRET

  if (!secret) {
    return NextResponse.json(
      { error: 'CRON_SECRET is not configured on this deployment.' },
      { status: 503 },
    )
  }

  if (request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { updated } = await refreshCampaignStats()
  return NextResponse.json({ ok: true, updated })
}
