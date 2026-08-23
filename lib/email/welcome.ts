import 'server-only'

import { absoluteUrl, siteConfig } from '@/config/site'
import { escapeHtml } from '@/lib/html'

import { getResend } from './client'
import { EMAIL_COLORS as C, EMAIL_SANS as SANS } from './theme'

/**
 * The one note that is not a post.
 *
 * It goes out once, the first time an address is added, and it is the only
 * email here that nobody sat down and wrote. So it says that, rather than
 * pretending otherwise: no "what to expect" list, no ask, no link to follow
 * anything. The point is to sound like a person who typed it once and left
 * it alone.
 *
 * Deliberately has no headline. A subject line is enough of a title for
 * something this short, and an <h1> would make it look like an issue.
 */

export const WELCOME_SUBJECT = 'I don’t really know what this is yet'

/**
 * The body, as paragraphs, so the HTML and the plain-text alternative can
 * never drift apart.
 *
 * The algebra book is the one line here that will date: it is a real object
 * on a real desk in August 2026. It is also the only sentence in the note
 * that could not have been written for somebody else's newsletter, which is
 * why it earns its place. Worth rereading in a year.
 */
export const WELCOME_PARAGRAPHS = [
  'This is the only one that sends itself. Everything after it, I actually write.',
  'I don’t have much of a plan. Sometimes it will be something I’m building, sometimes it’s just me being confused about something in public.',
  'It won’t be often. Some months there will be nothing at all.',
  'If it goes quiet, nothing is broken. That’s just what this is.',
  'There’s an algebra book on my desk I bought for no useful reason. That’s roughly the size of thing that ends up here.',
] as const

export function renderWelcomeEmail({ unsubscribeUrl }: { unsubscribeUrl: string }): string {
  const host = siteConfig.url.replace(/^https?:\/\//, '')

  const paragraphs = WELCOME_PARAGRAPHS.map(
    (text) =>
      `<p style="margin:0 0 22px;font-family:${SANS};font-size:17px;line-height:1.65;color:${C.text};">${escapeHtml(text)}</p>`,
  ).join('\n')

  return `<!doctype html>
<html lang="${siteConfig.locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(WELCOME_SUBJECT)}</title>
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
<td style="font-family:${SANS};">
${paragraphs}
<p style="margin:0 0 44px;font-family:${SANS};font-size:17px;line-height:1.65;color:${C.text};">${escapeHtml(siteConfig.authorName)}</p>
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

/**
 * Plain-text alternative. Same words, same order.
 *
 * No masthead: the HTML version opens with one because it is a link back to
 * the site, but in plain text it would just be the author's name printed
 * immediately above his own signature.
 */
export function renderWelcomeText({ unsubscribeUrl }: { unsubscribeUrl: string }): string {
  const host = siteConfig.url.replace(/^https?:\/\//, '')

  return [
    ...WELCOME_PARAGRAPHS.flatMap((p) => [p, '']),
    siteConfig.authorName,
    host,
    '',
    '',
    `You're receiving this because your address was added at ${host}.`,
    `Unsubscribe: ${unsubscribeUrl}`,
  ].join('\n')
}

/**
 * Send the welcome note to one address.
 *
 * Returns whether it actually went out, so the caller can release its claim
 * on the row and let a later attempt try again. Never throws: this runs after
 * the response has already been sent, where there is nobody left to tell.
 */
export async function sendWelcomeEmail({
  to,
  unsubscribeToken,
}: {
  to: string
  unsubscribeToken: string
}): Promise<boolean> {
  const resend = await getResend()
  if (!resend) return false

  // A real, per-subscriber link. The broadcast merge tag Resend substitutes
  // for a campaign is not available on a transactional send.
  const unsubscribeUrl = absoluteUrl(
    `/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`,
  )

  try {
    const { error } = await resend.client.emails.send({
      from: resend.from,
      to,
      subject: WELCOME_SUBJECT,
      html: renderWelcomeEmail({ unsubscribeUrl }),
      text: renderWelcomeText({ unsubscribeUrl }),
      headers: {
        // One-click unsubscribe straight from the inbox chrome. Gmail and
        // Yahoo both expect this on anything bulk-ish, and it costs nothing
        // to honour a list we already keep.
        'List-Unsubscribe': `<${unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    })

    if (error) {
      console.error('[welcome] resend refused', error)
      return false
    }

    return true
  } catch (error) {
    console.error('[welcome] failed', error)
    return false
  }
}
