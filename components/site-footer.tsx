import { SubscribeBlock } from '@/components/subscribe-block'
import { ThemeToggle } from '@/components/theme-toggle'
import { siteConfig } from '@/config/site'

/**
 * The footer, reduced to what it is actually for.
 *
 * No navigation: "Writing" and "About" already sit in the header of every page
 * that has one, and repeating them here made the foot of the page busier than
 * anything above it. What is left is the address, the feed, and the theme.
 * Three things you cannot get to any other way.
 *
 * No rule above it either. Whitespace separates it perfectly well, and the
 * page has enough hairlines doing real work in the writing list.
 */
export function SiteFooter({
  className = '',
  showSubscribe = false,
}: {
  className?: string
  showSubscribe?: boolean
}) {
  const host = siteConfig.url.replace(/^https?:\/\//, '')

  return (
    <footer className={`rail-grid ${className}`}>
      <div className="measure-cell">
        {showSubscribe ? (
          <div className="pb-14">
            <SubscribeBlock source="footer" copy={siteConfig.voice.subscribeCopy} />
          </div>
        ) : null}

        <div className="ui flex flex-wrap items-baseline justify-between gap-x-5 gap-y-2 pb-16">
          <span>{host}</span>

          <div className="flex flex-wrap items-baseline gap-x-5 gap-y-2">
            <a href="/rss.xml" className="nav-link">
              RSS
            </a>
            {siteConfig.socialLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="nav-link"
                rel="me noopener noreferrer"
                target="_blank"
              >
                {link.label}
              </a>
            ))}
            <ThemeToggle />
          </div>
        </div>
      </div>
    </footer>
  )
}
