'use client'

/**
 * Browser-side image intake for the post editor.
 *
 * Everything here runs before a byte reaches the Worker. That is deliberate:
 * on the Workers free plan a request gets 10ms of CPU, so the Worker must
 * stream the body straight into R2 and never decode it. Dimensions, format
 * checks and any conversion have to happen on the machine that already has a
 * full image decoder sitting idle.
 */

import { buildImageUrl, type ImageSize } from '@/lib/markdown/image-url'

export type { ImageSize }

/** Formats every current browser renders. Everything else must be converted. */
const WEB_SAFE = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif'])

/**
 * SVG is an image format and a script host. Served from our own origin it
 * would run script under our cookies, so it is never accepted from a paste.
 */
const REFUSED = new Set(['image/svg+xml'])

/**
 * Longest edge kept.
 *
 * The reading measure is 640px and a full-bleed image is at most the viewport,
 * so 2000 covers a retina display at every width this site draws. Past that it
 * is bytes nobody sees, paid for on every page view.
 */
const MAX_EDGE = 2000

/**
 * Refused before upload rather than after, and matched by the same limit on
 * the endpoint. This is the *source* size: a screenshot lands here at several
 * megabytes and leaves as a WebP of about a hundred kilobytes.
 */
const MAX_BYTES = 5 * 1024 * 1024

/**
 * An animated GIF must not be re-encoded: a canvas holds one frame, so the
 * conversion would silently throw the animation away.
 */
const ANIMATABLE = new Set(['image/gif', 'image/webp', 'image/avif'])

const IMAGE_EXTENSION = /\.(png|jpe?g|gif|webp|avif|heic|heif|tiff?|bmp)$/i

/* -------------------------------------------------------------------------
 * Reading the clipboard / drop payload
 * ---------------------------------------------------------------------- */

export type ClipboardPick =
  | { kind: 'none' }
  /** There is an image, but the author almost certainly meant the text. */
  | { kind: 'text'; images: File[] }
  | { kind: 'image'; files: File[] }

export function hasFiles(transfer: DataTransfer | null): boolean {
  if (!transfer) return false
  // `types` is the only part of a DataTransfer readable during `dragover`,
  // where the payload itself is still in protected mode.
  return Array.from(transfer.types).includes('Files')
}

/**
 * Pull the image files out of a clipboard or drop payload.
 *
 * `items` is the surface to trust. It is the only one that reports the MIME
 * type of each entry, and it is the one that has historically been populated
 * in WebKit when `files` was not. `files` is kept as the fallback because a
 * Finder drop of a file with an extension the OS does not recognise can
 * produce a `File` with an empty `type`, which is easier to reason about
 * through the FileList.
 */
export function imageFilesFrom(transfer: DataTransfer | null): File[] {
  if (!transfer) return []

  const found: File[] = []
  for (const item of Array.from(transfer.items ?? [])) {
    if (item.kind !== 'file') continue
    // Null during `dragover`, a real File during `paste` and `drop`.
    const file = item.getAsFile()
    if (file) found.push(file)
  }
  if (found.length === 0) found.push(...Array.from(transfer.files ?? []))

  return found.filter(looksLikeImage)
}

function looksLikeImage(file: File): boolean {
  if (REFUSED.has(file.type)) return false
  if (file.type.startsWith('image/')) return true
  // An empty type happens with Finder drops. The decoder is the real check,
  // so the extension only has to be plausible.
  return file.type === '' && IMAGE_EXTENSION.test(file.name)
}

/**
 * Decide what a paste actually means.
 *
 * Word, Excel, Google Sheets, Figma and Keynote all put *both* a rendering of
 * the selection and the selection itself on the clipboard. Copying an image
 * from a web page, or a macOS screenshot, puts an image and `text/html` but
 * no plain text.
 *
 * So: meaningful `text/plain` wins. That gives a pasted spreadsheet range as
 * a table rather than a screenshot of a table, and a copied photo as a photo.
 * The rejected images are returned so the UI can offer "paste as image
 * instead", which is the only honest way to cover the case where the guess
 * was wrong, since a ClipboardEvent carries no modifier state.
 */
export function pickFromClipboard(transfer: DataTransfer | null): ClipboardPick {
  const files = imageFilesFrom(transfer)
  if (files.length === 0) return { kind: 'none' }

  const text = transfer?.getData('text/plain') ?? ''
  if (text.trim() !== '') return { kind: 'text', images: files }

  return { kind: 'image', files }
}

/* -------------------------------------------------------------------------
 * Measuring and normalising
 * ---------------------------------------------------------------------- */

export type Prepared =
  | { ok: true; file: File; width: number; height: number; converted: boolean }
  | { ok: false; reason: string }

let webpEncoder: Promise<boolean> | null = null

/**
 * `convertToBlob` silently falls back to PNG for a type it cannot encode,
 * and a PNG of a 12MP photo is 20MB, so support is probed rather than
 * assumed. A 1x1 canvas makes this free.
 */
function canEncodeWebp(): Promise<boolean> {
  webpEncoder ??= (async () => {
    try {
      const canvas = new OffscreenCanvas(1, 1)
      // Not optional, and the reason this probe once answered "no" on a
      // browser that supports WebP perfectly well: a canvas that has never
      // been asked for a rendering context cannot be converted to anything,
      // and throws `InvalidStateError` rather than returning a wrong type.
      // Without this line the probe measures nothing and every image falls
      // back to JPEG, at roughly three times the bytes.
      canvas.getContext('2d')

      const blob = await canvas.convertToBlob({ type: 'image/webp' })
      return blob.type === 'image/webp'
    } catch {
      return false
    }
  })()
  return webpEncoder
}

/**
 * Decode once, and get everything out of that single decode: the intrinsic
 * size, proof that the browser can actually display the format, and the
 * source bitmap for a conversion if one is needed.
 *
 * `createImageBitmap` over `new Image()` + `URL.createObjectURL`, because it
 * rejects instead of firing an untyped `onerror`, needs no object URL to
 * revoke, needs no DOM node, and hands back a bitmap that can be drawn
 * straight into a canvas. `new Image()` remains the fallback for the same
 * measurement, and decodes just as much.
 *
 * `imageOrientation: 'from-image'` is not optional. Without it a portrait
 * photo carrying EXIF orientation 6 reports 4032x3024, the browser then
 * renders it rotated at 3024x4032, and the width/height attributes written
 * into the Markdown reserve a box of the wrong shape, which is exactly the
 * layout shift they exist to prevent.
 */
export async function prepareImage(file: File): Promise<Prepared> {
  if (REFUSED.has(file.type)) {
    return { ok: false, reason: `${label(file)} is an SVG. Paste a raster image instead.` }
  }
  if (file.size > MAX_BYTES) {
    return { ok: false, reason: `${label(file)} is ${megabytes(file.size)}, over the 5MB limit.` }
  }

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    return { ok: false, reason: cannotDecode(file) }
  }

  const source = { width: bitmap.width, height: bitmap.height }
  const keepOriginal = (): Prepared => {
    bitmap.close()
    return { ok: true, file, width: source.width, height: source.height, converted: false }
  }

  // A format the browser decoded but cannot re-encode losslessly in a canvas.
  // Better a large animated GIF than a still one.
  if (ANIMATABLE.has(file.type) && file.type !== 'image/webp') return keepOriginal()

  const scale = Math.min(1, MAX_EDGE / Math.max(source.width, source.height))
  const width = Math.round(source.width * scale)
  const height = Math.round(source.height * scale)

  try {
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('no 2d context')
    context.drawImage(bitmap, 0, 0, width, height)
    // The pixels are on the canvas now; the decoded copy is just memory.
    // `close` is idempotent, so the paths below may call it again.
    bitmap.close()

    const type = (await canEncodeWebp()) ? 'image/webp' : 'image/jpeg'
    const blob = await canvas.convertToBlob({ type, quality: 0.82 })

    // Re-encode everything, then keep whichever is smaller. This is the whole
    // reason the feature is affordable: a Cmd-Shift-4 screenshot is a several
    // megabyte PNG, and the same pixels as WebP are about a hundred kilobytes,
    // paid for on every single page view thereafter. The Worker cannot do this
    // itself, since decoding an image is far past a 10ms CPU budget, so if the
    // browser does not do it here nobody ever will.
    //
    // The comparison is what keeps it honest: an already-tuned JPEG that WebP
    // cannot beat is left exactly as the author saved it.
    const smaller = blob.size < file.size
    const mustConvert = !WEB_SAFE.has(file.type)
    const shrank = scale < 1

    if (!smaller && !mustConvert && !shrank) return keepOriginal()

    return {
      ok: true,
      file: new File([blob], renameTo(file.name, type), { type }),
      width,
      height,
      converted: true,
    }
  } catch {
    // The decode worked, so the bytes are displayable even if the re-encode
    // failed. Only a format no browser can show has to be refused.
    if (WEB_SAFE.has(file.type)) return keepOriginal()
    bitmap.close()
    return { ok: false, reason: cannotDecode(file) }
  }
}

function cannotDecode(file: File): string {
  const format = (file.type || extensionOf(file.name)).replace('image/', '').toUpperCase()
  return `This browser can't read ${label(file)}${format ? ` (${format})` : ''}. Export it as JPEG or PNG first.`
}

function label(file: File): string {
  return file.name && file.name !== 'image.png' ? file.name : 'that image'
}

function extensionOf(name: string): string {
  return name.split('.').pop()?.toLowerCase() ?? ''
}

function renameTo(name: string, type: string): string {
  const extension = type === 'image/webp' ? 'webp' : 'jpg'
  const stem = name.replace(/\.[^.]+$/, '') || 'image'
  return `${stem}.${extension}`
}

function megabytes(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`
}

/* -------------------------------------------------------------------------
 * The Markdown that gets written
 * ---------------------------------------------------------------------- */

/** Encoding lives in lib/markdown/image-url.ts, which the renderer shares. */
export function imageMarkdown(image: {
  url: string
  alt: string
  width: number
  height: number
  size?: ImageSize
}): string {
  const src = buildImageUrl({
    src: image.url,
    width: image.width,
    height: image.height,
    size: image.size ?? 'normal',
  })
  return `![${escapeAlt(image.alt)}](${src})`
}

function escapeAlt(alt: string): string {
  return alt.replace(/[\r\n]+/g, ' ').replace(/([[\]])/g, '\\$1').trim()
}

/** A filename makes a poor alt text, but a better one than nothing. */
export function altFromName(name: string): string {
  return name
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
}
