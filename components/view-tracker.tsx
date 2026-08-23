'use client'

import { useEffect } from 'react'

/**
 * Record that this article was opened, once per browser session.
 *
 * No identifier is sent and none is stored; the flag lives in sessionStorage
 * purely so a reader who navigates back and forth is not counted repeatedly.
 * This is the entire client-side analytics surface of the site.
 */
export function ViewTracker({ slug }: { slug: string }) {
  useEffect(() => {
    const key = `viewed:${slug}`

    try {
      if (sessionStorage.getItem(key)) return
      sessionStorage.setItem(key, '1')
    } catch {
      // Storage blocked: count the view rather than losing it entirely.
    }

    const controller = new AbortController()
    void fetch('/api/views', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug }),
      signal: controller.signal,
      keepalive: true,
    }).catch(() => {
      // A missed view is not worth telling the reader about.
    })

    return () => controller.abort()
  }, [slug])

  return null
}
