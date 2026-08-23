import { Sparkline, Stat } from '@/components/admin/sparkline'
import {
  describeSubscriberCount,
  getRecentSubscribers,
  getSubscriberGrowth,
  getSubscriberStats,
} from '@/lib/data/subscribers'
import { formatCount, formatLongDate } from '@/lib/format'
import { requireAdminPage } from '@/lib/auth/session'

export const dynamic = 'force-dynamic'

export const metadata = { title: 'Subscribers' }

export default async function SubscribersPage() {
  // Before any query. The layout's redirect cannot protect this: Next renders
  // the layout and the page concurrently, so without this the page reaches the
  // database and its payload is flushed into the body of the 307 that was
  // supposed to keep it out. `requireSession` throws, which aborts the render.
  await requireAdminPage()

  const [stats, growth, recent] = await Promise.all([
    getSubscriberStats(),
    getSubscriberGrowth(90),
    getRecentSubscribers(50),
  ])

  const publicLine = describeSubscriberCount(stats.active)

  return (
    <div className="pb-20">
      <h1 className="page-title">Subscribers</h1>

      {publicLine ? (
        <p className="ui mt-3">
          The site currently says: <em>{publicLine}</em>
        </p>
      ) : (
        <p className="ui mt-3">The count is not shown on the site right now.</p>
      )}

      <section className="mt-10 grid grid-cols-2 gap-8 md:grid-cols-4">
        <Stat label="Active" value={formatCount(stats.active)} />
        <Stat label="Last 7 days" value={`+${formatCount(stats.last7Days)}`} />
        <Stat label="Last 30 days" value={`+${formatCount(stats.last30Days)}`} />
        <Stat label="Unsubscribed" value={formatCount(stats.unsubscribed)} />
      </section>

      <section className="mt-12">
        <h2 className="label">Growth, 90 days</h2>
        <div className="mt-3" style={{ maxWidth: 480 }}>
          <Sparkline values={growth.map((g) => g.cumulative)} label="Subscribers" height={56} />
        </div>
      </section>

      <section className="mt-14">
        <h2 className="label">Most recent</h2>

        {recent.length === 0 ? (
          <p className="ui mt-4">Nobody yet.</p>
        ) : (
          <table className="admin-table mt-4">
            <thead>
              <tr>
                <th scope="col">Email</th>
                <th scope="col">Name</th>
                <th scope="col">Status</th>
                <th scope="col">Joined</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((subscriber) => (
                <tr key={subscriber.id}>
                  <td style={{ fontVariantNumeric: 'tabular-nums' }}>{subscriber.email}</td>
                  <td style={{ color: 'var(--text-muted)' }}>{subscriber.name ?? '\u00b7'}</td>
                  <td style={{ color: 'var(--text-muted)' }}>{subscriber.status}</td>
                  <td style={{ color: 'var(--text-muted)' }}>
                    {formatLongDate(subscriber.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}
