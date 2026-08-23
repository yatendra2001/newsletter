/**
 * Initial values and result types for the form actions.
 *
 * These live outside the `'use server'` modules because such a file may only
 * export async functions, a plain constant exported alongside an action
 * fails the build.
 */

export type SubscribeState = {
  status: 'idle' | 'success' | 'error'
  message: string
}

export const initialSubscribeState: SubscribeState = { status: 'idle', message: '' }

export type LoginState = { error: string | null }

export const initialLoginState: LoginState = { error: null }

export type PostActionState = {
  status: 'idle' | 'saved' | 'error'
  message: string
  /** Set on the first save of a new post so the client can adopt the id. */
  postId?: string
  /**
   * What was actually written. The server may de-duplicate the slug and derive
   * an empty excerpt from the body, so the editor adopts these rather than
   * continuing to display values that were never stored.
   */
  saved?: { slug: string; excerpt: string }
}

export const initialPostActionState: PostActionState = { status: 'idle', message: '' }

export type PublishState = {
  status: 'idle' | 'success' | 'partial' | 'error'
  message: string
}

export const initialPublishState: PublishState = { status: 'idle', message: '' }

export type TestEmailState = { status: 'idle' | 'sent' | 'error'; message: string }

export const initialTestEmailState: TestEmailState = { status: 'idle', message: '' }
