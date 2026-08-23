import { sql } from 'drizzle-orm'
import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'

/**
 * D1 (SQLite) schema.
 *
 * Two conventions run through this file, both consequences of SQLite:
 *
 *  - Ids are `text` holding a uuid, generated in the application rather than
 *    by the database, because SQLite has no `gen_random_uuid()`.
 *  - Timestamps are `integer` in drizzle's `timestamp` mode, which stores
 *    epoch *seconds* and hands back a `Date`. Dates that are calendar days
 *    rather than instants (the per-day view buckets) stay `text` as
 *    `YYYY-MM-DD`, so they sort lexicographically and compare exactly.
 */

const id = () =>
  text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID())

const createdAt = () =>
  integer('created_at', { mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date())

/* ------------------------------------------------------------------ posts */

export const posts = sqliteTable(
  'posts',
  {
    id: id(),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    excerpt: text('excerpt').notNull().default(''),
    /** Markdown source, the thing that gets edited. */
    content: text('content').notNull().default(''),
    /**
     * The rendered HTML, produced on save.
     *
     * Highlighting Markdown is by far the most expensive thing this app does,
     * and on Workers it would otherwise run on a request path with a cold
     * isolate. Rendering once on write makes reads a plain row fetch. Null is
     * tolerated and falls back to rendering on demand, so a change to the
     * pipeline degrades to the old behaviour instead of breaking.
     */
    contentHtml: text('content_html'),
    published: integer('published', { mode: 'boolean' }).notNull().default(false),
    publishedAt: integer('published_at', { mode: 'timestamp' }),
    /** Estimated minutes to read, computed from `content` on every save. */
    readingTime: integer('reading_time').notNull().default(1),
    /** Optional override for <meta name="description">. Falls back to excerpt. */
    seoDescription: text('seo_description'),
    /** Optional absolute or site-relative image URL for social cards. */
    coverImage: text('cover_image'),
    createdAt: createdAt(),
    updatedAt: integer('updated_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    uniqueIndex('posts_slug_idx').on(t.slug),
    // Drives the homepage, the archive, the RSS feed and prev/next links.
    index('posts_published_at_idx').on(t.published, t.publishedAt),
    index('posts_updated_at_idx').on(t.updatedAt),
  ],
)

/* ------------------------------------------------------------ subscribers */

export const SUBSCRIBER_STATUSES = [
  'active',
  'unsubscribed',
  'bounced',
  'complained',
] as const

export type SubscriberStatus = (typeof SUBSCRIBER_STATUSES)[number]

export const subscribers = sqliteTable(
  'subscribers',
  {
    id: id(),
    /**
     * Always stored lowercased and trimmed, `emailSchema` in lib/validation.ts
     * normalises it, and the webhook handler compares case-insensitively. The
     * unique index below is on the column itself rather than on `lower(email)`
     * so it can be named as an upsert conflict target.
     */
    email: text('email').notNull(),
    name: text('name'),
    status: text('status', { enum: SUBSCRIBER_STATUSES }).notNull().default('active'),
    /** Unguessable token backing the one-click unsubscribe link. */
    unsubscribeToken: text('unsubscribe_token')
      .notNull()
      .$defaultFn(() => crypto.randomUUID()),
    /** Where the signup came from: 'home' | 'article' | 'footer' | 'admin'. */
    source: text('source'),
    /** Resend contact id, so the two systems can be reconciled. */
    resendContactId: text('resend_contact_id'),
    /**
     * When the one-off welcome note went out, and the lock that stops it going
     * out twice.
     *
     * The subscribe form is public and takes any address, so without this a
     * stranger could put someone else's address in and press the button over
     * and over to mail-bomb them. Claiming this column in a conditional update
     * means only the first attempt for an address ever sends.
     */
    welcomeSentAt: integer('welcome_sent_at', { mode: 'timestamp' }),
    createdAt: createdAt(),
    unsubscribedAt: integer('unsubscribed_at', { mode: 'timestamp' }),
  },
  (t) => [
    uniqueIndex('subscribers_email_idx').on(t.email),
    uniqueIndex('subscribers_unsubscribe_token_idx').on(t.unsubscribeToken),
    // Counting active subscribers, and plotting growth over time.
    index('subscribers_status_created_at_idx').on(t.status, t.createdAt),
  ],
)

/* -------------------------------------------------------- email campaigns */

export const CAMPAIGN_STATUSES = ['pending', 'sending', 'sent', 'failed'] as const

export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number]

export const emailCampaigns = sqliteTable(
  'email_campaigns',
  {
    id: id(),
    postId: text('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    status: text('status', { enum: CAMPAIGN_STATUSES }).notNull().default('pending'),
    subject: text('subject').notNull().default(''),
    sentAt: integer('sent_at', { mode: 'timestamp' }),
    recipientCount: integer('recipient_count').notNull().default(0),
    /** Percentages 0–100, computed from Resend's raw counts. */
    openRate: real('open_rate'),
    clickRate: real('click_rate'),
    /** Resend broadcast id, the handle used to fetch delivery stats later. */
    resendBroadcastId: text('resend_broadcast_id'),
    /** Human-readable reason a send failed. Null when it succeeded. */
    error: text('error'),
    createdAt: createdAt(),
  },
  (t) => [
    index('email_campaigns_post_id_idx').on(t.postId),
    index('email_campaigns_sent_at_idx').on(t.sentAt),
  ],
)

/* -------------------------------------------------------------- analytics */

/**
 * One row per post per day. Aggregating on write keeps the table small and
 * means no per-visitor record, and so no personal data, is ever stored.
 */
export const postViews = sqliteTable(
  'post_views',
  {
    postId: text('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    /** A calendar day as `YYYY-MM-DD`, not an instant. */
    day: text('day').notNull(),
    count: integer('count').notNull().default(0),
  },
  (t) => [
    uniqueIndex('post_views_post_id_day_idx').on(t.postId, t.day),
    index('post_views_day_idx').on(t.day),
  ],
)

/* ---------------------------------------------------------- rate limiting */

/**
 * Fixed-window counters for the public subscribe endpoint and the view ping.
 *
 * `expiresAt` is stored as epoch seconds so it can be compared directly
 * against SQLite's `unixepoch()` without a conversion on either side.
 */
export const rateLimits = sqliteTable(
  'rate_limits',
  {
    /** e.g. "subscribe:203.0.113.4" or "views:203.0.113.4". */
    key: text('key').primaryKey(),
    count: integer('count').notNull().default(0),
    expiresAt: integer('expires_at').notNull(),
  },
  (t) => [index('rate_limits_expires_at_idx').on(t.expiresAt)],
)

/* ------------------------------------------------------------- better auth */

// Re-exported so a single `import * as schema` covers the whole database.
export * from './auth-schema'

/* ------------------------------------------------------------------ types */

export type Post = typeof posts.$inferSelect
export type NewPost = typeof posts.$inferInsert
export type Subscriber = typeof subscribers.$inferSelect
export type NewSubscriber = typeof subscribers.$inferInsert
export type EmailCampaign = typeof emailCampaigns.$inferSelect
export type NewEmailCampaign = typeof emailCampaigns.$inferInsert
export type PostView = typeof postViews.$inferSelect

/** Referenced by raw-SQL helpers so the import stays meaningful. */
export const now = () => sql`(unixepoch())`
