import { ACCEPTED_IMAGE_TYPES, getMediaBucket } from '@/lib/media'

/**
 * Serve one stored image.
 *
 * Read-only and unauthenticated: an image referenced by a published post has
 * to load for everybody, and the keys carry a uuid, so they are not guessable.
 *
 * Streaming R2's body straight through is I/O, not CPU, which is what keeps
 * this inside the 10ms budget. Combined with `immutable`, a reader fetches any
 * given image once and never asks again.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string[] }> },
): Promise<Response> {
  const bucket = await getMediaBucket()
  if (!bucket) return new Response('Not found', { status: 404 })

  const { key: segments } = await params

  // The key is user-supplied path. Refuse anything that is not the shape this
  // application writes, rather than trying to sanitise it into shape.
  const key = segments.join('/')
  if (!/^\d{4}\/\d{2}\/[0-9a-f-]{36}\.(png|jpg|gif|webp|avif)$/.test(key)) {
    return new Response('Not found', { status: 404 })
  }

  const object = await bucket.get(key)
  if (!object) return new Response('Not found', { status: 404 })

  const stored = object.httpMetadata?.contentType
  // Only ever a type this application itself wrote. An object whose metadata
  // has been lost is served as a generic download rather than as anything a
  // browser will interpret.
  const contentType =
    stored && stored in ACCEPTED_IMAGE_TYPES ? stored : 'application/octet-stream'

  return new Response(object.body, {
    headers: {
      'content-type': contentType,
      'cache-control': 'public, max-age=31536000, immutable',
      etag: object.httpEtag,
      // Belt and braces around the sniffing already done at upload: the
      // browser must not second-guess the type and decide something is HTML.
      'x-content-type-options': 'nosniff',
      'content-disposition': 'inline',
    },
  })
}
