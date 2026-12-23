CREATE TABLE `params_patterns` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`pattern_key` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`param_defs` text DEFAULT '[]' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `params_patterns_title_key_idx` ON `params_patterns` (`title_id`,`pattern_key`);--> statement-breakpoint
ALTER TABLE `level_tables` ADD `params_pattern_id` text REFERENCES params_patterns(id);