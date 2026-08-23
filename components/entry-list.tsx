import Link from 'next/link'

import { formatRailDate, formatReadingTime, isoDate } from '@/lib/format'
import type { PostSummary } from '@/lib/data/posts'

/**
 * One row of the writing list.
 *
 * The date and reading time sit directly above the title, in the same column.
 * They used to hang in a rail off to the left, which looked precise in a
 * mockup and looked like stray debris on a real page.
 *
 * The whole row is one link, via a stretched pseudo-element rather than
 * `display: contents`, which would break link semantics for screen readers.
 */
function Meta({ post, showReadingTime }: { post: PostSummary; showReadingTime: boolean }) {
  return (
    <p className="meta entry-meta">
      <time dateTime={isoDate(post.publishedAt)}>{formatRailDate(post.publishedAt)}</time>
      {showReadingTime ? (
        <span className="entry-readtime">{formatReadingTime(post.readingTime)}</span>
      ) : null}
    </p>
  )
}

export function Entry({
  post,
  showDek = false,
  showReadingTime = false,
  headingLevel = 3,
}: {
  post: PostSummary
  showDek?: boolean
  showReadingTime?: boolean
  /**
   * The list is an h2 on /writing, where it is the page's own content, and an
   * h3 on the homepage, where a "Writing" h2 already sits above it. Hard-coding
   * one level would skip a level on whichever page it was wrong for.
   */
  headingLevel?: 2 | 3
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3'

  return (
    <article className="entry rail-grid">
      <div className="measure-cell">
        <Meta post={post} showReadingTime={showReadingTime} />

        <Heading className="entry-title">
          <Link href={`/${post.slug}`} className="entry-link">
            {post.title}
          </Link>
        </Heading>

        {showDek && post.excerpt ? <p className="entry-dek">{post.excerpt}</p> : null}
      </div>
    </article>
  )
}

/**
 * The lead piece on the homepage.
 *
 * The only place a post gets more than a line: full excerpt and an explicit
 * "Read" so the top of the site says plainly what it is. Everything below it
 * is an index.
 */
export function LeadEntry({ post }: { post: PostSummary }) {
  return (
    <article className="entry rail-grid">
      <div className="measure-cell">
        <Meta post={post} showReadingTime />

        <h3 className="entry-title lead-title">
          <Link href={`/${post.slug}`} className="entry-link">
            {post.title}
          </Link>
        </h3>

        {post.excerpt ? <p className="entry-dek">{post.excerpt}</p> : null}

        <span className="ui lead-read" aria-hidden="true">
          Read <span className="lead-read-arrow">&rarr;</span>
        </span>
      </div>
    </article>
  )
}

export function EntryList({
  posts,
  dekCount,
  showReadingTime = false,
  headingLevel = 3,
}: {
  posts: PostSummary[]
  /** Rows carrying a one-line excerpt. Omit to show one on every row. */
  dekCount?: number
  showReadingTime?: boolean
  headingLevel?: 2 | 3
}) {
  return (
    <div>
      {posts.map((post, i) => (
        <Entry
          key={post.id}
          post={post}
          showDek={dekCount === undefined || i < dekCount}
          showReadingTime={showReadingTime}
          headingLevel={headingLevel}
        />
      ))}
    </div>
  )
}
