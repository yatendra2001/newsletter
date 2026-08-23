import type { HighlighterCore } from 'shiki/core'

/**
 * One Shiki highlighter, shared by the website and the email pipelines.
 *
 * ── Why this file is fine-grained, and must stay that way ────────────────────
 *
 * The convenient `import rehypeShiki from '@shikijs/rehype'` is not an option
 * here. It resolves to `shiki/bundle/full`, which is two separate problems:
 *
 *  1. It does not run. The full bundle initialises Oniguruma from a base64
 *     wasm string, and Workers refuse that outright, "Wasm code generation
 *     disallowed by embedder". The site would fail at request time, not at
 *     build time.
 *  2. It is enormous. Measured, the render pipeline built that way is 1.77 MB
 *     gzipped; built this way it is 261 KB. A Worker is capped at 3 MB gzip on
 *     the free plan and 10 MB on paid, counting every module whether it is
 *     reached or not.
 *
 * So: `createHighlighterCore` with explicit themes and grammars, and the pure
 * JavaScript regex engine, which needs no wasm at all. (The Oniguruma engine
 * can be made to work by shipping `onig.wasm` as an asset, but it costs an
 * extra ~214 KB gzip and adds a plumbing step through Next → OpenNext →
 * Wrangler. Shiki has covered every built-in grammar with the JS engine since
 * 3.9.1, so there is nothing to gain.)
 *
 * Adding a language means adding an import below. Grammars are not free:
 * `html` pulls in `javascript` and `css` transitively, and `tsx`/`javascript`
 * are ~15 KB gzip each.
 */

/** Built lazily. A module-level `await` here would run inside the Worker's
 *  global scope, which has a one-second budget to parse and execute. */
let highlighterPromise: Promise<HighlighterCore> | null = null

export function getHighlighter(): Promise<HighlighterCore> {
  highlighterPromise ??= (async () => {
    const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] =
      await Promise.all([import('shiki/core'), import('shiki/engine/javascript')])

    const [
      githubLight,
      githubDark,
      typescript,
      tsx,
      javascript,
      jsx,
      json,
      shellscript,
      html,
      css,
      sql,
      python,
      go,
      rust,
      yaml,
      markdown,
      diff,
      swift,
    ] = await Promise.all([
      import('@shikijs/themes/github-light'),
      import('@shikijs/themes/github-dark'),
      import('@shikijs/langs/typescript'),
      import('@shikijs/langs/tsx'),
      import('@shikijs/langs/javascript'),
      import('@shikijs/langs/jsx'),
      import('@shikijs/langs/json'),
      import('@shikijs/langs/shellscript'),
      import('@shikijs/langs/html'),
      import('@shikijs/langs/css'),
      import('@shikijs/langs/sql'),
      import('@shikijs/langs/python'),
      import('@shikijs/langs/go'),
      import('@shikijs/langs/rust'),
      import('@shikijs/langs/yaml'),
      import('@shikijs/langs/markdown'),
      import('@shikijs/langs/diff'),
      import('@shikijs/langs/swift'),
    ])

    return createHighlighterCore({
      themes: [githubLight.default, githubDark.default],
      langs: [
        typescript.default,
        tsx.default,
        javascript.default,
        jsx.default,
        json.default,
        shellscript.default,
        html.default,
        css.default,
        sql.default,
        python.default,
        go.default,
        rust.default,
        yaml.default,
        markdown.default,
        diff.default,
        swift.default,
      ],
      engine: createJavaScriptRegexEngine(),
    })
  })()

  return highlighterPromise
}

/**
 * Three colours in github-light and one in github-dark fall below 4.5:1 on
 * this site's code-block surface (#f2efe8 / #1e1c19). These are the same hues,
 * darkened or lightened until they pass; with them every token that these
 * languages actually emit clears AA in both themes.
 *
 * Shared by both pipelines so a fix in one cannot drift from the other.
 */
export const COLOR_REPLACEMENTS = {
  'github-light': {
    '#e36209': '#8f4700',
    '#d73a49': '#a61b26',
    '#6a737d': '#5a6169',
  },
  'github-dark': {
    '#6a737d': '#8b949e',
  },
} as const

/** Fences in an unknown language fall back to plain text rather than throwing. */
export const FALLBACK_LANGUAGE = 'text'
