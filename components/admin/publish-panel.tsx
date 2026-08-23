'use client'

import Link from 'next/link'
import { useActionState, useId, useState } from 'react'
import { useFormStatus } from 'react-dom'

import {
  deletePostAction,
  publishPostAction,
  sendTestEmailAction,
  unpublishPostAction,
} from '@/app/actions/posts'
import { initialPublishState, initialTestEmailState } from '@/app/actions/state'
import { formatLongDate } from '@/lib/format'

function PublishButton({ label }: { label: string }) {
  const { pending } = useFormStatus()
  return (
    <button type="submit" className="btn btn-primary" disabled={pending}>
      {pending ? 'Working…' : label}
    </button>
  )
}

function PlainSubmit({ label, className = 'btn' }: { label: string; className?: string }) {
  const { pending } = useFormStatus()
  return (
    <button type="submit" className={className} disabled={pending}>
      {pending ? '…' : label}
    </button>
  )
}

/**
 * Publishing, kept explicit.
 *
 * The email checkbox is separate from publishing, starts unchecked every
 * time, and is disabled once the post has already been sent, the failure
 * mode this guards against is emailing several hundred people twice, which
 * cannot be undone.
 */
export function PublishPanel({
  postId,
  published,
  publishedAt,
  slug,
  campaignCount,
  emailConfigured,
  dirty,
}: {
  postId: string
  published: boolean
  publishedAt: Date | null
  slug: string
  campaignCount: number
  emailConfigured: boolean
  dirty: boolean
}) {
  const [state, publishAction] = useActionState(publishPostAction, initialPublishState)
  const [testState, testAction] = useActionState(sendTestEmailAction, initialTestEmailState)
  const [sendEmail, setSendEmail] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const sendId = useId()
  const alreadySent = campaignCount > 0
  const canSend = emailConfigured && !alreadySent

  return (
    <section className="mt-14" style={{ borderTop: '1px solid var(--border)', paddingTop: 28 }}>
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h2 className="label">{published ? 'Live' : 'Publish'}</h2>
        {published ? (
          <Link href={`/${slug}`} className="nav-link ui" target="_blank" rel="noreferrer">
            View on the site &rarr;
          </Link>
        ) : null}
      </div>

      {published && publishedAt ? (
        <p className="ui mt-3">Published {formatLongDate(publishedAt)}.</p>
      ) : (
        <p className="ui mt-3">
          This is a draft. It is not on the site and does not appear in the feed.
        </p>
      )}

      {dirty ? (
        <p className="ui mt-3" style={{ color: 'var(--accent)' }}>
          You have unsaved changes. Save first, publishing uses what is stored.
        </p>
      ) : null}

      <form action={publishAction} className="mt-6 flex flex-col gap-5">
        <input type="hidden" name="id" value={postId} />

        <label
          htmlFor={sendId}
          className="ui flex items-start gap-3"
          style={{ color: canSend ? 'var(--text)' : 'var(--text-faint)' }}
        >
          <input
            id={sendId}
            type="checkbox"
            name="sendEmail"
            checked={sendEmail}
            disabled={!canSend}
            onChange={(event) => setSendEmail(event.target.checked)}
            style={{ marginTop: 4, accentColor: 'var(--text)' }}
          />
          <span>
            Also send this to subscribers
            {alreadySent ? (
              <em style={{ color: 'var(--text-faint)' }}>, already sent once, so this is off</em>
            ) : !emailConfigured ? (
              <em style={{ color: 'var(--text-faint)' }}>, Resend is not configured</em>
            ) : null}
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-4">
          <PublishButton
            label={
              published
                ? sendEmail
                  ? 'Send to subscribers'
                  : 'Update'
                : sendEmail
                  ? 'Publish and send'
                  : 'Publish to the website'
            }
          />

          {state.message ? (
            <span
              className="ui"
              role={state.status === 'error' ? 'alert' : 'status'}
              style={{
                color:
                  state.status === 'error' || state.status === 'partial'
                    ? 'var(--accent)'
                    : undefined,
              }}
            >
              {state.message}
            </span>
          ) : null}
        </div>
      </form>

      {emailConfigured ? (
        <form action={testAction} className="mt-6 flex flex-wrap items-center gap-4">
          <input type="hidden" name="id" value={postId} />
          <PlainSubmit label="Send a test to myself" />
          {testState.message ? (
            <span
              className="ui"
              role="status"
              style={{ color: testState.status === 'error' ? 'var(--accent)' : undefined }}
            >
              {testState.message}
            </span>
          ) : null}
        </form>
      ) : null}

      <div className="mt-12 flex flex-wrap items-center gap-6">
        {published ? (
          <form action={unpublishPostAction}>
            <input type="hidden" name="id" value={postId} />
            <PlainSubmit label="Unpublish" />
          </form>
        ) : null}

        {confirmDelete ? (
          <form action={deletePostAction} className="flex items-center gap-4">
            <input type="hidden" name="id" value={postId} />
            <span className="ui">This cannot be undone.</span>
            <PlainSubmit label="Delete permanently" className="btn btn-danger" />
            <button type="button" className="btn" onClick={() => setConfirmDelete(false)}>
              Keep it
            </button>
          </form>
        ) : (
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => setConfirmDelete(true)}
          >
            Delete this post
          </button>
        )}
      </div>
    </section>
  )
}
