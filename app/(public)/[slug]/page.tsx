import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { SiteFooter } from '@/components/site-footer'
import { SiteHeader } from '@/components/site-header'
import { SubscribeBlock } from '@/components/subscribe-block'
import { ViewTracker } from '@/components/view-tracker'
import { absoluteUrl, siteConfig } from '@/config/site'
import {
  getAdjacentPosts,
  getPublishedPostBySlug,
  getPublishedSlugs,
} from '@/lib/data/posts'
import { formatRailDate, formatReadingTime, isoDate } from '@/lib/format'
import { renderMarkdown } from '@/lib/markdown/render'
import { postOgImage } from '@/lib/og'
import { jsonForScript } from '@/lib/html'
import { slugSchema } from '@/lib/validation'

export const revalidate = 3600
export const dynamicParams = true

type Params = { params: Promise<{ slug: string }> }

/**
 * The `DB` binding is marked `remote` in wrangler.jsonc, so this reads the
 * PRODUCTION database at build time, not the local one, and the pages it
 * prerenders are the ones `opennextjs-cloudflare deploy` seeds into the
 * production cache. See DEPLOYING.md.
 */
export async function generateStaticParams() {
  const slugs = await getPublishedSlugs()
  return slugs.map((slug) => ({ slug }))
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params
  const post = await getPublishedPostBySlug(slug)

  if (!post) return { title: 'Not found', robots: { index: false, follow: false } }

  const description = post.seoDescription ?? post.excerpt
  const url = absoluteUrl(`/${post.slug}`)
  // A hand-set cover image wins; otherwise the generated card, which falls
  // back to the site card when this post is newer than the last deploy.
  const images = [post.coverImage ?? postOgImage(post.slug, post.title)]

  return {
    title: post.title,
    description,
    alternates: { canonical: `/${post.slug}` },
    openGraph: {
      type: 'article',
      title: post.title,
      description,
      url,
      siteName: siteConfig.siteName,
      publishedTime: post.publishedAt?.toISOString(),
      modifiedTime: post.updatedAt.toISOString(),
      authors: [siteConfig.authorName],
      images,
    },
    twitter: {
      card: 'summary_large_image',
      title: post.title,
      description,
      images,
      ...(siteConfig.twitterHandle ? { creator: siteConfig.twitterHandle } : {}),
    },
  }
}

export default async function ArticlePage({ params }: Params) {
  const { slug } = await params

  /*
   * Check the shape before doing anything else. Every distinct path under `/`
   * that reaches this renderer leaves a cache entry behind for thirty days,
   * so without this a loop over `/1`, `/2`, `/3` quietly fills the R2 cache
   * bucket and the tag-cache table with entries for pages that never existed.
   */
  if (!slugSchema.safeParse(slug).success) notFound()

  const post = await getPublishedPostBySlug(slug)

  if (!post || !post.publishedAt) notFound()

  const [html, adjacent] = await Promise.all([
    // Rendered when the post was saved. Falling back to rendering on demand
    // keeps older rows working if the pipeline ever changes underneath them.
    // `||` rather than `??`: an empty stored string should re-render too,
    // otherwise a row written before the content existed shows a blank article.
    post.contentHtml || renderMarkdown(post.content),
    getAdjacentPosts(post.id, post.publishedAt),
  ])

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.seoDescription ?? post.excerpt,
    datePublished: post.publishedAt.toISOString(),
    dateModified: post.updatedAt.toISOString(),
    author: { '@type': 'Person', name: siteConfig.authorName, url: siteConfig.url },
    mainEntityOfPage: absoluteUrl(`/${post.slug}`),
    ...(post.coverImage ? { image: post.coverImage } : {}),
  }

  return (
    <>
      <SiteHeader />
      <ViewTracker slug={post.slug} />

      <main id="main">
        <article>
          <header className="rail-grid mt-12 md:mt-20">
            <div className="measure-cell">
              {/* Date and reading time, directly above the title rather than
                  hanging in a margin rail. */}
              <p className="meta entry-meta">
                <time dateTime={isoDate(post.publishedAt)}>
                  {formatRailDate(post.publishedAt)}
                </time>
                <span className="entry-readtime">
                  {formatReadingTime(post.readingTime)}
                </span>
              </p>

              <h1 className="article-title">{post.title}</h1>
            </div>
          </header>

          {/* Space, not a rule, between the title and the writing. */}
          <div className="rail-grid mt-10 md:mt-12">
            <div
              className="measure-cell prose"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          </div>
        </article>

        <div className="rail-grid mt-20 md:mt-24">
          <div className="measure-cell">
            <p className="note mb-5">Thanks for reading.</p>
            <SubscribeBlock
              source="article"
              copy={siteConfig.voice.articleSubscribeCopy}
            />
          </div>
        </div>

        {adjacent.previous || adjacent.next ? (
          <nav className="rail-grid mt-12" aria-label="More writing">
            <div className="measure-cell ui flex flex-wrap justify-between gap-x-8 gap-y-2">
              {adjacent.previous ? (
                <Link href={`/${adjacent.previous.slug}`} className="nav-link">
                  &larr; {adjacent.previous.title}
                </Link>
              ) : (
                <span />
              )}
              {adjacent.next ? (
                <Link href={`/${adjacent.next.slug}`} className="nav-link md:text-right">
                  {adjacent.next.title} &rarr;
                </Link>
              ) : null}
            </div>
          </nav>
        ) : null}
      </main>

      <SiteFooter className="mt-16 md:mt-20" />

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonForScript(jsonLd) }}
      />
    </>
  )
}
