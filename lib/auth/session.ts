import 'server-only'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'

import { getAuth } from '@/lib/auth'

export type AdminUser = { id: string; email: string; name: string }

/**
 * The current admin session, or null.
 *
 * Safe to call from any server context. Returns null rather than throwing
 * when auth is not configured, so a half-configured deployment renders a
 * sign-in page instead of a stack trace.
 */
export async function getSession(): Promise<AdminUser | null> {
  try {
    const auth = await getAuth()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return null

    return {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
    }
  } catch (error) {
    console.error('[auth] could not read the session', error)
    return null
  }
}

/**
 * Assert an authenticated admin.
 *
 * Every admin server action and route handler calls this first. The proxy is
 * a convenience that keeps unauthenticated people out of the UI, it is not
 * the security boundary, because it only sees a cookie's presence, never
 * whether that cookie is valid.
 */
export async function requireSession(): Promise<AdminUser> {
  const session = await getSession()
  if (!session) throw new Error('UNAUTHORIZED')
  return session
}

/**
 * The guard for an admin *page*.
 *
 * Every admin page calls this as its first statement, before it reads
 * anything. The group layout redirects too, but a layout cannot protect a
 * page's output: Next renders the two concurrently, so by the time the
 * layout's redirect is decided the page has already queried the database and
 * its payload has been flushed into the body of that redirect. A 307 whose
 * body contains the subscriber list is still a leak; `curl` does not follow
 * the Location header unless you ask it to.
 *
 * Redirects rather than throwing, so a signed-out visitor lands on the sign-in
 * page instead of an error page, matching what the layout would have done.
 */
export async function requireAdminPage(): Promise<AdminUser> {
  const session = await getSession()
  if (!session) redirect('/admin/login')
  return session
}
