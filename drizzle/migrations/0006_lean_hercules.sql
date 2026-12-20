CREATE TABLE `effect_data` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`effect_key` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`tags` text DEFAULT '[]' NOT NULL,
	`effect_type` text NOT NULL,
	`parameters` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `effect_data_title_key_idx` ON `effect_data` (`title_id`,`effect_key`);--> statement-breakpoint
ALTER TABLE `level_tables` ADD `description` text;--> statement-breakpoint
ALTER TABLE `level_tables` ADD `tags` text DEFAULT '[]' NOT NULL;