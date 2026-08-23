import rehypeShikiFromHighlighter from '@shikijs/rehype/core'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import type { Schema } from 'hast-util-sanitize'
import rehypeSlug from 'rehype-slug'
import rehypeStringify from 'rehype-stringify'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import remarkRehype from 'remark-rehype'
import remarkSmartypants from 'remark-smartypants'
import { unified } from 'unified'
import type { Processor } from 'unified'

import { COLOR_REPLACEMENTS, FALLBACK_LANGUAGE, getHighlighter } from './highlighter'
import { rehypeImages } from './rehype-images'

/**
 * Sanitisation schema.
 *
 * Raw HTML in the Markdown source is dropped upstream by `remark-rehype`
 * (we never pass `allowDangerousHtml`), so this is a second line of defence
 * covering what the Markdown syntax itself can express, chiefly link and
 * image URLs, which is where `javascript:` payloads would otherwise live.
 */
const schema: Schema = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    // Heading ids, added by rehype-slug, back the anchor links.
    h1: [...(defaultSchema.attributes?.h1 ?? []), 'id'],
    h2: [...(defaultSchema.attributes?.h2 ?? []), 'id'],
    h3: [...(defaultSchema.attributes?.h3 ?? []), 'id'],
    h4: [...(defaultSchema.attributes?.h4 ?? []), 'id'],
    h5: [...(defaultSchema.attributes?.h5 ?? []), 'id'],
    h6: [...(defaultSchema.attributes?.h6 ?? []), 'id'],
    a: [...(defaultSchema.attributes?.a ?? []), 'rel', 'target'],
    img: [
      ...(defaultSchema.attributes?.img ?? []),
      'loading',
      'decoding',
      'width',
      'height',
    ],
    code: [...(defaultSchema.attributes?.code ?? []), ['className', /^language-./]],
  },
  // `mailto` and `tel` are useful in prose; everything else stays denied.
  protocols: {
    ...defaultSchema.protocols,
    href: ['http', 'https', 'mailto', 'tel', '#'],
    src: ['http', 'https'],
  },
}

/**
 * Building a Shiki highlighter is expensive (it loads grammars and themes),
 * so the whole processor is created once per process and reused.
 */
let processorPromise: Promise<Processor> | null = null

async function getProcessor(): Promise<Processor> {
  processorPromise ??= (async () =>
    unified()
      .use(remarkParse)
      .use(remarkGfm)
      // Curly quotes and real ellipses, which are the difference between text
      // that looks typed and text that looks typeset.
      //
      // Dash conversion is off deliberately. It used to turn `--` into an em
      // dash, which meant the renderer inserted punctuation the writer never
      // typed. Whatever you write is now what appears.
      .use(remarkSmartypants, { dashes: false })
      .use(remarkRehype)
      // Sanitise before highlighting, so Shiki's own markup survives.
      .use(rehypeSanitize, schema)
      // After the sanitiser on purpose: it emits <figure>, which the default
      // schema would strip. See lib/markdown/rehype-images.ts.
      .use(rehypeImages, { mode: 'site' })
      .use(rehypeSlug)
      // Both themes are emitted as CSS custom properties, and globals.css
      // picks which one applies. See lib/markdown/highlighter.ts for why this
      // uses the fine-grained highlighter rather than the default import.
      .use(rehypeShikiFromHighlighter, await getHighlighter(), {
        themes: { light: 'github-light', dark: 'github-dark' },
        defaultColor: false,
        colorReplacements: COLOR_REPLACEMENTS,
        fallbackLanguage: FALLBACK_LANGUAGE,
      })
      .use(rehypeStringify) as unknown as Processor)()

  return processorPromise
}

/** Render Markdown to sanitised, syntax-highlighted HTML. */
export async function renderMarkdown(markdown: string): Promise<string> {
  if (!markdown.trim()) return ''
  const processor = await getProcessor()
  const file = await processor.process(markdown)
  return String(file)
}
