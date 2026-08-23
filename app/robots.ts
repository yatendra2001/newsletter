import type { MetadataRoute } from 'next'

import { absoluteUrl } from '@/config/site'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // Nothing under these paths is public, and none of it should be indexed.
        disallow: ['/admin', '/admin/', '/api/', '/unsubscribe'],
      },
    ],
    sitemap: absoluteUrl('/sitemap.xml'),
    host: absoluteUrl('/'),
  }
}
