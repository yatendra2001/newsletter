import { absoluteUrl, siteConfig } from '@/config/site'

import manifest from './og-manifest.json'

/**
 * Which Open Graph card a page should point at.
 *
 * The cards are generated at build time by scripts/og.ts, which also writes
 * the manifest imported above. A post published from the admin after the last
 * deploy therefore has no card of its own yet, and falls back to the site-wide
 * one rather than to a broken image, which is what a missing file would give
 * every crawler that fetched it.
 */

export const OG_WIDTH = 1200
export const OG_HEIGHT = 630

const generated = new Set<string>(manifest.slugs)

export type OgImage = {
  url: string
  width: number
  height: number
  alt: string
}

function image(path: string, alt: string): OgImage {
  // Absolute, not relative. Every platform that unfurls a link fetches the
  // image from its own servers with no page context, so a relative path simply
  // fails to resolve.
  return { url: absoluteUrl(path), width: OG_WIDTH, height: OG_HEIGHT, alt }
}

/** The card for the site itself. */
export function siteOgImage(): OgImage {
  return image('/og/default.png', `${siteConfig.siteName}: ${siteConfig.description}`)
}

/** The card for one post, or the site card when it has not been generated. */
export function postOgImage(slug: string, title: string): OgImage {
  return generated.has(slug)
    ? image(`/og/${slug}.png`, title)
    : siteOgImage()
}
