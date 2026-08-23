'use server'

import { APIError } from 'better-auth/api'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'

import { getAuth } from '@/lib/auth'
import { clientIp } from '@/lib/client-ip'
import { maybePruneRateLimits, rateLimit } from '@/lib/rate-limit'

import type { LoginState } from './state'

/**
 * Sign in.
 *
 * The rate limit here is not redundant with the one configured in
 * lib/auth/index.ts. Better Auth applies its limiter inside its HTTP router:
 * `onRequestRateLimit` runs only in `createRouter().onRequest`, so calling
 * `auth.api.signInEmail()` directly, as a server action must, walks straight
 * past it. Without this, the form would have no brute-force protection at all,
 * while the configuration would suggest otherwise.
 *
 * Better Auth's own limiter still covers `POST /api/auth/sign-in/email`, which
 * is publicly mounted and does go through the router.
 */
export async function loginAction(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase()
  const password = String(formData.get('password') ?? '')

  if (!email || !password) return { error: 'Enter your email and password.' }

  const limit = await rateLimit(`login:${await clientIp()}`, 6, 15 * 60)
  // Fail closed: this is the only thing between a stranger and an unlimited
  // number of password guesses, so a limiter outage must deny rather than
  // wave everyone through.
  if (!limit.allowed || limit.degraded) {
    const minutes = Math.max(1, Math.ceil(limit.retryAfter / 60))
    return {
      error: `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
    }
  }
  maybePruneRateLimits()

  try {
    const auth = await getAuth()
    await auth.api.signInEmail({
      body: { email, password },
      headers: await headers(),
      // Lets the nextCookies() plugin write the session cookie from here.
      asResponse: false,
    })
  } catch (error) {
    if (error instanceof APIError) {
      if (error.status === 429) {
        return { error: 'Too many attempts. Try again in a little while.' }
      }
      // Everything else collapses to one message, so a wrong address and a
      // wrong password are indistinguishable from outside.
      return { error: 'That combination did not work.' }
    }

    console.error('[login] failed', error)
    return { error: 'Something went wrong signing in.' }
  }

  redirect('/admin')
}

export async function logoutAction(): Promise<void> {
  try {
    const auth = await getAuth()
    await auth.api.signOut({ headers: await headers() })
  } catch (error) {
    console.error('[logout] failed', error)
  }

  redirect('/admin/login')
}
