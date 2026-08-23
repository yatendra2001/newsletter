import { siteConfig } from '@/config/site'

/**
 * Turn a raw count into the sentence shown under the tagline.
 *
 * Returns null when nothing should be rendered, the caller omits the whole
 * line rather than printing a placeholder.
 *
 * The banding exists so a new site never advertises how new it is, and so the
 * number never reads as a vanity metric. Switch `subscribers.display` in
 * config/site.ts to 'exact' once the count is worth stating plainly.
 */
export function describeSubscriberCount(countValue: number): string | null {
  const { display, minimumToShow } = siteConfig.subscribers

  if (display === 'hidden') return null
  if (countValue < minimumToShow) return null

  if (display === 'exact') {
    const formatted = new Intl.NumberFormat('en-US').format(countValue)
    return countValue === 1
      ? '1 person is reading along.'
      : `${formatted} people are reading along.`
  }

  if (countValue < 10) return 'A few people are reading along.'
  if (countValue < 50) return 'Dozens of people are reading along.'
  if (countValue < 100) return '50+ people are reading along.'

  // Round down to the nearest hundred: 1,284 → "1,200+".
  const hundreds = Math.floor(countValue / 100) * 100
  const formatted = new Intl.NumberFormat('en-US').format(hundreds)
  return `${formatted}+ people are reading along.`
}
