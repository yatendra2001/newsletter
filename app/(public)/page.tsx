import Link from 'next/link'

import { EntryList, LeadEntry } from '@/components/entry-list'
import { SiteFooter } from '@/components/site-footer'
import { SubscribeBlock } from '@/components/subscribe-block'
import { siteConfig } from '@/config/site'
import { getPublishedPosts } from '@/lib/data/posts'

export const revalidate = 3600

export const metadata = {
  // `absolute` so the root layout's "%s, Yaten" template does not append the
  // name a second time.
  title: { absolute: `${siteConfig.siteName} · ${siteConfig.description}` },
  alternates: { canonical: '/' },
}

/**
 * How many posts the homepage lists before it starts pointing at the archive.
 * Below this, the homepage *is* the archive and a link to /writing would send
 * the reader to the same list twice.
 */
const HOMEPAGE_POSTS = 5

export default async function HomePage() {
  // One more than shown, purely to know whether there is a "more" to link to.
  const posts = await getPublishedPosts(HOMEPAGE_POSTS + 1)
  const visible = posts.slice(0, HOMEPAGE_POSTS)
  const [lead, ...rest] = visible
  const hasMore = posts.length > HOMEPAGE_POSTS

  return (
    <>
      <main id="main">
        {/* The masthead is the header: no nav bar above it, nothing repeated
            below it. The name is set at imprint size and the sentence at full
            ink, so the reader meets the sentence before the person. */}
        <div className="rail-grid pt-14 md:pt-24">
          <div className="measure-cell">
            <h1 className="masthead-name">{siteConfig.siteName}</h1>

            <p className="tagline mt-4">{siteConfig.description}</p>

            <p className="bio mt-8">{siteConfig.voice.bio}</p>

            <div className="mt-10 md:mt-11">
              <SubscribeBlock source="home" copy={siteConfig.voice.subscribeCopy} showCount />
            </div>
          </div>
        </div>

        {/* The one rule on the page. It marks where the person stops and the
            writing starts, which is the only division here worth drawing. */}
        <div className="rail-grid mt-14 md:mt-16">
          <div className="measure-cell" style={{ borderTop: 'var(--hairline) solid var(--border)' }} />
        </div>

        <section aria-labelledby="writing-heading" className="mt-11 md:mt-12">
          <div className="rail-grid">
            <h2 id="writing-heading" className="measure-cell label">
              Writing
            </h2>
          </div>

          <div className="mt-5">
            {lead ? (
              <>
                <LeadEntry post={lead} />
                <EntryList posts={rest} dekCount={2} />
              </>
            ) : (
              <div className="rail-grid">
                <p className="measure-cell ui">Nothing published yet.</p>
              </div>
            )}
          </div>

          {hasMore ? (
            <div className="rail-grid mt-8">
              <div className="measure-cell">
                <Link href="/writing" className="nav-link ui">
                  All writing <span className="lead-read-arrow">&rarr;</span>
                </Link>
              </div>
            </div>
          ) : null}
        </section>
      </main>

      <SiteFooter className="mt-16 md:mt-20" />
    </>
  )
}
