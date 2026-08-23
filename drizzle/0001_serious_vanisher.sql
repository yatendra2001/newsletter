ALTER TABLE `subscribers` ADD `welcome_sent_at` integer;--> statement-breakpoint
-- Everyone already on the list counts as having had their welcome, so that
-- adding this feature cannot retroactively mail people who subscribed before
-- it existed. Only addresses that arrive from here on get the note.
UPDATE `subscribers` SET `welcome_sent_at` = `created_at` WHERE `welcome_sent_at` IS NULL;
