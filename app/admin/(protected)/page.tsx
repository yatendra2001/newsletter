import Link from 'next/link'

import { Sparkline, Stat } from '@/components/admin/sparkline'
import { RefreshStatsButton } from '@/components/admin/refresh-stats'
import { isEmailConfigured } from '@/lib/env'
import {
  getCampaigns,
  getPostCounts,
  getPostPerformance,
  getTotalViews,
  getViewsOverTime,
} from '@/lib/data/analytics'
import { getSubscriberGrowth, getSubscriberStats } from '@/lib/data/subscribers'
import { formatCount, formatLongDate } from '@/lib/format'
import { requireAdminPage } from '@/lib/auth/session'

export const dynamic = 'force-dynamic'

export const metadata = { title: 'Dashboard' }

function percent(value: number | null): string {
  return value === null ? '\u00b7' : `${value.toFixed(1)}%`
}

export default async function AdminDashboard() {
  // Before any query. The layout's redirect cannot protect this: Next renders
  // the layout and the page concurrently, so without this the page reaches the
  // database and its payload is flushed into the body of the 307 that was
  // supposed to keep it out. `requireSession` throws, which aborts the render.
  await requireAdminPage()

  const [
    subscribers,
    growth,
    postCounts,
    totalViews,
    views,
    performance,
    campaigns,
    emailConfigured,
  ] = await Promise.all([
      getSubscriberStats(),
      getSubscriberGrowth(30),
      getPostCounts(),
      getTotalViews(),
      getViewsOverTime(30),
      getPostPerformance(),
      getCampaigns(10),
      isEmailConfigured(),
    ])

  const topPosts = performance.filter((p) => p.published).slice(0, 10)

  return (
    <div className="pb-20">
      <h1 className="page-title">Dashboard</h1>

      {/* Four numbers. Enough to know whether people are reading, and not
          enough to become a hobby. */}
      <section className="mt-10 grid grid-cols-2 gap-8 md:grid-cols-4">
        <Stat
          label="Subscribers"
          value={formatCount(subscribers.active)}
          note={
            subscribers.last30Days > 0 ? `+${subscribers.last30Days} in 30 days` : undefined
          }
        />
        <Stat label="Published" value={formatCount(postCounts.published)} note={
          postCounts.drafts > 0
            ? `${postCounts.drafts} draft${postCounts.drafts === 1 ? '' : 's'}`
            : undefined
        } />
        <Stat label="Views" value={formatCount(totalViews)} note="all time" />
        <Stat
          label="Unsubscribed"
          value={formatCount(subscribers.unsubscribed)}
          note={
            subscribers.bounced + subscribers.complained > 0
              ? `${subscribers.bounced + subscribers.complained} bounced or flagged`
              : undefined
          }
        />
      </section>

      <section className="mt-14 grid gap-10 md:grid-cols-2">
        <div>
          <h2 className="label">Subscribers, 30 days</h2>
          <div className="mt-3">
            <Sparkline values={growth.map((g) => g.cumulative)} label="Subscribers" />
          </div>
        </div>
        <div>
          <h2 className="label">Views, 30 days</h2>
          <div className="mt-3">
            <Sparkline values={views.map((v) => v.views)} label="Daily views" />
          </div>
        </div>
      </section>

      <section className="mt-14">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="label">Reading</h2>
          <Link href="/admin/posts" className="nav-link ui">
            All posts &rarr;
          </Link>
        </div>

        {topPosts.length === 0 ? (
          <p className="ui mt-4">Nothing published yet.</p>
        ) : (
          <table className="admin-table mt-4">
            <thead>
              <tr>
                <th scope="col">Post</th>
                <th scope="col">Published</th>
                <th scope="col" className="num">
                  Views
                </th>
              </tr>
            </thead>
            <tbody>
              {topPosts.map((post) => (
                <tr key={post.id}>
                  <td>
                    <Link href={`/admin/posts/${post.id}`} className="nav-link">
                      {post.title}
                    </Link>
                  </td>
                  <td style={{ color: 'var(--text-muted)' }}>
                    {post.publishedAt ? formatLongDate(post.publishedAt) : '\u00b7'}
                  </td>
                  <td className="num">{formatCount(post.views)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="mt-14">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <h2 className="label">Email</h2>
          {emailConfigured ? <RefreshStatsButton /> : null}
        </div>

        {!emailConfigured ? (
          <p className="ui mt-4">
            Resend is not configured, so nothing can be sent yet. Set{' '}
            <code>RESEND_API_KEY</code>, <code>RESEND_FROM_EMAIL</code> and{' '}
            <code>RESEND_AUDIENCE_ID</code>.
          </p>
        ) : campaigns.length === 0 ? (
          <p className="ui mt-4">No sends yet.</p>
        ) : (
          <table className="admin-table mt-4">
            <thead>
              <tr>
                <th scope="col">Post</th>
                <th scope="col">Sent</th>
                <th scope="col" className="num">
                  Recipients
                </th>
                <th scope="col" className="num">
                  Opened
                </th>
                <th scope="col" className="num">
                  Clicked
                </th>
              </tr>
            </thead>
            <tbody>
              {campaigns.map((campaign) => (
                <tr key={campaign.id}>
                  <td>
                    <Link href={`/admin/posts/${campaign.postId}`} className="nav-link">
                      {campaign.postTitle}
                    </Link>
                    {campaign.status === 'failed' ? (
                      <span className="ui" style={{ color: 'var(--accent)' }}>
                        {' '}, failed: {campaign.error}
                      </span>
                    ) : null}
                  </td>
                  <td style={{ color: 'var(--text-muted)' }}>
                    {campaign.sentAt ? formatLongDate(campaign.sentAt) : campaign.status}
                  </td>
                  <td className="num">{formatCount(campaign.recipientCount)}</td>
                  <td className="num">{percent(campaign.openRate)}</td>
                  <td className="num">{percent(campaign.clickRate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}
