import assert from 'node:assert/strict'
import { test, describe } from 'node:test'

import {
  calculateReadingTime,
  deriveExcerpt,
  markdownToPlainText,
  slugify,
} from '../lib/markdown/utils'
import { renderMarkdown } from '../lib/markdown/render'
import { renderForStorage } from '../lib/markdown/precompute'

describe('slugify', () => {
  test('lowercases and hyphenates', () => {
    assert.equal(slugify('Starting Again'), 'starting-again')
  })

  test('strips punctuation and apostrophes', () => {
    assert.equal(slugify("What I'm Still Learning!"), 'what-im-still-learning')
    assert.equal(slugify('Hello -- World'), 'hello-world')
  })

  test('strips diacritics rather than dropping the letters', () => {
    assert.equal(slugify('Café Déjà Vu'), 'cafe-deja-vu')
  })

  test('never returns an empty slug', () => {
    assert.equal(slugify(''), 'untitled')
    assert.equal(slugify('!!!'), 'untitled')
    assert.equal(slugify('   '), 'untitled')
  })

  test('caps length without leaving a trailing hyphen', () => {
    const slug = slugify('a '.repeat(120))
    assert.ok(slug.length <= 80)
    assert.ok(!slug.endsWith('-'))
  })
})

describe('markdownToPlainText', () => {
  test('drops fenced code, keeps prose', () => {
    const text = markdownToPlainText('Before\n\n```ts\nconst x = 1\n```\n\nAfter')
    assert.equal(text, 'Before After')
  })

  test('keeps link labels and image alt text', () => {
    assert.equal(markdownToPlainText('See [the archive](/writing).'), 'See the archive.')
    assert.equal(markdownToPlainText('![a photo](/x.jpg)'), 'a photo')
  })

  test('removes thematic breaks of every flavour', () => {
    assert.equal(markdownToPlainText('a\n\n---\n\nb'), 'a b')
    assert.equal(markdownToPlainText('a\n\n***\n\nb'), 'a b')
    assert.equal(markdownToPlainText('a\n\n___\n\nb'), 'a b')
  })
})

describe('calculateReadingTime', () => {
  test('is never less than one minute', () => {
    assert.equal(calculateReadingTime(''), 1)
    assert.equal(calculateReadingTime('one two three'), 1)
  })

  test('scales at roughly 220 words per minute', () => {
    assert.equal(calculateReadingTime('word '.repeat(220)), 1)
    assert.equal(calculateReadingTime('word '.repeat(1100)), 5)
  })

  test('ignores code blocks when counting', () => {
    const prose = 'word '.repeat(220)
    const withCode = `${prose}\n\n\`\`\`ts\n${'x '.repeat(2000)}\n\`\`\``
    assert.equal(calculateReadingTime(withCode), 1)
  })
})

describe('deriveExcerpt', () => {
  test('returns short text unchanged', () => {
    assert.equal(deriveExcerpt('A short opening.'), 'A short opening.')
  })

  test('truncates on a word boundary and marks the elision', () => {
    const excerpt = deriveExcerpt('word '.repeat(100), 40)
    assert.ok(excerpt.length <= 41)
    assert.ok(excerpt.endsWith('…'))
    assert.ok(!excerpt.includes('  '))
  })
})

describe('renderMarkdown', () => {
  test('renders standard structures', async () => {
    const html = await renderMarkdown('## Heading\n\n- one\n- two\n\n> quoted')
    assert.match(html, /<h2[^>]*>Heading<\/h2>/)
    assert.match(html, /<ul>/)
    assert.match(html, /<blockquote>/)
  })

  test('adds ids to headings for anchor links', async () => {
    const html = await renderMarkdown('## A Real Heading')
    assert.match(html, /id="a-real-heading"/)
  })

  test('applies smart punctuation, but never invents a dash', async () => {
    const html = await renderMarkdown('"quoted" -- dash and dots...')

    assert.ok(html.includes('\u201c'), 'expected a left curly quote')
    assert.ok(html.includes('\u2026'), 'expected an ellipsis')

    // Dash conversion is off: the renderer must not put punctuation into the
    // writing that the writer did not type.
    assert.ok(!html.includes('\u2014'), 'an em dash was inserted')
    assert.ok(!html.includes('\u2013'), 'an en dash was inserted')
    assert.ok(html.includes('--'), 'the typed characters should survive as-is')
  })

  test('drops raw HTML tags, leaving their text as escaped prose', async () => {
    const html = await renderMarkdown('Hello <script>alert(1)</script> there')
    // The tags are removed outright; `alert(1)` remains only as inert text.
    assert.ok(!html.includes('<script'), 'script element must not survive')
    assert.match(html, /<p>Hello alert\(1\) there<\/p>/)
  })

  test('neutralises every executable vector', async () => {
    const attacks = [
      'Hello <script>alert(1)</script> there',
      '<img src=x onerror="alert(1)">',
      '[click](javascript:alert(1))',
      '[click](JaVaScRiPt:alert(1))',
      '<a href="javascript:alert(1)">x</a>',
      '<iframe src="https://evil.test"></iframe>',
      '![x](javascript:alert(1))',
      '<div onclick="steal()">text</div>',
      '[ok](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)',
      '<style>body{display:none}</style>',
      '<object data="evil.swf"></object>',
      '[x](vbscript:msgbox(1))',
    ]

    for (const attack of attacks) {
      const html = await renderMarkdown(attack)
      assert.doesNotMatch(
        html,
        /<script|<iframe|<style|<object|\son\w+\s*=|javascript:|vbscript:|data:text\/html/i,
        `executable markup survived: ${attack}`,
      )
    }
  })

  test('keeps ordinary links intact', async () => {
    const html = await renderMarkdown('[archive](/writing) and [ext](https://example.com)')
    assert.match(html, /href="\/writing"/)
    assert.match(html, /href="https:\/\/example\.com"/)
  })

  test('highlights fenced code with both themes', async () => {
    const html = await renderMarkdown('```ts\nconst x: number = 1\n```')
    assert.match(html, /class="shiki/)
    assert.ok(html.includes('--shiki-light'), 'light theme variables must be emitted')
    assert.ok(html.includes('--shiki-dark'), 'dark theme variables must be emitted')
  })

  test('returns an empty string for empty input', async () => {
    assert.equal(await renderMarkdown('   '), '')
  })
})

describe('renderForStorage', () => {
  test('stores the same sanitised HTML the read path would produce', async () => {
    const markdown = '## Heading\n\n[x](javascript:alert(1))\n\n<script>alert(2)</script>'
    const stored = await renderForStorage(markdown)

    assert.equal(stored, await renderMarkdown(markdown))
  })

  test('what gets persisted carries no executable markup', async () => {
    // Precomputing moves sanitisation from every read to a single write, so a
    // gap here would be durable rather than transient. This asserts the write
    // path is the sanitising one.
    const attacks = [
      '<script>alert(1)</script>',
      '[x](javascript:alert(1))',
      '<img src=x onerror="alert(1)">',
      '<iframe src="https://evil.test"></iframe>',
    ]

    for (const attack of attacks) {
      const stored = await renderForStorage(attack)
      assert.doesNotMatch(
        stored ?? '',
        /<script|<iframe|\son\w+\s*=|javascript:/i,
        `executable markup was persisted: ${attack}`,
      )
    }
  })

  test('refuses to store output that would exceed D1\'s value limit', async () => {
    // A code fence large enough that highlighted output blows past the cap.
    const huge = '```ts\n' + 'const x: number = 1\n'.repeat(120_000) + '```'
    assert.equal(await renderForStorage(huge), null)
  })
})
