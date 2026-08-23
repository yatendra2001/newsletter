import { renderMarkdown } from './render'

/**
 * D1 caps any single value at 2,000,000 bytes. Dual-theme Shiki output runs
 * roughly 5–10x the size of the Markdown source for code blocks, so a long,
 * code-heavy post can approach that even when the source is modest. Storing
 * null below the cap is safe: the read path renders on demand instead.
 */
const MAX_STORED_HTML_BYTES = 1_500_000

/**
 * Render a post's Markdown for storage.
 *
 * Returns null, rather than throwing or truncating, when the result is too
 * large to store or the render fails. Both cases fall back to rendering on
 * demand, so a post is never lost to a rendering problem.
 */
export async function renderForStorage(markdown: string): Promise<string | null> {
  try {
    const html = await renderMarkdown(markdown)
    const bytes = new TextEncoder().encode(html).byteLength

    if (bytes > MAX_STORED_HTML_BYTES) {
      console.warn(
        `[precompute] rendered HTML is ${bytes} bytes, over the ${MAX_STORED_HTML_BYTES} limit, storing null and rendering on demand instead.`,
      )
      return null
    }

    return html
  } catch (error) {
    console.error('[precompute] render failed; falling back to on-demand', error)
    return null
  }
}
