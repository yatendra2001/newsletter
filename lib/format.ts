import { siteConfig } from '@/config/site'

/**
 * "04 Mar 2026", zero-padded day, three-letter month, always eleven
 * characters wide. With tabular figures this keeps the rail's right edge a
 * dead-straight line.
 */
export function formatRailDate(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: siteConfig.timeZone,
  }).formatToParts(date)

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? ''

  return `${get('day')} ${get('month')} ${get('year')}`
}

/** "August 23, 2026", the long form, used where there is room for it. */
export function formatLongDate(date: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: siteConfig.timeZone,
  }).format(date)
}

/** Machine-readable value for <time datetime="…">. */
export function isoDate(date: Date): string {
  return date.toISOString()
}

export function formatYear(date: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    timeZone: siteConfig.timeZone,
  }).format(date)
}

export function formatReadingTime(minutes: number): string {
  return `${minutes} min`
}

/** "1,284" */
export function formatCount(value: number): string {
  return new Intl.NumberFormat('en-US').format(value)
}
