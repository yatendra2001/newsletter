import { SiteFooter } from '@/components/site-footer'
import { SiteHeader } from '@/components/site-header'
import { unsubscribeByToken } from '@/app/actions/unsubscribe'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Unsubscribe',
  robots: { index: false, follow: false },
}

const MESSAGES = {
  done: "You're unsubscribed. No hard feelings, the writing stays up here whenever you want it.",
  already: "You were already unsubscribed. Nothing more to do.",
  invalid:
    "That link didn't work. It may have already been used, or been cut short by an email client. Reply to any letter and I'll take you off by hand.",
  missing:
    'This page needs the link from the bottom of an email. Open the most recent one and use the unsubscribe link there.',
} as const

export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams
  const result = token ? await unsubscribeByToken(token) : 'missing'

  return (
    <>
      <SiteHeader />

      <main id="main">
        <div className="rail-grid mt-14 md:mt-24">
          <div className="measure-cell">
            <h1 className="page-title">Unsubscribe</h1>
            <p className="note mt-5">
              {MESSAGES[result]}
            </p>
          </div>
        </div>
      </main>

      <SiteFooter className="mt-20 md:mt-28" />
    </>
  )
}
