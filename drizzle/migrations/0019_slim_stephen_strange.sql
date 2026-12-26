CREATE TABLE `leaderboard_definitions` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`leaderboard_name` text NOT NULL,
	`display_name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`sort_order` text DEFAULT 'desc' NOT NULL,
	`record_mode` text DEFAULT 'best' NOT NULL,
	`season_key` text,
	`is_archived` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `leaderboard_def_title_name_idx` ON `leaderboard_definitions` (`title_id`,`leaderboard_name`);--> statement-breakpoint
CREATE INDEX `leaderboard_def_title_idx` ON `leaderboard_definitions` (`title_id`);--> statement-breakpoint
DROP INDEX `leaderboard_title_name_player_idx`;--> statement-breakpoint
ALTER TABLE `leaderboards` ADD `created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL;--> statement-breakpoint
CREATE INDEX `leaderboard_title_name_idx` ON `leaderboards` (`title_id`,`leaderboard_name`);--> statement-breakpoint
CREATE INDEX `leaderboard_title_name_player_idx` ON `leaderboards` (`title_id`,`leaderboard_name`,`player_id`);