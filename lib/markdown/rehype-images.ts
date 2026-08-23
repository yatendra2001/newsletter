import { absoluteUrl } from '@/config/site'

import { parseImageUrl, type ImageSize } from './image-url'

/**
 * Turn the editor's image Markdown into real markup.
 *
 * ── Why this runs *after* rehype-sanitize ────────────────────────────────────
 *
 * `figure` and `figcaption` are not in hast-util-sanitize's default tag list,
 * and `class` is not in its default attribute list, so a plugin that ran
 * before sanitisation would have its output quietly deleted. Running after
 * means none of that needs allowlisting, which is safe here for one specific
 * reason: every attribute written below is a value this file computes. The
 * only inputs are `src`, `alt` and `title`, all of which sanitisation has
 * already been over, and the parameters are re-validated by `parseImageUrl`
 * regardless.
 *
 * ── Why a paragraph becomes a figure ─────────────────────────────────────────
 *
 * `![alt](url)` on its own line parses to `<p><img></p>`. A `<figure>` is not
 * valid inside a `<p>`, so the paragraph is replaced rather than wrapped. Only
 * an image that is alone in its paragraph is treated this way; an image sitting
 * inline among words stays inline and takes no width.
 *
 * That constraint is worth keeping rather than working around, because it is
 * also what makes "move the image up a paragraph" a well-defined edit on the
 * Markdown source.
 */

type Node = {
  type: string
  tagName?: string
  value?: string
  properties?: Record<string, unknown>
  children?: Node[]
}

/** Email has no page to bleed to, so it renders every image at one width. */
const EMAIL_WIDTH = 600

export function rehypeImages(options: { mode: 'site' | 'email' }) {
  const email = options.mode === 'email'

  return (tree: Node) => {
    let seen = 0

    const walk = (parent: Node) => {
      const children = parent.children
      if (!children) return

      for (let index = 0; index < children.length; index++) {
        const node = children[index]
        if (!node || node.type !== 'element') continue

        const solo = soloImage(node)
        if (solo) {
          children[index] = figure(node, solo, ++seen, email)
          continue
        }

        if (node.tagName === 'img') {
          decorate(node, ++seen, email)
          continue
        }

        walk(node)
      }
    }

    walk(tree)
  }
}

/** The `<img>` when `node` is a paragraph holding nothing else. */
function soloImage(node: Node): Node | null {
  if (node.tagName !== 'p') return null

  let found: Node | null = null
  for (const child of node.children ?? []) {
    // Markdown leaves the newline inside the paragraph, so whitespace-only
    // text does not disqualify it.
    if (child.type === 'text' && (child.value ?? '').trim() === '') continue
    if (child.type === 'element' && child.tagName === 'img' && !found) {
      found = child
      continue
    }
    return null
  }

  return found
}

function figure(paragraph: Node, image: Node, order: number, email: boolean): Node {
  const size = decorate(image, order, email)

  const properties = paragraph.properties ?? {}
  const children: Node[] = [image]

  // The email styler gives every <img> a bottom margin, which inside a figure
  // stacks with the figure's own and pushes the caption a full gap away. It
  // concatenates as `base + existing`, so this wins.
  if (email) {
    image.properties ??= {}
    image.properties.style = 'margin:0;'
  }

  // The Markdown title slot is the caption. Moved rather than copied: leaving
  // it on the image as well would give a tooltip repeating text already on
  // screen.
  const title = typeof image.properties?.title === 'string' ? image.properties.title.trim() : ''
  if (title) {
    delete image.properties?.title
    children.push({
      type: 'element',
      tagName: 'figcaption',
      properties: {},
      // A text node, so rehype-stringify escapes it.
      children: [{ type: 'text', value: title }],
    })
  }

  return {
    type: 'element',
    tagName: 'figure',
    properties: {
      ...properties,
      // Email cannot bleed, so it never carries a size.
      ...(email || size === 'normal' ? {} : { dataSize: size }),
    },
    children,
  }
}

/** Write the real attributes, and report the width the author chose. */
function decorate(image: Node, order: number, email: boolean): ImageSize {
  const properties = (image.properties ??= {})
  const source = typeof properties.src === 'string' ? properties.src : ''
  const meta = parseImageUrl(source)

  // The parameters have done their job; the fetched URL does not need them.
  //
  // Absolute in email, always. An inbox has no origin to resolve `/api/media/…`
  // against, so a relative src renders as a broken-image icon in every client
  // there is. On the site it stays relative, which keeps it working on any
  // preview deployment and off the canonical host.
  properties.src = email && meta.src.startsWith('/') ? absoluteUrl(meta.src) : meta.src

  if (meta.width && meta.height) {
    if (email) {
      // Outlook on Windows ignores `max-width` and draws the image at its
      // intrinsic size, so a 1600px screenshot becomes a 1600px email. The
      // width *attribute* is the only thing it honours. Never upscale.
      const width = Math.min(meta.width, EMAIL_WIDTH)
      properties.width = width
      properties.height = Math.round((meta.height * width) / meta.width)
    } else {
      properties.width = meta.width
      properties.height = meta.height
    }
  }

  if (!email) {
    properties.decoding = 'async'
    // The first image is very often the one the reader is waiting on, and
    // `loading="lazy"` measurably delays it: the browser will not fetch it
    // until layout has run. Everything below the first is deferred.
    if (order > 1) properties.loading = 'lazy'
  }

  return meta.size
}
