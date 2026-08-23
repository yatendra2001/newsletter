'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  useActionState,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from 'react'
import { useFormStatus } from 'react-dom'

import { previewMarkdownAction, savePostAction } from '@/app/actions/posts'
import { initialPostActionState } from '@/app/actions/state'
import { ImageLine } from '@/components/admin/image-line'
import { MarkdownToolbar, applyAction } from '@/components/admin/markdown-toolbar'
import { PublishPanel } from '@/components/admin/publish-panel'
import { useImageUploads } from '@/components/admin/use-image-uploads'
import { moveBlock } from '@/lib/editor/blocks'
import { replaceRange } from '@/lib/editor/caret'
import { uploadImage } from '@/lib/editor/upload'
import { slugify } from '@/lib/markdown/utils'
import type { Post } from '@/lib/db/schema'

function SaveButton({ dirty, uploading }: { dirty: boolean; uploading: boolean }) {
  const { pending } = useFormStatus()
  return (
    <button type="submit" className="btn" disabled={pending || !dirty || uploading}>
      {uploading ? 'Uploading…' : pending ? 'Saving…' : dirty ? 'Save' : 'Saved'}
    </button>
  )
}

export function PostEditor({
  post,
  campaignCount,
  emailConfigured,
}: {
  post: Post | null
  campaignCount: number
  emailConfigured: boolean
}) {
  const router = useRouter()
  const formRef = useRef<HTMLFormElement>(null)
  const contentRef = useRef<HTMLTextAreaElement>(null)

  const [title, setTitle] = useState(post?.title ?? '')
  const [slug, setSlug] = useState(post?.slug ?? '')
  const [excerpt, setExcerpt] = useState(post?.excerpt ?? '')
  const [content, setContent] = useState(post?.content ?? '')

  // "Dirty" is derived, not tracked: the current fields are compared against
  // the last snapshot that was successfully saved. No effect has to keep a
  // second copy of the truth in sync.
  const snapshot = JSON.stringify({ title, slug, excerpt, content })
  const [baseline, setBaseline] = useState(() =>
    JSON.stringify({
      title: post?.title ?? '',
      slug: post?.slug ?? '',
      excerpt: post?.excerpt ?? '',
      content: post?.content ?? '',
    }),
  )
  const dirty = snapshot !== baseline

  /**
   * Wrap the save action so the baseline advances, and a brand-new post
   * moves to its real URL, the moment the server confirms the write, rather
   * than a render later.
   */
  const [state, formAction] = useActionState(
    async (previous: typeof initialPostActionState, formData: FormData) => {
      const attempted = snapshot
      const result = await savePostAction(previous, formData)

      if (result.status === 'saved') {
        // Adopt whatever the server actually wrote, the slug may have been
        // de-duplicated, and an empty excerpt derived from the body, so the
        // form stops showing values that were never stored.
        const persisted = result.saved
        if (persisted) {
          setSlug(persisted.slug)
          setExcerpt(persisted.excerpt)
        }
        setBaseline(
          persisted
            ? JSON.stringify({
                title,
                slug: persisted.slug,
                excerpt: persisted.excerpt,
                content,
              })
            : attempted,
        )
        // Without this, a refresh on /admin/posts/new would create a second copy.
        if (!post && result.postId) router.replace(`/admin/posts/${result.postId}`)
      }

      return result
    },
    initialPostActionState,
  )

  // A new post gets its slug from the title until the slug is edited by hand.
  const [slugTouched, setSlugTouched] = useState(Boolean(post?.slug))

  const [preview, setPreview] = useState<string | null>(null)
  const [previewing, startPreview] = useTransition()

  /* Where the caret is, so the row under the textarea can say what it is
     standing on. `onSelect` covers moving it by mouse or keyboard; the effect
     covers the programmatic moves the image controls make. */
  const [caret, setCaret] = useState(0)
  const syncCaret = useCallback(() => {
    const textarea = contentRef.current
    if (textarea) setCaret(textarea.selectionStart)
  }, [])

  const uploads = useImageUploads({
    textareaRef: contentRef,
    setContent,
    upload: uploadImage,
  })

  const titleId = useId()
  const slugId = useId()
  const excerptId = useId()
  const contentId = useId()

  const postId = state.postId ?? post?.id ?? null

  // Read inside the keydown listener, which is registered once. Saving mid
  // upload would store the placeholder tokens as the post body.
  const uploadingRef = useRef(false)
  useEffect(() => {
    uploadingRef.current = uploads.uploading
  }, [uploads.uploading])

  // ⌘S saves, ⌘B / ⌘I / ⌘K format, the shortcuts a writer expects to work
  // without reaching for the toolbar.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      // ⌥↑ / ⌥↓ move the block the caret is in. The binding every editor uses
      // for "move this line", and the way an image gets repositioned without
      // being cut and retyped. Above the modifier check below on purpose,
      // which only lets ⌘ and Ctrl through.
      if (
        event.altKey &&
        !event.metaKey &&
        !event.ctrlKey &&
        (event.key === 'ArrowUp' || event.key === 'ArrowDown')
      ) {
        const target = contentRef.current
        if (!target || document.activeElement !== target) return

        const result = moveBlock(
          target.value,
          target.selectionStart,
          event.key === 'ArrowUp' ? -1 : 1,
        )
        if (!result) return

        event.preventDefault()
        replaceRange(target, result.from, result.to, result.text, setContent, result.caret)
        setCaret(result.caret)
        return
      }

      if (!(event.metaKey || event.ctrlKey)) return

      const key = event.key.toLowerCase()

      if (key === 's') {
        event.preventDefault()
        if (!uploadingRef.current) formRef.current?.requestSubmit()
        return
      }

      if (document.activeElement !== contentRef.current) return
      const textarea = contentRef.current
      if (!textarea) return

      const map: Record<string, Parameters<typeof applyAction>[1]> = {
        b: { label: 'B', title: 'Bold', before: '**', after: '**', placeholder: 'bold' },
        i: { label: 'I', title: 'Italic', before: '_', after: '_', placeholder: 'italic' },
        k: {
          label: 'Link',
          title: 'Link',
          before: '[',
          after: '](https://)',
          placeholder: 'text',
        },
      }

      const action = map[key]
      if (action) {
        event.preventDefault()
        applyAction(textarea, action, setContent)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // The caret also moves without any event of its own: an upload resolving,
  // a width being changed, a block being moved. Re-reading it after every
  // content change keeps the image line describing the right image.
  useEffect(() => {
    syncCaret()
  }, [content, syncCaret])

  // Warn before losing unsaved work, or an upload still in flight.
  useEffect(() => {
    if (!dirty && !uploads.uploading) return
    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty, uploads.uploading])

  function togglePreview() {
    if (preview !== null) {
      setPreview(null)
      return
    }
    startPreview(async () => {
      setPreview(await previewMarkdownAction(content))
    })
  }

  const words = content.trim() ? content.trim().split(/\s+/).length : 0

  return (
    <div className="pb-24">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <Link href="/admin/posts" className="nav-link ui">
          &larr; Posts
        </Link>
        <span className="ui" style={{ fontVariantNumeric: 'tabular-nums' }}>
          {words.toLocaleString('en-US')} words
          {post?.published ? ' · live' : ' · draft'}
        </span>
      </div>

      <form ref={formRef} action={formAction} className="mt-6 flex flex-col gap-6">
        {postId ? <input type="hidden" name="id" value={postId} /> : null}

        <div>
          <label htmlFor={titleId} className="admin-label">
            Title
          </label>
          <input
            id={titleId}
            name="title"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value)
              if (!slugTouched) setSlug(slugify(event.target.value))
            }}
            className="admin-input"
            style={{ fontSize: 18 }}
            autoFocus={!post}
            required
          />
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <div>
            <label htmlFor={slugId} className="admin-label">
              Slug
            </label>
            <input
              id={slugId}
              name="slug"
              value={slug}
              onChange={(event) => {
                setSlug(event.target.value)
                setSlugTouched(true)
              }}
              onBlur={(event) => setSlug(slugify(event.target.value))}
              className="admin-input"
              required
            />
            <p className="ui mt-2" style={{ fontSize: 13, color: 'var(--text-faint)' }}>
              /{slug || 'untitled'}
            </p>
          </div>

          <div>
            <label htmlFor={excerptId} className="admin-label">
              Excerpt
            </label>
            <input
              id={excerptId}
              name="excerpt"
              value={excerpt}
              onChange={(event) => setExcerpt(event.target.value)}
              className="admin-input"
              placeholder="Left empty, the opening lines are used."
              maxLength={400}
            />
          </div>
        </div>

        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
            <label htmlFor={contentId} className="admin-label mb-0">
              Writing
            </label>
            <button
              type="button"
              onClick={togglePreview}
              className="nav-link ui bg-transparent cursor-pointer"
              disabled={previewing}
            >
              {previewing ? 'Rendering…' : preview !== null ? 'Back to writing' : 'Preview'}
            </button>
          </div>

          {preview === null ? (
            <>
              <div className="mb-2">
                <MarkdownToolbar
                  textareaRef={contentRef}
                  onChange={setContent}
                />
              </div>
              <textarea
                id={contentId}
                ref={contentRef}
                name="content"
                value={content}
                onChange={(event) => setContent(event.target.value)}
                {...uploads.handlers}
                onSelect={syncCaret}
                onClick={syncCaret}
                onKeyUp={syncCaret}
                data-dropping={uploads.dragging || undefined}
                className="admin-textarea editor"
                style={{ minHeight: '60vh' }}
                spellCheck
              />

              {/* Always rendered, so nothing below it moves as the caret
                  travels through the document. */}
              <ImageLine
                textareaRef={contentRef}
                content={content}
                setContent={setContent}
                caret={caret}
                uploading={uploads.uploading}
                error={uploads.error}
                onDismissError={uploads.dismissError}
              />
              {uploads.offer ? (
                <p className="ui mt-2" style={{ fontSize: 13, color: 'var(--text-faint)' }}>
                  That paste also carried an image.{' '}
                  <button
                    type="button"
                    onClick={uploads.acceptOffer}
                    className="nav-link ui bg-transparent cursor-pointer"
                  >
                    Insert it instead
                  </button>
                </p>
              ) : null}
            </>
          ) : (
            <>
              {/* The preview renders through the published pipeline at the
                  published measure, so drafting looks like reading. */}
              <input type="hidden" name="content" value={content} />
              <div
                className="prose mt-2"
                style={{
                  maxWidth: 'var(--measure)',
                  minHeight: '60vh',
                  fontSize: 19,
                }}
                dangerouslySetInnerHTML={{ __html: preview }}
              />
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <SaveButton dirty={dirty} uploading={uploads.uploading} />
          {state.message ? (
            <span
              className="ui"
              role={state.status === 'error' ? 'alert' : 'status'}
              style={{ color: state.status === 'error' ? 'var(--accent)' : undefined }}
            >
              {state.message}
            </span>
          ) : null}
        </div>
      </form>

      {postId ? (
        <PublishPanel
          postId={postId}
          published={Boolean(post?.published)}
          publishedAt={post?.publishedAt ?? null}
          slug={post?.slug ?? slug}
          campaignCount={campaignCount}
          emailConfigured={emailConfigured}
          dirty={dirty}
        />
      ) : (
        <p className="ui mt-10">Save this draft before you can publish it.</p>
      )}
    </div>
  )
}
