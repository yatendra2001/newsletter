import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare'
import type { NextConfig } from 'next'

/**
 * Security headers. Kept deliberately small: this site loads no third-party
 * assets except an optional, self-chosen analytics script.
 */
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-DNS-Prefetch-Control', value: 'on' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
  },
  /*
   * Be honest about what this policy is for. `script-src` has to allow inline
   * scripts, because React's hydration payload is inline and the alternative,
   * a per-request nonce, forces every page to render dynamically and throws
   * away the prerendered cache this whole setup exists to keep. So this is
   * not XSS protection.
   *
   * What it does buy, all of which is real: nothing can be exfiltrated to
   * another origin (`default-src`/`connect-src`/`img-src`), no injected
   * `<base>` can reroute every relative URL on the page, no injected form can
   * post somewhere else, no plugin or iframe can be introduced, and the page
   * cannot be framed.
   *
   * Turning on analytics in config/site.ts means adding that host to both
   * `script-src` and `connect-src`, or the script will simply be blocked.
   */
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      // `data:` and `blob:` are for the editor's paste-an-image preview.
      "img-src 'self' data: blob:",
      "font-src 'self'",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "frame-src 'none'",
      'upgrade-insecure-requests',
    ].join('; '),
  },
]

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Pin the workspace root; otherwise a stray lockfile above this directory
  // makes Turbopack guess a different one.
  turbopack: { root: import.meta.dirname },
  poweredByHeader: false,
  images: {
    formats: ['image/avif', 'image/webp'],
    /**
     * Deliberately empty. `/_next/image` is always mounted, so a wildcard here
     * would let anyone use this domain to proxy images from any host on the
     * internet. Add the specific hostname you serve cover images from if you
     * ever start using next/image, nothing in the site does today.
     */
    remotePatterns: [],
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }]
  },
}

export default nextConfig

/**
 * Gives `next dev` the same Cloudflare bindings the deployed Worker gets, so
 * development exercises the real code paths instead of a stand-in.
 *
 * Two details matter here:
 *
 *  - `remoteBindings: false` pins development to the LOCAL D1 database, even
 *    though the binding is marked `remote` in wrangler.jsonc. Writing a post
 *    while running `npm run dev` must never touch production.
 *  - It runs only in development. During `next build` this must NOT run: it
 *    would install a local context globally, and the prerender would then read
 *    the local database instead of the real one, which is exactly the bug the
 *    `remote` flag exists to prevent.
 */
if (process.env.NODE_ENV === 'development') {
  void initOpenNextCloudflareForDev({ remoteBindings: false })
}
