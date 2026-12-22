import rehypeShikiFromHighlighter from '@shikijs/rehype/core'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import rehypeStringify from 'rehype-stringify'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import remarkRehype from 'remark-rehype'
import remarkSmartypants from 'remark-smartypants'
import { unified } from 'unified'
import type { Processor } from 'unified'

import { absoluteUrl } from '@/config/site'
import { COLOR_REPLACEMENTS, FALLBACK_LANGUAGE, getHighlighter } from '@/lib/markdown/highlighter'
import { rehypeImages } from '@/lib/markdown/rehype-images'

import { EMAIL_COLORS as C, EMAIL_SANS as SANS } from './theme'

/**
 * Email clients strip <style> blocks and ignore CSS variables, so every rule
 * has to be an inline `style` attribute on the element itself. These are the
 * print-like equivalents of the site's article styles.
 */
const INLINE_STYLES: Record<string, string> = {
  p: `font-family:${SANS};margin:0 0 22px;font-size:17px;line-height:1.65;color:${C.text};`,
  h1: `margin:36px 0 14px;font-size:24px;line-height:1.25;font-weight:600;letter-spacing:-0.022em;color:${C.text};`,
  h2: `margin:36px 0 12px;font-size:20px;line-height:1.3;font-weight:600;letter-spacing:-0.018em;color:${C.text};`,
  h3: `margin:30px 0 10px;font-size:17px;line-height:1.4;font-weight:600;letter-spacing:-0.012em;color:${C.text};`,
  h4: `margin:26px 0 10px;font-size:16px;line-height:1.4;font-weight:600;color:${C.text};`,
  h5: `margin:26px 0 10px;font-size:15px;line-height:1.4;font-weight:600;color:${C.text};`,
  h6: `margin:26px 0 10px;font-size:15px;line-height:1.4;font-weight:600;color:${C.textMuted};`,
  ul: `font-family:${SANS};margin:0 0 22px;padding-left:22px;font-size:17px;line-height:1.65;color:${C.text};`,
  ol: `font-family:${SANS};margin:0 0 22px;padding-left:22px;font-size:17px;line-height:1.65;color:${C.text};`,
  li: `margin:0 0 8px;`,
  a: `color:${C.text};text-decoration:underline;`,
  blockquote: `margin:0 0 22px;padding:2px 0 2px 16px;border-left:2px solid ${C.border};color:${C.textMuted};`,
  hr: `margin:36px 0;border:0;border-top:1px solid ${C.border};`,
  img: `max-width:100%;height:auto;display:block;margin:0 0 22px;border-radius:2px;`,
  pre: `margin:0 0 22px;padding:16px;background:${C.surface};border:1px solid ${C.border};border-radius:3px;overflow-x:auto;font-size:13px;line-height:1.6;`,
  code: `font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;`,
  strong: `font-weight:600;`,
  em: `font-style:italic;`,
  table: `width:100%;margin:0 0 22px;border-collapse:collapse;font-size:15px;`,
  th: `padding:8px 10px;text-align:left;border-bottom:1px solid ${C.border};font-weight:600;`,
  td: `padding:8px 10px;border-bottom:1px solid ${C.border};`,
  figure: `margin:0 0 22px;`,
  figcaption: `margin-top:8px;font-size:13px;color:${C.textMuted};`,
}

/** Minimal hast node shapes, enough to walk and annotate the tree. */
type HastNode = {
  type: string
  tagName?: string
  properties?: Record<string, unknown>
  children?: HastNode[]
}

/**
 * Rehype plugin: copy the table above onto each element's `style` attribute.
 *
 * Inline code inside a <pre> is skipped so it does not fight the block's own
 * padding, and Shiki's generated styles are preserved by appending rather
 * than replacing.
 */
function rehypeInlineStyles() {
  return (tree: HastNode) => {
    const walk = (node: HastNode, insidePre: boolean) => {
      for (const child of node.children ?? []) {
        if (child.type === 'element' && child.tagName) {
          const base = INLINE_STYLES[child.tagName]
          const skip = child.tagName === 'code' && insidePre

          if (base && !skip) {
            child.properties ??= {}
            const existing = child.properties.style
            child.properties.style =
              typeof existing === 'string' && existing
                ? `${base}${existing}`
                : base
          }

          if (child.tagName === 'a') {
            child.properties ??= {}
            child.properties.target = '_blank'
            child.properties.rel = 'noopener noreferrer'

            // An inbox has no origin, so a link to another post (`/slug`) goes
            // nowhere unless it is given one. Images get theirs in rehypeImages.
            const href = child.properties.href
            if (typeof href === 'string' && /^\/(?!\/)/.test(href)) {
              child.properties.href = absoluteUrl(href)
            }
          }

          walk(child, insidePre || child.tagName === 'pre')
        } else {
          walk(child, insidePre)
        }
      }
    }

    walk(tree, false)
  }
}

let processorPromise: Promise<Processor> | null = null

async function getEmailProcessor(): Promise<Processor> {
  processorPromise ??= (async () =>
    unified()
      .use(remarkParse)
      .use(remarkGfm)
      .use(remarkSmartypants, { dashes: false })
      .use(remarkRehype)
      .use(rehypeSanitize, {
        ...defaultSchema,
        attributes: {
          ...defaultSchema.attributes,
          // The plugin below writes `style`, so it must survive sanitising.
          '*': [...(defaultSchema.attributes?.['*'] ?? []), 'style'],
          a: [...(defaultSchema.attributes?.a ?? []), 'target', 'rel'],
        },
        protocols: {
          ...defaultSchema.protocols,
          href: ['http', 'https', 'mailto'],
          src: ['http', 'https'],
        },
      })
      // The same highlighter instance as the website, theme and colour
      // options are per-call, so one registration serves both. A single light
      // theme here, because CSS variables do not survive an email client.
      .use(rehypeShikiFromHighlighter, await getHighlighter(), {
        theme: 'github-light',
        colorReplacements: COLOR_REPLACEMENTS,
        fallbackLanguage: FALLBACK_LANGUAGE,
      })
      // Before the inline styles, so figure/figcaption pick theirs up.
      .use(rehypeImages, { mode: 'email' })
      .use(rehypeInlineStyles)
      .use(rehypeStringify) as unknown as Processor)()

  return processorPromise
}

/** Render Markdown to HTML with every style inlined, ready for an inbox. */
export async function renderMarkdownForEmail(markdown: string): Promise<string> {
  if (!markdown.trim()) return ''
  const processor = await getEmailProcessor()
  return String(await processor.process(markdown))
}
