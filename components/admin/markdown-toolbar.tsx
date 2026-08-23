'use client'

import type { RefObject } from 'react'

export type Wrap = {
  label: string
  title: string
  before?: string
  after?: string
  /** Applied to the start of each selected line instead of wrapping. */
  linePrefix?: string
  /** Text used when nothing is selected. */
  placeholder?: string
}

export const ACTIONS: Wrap[] = [
  { label: 'H2', title: 'Heading', linePrefix: '## ', placeholder: 'Heading' },
  { label: 'H3', title: 'Subheading', linePrefix: '### ', placeholder: 'Subheading' },
  { label: 'B', title: 'Bold  ⌘B', before: '**', after: '**', placeholder: 'bold' },
  { label: 'I', title: 'Italic  ⌘I', before: '_', after: '_', placeholder: 'italic' },
  { label: 'Link', title: 'Link  ⌘K', before: '[', after: '](https://)', placeholder: 'text' },
  { label: 'Quote', title: 'Blockquote', linePrefix: '> ', placeholder: 'Quoted' },
  { label: 'List', title: 'Bulleted list', linePrefix: '- ', placeholder: 'Item' },
  { label: '1.', title: 'Numbered list', linePrefix: '1. ', placeholder: 'Item' },
  { label: 'Code', title: 'Code block', before: '```\n', after: '\n```', placeholder: 'code' },
  { label: 'Image', title: 'Image', before: '![', after: '](https://)', placeholder: 'alt text' },
  { label: '＊', title: 'Section break', before: '\n---\n', placeholder: '' },
]

/**
 * Apply one formatting action to a textarea, preserving undo history by
 * going through `execCommand` where it is available and falling back to a
 * direct value write where it is not.
 */
export function applyAction(
  textarea: HTMLTextAreaElement,
  action: Wrap,
  onChange: (value: string) => void,
) {
  const { selectionStart: start, selectionEnd: end, value } = textarea

  let replacement: string
  let cursorStart: number
  let cursorEnd: number

  if (action.linePrefix) {
    // Expand the selection to whole lines, then prefix each one.
    // `lastIndexOf` clamps a negative position to 0 rather than searching
    // nothing, so a caret at index 0 has to be handled explicitly, otherwise
    // content beginning with a newline produces an inverted range.
    const lineStart = start === 0 ? 0 : value.lastIndexOf('\n', start - 1) + 1
    const lineEndIndex = value.indexOf('\n', end)
    const lineEnd = Math.max(
      lineStart,
      lineEndIndex === -1 ? value.length : lineEndIndex,
    )

    const block = value.slice(lineStart, lineEnd) || (action.placeholder ?? '')
    const prefix = action.linePrefix

    // Blank lines never carry the prefix, so they must not count against the
    // toggle, otherwise selecting across a paragraph break always adds a
    // second prefix instead of removing the first.
    const lines = block.split('\n')
    const meaningful = lines.filter((line) => line.trim() !== '')
    const alreadyPrefixed =
      meaningful.length > 0 && meaningful.every((line) => line.startsWith(prefix))

    replacement = lines
      .map((line) => {
        if (line.trim() === '') return line
        return alreadyPrefixed ? line.slice(prefix.length) : prefix + line
      })
      .join('\n')

    textarea.setSelectionRange(lineStart, lineEnd)
    cursorStart = lineStart
    cursorEnd = lineStart + replacement.length
  } else {
    const selected = value.slice(start, end) || (action.placeholder ?? '')
    replacement = `${action.before ?? ''}${selected}${action.after ?? ''}`
    cursorStart = start + (action.before ?? '').length
    cursorEnd = cursorStart + selected.length
  }

  const inserted = document.execCommand?.('insertText', false, replacement)
  if (!inserted) {
    const from = textarea.selectionStart
    const to = textarea.selectionEnd
    textarea.value = value.slice(0, from) + replacement + value.slice(to)
  }

  textarea.setSelectionRange(cursorStart, cursorEnd)
  textarea.focus()
  onChange(textarea.value)
}

export function MarkdownToolbar({
  textareaRef,
  onChange,
}: {
  textareaRef: RefObject<HTMLTextAreaElement | null>
  onChange: (value: string) => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="Formatting">
      {ACTIONS.map((action) => (
        <button
          key={action.label}
          type="button"
          title={action.title}
          aria-label={action.title}
          className="toolbar-btn"
          // Keep focus in the textarea so the selection survives the click.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            const textarea = textareaRef.current
            if (textarea) applyAction(textarea, action, onChange)
          }}
        >
          {action.label}
        </button>
      ))}
    </div>
  )
}
