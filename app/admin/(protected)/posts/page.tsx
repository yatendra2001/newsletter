import Link from 'next/link'

import { getAllPostsForAdmin } from '@/lib/data/posts'
import { formatLongDate } from '@/lib/format'
import { requireAdminPage } from '@/lib/auth/session'

export const dynamic = 'force-dynamic'

export const metadata = { title: 'Posts' }

export default async function AdminPostsPage() {
  // Before any query. The layout's redirect cannot protect this: Next renders
  // the layout and the page concurrently, so without this the page reaches the
  // database and its payload is flushed into the body of the 307 that was
  // supposed to keep it out. `requireSession` throws, which aborts the render.
  await requireAdminPage()

  const posts = await getAllPostsForAdmin()
  const drafts = posts.filter((p) => !p.published)
  const published = posts.filter((p) => p.published)

  return (
    <div className="pb-20">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="page-title">Posts</h1>
        <Link href="/admin/posts/new" className="btn btn-primary">
          New post
        </Link>
      </div>

      {posts.length === 0 ? (
        <p className="ui mt-8">Nothing here yet. Start one.</p>
      ) : (
        <>
          {drafts.length > 0 ? (
            <section className="mt-12">
              <h2 className="label">Drafts</h2>
              <PostTable posts={drafts} />
            </section>
          ) : null}

          {published.length > 0 ? (
            <section className="mt-12">
              <h2 className="label">Published</h2>
              <PostTable posts={published} />
            </section>
          ) : null}
        </>
      )}
    </div>
  )
}

function PostTable({
  posts,
}: {
  posts: Awaited<ReturnType<typeof getAllPostsForAdmin>>
}) {
  return (
    <table className="admin-table mt-4">
      <thead>
        <tr>
          <th scope="col">Title</th>
          <th scope="col">Date</th>
          <th scope="col" className="num">
            Read
          </th>
        </tr>
      </thead>
      <tbody>
        {posts.map((post) => (
          <tr key={post.id}>
            <td>
              <Link href={`/admin/posts/${post.id}`} className="nav-link">
                {post.title || 'Untitled'}
              </Link>
              <div className="ui" style={{ fontSize: 13, color: 'var(--text-faint)' }}>
                /{post.slug}
              </div>
            </td>
            <td style={{ color: 'var(--text-muted)' }}>
              {post.publishedAt
                ? formatLongDate(post.publishedAt)
                : `Edited ${formatLongDate(post.updatedAt)}`}
            </td>
            <td className="num">{post.readingTime} min</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
