import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test, describe } from 'node:test'

import { COLOR_REPLACEMENTS, getHighlighter } from '../lib/markdown/highlighter'

/**
 * Contrast is a promise the design makes, and it is the kind of promise that
 * breaks silently, a nudge to one hex value in globals.css can drop a whole
 * class of text below AA with nothing failing and nothing looking obviously
 * wrong. These tests read the real tokens out of the stylesheet, so they go
 * red when the palette moves rather than when someone remembers to update a
 * fixture.
 */

const AA = 4.5

function channel(value: number): number {
  const c = value / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/** Relative luminance, compositing over `bg` when the colour carries alpha. */
function luminance(hex: string, bg: string): number {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? [...h].map((x) => x + x).join('') : h
  let [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ]

  if (full.length === 8) {
    const alpha = parseInt(full.slice(6, 8), 16) / 255
    const base = bg.replace('#', '')
    const [br, bg_, bb] = [0, 2, 4].map((i) => parseInt(base.slice(i, i + 2), 16)) as [
      number,
      number,
      number,
    ]
    r = r * alpha + br * (1 - alpha)
    g = g * alpha + bg_ * (1 - alpha)
    b = b * alpha + bb * (1 - alpha)
  }

  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

function contrast(foreground: string, background: string): number {
  const a = luminance(foreground, background)
  const b = luminance(background, background)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/** Pull a `--token: #hex;` value out of a block of the stylesheet. */
function readTokens(css: string, selector: string): Record<string, string> {
  const start = css.indexOf(selector)
  assert.ok(start !== -1, `could not find ${selector} in globals.css`)
  const block = css.slice(start, css.indexOf('}', start))

  const tokens: Record<string, string> = {}
  for (const match of block.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{3,8})/g)) {
    tokens[match[1]!] = match[2]!
  }
  return tokens
}

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8')
const light = readTokens(css, ':root {')
const dark = readTokens(css, ":root[data-theme='dark'] {")

describe('palette contrast', () => {
  for (const [name, tokens] of [
    ['light', light],
    ['dark', dark],
  ] as const) {
    test(`${name}: every text tone clears AA on the page background`, () => {
      const bg = tokens.bg
      assert.ok(bg, `${name} theme has no --bg`)

      for (const key of ['text', 'text-muted', 'text-faint', 'accent']) {
        const value = tokens[key]
        assert.ok(value, `${name} theme is missing --${key}`)

        const ratio = contrast(value, bg)
        assert.ok(
          ratio >= AA,
          `--${key} (${value}) is ${ratio.toFixed(2)}:1 on ${bg}, needs ${AA}:1`,
        )
      }
    })

    test(`${name}: muted text stays readable on the raised surface too`, () => {
      // Code blocks and admin fields sit on --surface, not --bg.
      const ratio = contrast(tokens['text-muted']!, tokens.surface!)
      assert.ok(
        ratio >= AA,
        `--text-muted is ${ratio.toFixed(2)}:1 on --surface, needs ${AA}:1`,
      )
    })
  }
})

describe('syntax highlighting contrast', () => {
  const samples = [
    { lang: 'ts', code: "// a comment\nimport { db } from '@/lib/db'\nconst n: number = Math.max(1, 2)" },
    { lang: 'bash', code: '# a comment\nnpm run db:migrate --if-present\nexport X="y"' },
    { lang: 'json', code: '{\n  "name": "yaten-tv",\n  "private": true\n}' },
    { lang: 'sql', code: "-- a comment\nselect count(*) from subscribers where status = 'active';" },
  ]

  for (const [name, tokens] of [
    ['light', light],
    ['dark', dark],
  ] as const) {
    test(`${name}: every emitted code token clears AA on --surface`, async () => {
      const highlighter = await getHighlighter()
      const surface = tokens.surface!
      const failures: string[] = []
      const seen = new Set<string>()

      for (const sample of samples) {
        const html = highlighter.codeToHtml(sample.code, {
          lang: sample.lang,
          themes: { light: 'github-light', dark: 'github-dark' },
          defaultColor: false,
          colorReplacements: COLOR_REPLACEMENTS,
        })

        for (const match of html.matchAll(
          new RegExp(`--shiki-${name}:(#[0-9a-fA-F]{3,8})`, 'g'),
        )) {
          const colour = match[1]!
          if (seen.has(colour)) continue
          seen.add(colour)

          const ratio = contrast(colour, surface)
          if (ratio < AA) failures.push(`${colour} is ${ratio.toFixed(2)}:1`)
        }
      }

      assert.ok(seen.size > 0, 'no tokens were emitted, is highlighting working?')
      assert.deepEqual(
        failures,
        [],
        `code tokens below ${AA}:1 on ${surface}. Adjust COLOR_REPLACEMENTS in lib/markdown/highlighter.ts.`,
      )
    })
  }
})
