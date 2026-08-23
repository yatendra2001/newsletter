'use client'

import { useActionState, useId } from 'react'
import { useFormStatus } from 'react-dom'

import { loginAction } from '@/app/actions/auth'
import { initialLoginState } from '@/app/actions/state'

function Submit() {
  const { pending } = useFormStatus()
  return (
    <button type="submit" className="btn btn-primary w-full justify-center" disabled={pending}>
      {pending ? 'Checking…' : 'Sign in'}
    </button>
  )
}

export function LoginForm() {
  const [state, formAction] = useActionState(loginAction, initialLoginState)
  const emailId = useId()
  const passwordId = useId()

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <div>
        <label htmlFor={emailId} className="admin-label">
          Email
        </label>
        <input
          id={emailId}
          name="email"
          type="email"
          autoComplete="username"
          required
          autoFocus
          className="admin-input"
        />
      </div>

      <div>
        <label htmlFor={passwordId} className="admin-label">
          Password
        </label>
        <input
          id={passwordId}
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="admin-input"
        />
      </div>

      <Submit />

      {state.error ? (
        <p role="alert" className="ui" style={{ color: 'var(--accent)' }}>
          {state.error}
        </p>
      ) : null}
    </form>
  )
}
