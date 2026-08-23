-- OpenNext's tag cache, bound as NEXT_TAG_CACHE_D1. This is what makes
-- `revalidatePath` work on Workers.
--
-- Written by hand rather than generated, because the shape belongs to
-- @opennextjs/cloudflare and one detail cannot be expressed in Drizzle:
-- the adapter issues a PLAIN `INSERT INTO revalidations (...)` with no
-- ON CONFLICT clause, and relies on SQLite's table-level
-- `UNIQUE ON CONFLICT REPLACE` to turn that into an upsert. Without it, every
-- revalidation appends another row for the same tag, the adapter's lookup
-- (`SELECT ... WHERE tag IN (...)`, no ORDER BY) can pick an older row, and a
-- page that was just revalidated is served stale.
--
-- Named 9999 so it always applies last and never collides with a generated
-- migration. Nothing in this application reads or writes this table.
CREATE TABLE IF NOT EXISTS `revalidations` (
  `tag` text NOT NULL UNIQUE ON CONFLICT REPLACE,
  `revalidatedAt` integer NOT NULL,
  `stale` integer,
  `expire` integer
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `revalidations_tag_idx` ON `revalidations` (`tag`);
