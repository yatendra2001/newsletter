import next from 'eslint-config-next/core-web-vitals'

/**
 * `eslint-config-next` ships native flat config from v16, so no compat layer
 * is needed. `core-web-vitals` already includes the base rules, the
 * TypeScript rules and the React hooks rules.
 */
const config = [
  {
    ignores: [
      '.next/**',
      '.open-next/**',
      '.wrangler/**',
      'node_modules/**',
      'drizzle/**',
      'next-env.d.ts',
      'public/**',
    ],
  },
  ...next,
  {
    rules: {
      /**
       * Shiki's convenience entry points resolve to `shiki/bundle/full`, which
       * initialises Oniguruma from inlined wasm. Workers reject that outright
       * ("Wasm code generation disallowed by embedder"), and it costs 1.77 MB
       * gzip against a 3 MB budget. lib/markdown/highlighter.ts builds a
       * fine-grained highlighter instead; everything goes through it.
       *
       * This rule exists because the failure is silent at build time: one
       * stray import in one file undoes the whole saving.
       */
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'shiki',
              message:
                'Import from lib/markdown/highlighter.ts instead. The bare "shiki" entry pulls the full bundle, which does not run on Workers.',
            },
            {
              name: '@shikijs/rehype',
              message:
                'Use "@shikijs/rehype/core" with the shared highlighter from lib/markdown/highlighter.ts.',
            },
            {
              name: 'shiki/bundle/full',
              message: 'The full bundle does not run on Cloudflare Workers.',
            },
            {
              name: 'shiki/bundle/web',
              message: 'Use the fine-grained highlighter in lib/markdown/highlighter.ts.',
            },
          ],
        },
      ],
    },
  },
  {
    // The highlighter module is the one place allowed to reach for Shiki.
    files: ['lib/markdown/highlighter.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
]

export default config
