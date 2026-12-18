CREATE TABLE `global_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`language` text NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `global_settings_key_language_idx` ON `global_settings` (`key`,`language`);--> statement-breakpoint
ALTER TABLE `game_titles` ADD `date_reset_hour_utc` integer DEFAULT 0 NOT NULL;