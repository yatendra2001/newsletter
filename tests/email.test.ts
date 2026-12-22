import assert from 'node:assert/strict'
import { test, describe } from 'node:test'

import { siteConfig } from '../config/site'
import { renderMarkdownForEmail } from '../lib/email/render'
import { renderMarkdown } from '../lib/markdown/render'

describe('email rendering', () => {
  test('inlines styles, because email clients drop <style> blocks', async () => {
    const html = await renderMarkdownForEmail('A paragraph.\n\n> A quote.')

    // Asserting the properties rather than the exact declaration order, so
    // adding one does not break the test.
    const para = html.match(/<p style="([^"]*)"/)?.[1] ?? ''
    assert.match(para, /margin:/, 'paragraph needs an inline margin')
    assert.match(para, /line-height:/, 'paragraph needs an inline line-height')
    assert.match(para, /font-family:/, 'Outlook does not inherit font-family')
    assert.match(html, /<blockquote style=/)
  })

  test('code carries literal colours, not CSS variables', async () => {
    // The site and the email share one highlighter instance. The site asks for
    // two themes and gets CSS custom properties; email asks for one and must
    // get real hex, because a custom property has nothing to resolve against
    // in an inbox.
    const html = await renderMarkdownForEmail('```ts\nconst x: number = 1\n```')

    assert.match(html, /<span style="color:#[0-9a-fA-F]{6}/, 'expected literal colours')
    assert.ok(!html.includes('--shiki'), 'CSS variables must not reach an email')
  })

  test('the website pipeline still emits both themes as variables', async () => {
    const html = await renderMarkdown('```ts\nconst x: number = 1\n```')
    assert.ok(html.includes('--shiki-light'), 'light theme variable missing')
    assert.ok(html.includes('--shiki-dark'), 'dark theme variable missing')
  })

  test('links open outside the client and are absolute-safe', async () => {
    const html = await renderMarkdownForEmail('[archive](https://yaten.tv/writing)')
    assert.match(html, /target="_blank"/)
    assert.match(html, /rel="noopener noreferrer"/)
  })

  test('links to other posts carry the site address', async () => {
    const html = await renderMarkdownForEmail(
      '[post](/starting-again) [out](https://example.com/a) [cdn](//example.com/b)',
    )
    assert.ok(html.includes(`href="${siteConfig.url}/starting-again"`), html)
    assert.ok(html.includes('href="https://example.com/a"'), 'other links must be left alone')
    assert.ok(html.includes('href="//example.com/b"'), 'a protocol-relative link is not ours')
  })

  test('email content is sanitised too', async () => {
    const html = await renderMarkdownForEmail('<script>alert(1)</script>\n\n[x](javascript:alert(1))')
    assert.doesNotMatch(html, /<script|javascript:/i)
  })
})
