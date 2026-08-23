import Link from 'next/link'

import { siteConfig } from '@/config/site'

/**
 * One row. No border, no background, nothing sticky, no hamburger.
 *
 * The homepage does not render this at all, there the masthead is the
 * header, and repeating the name under it would be furniture for its own
 * sake.
 */
export function SiteHeader({ current }: { current?: string }) {
  return (
    <header className="rail-grid pt-12">
      <div className="measure-cell flex items-baseline justify-between gap-6">
        <Link
          href="/"
          className="nav-link"
          style={{ color: 'var(--text)', fontFamily: 'var(--font-sans)', fontSize: 15, fontWeight: 500 }}
        >
          {siteConfig.siteName}
        </Link>

        <nav aria-label="Main" className="flex items-baseline gap-6">
          {siteConfig.nav.map((item) => {
            const isCurrent = current === item.href
            return (
              <Link
                key={item.href}
                href={item.href}
                className="nav-link ui"
                data-current={isCurrent}
                aria-current={isCurrent ? 'page' : undefined}
              >
                {item.label}
              </Link>
            )
          })}
        </nav>
      </div>
    </header>
  )
}
