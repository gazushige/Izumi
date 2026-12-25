CREATE TABLE `bundles` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`bundle_key` text NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`tags` text DEFAULT '[]' NOT NULL,
	`items` text DEFAULT '[]' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`title_id`) REFERENCES `game_titles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bundles_title_bundle_key_idx` ON `bundles` (`title_id`,`bundle_key`);--> statement-breakpoint
CREATE INDEX `bundles_title_id_idx` ON `bundles` (`title_id`);