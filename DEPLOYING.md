# How deploys read the database

`npm run deploy` is `opennextjs-cloudflare build && opennextjs-cloudflare deploy`.

Two things about that are worth understanding, because both are easy to get
wrong and neither fails loudly.

## The build reads the production database, on purpose

`next build` prerenders `/`, `/writing`, `/rss.xml`, `/sitemap.xml` and every
article. Those pages read D1, and whatever they render is what
`opennextjs-cloudflare deploy` seeds into the production cache.

By default the binding available during a build is the **local Miniflare**
database, so a deploy would publish whatever happens to be on your laptop,
including any test post. To prevent that, the `DB` binding in `wrangler.jsonc`
is marked:

```jsonc
"remote": true
```

which makes anything outside the deployed Worker resolve it against the real
database. The build therefore prerenders production content, which is what gets
cached.

**This means `npm run deploy` requires `wrangler login` and network access.**
That is the intended trade: a build that fails without credentials is better
than one that silently ships the wrong data.

## `next dev` still uses the local database

The `remote` flag above would otherwise point development at production too,
which would mean drafting a post in `npm run dev` wrote to the live site. So
`next.config.ts` does:

```ts
if (process.env.NODE_ENV === 'development') {
  void initOpenNextCloudflareForDev({ remoteBindings: false })
}
```

`remoteBindings: false` overrides the per-binding flag and pins development to
local D1. The `NODE_ENV` guard matters just as much: during `next build` this
must *not* run, because it would install a local context globally and the
prerender would read the local database after all, reintroducing exactly the
bug the `remote` flag exists to prevent.

To check the two halves are still wired correctly, give the local and remote
databases different values and confirm each surface reads the one it should:

```bash
npx wrangler d1 execute yaten --local --command "update posts set title='LOCAL' where slug='starting-again'"
```

Then `npm run dev` should show `LOCAL`, and `npx opennextjs-cloudflare build`
should produce a cache entry containing the production title:

```bash
grep -l "LOCAL" .open-next/cache/*/* || echo "no local data leaked"
```

## Don't use bare `wrangler deploy`

`opennextjs-cloudflare deploy` does two things a plain `wrangler deploy` does
not: it uploads the prerendered pages into the R2 incremental cache, and it
creates the D1 tag-cache table.

Without them, **every prerendered route returns 404**, not stale content, not
an empty page, a 404. The Worker deploys fine and the site is simply broken.

`wrangler deploy` on its own is only safe for a change that touches neither
pages nor caching, such as adding a route to `wrangler.jsonc`.

## After changing the render pipeline

`content_html` is written when a post is saved, so a change under
`lib/markdown/` does not reach existing posts:

```bash
npm run content:rerender -- --remote
```

Then redeploy, or wait for the page cache to expire.
