import { buildImageUrl, parseImageUrl, type ImageSize } from '@/lib/markdown/image-url'

/**
 * Moving things around in a Markdown document, as plain string surgery.
 *
 * There is no drag-and-drop here, and that is a decision rather than a
 * shortcut. Dragging needs a rendered view to drag *in*, and rendering this
 * site's Markdown costs 20-50ms of CPU because of syntax highlighting, against
 * a 10ms budget per request on the Workers free plan. Re-rendering on every
 * drop is therefore not available, and the alternative, reconciling a local
 * DOM against a debounced background render, is a synchronisation problem
 * several times the size of the feature it would serve.
 *
 * So: move the block under the caret, one step at a time. Same result, no
 * second source of truth.
 */

/** A run of non-blank lines. Offsets are into the string, end-exclusive. */
export type Block = { start: number; end: number }

/**
 * Split a document into blocks.
 *
 * Fence-aware, because a blank line inside a code fence is not a paragraph
 * break and splitting there would tear the fence in half. Not a full Markdown
 * parse: this is exact for every single-line block, which includes every
 * standalone image, and approximate for multi-line containers such as loose
 * lists. Being wrong there moves slightly more or less than intended; it
 * cannot corrupt the document, because whole lines are always moved together.
 */
export function listBlocks(value: string): Block[] {
  const blocks: Block[] = []
  let current: Block | null = null
  let fence: string | null = null
  let offset = 0

  for (const line of value.split('\n')) {
    const start = offset
    const end = offset + line.length
    offset = end + 1

    const opener = /^\s{0,3}(`{3,}|~{3,})/.exec(line)
    const extend = () => {
      current ??= { start, end }
      current.end = end
    }

    if (fence !== null) {
      extend()
      if (opener && line.trim().startsWith(fence)) fence = null
      continue
    }

    if (opener) {
      fence = opener[1] ?? null
      extend()
      continue
    }

    if (line.trim() === '') {
      if (current) blocks.push(current)
      current = null
      continue
    }

    extend()
  }

  if (current) blocks.push(current)
  return blocks
}

/** The block the caret sits in, or null when it is on a blank line. */
export function blockAt(value: string, caret: number): { block: Block; index: number } | null {
  const blocks = listBlocks(value)
  const index = blocks.findIndex((block) => caret >= block.start && caret <= block.end)
  return index === -1 ? null : { block: blocks[index]!, index }
}

/**
 * Swap the block under the caret with its neighbour.
 *
 * The whitespace *between* the two blocks stays where it is rather than
 * travelling with either of them, so a document separated by single blank
 * lines stays that way and nothing gets glued together.
 *
 * Returns null when there is nowhere to go, which the caller shows by
 * disabling the control rather than by doing nothing visible.
 */
export function moveBlock(
  value: string,
  caret: number,
  direction: -1 | 1,
): { from: number; to: number; text: string; caret: number } | null {
  const blocks = listBlocks(value)
  const index = blocks.findIndex((block) => caret >= block.start && caret <= block.end)
  if (index === -1) return null

  const targetIndex = index + direction
  if (targetIndex < 0 || targetIndex >= blocks.length) return null

  const first = blocks[Math.min(index, targetIndex)]!
  const second = blocks[Math.max(index, targetIndex)]!

  const firstText = value.slice(first.start, first.end)
  const between = value.slice(first.end, second.start)
  const secondText = value.slice(second.start, second.end)

  const moved = value.slice(blocks[index]!.start, blocks[index]!.end)
  const within = caret - blocks[index]!.start

  // Where the moved block starts once the two have traded places.
  const landing =
    direction === 1 ? first.start + secondText.length + between.length : first.start

  // Only the span covering both blocks is rewritten, rather than the whole
  // document, so the browser keeps this on its native undo stack and the
  // textarea does not jump its scroll position.
  return {
    from: first.start,
    to: second.end,
    text: `${secondText}${between}${firstText}`,
    caret: landing + Math.min(within, moved.length),
  }
}

/* -------------------------------------------------------------------------
 * The image under the caret
 * ---------------------------------------------------------------------- */

/** A whole line that is nothing but one image. Only these get a width. */
const STANDALONE = /^!\[([^\]]*)\]\(([^()\s]+)(?:\s+"([^"]*)")?\)$/

export type CaretImage = {
  block: Block
  alt: string
  /** The URL as written, parameters and all. */
  href: string
  caption: string
  size: ImageSize
  width: number | null
  height: number | null
}

/**
 * Describe the image the caret is standing on, if it is standing on one.
 *
 * Only a standalone image qualifies, matching the renderer: an image among
 * words stays inline, takes no width, and has nothing to configure.
 */
export function imageAt(value: string, caret: number): CaretImage | null {
  const found = blockAt(value, caret)
  if (!found) return null

  const text = value.slice(found.block.start, found.block.end)
  const matched = STANDALONE.exec(text.trim())
  if (!matched) return null

  const [, alt = '', href = '', caption = ''] = matched
  const meta = parseImageUrl(href)

  return {
    block: found.block,
    alt,
    href,
    caption,
    size: meta.size,
    width: meta.width,
    height: meta.height,
  }
}

/**
 * The image's Markdown line with one thing changed, ready to splice over
 * `image.block`. Everything not named in `change` is carried across, so
 * editing the alt text cannot silently drop the caption or the dimensions.
 */
export function imageLine(
  image: CaretImage,
  change: { alt?: string; size?: ImageSize },
): string {
  const alt = (change.alt ?? image.alt).replace(/[\r\n]+/g, ' ').replace(/([[\]])/g, '\\$1')
  const href = buildImageUrl({
    src: image.href,
    width: image.width,
    height: image.height,
    size: change.size ?? image.size,
  })

  const caption = image.caption ? ` "${image.caption.replace(/"/g, '')}"` : ''

  return `![${alt}](${href}${caption})`
}
