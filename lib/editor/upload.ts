'use client'

import type { UploadImage, UploadedImage } from '@/components/admin/use-image-uploads'

/**
 * Send one image to the Worker.
 *
 * The body is the raw file, not a `FormData` part. Multipart parsing is real
 * CPU work proportional to the file size, and this Worker has 10ms of it per
 * request, so the endpoint has to be able to hand `request.body` straight to
 * `env.MEDIA.put()` and let the stream do the work. I/O wait is free; a
 * `formData()` call on a 6MB photo is not.
 *
 * Metadata therefore travels in headers rather than in body parts.
 */
export const uploadImage: UploadImage = async (file, signal) => {
  const response = await fetch('/api/media', {
    method: 'POST',
    body: file,
    signal,
    headers: {
      'content-type': file.type || 'application/octet-stream',
      // Non-ASCII filenames are not header-safe.
      'x-upload-name': encodeURIComponent(file.name || 'image'),
    },
  })

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(
      response.status === 401
        ? 'Your session expired. Sign in again to upload.'
        : detail.slice(0, 200) || `The upload failed (${response.status}).`,
    )
  }

  const result = (await response.json()) as Partial<UploadedImage>
  if (!result.url) throw new Error('The upload returned no URL.')

  return { url: result.url, width: result.width, height: result.height }
}
