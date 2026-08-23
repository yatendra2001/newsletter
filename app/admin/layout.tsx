import type { Metadata } from 'next'
import Link from 'next/link'

import { logoutAction } from '@/app/actions/auth'
import { siteConfig } from '@/config/site'
import { getSession } from '@/lib/auth/session'

export const metadata: Metadata = {
  title: { default: 'Admin', template: `%s · ${siteConfig.siteName} admin` },
  robots: { index: false, follow: false, nocache: true },
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession()

  return (
    <div className="admin mx-auto w-full max-w-[960px] px-6 py-8">
      {session ? (
        <header className="flex flex-wrap items-baseline justify-between gap-4 pb-6">
          <div className="flex flex-wrap items-baseline gap-6">
            <Link
              href="/admin"
              className="nav-link"
              style={{ color: 'var(--text)', fontWeight: 500 }}
            >
              {siteConfig.siteName} admin
            </Link>
            <Link href="/admin/posts" className="nav-link ui">
              Posts
            </Link>
            <Link href="/admin/subscribers" className="nav-link ui">
              Subscribers
            </Link>
            <Link href="/" className="nav-link ui" target="_blank" rel="noreferrer">
              View site
            </Link>
          </div>

          <form action={logoutAction}>
            <button type="submit" className="nav-link ui bg-transparent cursor-pointer">
              Sign out
            </button>
          </form>
        </header>
      ) : null}

      <main id="main">{children}</main>
    </div>
  )
}
