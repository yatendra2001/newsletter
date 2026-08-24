# A personal publishing site

One person, writing, with a way for people to follow along by email. It runs
[yaten.tv](https://yaten.tv), and it is yours to take.

Not a newsletter platform. Deliberately small, so it can become whatever the
writing turns into rather than being forced into a shape picked in advance.
There is no plugin system and no theme layer; if you want it different, you
edit it.

Everything lives on Cloudflare: one Worker, one D1 database, two R2 buckets.
Resend sends the email. On the free tier this costs nothing to run.

## Quick start

You need Node 20+, a Cloudflare account, and a domain on that account if you
want one (a `*.workers.dev` address works fine without).

```bash
git clone https://github.com/yatendra2001/newsletter.git my-site && cd my-site
npm install
npx wrangler login
npm run setup
```

`npm run setup` creates the database and buckets, writes the ids into
`wrangler.jsonc`, generates an auth secret, runs the migrations and makes your
admin account. It is safe to re-run if it stops halfway.

Then edit [`config/site.ts`](config/site.ts), which holds the name, tagline and
bio that everything else derives from, and:

```bash
npm run dev      # http://localhost:3000, sign in at /admin
npm run deploy   # publish
```

Email is optional. Without a Resend key everything works and the admin says
plainly that sending is unavailable.

If you would rather do it by hand, or something went wrong, every step is
written out under [Deployment](#deployment).

---

## Contents

- [What's here](#whats-here)
- [Stack](#stack)
- [Local setup](#local-setup)
- [Configuration](#configuration)
- [Database](#database)
- [Auth](#auth)
- [Resend](#resend)
- [Analytics](#analytics)
- [Writing and publishing](#writing-and-publishing)
- [Changing the branding](#changing-the-branding)
- [Deployment](#deployment)
- [DNS for your domain](#dns-for-your-domain)
- [Scripts](#scripts)
- [Project layout](#project-layout)
- [Design notes](#design-notes)
- [Cloudflare notes](#cloudflare-notes)
- [Licence](#licence)

---

## What's here

| Route | What it is |
|---|---|
| `/` | Name, tagline, subscriber line, subscribe form, latest writing |
| `/writing` | Every published post, newest first |
| `/[slug]` | One article |
| `/rss.xml` | The feed |
| `/sitemap.xml`, `/robots.txt` | For search engines |
| `/unsubscribe` | Reached from the link in an email |
| `/admin` | Private: dashboard, posts, subscribers |

Everything public is statically rendered and revalidated on publish, so
articles load essentially instantly. The only client-side JavaScript on a
public page is the theme toggle, the subscribe form, and a one-line view ping.

## Stack

- **Next.js 16** (App Router) and **React 19**
- **TypeScript**, strict, with `noUncheckedIndexedAccess`
- **Tailwind CSS v4** for layout, plus a hand-written design system in
  `app/globals.css`
- **Cloudflare Workers** via [`@opennextjs/cloudflare`](https://opennext.js.org/cloudflare)
- **Cloudflare D1** (SQLite) with **Drizzle ORM**
- **Better Auth** for the single admin account
- **Resend** for email, Audiences for contacts, Broadcasts for sending
- **R2** for the ISR page cache

No Redis, no queue service, no CMS, no auth provider. Rate limiting is a D1
table. One Worker, one database.

---

## Local setup

You need Node 20+. You do **not** need a Cloudflare account to develop, D1
runs locally through Miniflare.

```bash
npm install
```

```bash
cp .dev.vars.example .dev.vars
```

Generate a session secret and paste it into `.dev.vars` as
`BETTER_AUTH_SECRET`:

```bash
openssl rand -base64 32
```

Create the local database, seed the example post, and make yourself an admin:

```bash
npm run db:migrate && npm run db:seed
```

```bash
npm run admin:create -- you@example.com 'a long password you will remember'
```

```bash
npm run dev
```

The site is at `http://localhost:3000` and the admin at `/admin`.

`npm run dev` is plain `next dev`, but `next.config.ts` calls
`initOpenNextCloudflareForDev()`, so it gets the same bindings the deployed
Worker gets, the local D1, the vars from `wrangler.jsonc`, the secrets from
`.dev.vars`.

To run the **actual Worker** rather than the Next dev server:

```bash
npm run preview
```

That builds with OpenNext and serves it through workerd on port 8787. Slower to
start, but it is what production runs, use it before deploying anything you're
unsure about.

---

## Configuration

Three places, by design:

| Where | What | Example |
|---|---|---|
| `config/site.ts` | Branding, copy, and the canonical URL | name, tagline, nav, bio |
| `wrangler.jsonc` | Bindings, cron, compatibility | D1, R2, the Durable Object |
| Worker secrets / `.dev.vars` | Secrets | `BETTER_AUTH_SECRET`, `RESEND_API_KEY` |

The canonical URL is in `config/site.ts`, not in `wrangler.jsonc`. `NEXT_PUBLIC_*`
values are inlined by Next at build time, so a Worker var would never reach it.

### Secrets

| Secret | Required | What it's for |
|---|---|---|
| `BETTER_AUTH_SECRET` | **yes** | Signs session cookies. `openssl rand -base64 32`. Rotating it signs you out. |
| `BETTER_AUTH_URL` | in production | The origin cookies are issued for. `https://yaten.tv`. |
| `RESEND_API_KEY` | to send email | From resend.com/api-keys |
| `RESEND_FROM_EMAIL` | to send email | e.g. `Yaten <hello@yaten.tv>`. Domain must be verified. |
| `RESEND_AUDIENCE_ID` | to send email | The audience subscribers are added to |
| `RESEND_WEBHOOK_SECRET` | optional | Keeps unsubscribes and bounces in sync |
| `CRON_SECRET` | optional | Bearer token for `/api/cron/refresh-email-stats`. Only needed if an external scheduler calls it, the dashboard button doesn't use it. |

Set each in production with:

```bash
npx wrangler secret put BETTER_AUTH_SECRET
```

The site runs without any Resend secret, you just can't send email, and the
admin says so plainly.

---

## Database

Cloudflare D1, which is SQLite. Tables are defined in
[`lib/db/schema.ts`](lib/db/schema.ts):

- **`posts`**, the writing. Holds both the Markdown source and `content_html`,
  the rendered output (see [Cloudflare notes](#cloudflare-notes)).
- **`subscribers`**, email, status, and an unguessable `unsubscribe_token`.
- **`email_campaigns`**, one row per send, with the Resend broadcast id and
  the open/click rates computed from it.
- **`post_views`**, one row per post per day. Aggregating on write means no
  per-visitor record, so no IP address or cookie is ever stored.
- **`rate_limits`**, fixed-window counters for the subscribe form.
- **`user` / `session` / `account` / `verification` / `rateLimit`**, Better
  Auth's tables. The shape is dictated by the library.
- **`revalidations`**, OpenNext's tag cache. Nothing in the app touches it.

Two conventions, both consequences of SQLite: ids are `text` uuids generated in
the application, and timestamps are `integer` epoch **seconds** (drizzle's
`timestamp` mode). Calendar days, the view buckets, stay `text` as
`YYYY-MM-DD`.

### Migrations

After changing `lib/db/schema.ts`:

```bash
npm run db:generate
```

Review the SQL it writes into `drizzle/`, then apply it:

```bash
npm run db:migrate
```

```bash
npm run db:migrate:remote
```

Drizzle only *generates* the SQL. Wrangler applies it and owns the
`d1_migrations` bookkeeping table.

To poke at the data:

```bash
npx wrangler d1 execute yaten --local --command "select slug, published from posts"
```

Drop `--local` for `--remote` to query production.

---

## Auth

Better Auth, email and password, for exactly one person.

**Public sign-up is disabled** (`disableSignUp: true` in
[`lib/auth/index.ts`](lib/auth/index.ts)), so the only way an account exists is:

```bash
npm run admin:create -- you@example.com 'a long password'
```

```bash
npm run admin:create -- you@example.com 'a new password' --remote
```

Run it again with a different password to reset it.

The script goes through Better Auth's own `signUpEmail` rather than inserting
rows. That matters: a credential account's `issuer` is `local:credential`, not
`credential`, and hand-writing those rows produces a user who silently cannot
sign in.

Sign-in is rate limited to six attempts per fifteen minutes, backed by the
database rather than memory, Workers spins up isolates freely, and a
per-isolate counter could be sidestepped by landing on a cold one.

There is no middleware. Next 16's `proxy.ts` compiles to Node middleware, which
`@opennextjs/cloudflare` rejects at build time, so the guard is a route-group
layout at [`app/admin/(protected)/layout.tsx`](app/admin/\(protected\)/layout.tsx)
instead. That is strictly stronger than the middleware would have been: it
verifies the session for real rather than checking that a cookie exists. Every
admin action and route handler re-checks it too, a layout cannot protect a
server action.

---

## Resend

1. Verify your domain at [resend.com/domains](https://resend.com/domains). See
   [DNS](#dns-for-yatentv).
2. Create an **audience** at [resend.com/audiences](https://resend.com/audiences).
   Its id is `RESEND_AUDIENCE_ID`. Subscribers are mirrored into it
   automatically.
3. Create an **API key** with send permission → `RESEND_API_KEY`.
4. Set `RESEND_FROM_EMAIL` to an address on the verified domain.

### The webhook (optional but recommended)

Add a webhook at [resend.com/webhooks](https://resend.com/webhooks) pointing at
`https://yaten.tv/api/webhooks/resend`, subscribed to `contact.updated`,
`contact.deleted`, `email.bounced` and `email.complained`. Put its signing
secret in `RESEND_WEBHOOK_SECRET`.

This keeps subscriber status in step when someone unsubscribes through Resend's
own link rather than this site's. Signatures are verified and replays older
than five minutes are rejected.

### How sending works

Publishing with "send to subscribers" ticked creates a Resend **broadcast**
against your audience and sends it. That's what gives you open and click rates
and a working unsubscribe link without this codebase running its own send loop.

The website always goes live first. If the email then fails, the post stays
published and the admin tells you what went wrong, a post on the site with no
email is recoverable; an email about a post that isn't there is not.

---

## Analytics

**Per-post view counts** are built in, stored in `post_views`, and shown in the
admin. No third party, no cookie, no personal data.

**Site-wide analytics** are optional and pluggable. Set
`NEXT_PUBLIC_PLAUSIBLE_DOMAIN` or `NEXT_PUBLIC_UMAMI_WEBSITE_ID` in a `.env`
file before building (they are inlined at build time, like the site URL) and
the matching script loads. Set neither and the
site ships no third-party JavaScript at all. Swapping providers means editing
one file: [`components/analytics.tsx`](components/analytics.tsx).

Email open and click rates come from Resend, refreshed by the **Refresh from
Resend** button on the dashboard.

There is no automatic refresh, on purpose. A Cloudflare cron trigger only runs
if the Worker exports a `scheduled()` handler, and the Worker OpenNext
generates exports only `fetch`, a declared cron would sit in `wrangler.jsonc`
looking like it worked and never fire. If you want it automated, point any
external scheduler at `/api/cron/refresh-email-stats` with an
`Authorization: Bearer $CRON_SECRET` header.

---

## Writing and publishing

Write at `/admin/posts/new`. The editor is a Markdown textarea with a small
toolbar, headings, bold, italic, links, quotes, code, images, lists, plus the
shortcuts you'd expect:

| Key | Does |
|---|---|
| `⌘S` / `Ctrl+S` | Save |
| `⌘B` / `Ctrl+B` | Bold |
| `⌘I` / `Ctrl+I` | Italic |
| `⌘K` / `Ctrl+K` | Link |

**Preview** renders through the exact pipeline the published page uses, at the
published measure, so drafting looks like reading.

Every post is a draft until you publish it explicitly. A draft returns 404 and
appears in no list, no feed and no sitemap.

Publishing offers two things:

- **Publish to the website**, always happens.
- **Also send this to subscribers**, a separate checkbox that starts unchecked
  every time, is disabled once the post has been sent, and is disabled entirely
  when Resend isn't configured.

There is a "Send a test to myself" button that emails the post to the signed-in
admin so you can see it in a real inbox first.

### After changing the render pipeline

`content_html` is written once, when a post is saved. Changing anything under
`lib/markdown/` therefore does not reach posts written before the change:

```bash
npm run content:rerender
```

```bash
npm run content:rerender -- --remote
```

### Editing the seed post

The example article lives in
[`content/starting-again.md`](content/starting-again.md) and is loaded by
`npm run db:seed`. Once it's in the database, edit it in the admin, re-running
the seed leaves an existing post alone.

There is no `/about` page. The homepage bio in `config/site.ts` is the about, one paragraph, above the fold, rather than a page nobody clicks.

---

## Changing the branding

Everything brand-related is in [`config/site.ts`](config/site.ts): name,
tagline, URL, contact address, navigation, social links, reading speed, and the
two sentences that carry the voice (the homepage bio and the subscribe copy).

The subscriber count line is configured there too:

```ts
subscribers: {
  display: 'banded',   // 'banded' | 'exact' | 'hidden'
  minimumToShow: 1,
}
```

- `banded`, "A few people", "Dozens of people", "50+", "1,200+"
- `exact`, "247 people are reading along."
- `hidden`, the line isn't rendered

Banding is the default so a new site never advertises how new it is, and so the
number never reads as a vanity metric.

Colours, type scale and spacing live in `app/globals.css`, all as custom
properties at the top of the file.

---

## Deployment

> **Workers Paid ($5/month) is effectively required.** Not for traffic, for
> CPU. The free plan caps a request at 10 ms, and rendering a post's Markdown
> with syntax highlighting takes considerably longer than that on a cold
> isolate. Reading is unaffected either way (the HTML is precomputed), but
> **saving a post in the admin would time out on the free plan.**

### 1. Authenticate

```bash
npx wrangler login
```

### 2. Create the resources

`npm run setup` does everything in this section for you. What follows is the
same thing by hand.

```bash
npx wrangler d1 create my-site
```

Copy the printed `database_id` into **both** `d1_databases` entries in
`wrangler.jsonc` (the `DB` binding and the `NEXT_TAG_CACHE_D1` binding, they
point at the same database).

```bash
npx wrangler r2 bucket create yaten-opennext-cache
```

### 3. Set up the database

```bash
npm run db:migrate:remote
```

```bash
npm run db:seed -- --remote
```

```bash
npm run admin:create -- you@example.com 'a long password' --remote
```

### 4. Set the secrets

```bash
npx wrangler secret put BETTER_AUTH_SECRET
```

Then `BETTER_AUTH_URL` (`https://yaten.tv`), and the Resend three when you have
them.

### 5. Deploy

```bash
npm run deploy
```

This needs `wrangler login` and network access: the build prerenders pages by
reading the **production** database, and `opennextjs-cloudflare deploy` seeds
those into the R2 cache. Do not substitute a bare `wrangler deploy`, without
the cache seeding, every prerendered route returns 404. See
[DEPLOYING.md](DEPLOYING.md).

### 6. Attach the domain

Cloudflare dashboard → **Workers & Pages** → `yaten` → **Settings** → **Domains
& Routes** → **Add custom domain** → `yaten.tv`.

Because the domain is already on Cloudflare, this creates the DNS record and
issues the certificate for you, there is no A record to add by hand.

Add `www.yaten.tv` the same way if you want it, or leave it off.

### 7. Check it

- [ ] `https://yaten.tv` loads and the example post is there
- [ ] `https://yaten.tv/rss.xml` validates
- [ ] `/admin` redirects to `/admin/login`, and you can sign in
- [ ] Subscribe with your own address; it appears under Subscribers
- [ ] Publish a test post, confirm it appears within a few seconds
- [ ] Send yourself a test email and read it on a phone
- [ ] The unsubscribe link in that email works

---

## DNS for your domain

If the domain is already on Cloudflare, **the site needs no manual DNS at
all**, the custom-domain route creates it.

What you do need is Resend's records, so your email arrives. Add these in the
Cloudflare dashboard → **DNS** → **Records**. Copy the exact values from
[resend.com/domains](https://resend.com/domains); Resend generates them when
you add the domain.

| Type | Name | Value | Proxy | What it does |
|---|---|---|---|---|
| `MX` | `send` | `feedback-smtp.<region>.amazonses.com` (priority `10`) | n/a | Bounce and complaint handling |
| `TXT` | `send` | `v=spf1 include:amazonses.com ~all` | n/a | SPF, authorises Resend to send as you |
| `TXT` | `resend._domainkey` | (long key from Resend) | n/a | DKIM, signs your mail |
| `TXT` | `_dmarc` | `v=DMARC1; p=none; rua=mailto:you@example.com` | n/a | DMARC, reporting policy |

Things that will save you an afternoon:

- The `MX` record goes on the **`send` subdomain**, not the apex. It does not
  affect email you receive at your apex domain.
- The region in the `MX` value must match your Resend account's region.
- Cloudflare appends the zone automatically, enter `send`, not
  `send.example.com`.
- **Turn the proxy off (grey cloud) for any `CNAME` Resend asks for.** Proxying
  breaks verification. `MX` and `TXT` records are never proxied anyway.
- Start DMARC at `p=none`. Tighten to `quarantine` and then `reject` only after
  watching the reports for a few weeks.
- **Don't send your first real email until Resend shows the domain verified.**

---

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Next dev server, with real Cloudflare bindings |
| `npm run build` | Next build only |
| `npm run preview` | Build with OpenNext and run the actual Worker locally |
| `npm run deploy` | Build and deploy to Cloudflare |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Unit tests (Node's test runner) |
| `npm run db:generate` | Generate a migration from the schema |
| `npm run db:migrate` | Apply migrations locally |
| `npm run db:migrate:remote` | Apply migrations to production |
| `npm run db:seed` | Insert the example post (`-- --remote` for production) |
| `npm run admin:create` | Create or reset the admin account |
| `npm run content:rerender` | Re-render every post's stored HTML |
| `npm run cf-typegen` | Regenerate `cloudflare-env.d.ts` from wrangler.jsonc |

---

## Project layout

```
app/
  (public)/          homepage, /writing, /[slug], /unsubscribe
  admin/
    login/           unguarded
    (protected)/     everything behind the session check
  actions/           server actions, subscribe, auth, posts, unsubscribe
  api/               better-auth, view pings, Resend webhook, cron
  globals.css        the design system
components/          UI, split public / admin
config/site.ts       all branding and copy
lib/
  auth/              Better Auth config and session helpers
  data/              read layer
  db/                Drizzle schema (app + auth) and the D1 client
  email/             Resend client, broadcast sending, email templates
  markdown/          render pipeline, shared highlighter, precompute
scripts/             seed, admin creation, re-render
tests/               unit tests
open-next.config.ts  caching adapters
wrangler.jsonc       bindings, vars, cron
```

### Security

- Admin pages sit behind a route-group layout that verifies the session, and
  every admin action and route handler re-checks it independently.
- Better Auth handles password hashing (scrypt, no `node:crypto` dependency, so
  it works in a Worker) and session signing.
- Sign-in is rate limited **twice**, and both are needed. Better Auth applies
  its own limiter inside its HTTP router, which covers
  `POST /api/auth/sign-in/email`; the login form is a server action and calls
  `auth.api.signInEmail()` directly, walking straight past that, so
  `loginAction` runs its own D1 limiter, and fails closed.
- Rate-limit buckets key on `CF-Connecting-IP`, never the left of
  `X-Forwarded-For`. Cloudflare *appends* to that header, so its leftmost entry
  is whatever the client sent, keying on it would let anyone mint a fresh
  bucket per request. See [`lib/client-ip.ts`](lib/client-ip.ts).
- The subscribe form is rate limited, has a honeypot, and returns the same
  message whatever the outcome, so it can't be used to test whether an address
  is on the list. An address that filed a spam complaint is never resurrected.
- Markdown is rendered with raw HTML dropped and the output sanitised;
  `javascript:` and `data:text/html` URLs don't survive. Because the HTML is
  stored, the *write* path is the sanitising one, there are tests asserting
  that what gets persisted carries no executable markup.
- Subscriber emails are never rendered on a public page.
- `/_next/image` has no remote patterns configured, so it can't be used as an
  open image proxy.

---

## Design notes

Worth knowing before you change the CSS.

**The rail.** A fixed column left of the 672px measure holds every date, year
marker and article kicker, right-aligned, tabular figures, zero-padded days, so its right edge is a dead-straight optical rule. It turns the list of posts
into an index page rather than a feed. Below 768px it collapses honestly: the
date moves above the title. No version of the rail at 390px is better than
stacking.

**One typeface.** Inter, variable, for everything, prose, headings,
navigation, dates, the admin. Its `opsz` axis is driven by
`font-optical-sizing: auto`, so text sizes get open apertures and display
sizes get the tighter cut from the same file. Weights are variable-axis values
(450, 500, 550, 560) rather than the usual 400/600 snap: at these sizes 600
reads as a different voice, while 550 reads as the same voice speaking up.
They live in `--weight-*` tokens so the whole page can be re-tuned at once.

**Letter-spacing tracks size.** Tighter as text grows, −0.032em on a 40px
article title, −0.018em on an h2, none on body. Inter is drawn for this;
without it large text looks loose and small text looks cramped.

**Two-tier underlining.** Links you read and links you travel through are
different species. Prose links are underlined at rest and only warm to the
accent on hover, the text colour never moves, so a paragraph full of links
still reads as one block. Navigational links carry no underline until hover.
The resting underline is at real density, not hairline, because on a phone
there is no hover with which to discover it.

**Cascade layers.** Everything in `app/globals.css` after the tokens lives in
`@layer base` or `@layer components`. Unlayered CSS outranks every layered
rule, so an unlayered `.tagline` would silently beat `md:text-2xl`. Keep new
rules inside a layer so Tailwind utilities can still override them.

**Almost no rules at all.** The only horizontal lines on the public site are
the hairlines *between* list rows, never above the first, never below the
last, never around anything. Everything else is separated by space. There is no
card and no four-sided border anywhere public; code blocks and admin controls
use `box-shadow: 0 0 0 1px` instead, which blends with the surface rather than
drawing a hard edge.

**The footer is three things**: the domain, the feed, the theme. Navigation
lives in the header of the pages that have one; the homepage has neither, on
purpose, its masthead is the header, and "All writing →" is its only link.

**Motion.** Colour, decoration, border, opacity and the focus ring, at 150ms, plus exactly one thing that moves: the "Read →" arrow travels two pixels on
hover, because the reader pointed at it. Nothing animates on scroll or on load,
and every hover effect is inside `@media (hover: hover)` so it cannot fire and
stick on a phone. Nothing changes font weight on hover either, that would
reflow the line.

**Light is the default**, not the OS preference. This site is paper first; dark
is the alternative, available from the footer and remembered once chosen.

**Dark mode ink** sits at 13.5:1 rather than the ~16:1 most dark themes ship, bright enough to feel crisp, soft enough not to bloom over a long read.

**Contrast is tested, not asserted.** Every text tone and every
syntax-highlighting token clears 4.5:1 on its background in both themes, and
`tests/contrast.test.ts` reads the real tokens out of `globals.css` to prove
it. Nudge a hex value below AA and the suite goes red with the exact ratio.

---

## Cloudflare notes

Four decisions that are not obvious, and that will look wrong if you don't know
why.

**Markdown is rendered at write time, not read time.** `posts.content_html`
holds the output; the article page just emits it. Highlighting a post measured
~143 ms cold, and a Worker request on the free plan gets 10 ms of CPU. Reads
now do no rendering at all. A null `content_html` falls back to rendering on
demand, so nothing breaks if the column is empty, but see
`npm run content:rerender` after changing the pipeline.

**Shiki is imported fine-grained, and must stay that way.** The convenient
`import from '@shikijs/rehype'` resolves to a bundle that initialises Oniguruma
from inlined wasm, which Workers reject outright, and it measures 1.77 MB
gzipped against a 3 MB budget. [`lib/markdown/highlighter.ts`](lib/markdown/highlighter.ts)
builds a core highlighter with explicit themes and grammars and the pure
JavaScript regex engine, which needs no wasm. That is 261 KB instead of 1.77 MB.
An ESLint rule bans the bare imports, because one stray import in one file
silently undoes it.

**There is no data-level cache.** A D1 query in-region costs about what a KV
round trip would, so wrapping reads in `unstable_cache` would add latency
rather than remove it. Caching happens one level up: pages are ISR'd into R2,
and publishing calls `revalidatePath` for every surface a post appears on.

**The build reads the production database; `next dev` reads the local one.**
Pages that read D1 are prerendered at build time and seeded into the production
cache, so the build must see real data, the `DB` binding is marked
`"remote": true` for that. Development is pinned back to local by
`initOpenNextCloudflareForDev({ remoteBindings: false })`, guarded to
`NODE_ENV === 'development'` so it cannot poison the build. Getting either half
wrong is silent, so [DEPLOYING.md](DEPLOYING.md) describes how to check it.

**Cron triggers do not work here.** Cloudflare only invokes a cron if the
Worker exports `scheduled()`, and the generated Worker exports only `fetch`.
Anything you put under `triggers.crons` in `wrangler.jsonc` will look
configured and never run. The email-stats refresh is a button instead.

**The caching stack is R2 + D1 + a Durable Object.** R2 holds rendered pages
(KV is the alternative and is deliberately unused, it's eventually consistent,
and OpenNext warns it can serve stale pages indefinitely). D1 holds the tag
cache that makes `revalidatePath` work. The Durable Object queue de-duplicates
background revalidations, which the in-memory queue cannot do across isolates.
All three are configured in [`open-next.config.ts`](open-next.config.ts).

### Current size

`npm run deploy` prints this. As of the last build:

```
Total Upload: 12912 KiB / gzip: 2546 KiB
```

2.49 MB gzipped, against a 3 MB limit on the free plan and 10 MB on paid. If
you add a dependency and it jumps, check what landed in the bundle before
assuming it's fine.

---

## Self-hosting notes

Things that are easy to get wrong, and what they cost.

**Put your own values in `wrangler.jsonc`.** `npm run setup` does this. The
`database_id` committed here is inert without credentials for the account that
owns it, so it is not a secret, but pointing your deploy at someone else's
database will simply fail.

**`NEXT_PUBLIC_SITE_URL` is inlined at build time.** If you set it to
`http://localhost:3000` for development, clear it before building for
production. The session cookie's `Secure` flag used to be derived from it; it
now also keys off `NODE_ENV`, so a production build is safe either way, but
canonical URLs, the RSS feed and every link inside an email still come from it.

**Behind your own reverse proxy, overwrite `X-Forwarded-Host`.** Next uses the
`Origin`/`Host` pair to reject cross-site server-action calls. A proxy that
passes the client's `X-Forwarded-Host` through verbatim lets an attacker choose
the host it compares against and defeats that check. nginx: use
`proxy_set_header X-Forwarded-Host $host;`, never `$http_x_forwarded_host`.
Deploying straight to Workers, as this repo does, is not affected.

**Add a rate-limiting rule at the edge.** Nothing in application code can stop
a request before it costs you a Worker invocation. On the free plan the daily
budget is 100k requests, and a single loop can spend it. In the Cloudflare
dashboard: **Security → WAF → Rate limiting rules**, something like 60 requests
per 10 seconds per IP, and a **Cache rule** for `/api/media/*` with a long edge
TTL so images stop reaching the Worker at all.

**Rate limiting is a D1 table.** Denied requests still cost a write. It is fine
for a personal site; if you get sustained abuse, move it to a Durable Object or
Cloudflare's rate-limiting binding before it eats your D1 quota, because Better
Auth's sessions live in the same database and would go down with it.

---

## Contributing

Issues and pull requests are welcome, with one caveat worth stating plainly:
this is one person's website before it is a product. Changes that make it more
general at the cost of making it more complicated are likely to be declined.
Bug fixes, security reports, and documentation are always welcome.

If you find a security issue, please open a GitHub security advisory rather
than a public issue.

---

## Licence

MIT. See [LICENSE](LICENSE).

The code is yours to use. The writing in `content/` and the name and likeness
are not; replace them with your own.
