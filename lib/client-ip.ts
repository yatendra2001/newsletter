import 'server-only'

import { headers } from 'next/headers'

/**
 * The client's IP address, for rate limiting only. Never stored.
 *
 * On Cloudflare the only trustworthy source is `CF-Connecting-IP`, which the
 * edge sets and overwrites on every request. `X-Forwarded-For` is *not* safe:
 * Cloudflare appends to it, so a client that sends its own
 * `X-Forwarded-For: 1.2.3.4` makes 1.2.3.4 the leftmost entry. Reading the
 * left of that header, the usual idiom behind a normal proxy, lets anyone
 * mint a fresh rate-limit bucket per request just by varying a header.
 *
 * The fallbacks exist for `next dev` and for tests, where the Cloudflare
 * headers are absent; there the rightmost `X-Forwarded-For` hop is the one the
 * local proxy actually appended.
 */
export async function clientIp(): Promise<string> {
  const h = await headers()

  const cloudflare = h.get('cf-connecting-ip')
  if (cloudflare) return cloudflare

  const real = h.get('x-real-ip')
  if (real) return real

  const forwarded = h.get('x-forwarded-for')
  if (forwarded) {
    const hops = forwarded.split(',').map((s) => s.trim()).filter(Boolean)
    // Rightmost, not leftmost: the last hop is the one added by the proxy
    // closest to us, and so the one a client cannot forge.
    return hops.at(-1) ?? 'unknown'
  }

  return 'unknown'
}

/**
 * The same rule, for a bare `Request`, route handlers that already have one
 * do not need to reach for `headers()`.
 */
export function clientIpFromRequest(request: Request): string {
  const h = request.headers

  const cloudflare = h.get('cf-connecting-ip')
  if (cloudflare) return cloudflare

  const real = h.get('x-real-ip')
  if (real) return real

  const forwarded = h.get('x-forwarded-for')
  if (forwarded) {
    const hops = forwarded.split(',').map((s) => s.trim()).filter(Boolean)
    return hops.at(-1) ?? 'unknown'
  }

  return 'unknown'
}
