import { EntryList } from '@/components/entry-list'
import { SiteFooter } from '@/components/site-footer'
import { SiteHeader } from '@/components/site-header'
import { getPublishedPosts } from '@/lib/data/posts'
import { formatYear } from '@/lib/format'

export const revalidate = 3600

export const metadata = {
  title: 'Writing',
  description: 'Everything published, newest first.',
  alternates: { canonical: '/writing' },
}

export default async function WritingPage() {
  const posts = await getPublishedPosts()
  const oldest = posts.at(-1)

  return (
    <>
      <SiteHeader current="/writing" />

      <main id="main">
        <div className="rail-grid mt-10 md:mt-22">
          <div className="measure-cell">
            <h1 className="page-title">Writing</h1>

            {posts.length > 0 && oldest ? (
              <p className="meta mt-2">
                {posts.length} {posts.length === 1 ? 'piece' : 'pieces'} since{' '}
                {formatYear(oldest.publishedAt)}
              </p>
            ) : null}
          </div>
        </div>

        {/* Flat and chronological. No search, no tags, no filters, no pages, an archive this size does not need finding aids, and adding them
            would be the first thing here that exists only because other
            publishing platforms have it. */}
        <div className="mt-10 md:mt-14">
          {posts.length === 0 ? (
            <div className="rail-grid">
              <p className="measure-cell ui">Nothing published yet.</p>
            </div>
          ) : (
            <EntryList posts={posts} showReadingTime headingLevel={2} />
          )}
        </div>
      </main>

      <SiteFooter className="mt-16 md:mt-20" showSubscribe />
    </>
  )
}
