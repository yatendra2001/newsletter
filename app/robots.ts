import type { MetadataRoute } from 'next'

import { absoluteUrl } from '@/config/site'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        // /api/media serves the images in posts, including social cards. Blocked,
        // a shared link shows up with no picture.
        allow: ['/', '/api/media/'],
        // Nothing else under these paths is public, and none of it should be indexed.
        disallow: ['/admin', '/admin/', '/api/', '/unsubscribe'],
      },
    ],
    sitemap: absoluteUrl('/sitemap.xml'),
    host: absoluteUrl('/'),
  }
}
