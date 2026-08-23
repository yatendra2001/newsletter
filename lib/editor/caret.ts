'use client'

/**
 * Caret surgery for a controlled <textarea>.
 *
 * Same technique as `applyAction` in components/admin/markdown-toolbar.tsx:
 * write through `execCommand('insertText')` wherever it will work, because
 * that is the only way to change a textarea's value and keep the browser's
 * native undo stack (⌘Z) intact, and fall back to a direct value write where
 * it will not.
 *
 * `applyAction` itself is not reusable for image insertion: its model is
 * `before + selection + after`, so with a selection it can only ever *wrap*
 * the selected text, and it has no way to express "put this on its own line
 * after the selection". These are its two missing primitives.
 */

/**
 * Replace [from, to) with `text`.
 *
 * `execCommand` only works on the focused element, and a paste that resolves
 * seconds later may well arrive while the author is somewhere else entirely,
 * so focus is checked rather than taken. Losing undo history is the lesser
 * evil against yanking focus out of whatever field they moved to.
 */
function splice(textarea: HTMLTextAreaElement, from: number, to: number, text: string) {
  if (document.activeElement === textarea) {
    textarea.setSelectionRange(from, to)
    try {
      if (document.execCommand('insertText', false, text)) return
    } catch {
      // Falls through to the direct write.
    }
  }

  // Note the slice: `String.replace` would interpret `$&` and friends inside
  // `text`, and `text` contains a filename.
  const { value } = textarea
  textarea.value = value.slice(0, from) + text + value.slice(to)
}

/**
 * Insert `snippet` as its own block, padding with blank lines only where the
 * surrounding text is missing them. Without this an image glued to the line
 * above becomes an inline image inside that paragraph rather than a figure.
 *
 * Leaves the caret after the inserted block, so inserting several in a row
 * stacks them in order.
 */
export function insertBlock(
  textarea: HTMLTextAreaElement,
  snippet: string,
  commit: (value: string) => void,
  range?: { from: number; to: number },
) {
  const from = range?.from ?? textarea.selectionStart
  const to = range?.to ?? textarea.selectionEnd
  const { value } = textarea

  const before = value.slice(0, from)
  const after = value.slice(to)

  const lead = before === '' || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n'
  const tail =
    after === '' ? '\n' : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n'

  const text = `${lead}${snippet}${tail}`
  splice(textarea, from, to, text)

  // Land at the start of whatever follows, past the blank line, rather than
  // at the end of the image's own line where the next keystroke would be
  // swallowed into the Markdown. Inserting several in a row then stacks them
  // in order without any index bookkeeping.
  let caret = from + text.length
  caret += /^\n{1,2}/.exec(textarea.value.slice(caret))?.[0]?.length ?? 0

  textarea.setSelectionRange(caret, caret)
  commit(textarea.value)
}

/**
 * Swap a placeholder token for finished Markdown, wherever it has drifted to
 * while the upload was in flight, without moving the author's caret or their
 * scroll position.
 *
 * Returns false when the token is gone, which means the author deleted the
 * placeholder and no longer wants the image.
 */
export function replaceToken(
  textarea: HTMLTextAreaElement,
  token: string,
  replacement: string,
  commit: (value: string) => void,
): boolean {
  const index = textarea.value.indexOf(token)
  if (index === -1) return false

  const end = index + token.length
  const { selectionStart, selectionEnd, scrollTop } = textarea
  const delta = replacement.length - token.length

  // A caret parked inside the token has nowhere to return to, so it goes to
  // the end of the replacement. Everything downstream shifts by the delta;
  // everything upstream is untouched.
  const move = (position: number) =>
    position <= index
      ? position
      : position >= end
        ? position + delta
        : index + replacement.length

  splice(textarea, index, end, replacement)

  textarea.setSelectionRange(move(selectionStart), move(selectionEnd))
  textarea.scrollTop = scrollTop
  commit(textarea.value)
  return true
}

/**
 * The same replacement against a plain string, for when the textarea is not
 * mounted, which happens whenever an upload resolves while the preview is
 * open. The function form of the replacer is required: a string replacement
 * would treat `$&` in the Markdown as a back-reference.
 */
export function replaceTokenInValue(value: string, token: string, replacement: string): string {
  return value.replace(token, () => replacement)
}

/**
 * Replace an arbitrary span, leaving the caret where the caller asks.
 *
 * The button-driven edits (change a width, move a block) go through here so
 * they land on the same native undo stack as typing does, and so they rewrite
 * only the span that actually changed rather than the whole document.
 */
export function replaceRange(
  textarea: HTMLTextAreaElement,
  from: number,
  to: number,
  text: string,
  commit: (value: string) => void,
  caretAt?: number,
) {
  const { scrollTop } = textarea
  splice(textarea, from, to, text)

  const position = caretAt ?? from + text.length
  textarea.setSelectionRange(position, position)
  textarea.scrollTop = scrollTop
  commit(textarea.value)
}
