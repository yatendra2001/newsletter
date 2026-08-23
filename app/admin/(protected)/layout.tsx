import { redirect } from 'next/navigation'

import { getSession } from '@/lib/auth/session'

/**
 * The gate on the admin area.
 *
 * This used to be middleware. It is a layout instead for two reasons: Next 16
 * compiles `proxy.ts` to Node middleware, which @opennextjs/cloudflare rejects
 * outright at build time; and a middleware check could only look at whether a
 * cookie is *present*, while this verifies the session for real.
 *
 * `/admin/login` sits outside this group, so it stays reachable.
 *
 * Every admin action and route handler still calls `requireSession()` itself.
 * A layout cannot protect a server action, only the action can.
 */
export default async function ProtectedAdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  if (!(await getSession())) redirect('/admin/login')

  return <>{children}</>
}
