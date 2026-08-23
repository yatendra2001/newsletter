import { getSession } from '@/lib/auth/session'
import {
  MAX_UPLOAD_BYTES,
  getMediaBucket,
  mediaKey,
  mediaUrl,
  sniffImageType,
} from '@/lib/media'

/**
 * Upload one image.
 *
 * The body is the raw file, not a multipart form. Two reasons, and the second
 * one matters more than it looks:
 *
 *  1. Parsing multipart is real CPU proportional to the file, and this Worker
 *     has 10ms of it. Raw bytes cost a copy and nothing else.
 *  2. `image/*` is not a CORS-safelisted content type, so a cross-origin POST
 *     is preflighted and refused before it ever arrives. A multipart form is
 *     safelisted, and a hostile page could submit one carrying the admin's
 *     cookies. Insisting on a raw image body is the CSRF defence.
 *
 * A caveat worth knowing, because nothing in this file can fix it: OpenNext
 * buffers the request body before the handler runs, so the size check below
 * prevents the R2 write, not the memory spent receiving it. Stopping a
 * genuinely huge body needs a rate-limiting rule at the edge.
 */
export async function POST(request: Request): Promise<Response> {
  const session = await getSession()
  if (!session) return problem(401, 'Sign in again to upload.')

  const bucket = await getMediaBucket()
  if (!bucket) return problem(503, 'Image storage is not configured.')

  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > MAX_UPLOAD_BYTES) {
    return problem(413, `That image is over the ${MAX_UPLOAD_BYTES / 1024 / 1024}MB limit.`)
  }
  if (!request.body) return problem(400, 'The upload was empty.')

  const bytes = new Uint8Array(await request.arrayBuffer())

  // Re-checked against the real length: `Content-Length` is a claim.
  if (bytes.byteLength === 0) return problem(400, 'The upload was empty.')
  if (bytes.byteLength > MAX_UPLOAD_BYTES) {
    return problem(413, `That image is over the ${MAX_UPLOAD_BYTES / 1024 / 1024}MB limit.`)
  }

  // The bytes decide the type, never the header the client sent.
  const type = sniffImageType(bytes)
  if (!type) return problem(415, 'That is not a PNG, JPEG, GIF, WebP or AVIF.')

  const key = mediaKey(type)

  try {
    await bucket.put(key, bytes, {
      httpMetadata: {
        contentType: type,
        // The key contains a uuid, so the bytes at a given key never change.
        cacheControl: 'public, max-age=31536000, immutable',
      },
    })
  } catch (error) {
    console.error('[media] could not store the upload', error)
    return problem(502, 'The image could not be stored. Try again.')
  }

  return Response.json({ url: mediaUrl(key) }, { status: 201 })
}

/** Plain text, because the client shows the body verbatim when it can. */
function problem(status: number, message: string): Response {
  return new Response(message, {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  })
}
