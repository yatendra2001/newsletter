/**
 * The one seam between the editor and the renderer.
 *
 * Markdown can express a URL, an alt text and a title, and nothing else. An
 * image needs two more things: its intrinsic size, without which every post
 * with a picture in it shifts as the picture loads, and how wide it should be
 * drawn. Both ride in the query string.
 *
 * The query string rather than the title slot, because the title is visible:
 * `![alt](url "wide")` renders a browser tooltip that says "wide" at a reader
 * who never asked. Keeping the title free leaves it for what it is actually
 * good at, a caption. And the query survives untouched through
 * `rehype-sanitize`, which only ever inspects the protocol.
 *
 * Anything that does not understand these parameters still does the right
 * thing: GitHub, an editor's own Markdown preview, `cat`, all show the image
 * and ignore the rest. The media route ignores them too, and reads only the
 * key.
 *
 * Deliberately not a `'use client'` module. The editor and the two render
 * pipelines all have to agree on this format, so it lives where all three can
 * import it.
 */

/** How wide the image is drawn. `normal` is the absence of a parameter. */
export const IMAGE_SIZES = ['normal', 'wide', 'full'] as const

export type ImageSize = (typeof IMAGE_SIZES)[number]

export type ImageMeta = {
  /** The URL with the parameters stripped, i.e. what actually gets fetched. */
  src: string
  width: number | null
  height: number | null
  size: ImageSize
}

/** `1600x900`, both parts 1 to 5 digits. Anything else is treated as absent. */
const DIMENSIONS = /^(\d{1,5})x(\d{1,5})$/

export function buildImageUrl({
  src,
  width,
  height,
  size = 'normal',
}: {
  src: string
  width?: number | null
  height?: number | null
  size?: ImageSize
}): string {
  const base = src.split('?')[0] ?? src
  const parameters: string[] = []

  if (width && height) parameters.push(`d=${Math.round(width)}x${Math.round(height)}`)
  // `normal` is encoded by leaving the parameter off, so the ordinary case
  // stays a clean URL and an older renderer defaults to the right thing.
  if (size !== 'normal') parameters.push(`s=${size}`)

  return parameters.length ? `${base}?${parameters.join('&')}` : base
}

/**
 * Read the parameters back off a src.
 *
 * Every value is validated rather than trusted. On the render side this runs
 * against text out of the database, and the numbers it returns are written
 * into HTML attributes.
 */
export function parseImageUrl(src: string): ImageMeta {
  const cut = src.indexOf('?')
  if (cut === -1) return { src, width: null, height: null, size: 'normal' }

  const base = src.slice(0, cut)
  const query = new URLSearchParams(src.slice(cut + 1))

  const matched = DIMENSIONS.exec(query.get('d') ?? '')
  const rawSize = query.get('s') ?? ''

  return {
    src: base,
    width: matched ? Number(matched[1]) : null,
    height: matched ? Number(matched[2]) : null,
    size: (IMAGE_SIZES as readonly string[]).includes(rawSize) ? (rawSize as ImageSize) : 'normal',
  }
}
