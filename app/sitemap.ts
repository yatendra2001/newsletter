import type { MetadataRoute } from 'next'

import { absoluteUrl } from '@/config/site'
import { getPublishedPosts } from '@/lib/data/posts'

export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const posts = await getPublishedPosts()
  const latest = posts[0]?.publishedAt ?? new Date()

  return [
    { url: absoluteUrl('/'), lastModified: latest, changeFrequency: 'weekly', priority: 1 },
    { url: absoluteUrl('/writing'), lastModified: latest, changeFrequency: 'weekly', priority: 0.8 },
    ...posts.map((post) => ({
      url: absoluteUrl(`/${post.slug}`),
      lastModified: post.publishedAt,
      changeFrequency: 'monthly' as const,
      priority: 0.7,
    })),
  ]
}
