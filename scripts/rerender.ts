/**
 * Re-render every post's stored HTML.
 *
 *   npm run content:rerender
 *   npm run content:rerender -- --remote
 *
 * `content_html` is produced once, when a post is saved. That makes reads
 * cheap, but it also means a change to the render pipeline, a new Shiki
 * theme, a contrast fix, a different sanitise schema, does not reach posts
 * that were written before it. This backfills them.
 *
 * Run it after touching anything under lib/markdown/.
 */
import { posts } from '../lib/db/schema'
import { renderForStorage } from '../lib/markdown/precompute'
import { calculateReadingTime } from '../lib/markdown/utils'
import { withDb, wantsRemote } from './lib/platform'
import { eq } from 'drizzle-orm'

async function main() {
  const remote = wantsRemote()

  await withDb(async (db) => {
    const rows = await db
      .select({ id: posts.id, slug: posts.slug, content: posts.content })
      .from(posts)

    if (rows.length === 0) {
      console.log('Nothing to re-render.')
      return
    }

    let rendered = 0
    let skipped = 0

    for (const row of rows) {
      const html = await renderForStorage(row.content)

      if (html === null && row.content.trim()) {
        // renderForStorage already logged why.
        console.warn(`  ! ${row.slug}, stored null, will render on demand`)
        skipped++
      }

      await db
        .update(posts)
        .set({ contentHtml: html, readingTime: calculateReadingTime(row.content) })
        .where(eq(posts.id, row.id))

      rendered++
      console.log(`  ✓ ${row.slug}`)
    }

    console.log(
      `\nRe-rendered ${rendered} post${rendered === 1 ? '' : 's'} in the ${
        remote ? 'remote' : 'local'
      } database${skipped ? `, ${skipped} stored as null` : ''}.`,
    )
    if (remote) {
      console.log('Deploy, or wait for the page cache to expire, to see the change.')
    }
  }, { remote })
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
