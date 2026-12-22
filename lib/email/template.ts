import 'server-only'

import { siteConfig, absoluteUrl } from '@/config/site'

import { escapeHtml } from '@/lib/html'

import { EMAIL_COLORS as C, EMAIL_SANS as SANS } from './theme'

export type NewsletterEmailInput = {
  title: string
  /** Already-rendered, style-inlined HTML from `renderMarkdownForEmail`. */
  contentHtml: string
  publishedAt: Date
  slug: string
  /**
   * Where "Unsubscribe" points. For a Resend broadcast this is the
   * `{{{RESEND_UNSUBSCRIBE_URL}}}` merge tag; for a one-off preview it is a
   * tokenised link on this site.
   */
  unsubscribeUrl: string
}

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: siteConfig.timeZone,
  }).format(date)
}

/**
 * The newsletter email.
 *
 * One column, no images, no social icons, no footer navigation. It is the
 * post, a link back to the site, and a way out, matching the site's own
 * refusal to decorate the writing.
 */
export function renderNewsletterEmail(input: NewsletterEmailInput): string {
  const url = absoluteUrl(`/${input.slug}`)
  const title = escapeHtml(input.title)
  const host = siteConfig.url.replace(/^https?:\/\//, '')

  return `<!doctype html>
<html lang="${siteConfig.locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${title}</title>
</head>
<body style="margin:0;padding:0;background:${C.bg};-webkit-font-smoothing:antialiased;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${title} · ${escapeHtml(siteConfig.siteName)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.bg};">
<tr>
<td align="center" style="padding:48px 20px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">

<tr>
<td style="padding-bottom:40px;">
<a href="${absoluteUrl('/')}" style="font-family:${SANS};font-size:14px;letter-spacing:0.04em;text-transform:uppercase;color:${C.textMuted};text-decoration:none;">${escapeHtml(siteConfig.siteName)}</a>
</td>
</tr>

<tr>
<td style="padding-bottom:6px;">
<h1 style="margin:0;font-family:${SANS};font-size:30px;line-height:1.15;font-weight:600;color:${C.text};letter-spacing:-0.028em;">${title}</h1>
</td>
</tr>

<tr>
<td style="padding-bottom:36px;">
<span style="font-family:${SANS};font-size:13px;color:${C.textFaint};">${formatDate(input.publishedAt)}</span>
</td>
</tr>

<tr>
<td style="font-family:${SANS};">
${input.contentHtml}
</td>
</tr>

<tr>
<td style="padding:20px 0 44px;">
<a href="${url}" style="font-family:${SANS};font-size:14px;color:${C.text};text-decoration:none;border-bottom:1px solid ${C.text};padding-bottom:2px;">Read on ${escapeHtml(host)} &rarr;</a>
</td>
</tr>

<tr>
<td style="border-top:1px solid ${C.border};padding-top:22px;">
<p style="margin:0;font-family:${SANS};font-size:12px;line-height:1.6;color:${C.textFaint};">
You&rsquo;re receiving this because you subscribed to ${escapeHtml(siteConfig.siteName)}.<br>
<a href="${input.unsubscribeUrl}" style="color:${C.textFaint};text-decoration:underline;">Unsubscribe</a>
</p>
</td>
</tr>

</table>
</td>
</tr>
</table>
</body>
</html>`
}

/** Plain-text alternative. Some clients prefer it; all of them respect it. */
export function renderNewsletterText(input: {
  title: string
  markdown: string
  slug: string
  publishedAt: Date
  unsubscribeUrl: string
}): string {
  return [
    siteConfig.siteName,
    '',
    input.title,
    formatDate(input.publishedAt),
    '',
    // The Markdown goes out as written, except that `](/slug)` means nothing in
    // an inbox. Same rule as the HTML version, in lib/email/render.ts.
    input.markdown.trim().replace(/\]\(\/(?!\/)/g, `](${absoluteUrl('/')}`),
    '',
    `Read on ${siteConfig.url.replace(/^https?:\/\//, '')}: ${absoluteUrl(`/${input.slug}`)}`,
    '',
    '',
    `You're receiving this because you subscribed to ${siteConfig.siteName}.`,
    `Unsubscribe: ${input.unsubscribeUrl}`,
  ].join('\n')
}

export { escapeHtml }
