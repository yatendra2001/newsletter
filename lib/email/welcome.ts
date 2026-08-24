import 'server-only'

import { absoluteUrl, siteConfig } from '@/config/site'
import { getPublishedPosts } from '@/lib/data/posts'
import { escapeHtml } from '@/lib/html'

import { getResend } from './client'
import { EMAIL_COLORS as C, EMAIL_SANS as SANS } from './theme'

/**
 * The note someone gets the first time they subscribe.
 *
 * Short, and it links rather than contains: a welcome that ships a whole
 * article makes the first thing a new reader sees a wall of text they did not
 * ask for yet. This says who is writing and why, points at the latest piece,
 * and gets out of the way.
 *
 * Edit `WELCOME_PARAGRAPHS` to make it yours. The greeting, the sign-off and
 * the postscript are assembled around it.
 */

export const WELCOME_PARAGRAPHS = [
  'Thanks for being here.',
  'I’m not entirely sure what this will become yet.',
  'I’m using this little corner of the internet to write about what I’m building, learning, thinking about, and figuring out along the way.',
  'Sometimes that might be math. Sometimes AI. Sometimes startups. Sometimes a completely random idea I can’t stop thinking about.',
  'There’s no particular plan. I just want to write honestly and see where it takes me.',
  'I’m really glad you decided to come along.',
] as const

export type WelcomeLatest = { title: string; slug: string } | null

export type WelcomeResult =
  /** It went out. */
  | 'sent'
  /** Nothing to send: email is not configured. */
  | 'unavailable'
  /** Something broke that might not break next time. */
  | 'failed'

type Latest = { title: string; slug: string } | null

/** The most recent published post, for the postscript. */
async function latestPost(): Promise<Latest> {
  try {
    const [post] = await getPublishedPosts(1)
    return post ? { title: post.title, slug: post.slug } : null
  } catch {
    // A missing postscript is not a reason to withhold the whole note.
    return null
  }
}

export function renderWelcomeEmail({ unsubscribeUrl, latest }: { unsubscribeUrl: string; latest: Latest }): string {
  const host = siteConfig.url.replace(/^https?:\/\//, '')
  const link = (href: string, text: string) =>
    `<a href="${href}" style="color:${C.text};text-decoration:underline;">${escapeHtml(text)}</a>`

  const paragraph = (inner: string) =>
    `<p style="margin:0 0 22px;font-family:${SANS};font-size:17px;line-height:1.65;color:${C.text};">${inner}</p>`

  const body = [
    paragraph('Hey,'),
    ...WELCOME_PARAGRAPHS.map((text) => paragraph(escapeHtml(text))),
    // The longer version of who is writing, for anyone who wants it.
    siteConfig.authorUrl
      ? paragraph(
          `More about me is at ${link(siteConfig.authorUrl, siteConfig.authorUrl.replace(/^https?:\/\//, ''))}.`,
        )
      : '',
    paragraph(`See you soon,<br>${escapeHtml(siteConfig.authorName)}`),
    latest
      ? paragraph(
          `<span style="color:${C.textMuted};">P.S. The latest one, if you want somewhere to start: ${link(
            absoluteUrl(`/${latest.slug}`),
            latest.title,
          )} &rarr;</span>`,
        )
      : '',
  ]
    .filter(Boolean)
    .join('\n')

  return `<!doctype html>
<html lang="${siteConfig.locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(welcomeSubject())}</title>
</head>
<body style="margin:0;padding:0;background:${C.bg};-webkit-font-smoothing:antialiased;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(WELCOME_PARAGRAPHS[0])}</div>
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
<td style="font-family:${SANS};padding-bottom:22px;">
${body}
</td>
</tr>

<tr>
<td style="border-top:1px solid ${C.border};padding-top:22px;">
<p style="margin:0;font-family:${SANS};font-size:12px;line-height:1.6;color:${C.textFaint};">
You&rsquo;re receiving this because your address was added at <a href="${absoluteUrl('/')}" style="color:${C.textFaint};text-decoration:underline;">${escapeHtml(host)}</a>.<br>
<a href="${unsubscribeUrl}" style="color:${C.textFaint};text-decoration:underline;">Unsubscribe</a>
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

/** Plain-text alternative. Same words, same order. */
export function renderWelcomeText({ unsubscribeUrl, latest }: { unsubscribeUrl: string; latest: Latest }): string {
  const host = siteConfig.url.replace(/^https?:\/\//, '')

  return [
    'Hey,',
    '',
    ...WELCOME_PARAGRAPHS.flatMap((p) => [p, '']),
    ...(siteConfig.authorUrl ? [`More about me is at ${siteConfig.authorUrl}.`, ''] : []),
    'See you soon,',
    siteConfig.authorName,
    ...(latest
      ? ['', `P.S. The latest one, if you want somewhere to start: ${latest.title}`, absoluteUrl(`/${latest.slug}`)]
      : []),
    '',
    '',
    `You're receiving this because your address was added at ${host}.`,
    `Unsubscribe: ${unsubscribeUrl}`,
  ].join('\n')
}

export function welcomeSubject(): string {
  // The host, not the site name: "Welcome to yaten.tv" names a place someone
  // can actually go, and it matches what they typed their address into.
  return `Welcome to ${siteConfig.url.replace(/^https?:\/\//, '')}`
}

/**
 * Send the welcome note to one address.
 *
 * Never throws. This runs after the response has gone out, where there is
 * nobody left to report to, so every outcome comes back as a value.
 */
export async function sendWelcomeEmail({
  to,
  unsubscribeToken,
}: {
  to: string
  unsubscribeToken: string
}): Promise<WelcomeResult> {
  const resend = await getResend()
  if (!resend) return 'unavailable'

  // A real, per-subscriber link. The merge tag Resend substitutes for a
  // broadcast is not available on a transactional send.
  const unsubscribeUrl = absoluteUrl(
    `/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`,
  )

  try {
    const latest = await latestPost()

    const { error } = await resend.client.emails.send({
      from: resend.from,
      to,
      subject: welcomeSubject(),
      html: renderWelcomeEmail({ unsubscribeUrl, latest }),
      text: renderWelcomeText({ unsubscribeUrl, latest }),
      headers: {
        // One-click unsubscribe from the inbox chrome. Gmail and Yahoo both
        // expect it on anything list-like, and we already keep the list.
        'List-Unsubscribe': `<${unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    })

    if (error) {
      console.error('[welcome] resend refused', error)
      return 'failed'
    }

    return 'sent'
  } catch (error) {
    console.error('[welcome] failed', error)
    return 'failed'
  }
}
