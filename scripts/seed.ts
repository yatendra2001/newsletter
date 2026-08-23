/**
 * Seed the database with the example post.
 *
 *   npm run db:seed              # local D1
 *   npm run db:seed -- --remote  # the real D1 (needs `wrangler login`)
 *
 * Safe to re-run: an existing post with the same slug is left alone.
 */
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { eq } from 'drizzle-orm'

import { posts } from '../lib/db/schema'
import { renderForStorage } from '../lib/markdown/precompute'
import { calculateReadingTime, deriveExcerpt } from '../lib/markdown/utils'
import { withDb, wantsRemote } from './lib/platform'

const here = dirname(fileURLToPath(import.meta.url))

async function main() {
  const remote = wantsRemote()
  const slug = 'starting-again'
  const content = await readFile(join(here, '..', 'content', `${slug}.md`), 'utf8')

  await withDb(async (db) => {
    const [existing] = await db
      .select({ id: posts.id })
      .from(posts)
      .where(eq(posts.slug, slug))
      .limit(1)

    if (existing) {
      console.log(`• "${slug}" already exists, leaving it untouched.`)
      return
    }

    await db.insert(posts).values({
      slug,
      title: 'Starting Again',
      excerpt:
        "I don't really know how to start this. Which is probably a good thing.",
      content,
      // Rendered here for the same reason the admin renders on save: the read
      // path should never have to run the markdown pipeline.
      contentHtml: await renderForStorage(content),
      published: true,
      publishedAt: new Date(),
      readingTime: calculateReadingTime(content),
      seoDescription: deriveExcerpt(content, 155),
    })

    console.log(`✓ Created "${slug}" in the ${remote ? 'remote' : 'local'} database.`)
  }, { remote })
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
