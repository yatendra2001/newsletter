'use client'

import { useRef, useState, type RefObject } from 'react'

import { replaceRange } from '@/lib/editor/caret'
import { imageAt, imageLine, moveBlock, type CaretImage } from '@/lib/editor/blocks'
import { IMAGE_SIZES, type ImageSize } from '@/lib/markdown/image-url'

/**
 * What the caret is standing on.
 *
 * A status line, not a floating palette. A bubble that follows the selection
 * is the gesture every editor on the web makes, and it covers the sentence
 * you were reading to get there. This sits in one fixed place under the
 * textarea and keeps its height whether or not it has anything to say, so
 * nothing below it ever moves.
 */
export function ImageLine({
  textareaRef,
  content,
  setContent,
  caret,
  uploading,
  error,
  onDismissError,
}: {
  textareaRef: RefObject<HTMLTextAreaElement | null>
  content: string
  setContent: (value: string) => void
  caret: number
  uploading: boolean
  error: string | null
  onDismissError: () => void
}) {
  const image = imageAt(content, caret)

  if (error) {
    return (
      <p className="imgline" role="alert">
        <span style={{ color: 'var(--accent)' }}>{error}</span>
        <button type="button" className="imgline-size" onClick={onDismissError}>
          Dismiss
        </button>
      </p>
    )
  }

  if (uploading) {
    return (
      <p className="imgline" role="status">
        <span className="spinner" aria-hidden="true" />
        <span>Uploading</span>
      </p>
    )
  }

  if (!image) return <p className="imgline" aria-hidden="true" />

  return (
    <Controls
      key={image.block.start}
      textareaRef={textareaRef}
      content={content}
      setContent={setContent}
      caret={caret}
      image={image}
    />
  )
}

function Controls({
  textareaRef,
  content,
  setContent,
  caret,
  image,
}: {
  textareaRef: RefObject<HTMLTextAreaElement | null>
  content: string
  setContent: (value: string) => void
  caret: number
  image: CaretImage
}) {
  // The field holds its own draft between commits: rewriting the Markdown
  // line on every keystroke would fight the caret and flood the undo stack.
  // It commits on blur, and on Enter.
  //
  // No effect keeps this in step with the document. The caller keys this
  // component on the block offset, so moving to a different image remounts it
  // and the initialiser below runs again with the right text.
  const [draft, setDraft] = useState(image.alt)
  const committed = useRef(image.alt)

  function apply(change: { alt?: string; size?: ImageSize }) {
    const textarea = textareaRef.current
    if (!textarea) return

    replaceRange(
      textarea,
      image.block.start,
      image.block.end,
      imageLine(image, change),
      setContent,
      caret,
    )
  }

  function commitAlt() {
    if (draft === committed.current) return
    committed.current = draft
    apply({ alt: draft })
  }

  function move(direction: -1 | 1) {
    const textarea = textareaRef.current
    if (!textarea) return

    const result = moveBlock(content, caret, direction)
    if (!result) return

    replaceRange(textarea, result.from, result.to, result.text, setContent, result.caret)
    // Keep the caret on the image so the row stays open and the button stays
    // under the pointer for a second press.
    textarea.focus()
  }

  const canMoveUp = moveBlock(content, caret, -1) !== null
  const canMoveDown = moveBlock(content, caret, 1) !== null

  // A picture smaller than the reading measure gains nothing from being told
  // it is wide; it would just be upscaled and soft.
  const tooSmall = (size: ImageSize) =>
    image.width !== null && ((size === 'wide' && image.width < 880) || (size === 'full' && image.width < 1400))

  return (
    <div className="imgline">
      <input
        className="imgline-alt"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commitAlt}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            commitAlt()
            textareaRef.current?.focus()
          }
        }}
        placeholder="Describe this image"
        aria-label="Image description"
      />

      <span className="imgline-dot" aria-hidden="true">
        ·
      </span>

      <span className="imgline-group" role="group" aria-label="Image width">
        {IMAGE_SIZES.map((size) => (
          <button
            key={size}
            type="button"
            className="imgline-size"
            data-current={image.size === size}
            aria-pressed={image.size === size}
            disabled={tooSmall(size)}
            title={tooSmall(size) ? `This image is only ${image.width}px wide` : undefined}
            onClick={() => apply({ size })}
          >
            {size}
          </button>
        ))}
      </span>

      <span className="imgline-dot" aria-hidden="true">
        ·
      </span>

      <span className="imgline-group">
        <button
          type="button"
          className="imgline-move"
          data-dir="up"
          disabled={!canMoveUp}
          onClick={() => move(-1)}
          aria-label="Move image up"
          title="Move up (⌥↑)"
        >
          &uarr;
        </button>
        <button
          type="button"
          className="imgline-move"
          data-dir="down"
          disabled={!canMoveDown}
          onClick={() => move(1)}
          aria-label="Move image down"
          title="Move down (⌥↓)"
        >
          &darr;
        </button>
      </span>

      {image.width && image.height ? (
        <>
          <span className="imgline-dot" aria-hidden="true">
            ·
          </span>
          <span style={{ fontVariantNumeric: 'tabular-nums' }}>
            {image.width}&times;{image.height}
          </span>
        </>
      ) : null}
    </div>
  )
}
