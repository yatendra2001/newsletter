'use client'

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react'

import { insertBlock, replaceToken, replaceTokenInValue } from '@/lib/editor/caret'
import {
  altFromName,
  hasFiles,
  imageFilesFrom,
  imageMarkdown,
  pickFromClipboard,
  prepareImage,
} from '@/lib/editor/images'

export type UploadedImage = {
  url: string
  /** Trusted over the client's measurement when the endpoint returns it. */
  width?: number
  height?: number
}

export type UploadImage = (file: File, signal: AbortSignal) => Promise<UploadedImage>

/** A selection longer than this makes a bad alt attribute. */
const ALT_LIMIT = 120

/** How long the "there was also an image" offer stays on screen. */
const OFFER_MS = 12_000

/**
 * Paste and drop image handling for the post editor's textarea.
 *
 * The whole design rests on one idea: a placeholder token is written into the
 * document *synchronously*, inside the event handler, and the upload result
 * finds that token again by searching the live value. Nothing holds an index
 * across an await, so two pastes a half-second apart cannot land in each
 * other's place, and the author can keep typing, reordering paragraphs or
 * deleting the placeholder outright while the bytes are still in flight.
 */
export function useImageUploads({
  textareaRef,
  setContent,
  upload,
}: {
  textareaRef: RefObject<HTMLTextAreaElement | null>
  setContent: Dispatch<SetStateAction<string>>
  upload: UploadImage
}) {
  const [pending, setPending] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [offer, setOffer] = useState<File[] | null>(null)

  const inflight = useRef(new Map<string, AbortController>())
  const offerTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const running = inflight.current
    return () => {
      for (const controller of running.values()) controller.abort()
      running.clear()
      if (offerTimer.current) clearTimeout(offerTimer.current)
    }
  }, [])

  /**
   * Put the finished Markdown where the placeholder is now.
   *
   * The textarea is not always there to write into: toggling Preview
   * unmounts it, and an upload started just before that toggle resolves into
   * a component that no longer exists. The string path covers it.
   */
  const settle = useCallback(
    (token: string, replacement: string) => {
      const textarea = textareaRef.current
      if (textarea && replaceToken(textarea, token, replacement, setContent)) return
      setContent((value) => replaceTokenInValue(value, token, replacement))
    },
    [setContent, textareaRef],
  )

  const run = useCallback(
    async (token: string, file: File, alt: string) => {
      const controller = new AbortController()
      inflight.current.set(token, controller)
      setPending((count) => count + 1)

      try {
        const prepared = await prepareImage(file)
        if (!prepared.ok) throw new Error(prepared.reason)

        const result = await upload(prepared.file, controller.signal)

        settle(
          token,
          imageMarkdown({
            url: result.url,
            alt: alt || altFromName(file.name),
            width: result.width ?? prepared.width,
            height: result.height ?? prepared.height,
          }),
        )
      } catch (cause) {
        if (controller.signal.aborted) return
        const message = cause instanceof Error ? cause.message : 'That image did not upload.'
        setError(message)
        // Leave the document clean rather than leaving a dead placeholder to
        // be published by accident.
        settle(token, '')
      } finally {
        inflight.current.delete(token)
        setPending((count) => Math.max(0, count - 1))
      }
    },
    [settle, upload],
  )

  /**
   * Write one placeholder per file, then start the uploads.
   *
   * Everything up to the first `await` happens inside the event handler, so
   * the placeholders are in the document before the browser has repainted.
   */
  const start = useCallback(
    (textarea: HTMLTextAreaElement, files: File[], at?: number) => {
      setError(null)

      if (at !== undefined) textarea.setSelectionRange(at, at)

      const selected = textarea.value.slice(textarea.selectionStart, textarea.selectionEnd)

      // A short selection becomes the alt text: the words move into the
      // image rather than being destroyed by it. A long one is prose the
      // author wants to keep, so the image lands after it and the selection
      // survives.
      const consumable =
        selected.trim().length > 0 && selected.length <= ALT_LIMIT && !selected.includes('\n')

      const alt = consumable ? selected.trim() : ''

      let range = consumable
        ? { from: textarea.selectionStart, to: textarea.selectionEnd }
        : { from: textarea.selectionEnd, to: textarea.selectionEnd }

      files.forEach((file, index) => {
        // Only the first image may claim the selection as its alt text.
        const own = index === 0 ? alt : ''
        const token = placeholderFor(file, own)
        insertBlock(textarea, token, setContent, range)
        // Subsequent files stack after the previous block, at the caret
        // `insertBlock` just left behind.
        range = { from: textarea.selectionStart, to: textarea.selectionEnd }
        void run(token, file, own)
      })
    },
    [run, setContent],
  )

  const onPaste = useCallback(
    (event: ClipboardEvent<HTMLTextAreaElement>) => {
      const pick = pickFromClipboard(event.clipboardData)

      if (pick.kind === 'text') {
        // The clipboard held both. The text is being pasted normally, so the
        // image is only offered. No caret position is remembered: by the time
        // the offer is taken the text has been pasted and the caret has moved
        // to exactly where the image should go.
        setOffer(pick.images)
        if (offerTimer.current) clearTimeout(offerTimer.current)
        offerTimer.current = setTimeout(() => setOffer(null), OFFER_MS)
        return
      }

      if (pick.kind !== 'image') return

      event.preventDefault()
      start(event.currentTarget, pick.files)
    },
    [start],
  )

  const acceptOffer = useCallback(() => {
    const textarea = textareaRef.current
    if (!textarea || !offer) return
    setOffer(null)
    textarea.focus()
    start(textarea, offer)
  }, [offer, start, textareaRef])

  /**
   * `dragover` must be default-prevented for a drop to fire at all, but only
   * for file drags: leaving text drags alone keeps the textarea's own
   * drag-to-move-text behaviour, which is native and better than anything
   * reimplemented here.
   */
  const onDragOver = useCallback((event: DragEvent<HTMLTextAreaElement>) => {
    if (!hasFiles(event.dataTransfer)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    setDragging(true)
  }, [])

  const onDragLeave = useCallback((event: DragEvent<HTMLTextAreaElement>) => {
    // A textarea has no element children, so there is no enter/leave flicker
    // to count around.
    if (event.currentTarget === event.target) setDragging(false)
  }, [])

  const onDrop = useCallback(
    (event: DragEvent<HTMLTextAreaElement>) => {
      setDragging(false)

      const files = imageFilesFrom(event.dataTransfer)
      if (files.length === 0) return // A text drag: let the textarea have it.

      event.preventDefault()

      const textarea = event.currentTarget
      const at = caretFromPoint(textarea, event.clientX, event.clientY) ?? textarea.selectionStart
      start(textarea, files, at)
    },
    [start],
  )

  /**
   * A file dropped anywhere else in the window navigates to it, which throws
   * the draft away. `beforeunload` would ask first, but a dialog is not an
   * answer: the drop should simply do nothing.
   */
  useEffect(() => {
    function outside(event: DragEvent_) {
      if (!hasFiles(event.dataTransfer)) return false
      const target = event.target
      return !(target instanceof Node && textareaRef.current?.contains(target))
    }

    function onWindowDragOver(event: DragEvent_) {
      if (!outside(event)) return
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'none'
    }

    function onWindowDrop(event: DragEvent_) {
      if (!outside(event)) return
      event.preventDefault()
    }

    window.addEventListener('dragover', onWindowDragOver)
    window.addEventListener('drop', onWindowDrop)
    return () => {
      window.removeEventListener('dragover', onWindowDragOver)
      window.removeEventListener('drop', onWindowDrop)
    }
  }, [textareaRef])

  return {
    uploading: pending > 0,
    pending,
    error,
    dismissError: useCallback(() => setError(null), []),
    dragging,
    offer,
    acceptOffer,
    dismissOffer: useCallback(() => setOffer(null), []),
    /** Spread onto the <textarea>. */
    handlers: { onPaste, onDrop, onDragOver, onDragLeave },
  }
}

/** The DOM event, not React's synthetic one. */
type DragEvent_ = globalThis.DragEvent

/**
 * The placeholder.
 *
 * A Markdown image with a fragment-only URL: obviously provisional when read
 * in the raw editor, unique per upload, and harmless in a Preview. The
 * existing schema in lib/markdown/render.ts treats a fragment as a relative
 * URL and leaves it alone, so it renders as `<img src="#upload-…">` and shows
 * its alt text rather than throwing anything.
 */
function placeholderFor(file: File, alt: string): string {
  const id = crypto.randomUUID().slice(0, 8)
  const name = (alt || file.name || 'image').replace(/[[\]()\r\n]/g, '').slice(0, 40)
  return `![Uploading ${name}…](#upload-${id})`
}

/**
 * Where in the text the file was dropped.
 *
 * Chrome and Safari move the textarea's own caret to the drop point before
 * `drop` fires, so `selectionStart` is usually already right; Firefox does
 * not. Neither hit-testing API is reliable inside a textarea's UA shadow
 * tree, so this returns null more often than not and the caller falls back.
 */
function caretFromPoint(textarea: HTMLTextAreaElement, x: number, y: number): number | null {
  const doc = document as unknown as {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node | null; offset: number } | null
    caretRangeFromPoint?: (x: number, y: number) => Range | null
  }

  const position = doc.caretPositionFromPoint?.(x, y)
  if (position && position.offsetNode === textarea) return position.offset

  const range = doc.caretRangeFromPoint?.(x, y)
  if (range && range.startContainer === textarea) return range.startOffset

  return null
}
