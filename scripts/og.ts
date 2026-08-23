/**
 * Generate the Open Graph images, at build time.
 *
 * Runs automatically before `next build` via the `prebuild` npm lifecycle, so
 * `npm run deploy` picks the images up as static assets with no extra step.
 *
 * ── Why not `next/og` at request time ───────────────────────────────────────
 *
 * `next/og` does work on @opennextjs/cloudflare, which auto-patches it onto
 * @vercel/og's edge build so the wasm arrives as a pre-compiled module rather
 * than bytes. But it costs roughly 760 KB gzipped in the Worker, and this
 * Worker is already 2.4 MB against the 3 MB cap on the Workers Free plan, so
 * it would not deploy. Rasterising a 1200x630 image also takes 100-500 ms of
 * CPU, and Free allows 10 ms per request.
 *
 * Generating in Node instead sidesteps both: the Worker never grows, and the
 * images are plain static files served from the edge.
 *
 * The trade is that a post published from the admin *after* a deploy has no
 * image of its own until the next one. That case falls back to the site-wide
 * card, which still carries the name and the tagline, and every platform shows
 * the real title and description as text beside it anyway.
 *
 * If this site ever moves to Workers Paid, the better answer is to delete this
 * script and add `app/(public)/[slug]/opengraph-image.tsx`, which needs no
 * configuration on OpenNext and covers new posts automatically.
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { Resvg } from '@resvg/resvg-js'
import { and, eq, lte, sql } from 'drizzle-orm'
import satori from 'satori'

import { siteConfig } from '../config/site'
import { posts } from '../lib/db/schema'
import { formatRailDate, formatReadingTime } from '../lib/format'
import { withDb } from './lib/platform'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const outDir = join(root, 'public', 'og')

const WIDTH = 1200
const HEIGHT = 630

/** The site's own tokens, so a card cannot drift from the pages it represents. */
const INK = '#1c1b18'
const PAPER = '#fdfdfc'
const MUTED = '#605e58'
const FAINT = '#6e6b64'
const HAIRLINE = '#e9e8e4'

/* Read from the one branding file rather than repeated here, so a fork that
   edits config/site.ts gets its own cards without having to find this too. */
const SITE_NAME = siteConfig.siteName
const TAGLINE = siteConfig.description
const HOST = siteConfig.url.replace(/^https?:\/\//, '')

type Node = { type: string; props: Record<string, unknown> }

const el = (type: string, style: Record<string, unknown>, children?: unknown): Node => ({
  type,
  props: { style, ...(children === undefined ? {} : { children }) },
})

/**
 * One card.
 *
 * Deliberately the same composition as a page: the imprint small at the top,
 * the sentence large, the metadata quiet at the foot. No logo, no gradient, no
 * decoration, because none of those appear on the site either.
 */
function card({ title, meta }: { title: string; meta: string }): Node {
  return el(
    'div',
    {
      width: '100%',
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      backgroundColor: PAPER,
      padding: '72px 80px',
      fontFamily: 'Inter',
    },
    [
      el(
        'div',
        {
          display: 'flex',
          fontSize: 24,
          fontWeight: 600,
          letterSpacing: '0.16em',
          color: FAINT,
        },
        SITE_NAME.toUpperCase(),
      ),

      el(
        'div',
        {
          display: 'flex',
          fontSize: title.length > 52 ? 62 : 76,
          fontWeight: 600,
          letterSpacing: '-0.033em',
          lineHeight: 1.12,
          color: INK,
          // Satori has no text-wrap: balance, so the measure does the work.
          maxWidth: 960,
        },
        title,
      ),

      el(
        'div',
        {
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingTop: 28,
          borderTop: `1px solid ${HAIRLINE}`,
          fontSize: 24,
          color: MUTED,
        },
        [
          el('div', { display: 'flex' }, meta),
          el('div', { display: 'flex', color: FAINT }, HOST),
        ],
      ),
    ],
  )
}

async function loadFonts() {
  const dir = join(root, 'node_modules', '@fontsource', 'inter', 'files')
  // .woff, not .woff2: satori reads ttf, otf and woff, and fontsource ships
  // both compressions side by side.
  const [regular, semibold] = await Promise.all([
    readFile(join(dir, 'inter-latin-400-normal.woff')),
    readFile(join(dir, 'inter-latin-600-normal.woff')),
  ])

  return [
    { name: 'Inter', data: regular, weight: 400 as const, style: 'normal' as const },
    { name: 'Inter', data: semibold, weight: 600 as const, style: 'normal' as const },
  ]
}

async function render(node: Node, fonts: Awaited<ReturnType<typeof loadFonts>>) {
  const svg = await satori(node as never, { width: WIDTH, height: HEIGHT, fonts })
  return new Resvg(svg, { fitTo: { mode: 'width', value: WIDTH } }).render().asPng()
}

type Entry = { slug: string; title: string; publishedAt: Date; readingTime: number }

/**
 * Published posts, read from the same database the build prerenders from.
 *
 * Failure here is not fatal. A build that cannot reach the database still
 * produces the default card and a manifest saying no post has its own image,
 * which is exactly the state the fallback already handles.
 */
async function publishedPosts(): Promise<Entry[]> {
  try {
    return await withDb(
      async (db) => {
        const rows = await db
          .select({
            slug: posts.slug,
            title: posts.title,
            publishedAt: posts.publishedAt,
            readingTime: posts.readingTime,
          })
          .from(posts)
          .where(
            and(eq(posts.published, true), lte(posts.publishedAt, sql`(unixepoch())`)),
          )

        return rows.flatMap((r) =>
          r.publishedAt ? [{ ...r, publishedAt: r.publishedAt }] : [],
        )
      },
      { remote: true },
    )
  } catch (error) {
    console.warn(
      '  ! could not read posts, generating the default card only:',
      error instanceof Error ? error.message : error,
    )
    return []
  }
}

async function main() {
  const fonts = await loadFonts()

  await rm(outDir, { recursive: true, force: true })
  await mkdir(outDir, { recursive: true })

  await writeFile(
    join(outDir, 'default.png'),
    await render(card({ title: TAGLINE, meta: SITE_NAME }), fonts),
  )
  console.log('  default.png')

  const entries = await publishedPosts()

  for (const entry of entries) {
    const meta = `${formatRailDate(entry.publishedAt)} · ${formatReadingTime(entry.readingTime)}`
    await writeFile(
      join(outDir, `${entry.slug}.png`),
      await render(card({ title: entry.title, meta }), fonts),
    )
    console.log(`  ${entry.slug}.png`)
  }

  // The pages cannot stat the filesystem at runtime on Workers, so the build
  // records which slugs got their own card and the metadata reads that.
  await writeFile(
    join(root, 'lib', 'og-manifest.json'),
    `${JSON.stringify({ slugs: entries.map((e) => e.slug) }, null, 2)}\n`,
  )

  console.log(`\n✓ ${entries.length + 1} Open Graph image(s) in public/og/\n`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
