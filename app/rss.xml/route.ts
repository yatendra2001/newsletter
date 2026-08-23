import { absoluteUrl, siteConfig } from '@/config/site'
import { getPublishedPosts } from '@/lib/data/posts'

export const revalidate = 3600

/** Escape text for inclusion in XML character data. */
function xml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export async function GET() {
  const posts = await getPublishedPosts(50)
  const updated = posts[0]?.publishedAt ?? new Date()

  const items = posts
    .map((post) => {
      const url = absoluteUrl(`/${post.slug}`)
      return `    <item>
      <title>${xml(post.title)}</title>
      <link>${xml(url)}</link>
      <guid isPermaLink="true">${xml(url)}</guid>
      <pubDate>${post.publishedAt.toUTCString()}</pubDate>
      <description>${xml(post.excerpt)}</description>
    </item>`
    })
    .join('\n')

  const feed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${xml(siteConfig.siteName)}</title>
    <link>${xml(siteConfig.url)}</link>
    <description>${xml(siteConfig.description)}</description>
    <language>${xml(siteConfig.locale)}</language>
    <lastBuildDate>${updated.toUTCString()}</lastBuildDate>
    <atom:link href="${xml(absoluteUrl('/rss.xml'))}" rel="self" type="application/rss+xml"/>
${items}
  </channel>
</rss>`

  return new Response(feed, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
    },
  })
}
