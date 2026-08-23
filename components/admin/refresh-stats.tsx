'use client'

import { useState, useTransition } from 'react'

import { refreshStatsAction } from '@/app/actions/posts'

/**
 * Pull the latest open and click rates from Resend on demand.
 *
 * Cloudflare cron triggers need a `scheduled()` export, and the Worker that
 * OpenNext generates only exports `fetch`, so there is no automatic refresh
 * unless something outside calls the cron route. This button is how the
 * numbers actually get updated.
 */
export function RefreshStatsButton() {
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  function refresh() {
    startTransition(async () => {
      const result = await refreshStatsAction()
      setFailed(result.status === 'error')
      setMessage(result.message)
    })
  }

  return (
    <span className="flex items-baseline gap-3">
      <button
        type="button"
        onClick={refresh}
        disabled={pending}
        className="nav-link ui bg-transparent cursor-pointer"
      >
        {pending ? 'Refreshing…' : 'Refresh from Resend'}
      </button>
      {message ? (
        <span
          className="ui"
          role="status"
          style={{ color: failed ? 'var(--accent)' : undefined }}
        >
          {message}
        </span>
      ) : null}
    </span>
  )
}
