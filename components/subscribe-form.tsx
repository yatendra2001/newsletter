'use client'

import { useActionState, useEffect, useId, useRef } from 'react'
import { useFormStatus } from 'react-dom'

import { subscribeAction } from '@/app/actions/subscribe'
import { initialSubscribeState } from '@/app/actions/state'

function Submit() {
  const { pending } = useFormStatus()

  return (
    <button
      type="submit"
      className="submit"
      disabled={pending}
      /* The visible glyph is an arrow, so the button needs a real name. */
      aria-label={pending ? 'Sending' : 'Subscribe'}
    >
      {/* Arrow and ring are the same size and both centred in the same fixed
          box, so swapping them moves nothing. */}
      {pending ? (
        <span className="spinner" aria-hidden="true" />
      ) : (
        <span aria-hidden="true">&rarr;</span>
      )}
    </button>
  )
}

/**
 * One hairline and an arrow.
 *
 * On success the field is replaced in place by one line of text: no toast, no
 * modal, no checkmark. The confirmation should feel like being told something,
 * not like completing a funnel.
 */
export function SubscribeForm({ source = 'site' }: { source?: string }) {
  const [state, formAction] = useActionState(subscribeAction, initialSubscribeState)
  const emailId = useId()
  const statusId = useId()
  const confirmationRef = useRef<HTMLParagraphElement>(null)

  const succeeded = state.status === 'success'

  // The submit button the reader just pressed is gone on success, which would
  // otherwise drop focus to <body> and send the next Tab back to the top of
  // the page. Moving focus to the confirmation keeps their place and makes
  // sure a screen reader reads it.
  useEffect(() => {
    if (succeeded) confirmationRef.current?.focus()
  }, [succeeded])

  return (
    <div>
      {succeeded ? (
        <p
          ref={confirmationRef}
          id={statusId}
          className="note"
          role="status"
          tabIndex={-1}
          style={{ outline: 'none' }}
        >
          {state.message}
        </p>
      ) : (
        <form action={formAction} noValidate>
          {/* No visible caption: the placeholder says what goes here, and a
              page built around restraint does not need a micro-label above a
              single field. The label still exists for screen readers. */}
          <label htmlFor={emailId} className="sr-only">
            Your email address
          </label>

          <div className="subscribe-row">
            <input
              id={emailId}
              type="email"
              name="email"
              autoComplete="email"
              required
              placeholder="you@example.com"
              className="field"
              aria-describedby={state.status === 'error' ? statusId : undefined}
              aria-invalid={state.status === 'error' || undefined}
            />
            <Submit />
          </div>

          <input type="hidden" name="source" value={source} />

          {/* Honeypot. Hidden from people and from assistive technology, and
              out of the tab order; bots fill it in anyway. */}
          <div aria-hidden="true" className="absolute h-0 w-0 overflow-hidden opacity-0">
            <label htmlFor={`${emailId}-website`}>Website</label>
            <input
              id={`${emailId}-website`}
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
            />
          </div>

          {/* Rendered only when there is something to say, an always-present
              empty paragraph would leave a line of dead space under the field. */}
          {state.status === 'error' && state.message ? (
            <p
              id={statusId}
              role="alert"
              className="ui mt-3"
              style={{ color: 'var(--accent)' }}
            >
              {state.message}
            </p>
          ) : null}
        </form>
      )}
    </div>
  )
}
