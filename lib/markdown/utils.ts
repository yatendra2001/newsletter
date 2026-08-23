import { siteConfig } from '@/config/site'

/**
 * Strip Markdown down to readable prose. Deliberately approximate: it feeds
 * reading-time estimates and auto-generated excerpts, never the page itself.
 */
export function markdownToPlainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')           // fenced code
    .replace(/~~~[\s\S]*?~~~/g, ' ')
    .replace(/`[^`\n]*`/g, ' ')                // inline code
    .replace(/^\s{0,3}>\s?/gm, '')             // blockquote markers
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')  // images → alt text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')   // links → label
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')        // headings
    .replace(/^\s{0,3}(?:-\s*){3,}$|^\s{0,3}(?:\*\s*){3,}$|^\s{0,3}(?:_\s*){3,}$/gm, ' ') // thematic breaks
    .replace(/^\s{0,3}[-*+]\s+/gm, '')         // bullets
    .replace(/^\s{0,3}\d+\.\s+/gm, '')         // ordered list markers
    .replace(/(\*\*|__|\*|_|~~)/g, '')         // emphasis
    .replace(/<[^>]+>/g, ' ')                  // stray html
    .replace(/\s+/g, ' ')
    .trim()
}

/** Whole minutes, never less than one. */
export function calculateReadingTime(markdown: string): number {
  const words = markdownToPlainText(markdown).split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.round(words / siteConfig.wordsPerMinute))
}

/**
 * First couple of sentences, trimmed at a word boundary. Used when a post
 * has no hand-written excerpt.
 */
export function deriveExcerpt(markdown: string, maxLength = 180): string {
  const text = markdownToPlainText(markdown)
  if (text.length <= maxLength) return text

  const clipped = text.slice(0, maxLength)
  const lastSpace = clipped.lastIndexOf(' ')
  return `${clipped.slice(0, lastSpace > 0 ? lastSpace : maxLength).trimEnd()}…`
}

/** URL-safe slug. Falls back to a stable placeholder for empty input. */
export function slugify(input: string): string {
  const slug = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '') // strip combining diacritics
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '')

  return slug || 'untitled'
}
