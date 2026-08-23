/**
 * Bindings available to the Worker.
 *
 * `CloudflareEnv` is declared by @opennextjs/cloudflare; this augments it with
 * the bindings this application adds. Keep it in step with wrangler.jsonc.
 */
declare global {
  interface CloudflareEnv {
    /** The application database. */
    DB: D1Database

    /** Incremental (ISR) cache for rendered pages. */
    NEXT_INC_CACHE_KV?: KVNamespace

    /**
     * Images pasted into the editor.
     *
     * Optional so the app still builds and runs without it; the upload route
     * says so plainly rather than throwing, the same way email does.
     */
    MEDIA?: R2Bucket

    /**
     * Tag cache backing `revalidatePath`. Points at the same D1 database as
     * `DB`, which owns a separate `revalidations` table.
     */
    NEXT_TAG_CACHE_D1?: D1Database

    /* ── secrets, set with `wrangler secret put` ─────────────────────────── */

    /** Signs session cookies. `openssl rand -base64 32`. */
    BETTER_AUTH_SECRET?: string
    /** Canonical origin Better Auth issues cookies for. */
    BETTER_AUTH_URL?: string

    RESEND_API_KEY?: string
    RESEND_FROM_EMAIL?: string
    RESEND_AUDIENCE_ID?: string
    RESEND_WEBHOOK_SECRET?: string

    /** Shared secret for the scheduled email-stats refresh. */
    CRON_SECRET?: string
  }
}

export {}
