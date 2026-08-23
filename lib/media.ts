import 'server-only'

import { getCloudflareContext } from '@opennextjs/cloudflare'

/**
 * The image store.
 *
 * A private R2 bucket read back through a route on this origin, rather than a
 * public bucket. Drafts are the normal working state of the editor, and a
 * public bucket would make every unpublished post's images readable by anyone
 * who guessed the URL. Serving them ourselves also means one origin, one set
 * of headers, and something that behaves the same against local Miniflare as
 * it does in production.
 *
 * The cost is a Worker invocation per image that misses the browser cache.
 * That is affordable here and bounded by `immutable` caching; if it ever
 * stops being affordable, putting a custom domain on the bucket and
 * redirecting this path keeps every URL already written into a post working.
 */
/** Derived from the binding rather than naming the global workers type, which
 *  is only in scope inside cloudflare-env.d.ts. */
export type MediaBucket = NonNullable<CloudflareEnv['MEDIA']>

export async function getMediaBucket(): Promise<MediaBucket | null> {
  const { env } = await getCloudflareContext({ async: true })
  return env.MEDIA ?? null
}

/** What the browser is allowed to send, and what each one is stored as. */
export const ACCEPTED_IMAGE_TYPES = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif',
} as const

export type AcceptedImageType = keyof typeof ACCEPTED_IMAGE_TYPES

/**
 * Identify an image by its first bytes.
 *
 * The `Content-Type` header is whatever the client felt like sending, so it
 * decides nothing; these signatures do. Reading twelve bytes is far cheaper
 * than a decode, which is the point, because decoding an image is well past
 * this Worker's 10ms of CPU.
 *
 * SVG is absent on purpose and must stay absent. It is a script host, and one
 * served from this origin would run under the admin's own cookies.
 */
export function sniffImageType(bytes: Uint8Array): AcceptedImageType | null {
  const at = (index: number, ...expected: number[]) =>
    expected.every((byte, offset) => bytes[index + offset] === byte)

  const ascii = (index: number, text: string) =>
    [...text].every((character, offset) => bytes[index + offset] === character.charCodeAt(0))

  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png'
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (ascii(0, 'GIF87a') || ascii(0, 'GIF89a')) return 'image/gif'
  // RIFF....WEBP, where the four skipped bytes are the file length.
  if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return 'image/webp'
  // An ISO-BMFF box: length, then 'ftyp', then the brand.
  if (ascii(4, 'ftyp') && (ascii(8, 'avif') || ascii(8, 'avis'))) return 'image/avif'

  return null
}

/**
 * Where one image lives.
 *
 * The client's filename is never part of this. It is attacker-controlled text
 * that would otherwise be concatenated into a key, which is how you get
 * `../` traversal, a key that collides with someone else's, or an extension
 * that disagrees with the bytes. The name is thrown away and the extension
 * comes from what the sniffer actually found.
 *
 * Dated folders only so the bucket stays legible in the dashboard; nothing
 * reads the date back.
 */
export function mediaKey(type: AcceptedImageType, now = new Date()): string {
  const year = now.getUTCFullYear()
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  return `${year}/${month}/${crypto.randomUUID()}.${ACCEPTED_IMAGE_TYPES[type]}`
}

/** The largest image accepted, matching the browser-side check. */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

/** Public path for a stored key. */
export function mediaUrl(key: string): string {
  return `/api/media/${key}`
}
