import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { insertBlock, replaceToken, replaceTokenInValue } from '../lib/editor/caret'
import { imageMarkdown, altFromName } from '../lib/editor/images'
import { imageAt, imageLine, moveBlock } from '../lib/editor/blocks'
import { buildImageUrl, parseImageUrl } from '../lib/markdown/image-url'

// A textarea that is deliberately NOT focused, so every write takes the
// direct-value fallback path rather than execCommand.
function fake(value: string, start = value.length, end = start) {
  const node = {
    value,
    selectionStart: start,
    selectionEnd: end,
    scrollTop: 0,
    setSelectionRange(from: number, to: number) {
      node.selectionStart = from
      node.selectionEnd = to
    },
  }
  return node as unknown as HTMLTextAreaElement
}

;(globalThis as unknown as { document: unknown }).document = { activeElement: null }
describe('editor caret and image markdown', () => {
  test('insertBlock pads only where padding is missing', () => {
    const cases: Array<[string, string]> = [
      ['', 'IMG\n'],
      ['para', 'para\n\nIMG\n'],
      ['para\n', 'para\n\nIMG\n'],
      ['para\n\n', 'para\n\nIMG\n'],
    ]
    for (const [before, expected] of cases) {
      const t = fake(before)
      insertBlock(t, 'IMG', () => {})
      assert.equal(t.value, expected, `from ${JSON.stringify(before)}`)
    }
  })

  test('insertBlock in the middle of a document keeps both sides separated', () => {
    const t = fake('one\n\ntwo', 3, 3) // caret at end of "one"
    insertBlock(t, 'IMG', () => {})
    assert.equal(t.value, 'one\n\nIMG\n\ntwo')
    // Caret sits at the start of "two", ready for the next block.
    assert.equal(t.selectionStart, 'one\n\nIMG\n\n'.length)
  })

  test('two images in a row stack in order', () => {
    const t = fake('one\n\ntwo', 3, 3)
    insertBlock(t, 'A', () => {})
    insertBlock(t, 'B', () => {})
    assert.equal(t.value, 'one\n\nA\n\nB\n\ntwo')
  })

  test('insertBlock replaces a selection when given a range', () => {
    const t = fake('keep this away', 5, 9) // "this"
    insertBlock(t, 'IMG', () => {}, { from: 5, to: 9 })
    assert.equal(t.value, 'keep \n\nIMG\n\n away')
  })

  test('replaceToken finds a token that drifted and shifts a downstream caret', () => {
    const token = '![Uploading a…](#upload-1234abcd)'
    const t = fake(`intro\n\n${token}\n\ntail`)
    // The author typed on: caret sits in "tail", after the token.
    const caret = t.value.length - 2
    t.setSelectionRange(caret, caret)

    const ok = replaceToken(t, token, '![a](https://x/y.webp#w=10&h=20)', () => {})
    assert.equal(ok, true)
    assert.equal(t.value, 'intro\n\n![a](https://x/y.webp#w=10&h=20)\n\ntail')
    assert.equal(t.value.slice(t.selectionStart), 'il') // caret stayed put in the text
  })

  test('replaceToken leaves an upstream caret alone', () => {
    const token = '![Uploading a…](#upload-1234abcd)'
    const t = fake(`intro\n\n${token}`)
    t.setSelectionRange(2, 2)
    replaceToken(t, token, 'X', () => {})
    assert.equal(t.selectionStart, 2)
  })

  test('replaceToken reports a deleted placeholder', () => {
    const t = fake('the author changed their mind')
    assert.equal(replaceToken(t, '![Uploading a…](#upload-1)', 'X', () => {}), false)
  })

  test('two tokens are replaced independently, in either order', () => {
    const a = '![Uploading a…](#upload-aaaa1111)'
    const b = '![Uploading b…](#upload-bbbb2222)'
    const t = fake(`${a}\n\n${b}`)
    // The second upload finishes first, and its replacement is a different
    // length: an index captured at paste time would now be wrong.
    replaceToken(t, b, '![b](https://x/b.webp#w=1&h=1)', () => {})
    replaceToken(t, a, '![a](https://x/aaaaaaaaaaaaaaaa.webp#w=2&h=2)', () => {})
    assert.equal(
      t.value,
      '![a](https://x/aaaaaaaaaaaaaaaa.webp#w=2&h=2)\n\n![b](https://x/b.webp#w=1&h=1)',
    )
  })

  test('a $& in the replacement is not treated as a back-reference', () => {
    const token = '![Uploading a…](#upload-1)'
    const t = fake(token)
    replaceToken(t, token, '![a](https://x/$&$`.webp#w=1&h=1)', () => {})
    assert.equal(t.value, '![a](https://x/$&$`.webp#w=1&h=1)')
    assert.equal(replaceTokenInValue(token, token, '$&'), '$&')
  })

  test('imageMarkdown carries the dimensions and escapes the alt', () => {
    assert.equal(
      imageMarkdown({ url: 'https://cdn/x.webp', alt: 'a [b] c', width: 1600, height: 900 }),
      '![a \\[b\\] c](https://cdn/x.webp?d=1600x900)',
    )
    assert.equal(
      imageMarkdown({ url: 'https://cdn/x.webp', alt: '', width: 8, height: 9, size: 'full' }),
      '![](https://cdn/x.webp?d=8x9&s=full)',
    )
  })

  test('altFromName is a readable last resort', () => {
    assert.equal(altFromName('Screen_Shot-2026-08-24.png'), 'Screen Shot 2026 08 24')
  })
})

describe('image url encoding', () => {
  test('round-trips dimensions and size', () => {
    const url = buildImageUrl({ src: '/api/media/a.webp', width: 1600, height: 900, size: 'wide' })
    assert.equal(url, '/api/media/a.webp?d=1600x900&s=wide')

    const meta = parseImageUrl(url)
    assert.deepEqual(meta, {
      src: '/api/media/a.webp',
      width: 1600,
      height: 900,
      size: 'wide',
    })
  })

  test('normal is the absence of a parameter, so the common case stays clean', () => {
    assert.equal(
      buildImageUrl({ src: '/a.webp', width: 10, height: 20, size: 'normal' }),
      '/a.webp?d=10x20',
    )
    assert.equal(buildImageUrl({ src: '/a.webp' }), '/a.webp')
  })

  test('rebuilding replaces the old parameters rather than appending', () => {
    const once = buildImageUrl({ src: '/a.webp', width: 4, height: 5, size: 'wide' })
    const twice = buildImageUrl({ src: once, width: 4, height: 5, size: 'full' })
    assert.equal(twice, '/a.webp?d=4x5&s=full')
  })

  test('junk in the query is ignored, never trusted into an attribute', () => {
    for (const bad of [
      '/a.webp?d=notdimensions&s=wide',
      '/a.webp?d=1x2x3',
      '/a.webp?d=999999999x1',
      '/a.webp?s=<script>',
    ]) {
      const meta = parseImageUrl(bad)
      assert.ok(meta.width === null || Number.isInteger(meta.width), bad)
      assert.ok(['normal', 'wide', 'full'].includes(meta.size), bad)
    }
    assert.equal(parseImageUrl('/a.webp?s=<script>').size, 'normal')
    assert.equal(parseImageUrl('/a.webp?d=1x2x3').width, null)
  })
})

describe('moving blocks', () => {
  const apply = (value: string, caret: number, direction: -1 | 1) => {
    const result = moveBlock(value, caret, direction)
    if (!result) return null
    return value.slice(0, result.from) + result.text + value.slice(result.to)
  }

  test('swaps two paragraphs and keeps the blank line between them', () => {
    const doc = 'one\n\ntwo\n\nthree'
    assert.equal(apply(doc, 0, 1), 'two\n\none\n\nthree')
    assert.equal(apply(doc, 5, -1), 'two\n\none\n\nthree')
  })

  test('refuses to move past either end', () => {
    const doc = 'one\n\ntwo'
    assert.equal(moveBlock(doc, 0, -1), null)
    assert.equal(moveBlock(doc, 6, 1), null)
  })

  test('a code fence moves as one block, blank lines inside and all', () => {
    const doc = 'intro\n\n```js\nconst a = 1\n\nconst b = 2\n```\n\nafter'
    const moved = apply(doc, 0, 1)
    assert.ok(moved !== null)
    assert.ok(moved.startsWith('```js\nconst a = 1\n\nconst b = 2\n```'), moved)
    // Nothing was lost or duplicated.
    assert.equal(moved.match(/```/g)?.length, 2)
    assert.equal([...moved].sort().join(''), [...doc].sort().join(''))
  })

  test('the caret rides along with the block it was in', () => {
    const doc = 'one\n\ntwo'
    const result = moveBlock(doc, 1, 1)
    assert.ok(result)
    const next = doc.slice(0, result.from) + result.text + doc.slice(result.to)
    assert.equal(next.slice(result.caret - 1, result.caret + 2), 'one')
  })
})

describe('the image under the caret', () => {
  const doc = 'before\n\n![a cat](/api/media/x.webp?d=800x600 "In the sun")\n\nafter'
  const start = doc.indexOf('![')

  test('reads alt, caption, size and dimensions off a standalone image', () => {
    const image = imageAt(doc, start)
    assert.ok(image)
    assert.equal(image.alt, 'a cat')
    assert.equal(image.caption, 'In the sun')
    assert.equal(image.width, 800)
    assert.equal(image.size, 'normal')
  })

  test('an image among words is not one, because it takes no width', () => {
    assert.equal(imageAt('text ![a](/x.webp) more', 3), null)
  })

  test('changing the width keeps the alt, the caption and the dimensions', () => {
    const image = imageAt(doc, start)
    assert.ok(image)
    assert.equal(
      imageLine(image, { size: 'full' }),
      '![a cat](/api/media/x.webp?d=800x600&s=full "In the sun")',
    )
  })

  test('changing the alt keeps everything else', () => {
    const image = imageAt(doc, start)
    assert.ok(image)
    assert.equal(
      imageLine(image, { alt: 'a dog' }),
      '![a dog](/api/media/x.webp?d=800x600 "In the sun")',
    )
  })
})
