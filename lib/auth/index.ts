import 'server-only'

import { getCloudflareContext } from '@opennextjs/cloudflare'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { nextCookies } from 'better-auth/next-js'

import { siteConfig } from '@/config/site'
import { getDb } from '@/lib/db'
import * as authSchema from '@/lib/db/auth-schema'

/**
 * Better Auth, configured for exactly one person.
 *
 * The instance is built per request rather than at module scope, because the
 * D1 binding it needs only exists inside a request. Construction is cheap,
 * no connections are opened, and it keeps the auth instance and the database
 * handle from ever disagreeing about which environment they are in.
 */
export async function getAuth() {
  const [db, { env }] = await Promise.all([
    getDb(),
    getCloudflareContext({ async: true }),
  ])

  const secret = env.BETTER_AUTH_SECRET ?? process.env.BETTER_AUTH_SECRET
  if (!secret) {
    throw new Error(
      'BETTER_AUTH_SECRET is not set. Generate one with `openssl rand -base64 32` and add it with `wrangler secret put BETTER_AUTH_SECRET`.',
    )
  }

  const baseURL =
    env.BETTER_AUTH_URL ?? process.env.BETTER_AUTH_URL ?? siteConfig.url

  return betterAuth({
    appName: siteConfig.siteName,
    secret,
    baseURL,

    database: drizzleAdapter(db, { provider: 'sqlite', schema: authSchema }),

    emailAndPassword: {
      enabled: true,
      /**
       * Nobody may create an account. The single admin is inserted by
       * `npm run admin:create`, which writes through the internal adapter and
       * so is unaffected by this. Without it, `/api/auth/sign-up/email` would
       * be a public endpoint that grants access to the admin area.
       */
      disableSignUp: true,
      minPasswordLength: 12,
      autoSignIn: false,
    },

    /**
     * Database-backed, not in-memory: Workers creates isolates freely, and a
     * per-isolate counter could be sidestepped by landing on a cold one.
     * Six attempts per fifteen minutes on the sign-in route.
     */
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: 60,
      max: 60,
      customRules: {
        '/sign-in/email': { window: 15 * 60, max: 6 },
      },
    },

    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },

    advanced: {
      /*
       * Fail closed. `baseURL` comes from NEXT_PUBLIC_SITE_URL, which Next
       * inlines at BUILD time, so a developer who left
       * `NEXT_PUBLIC_SITE_URL=http://localhost:3000` in .env.local and then
       * built for production would ship a session cookie with no `Secure`
       * flag over HTTPS, silently. Anchoring on NODE_ENV as well means a
       * production build always gets a secure cookie regardless.
       */
      useSecureCookies: process.env.NODE_ENV === 'production' || baseURL.startsWith('https://'),
      defaultCookieAttributes: { sameSite: 'lax', httpOnly: true },
      /**
       * Better Auth defaults to `x-forwarded-for`, which Cloudflare appends to
       * rather than replaces, so a client can put any address at its head.
       * `cf-connecting-ip` is set by the edge and cannot be forged. Without
       * this, its rate limiter would bucket every request together and
       * `session.ip_address` would be meaningless.
       */
      ipAddress: {
        ipAddressHeaders: ['cf-connecting-ip', 'x-real-ip'],
      },
    },

    // Lets server actions set the session cookie.
    plugins: [nextCookies()],
  })
}

export type Auth = Awaited<ReturnType<typeof getAuth>>
export type AdminSession = NonNullable<
  Awaited<ReturnType<Auth['api']['getSession']>>
>
