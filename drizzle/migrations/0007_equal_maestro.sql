ALTER TABLE `dag_graphs` ADD `description` text;--> statement-breakpoint
ALTER TABLE `dag_graphs` ADD `tags` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `dag_graphs` ADD `metadata` text;--> statement-breakpoint
ALTER TABLE `dag_graphs` ADD `created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL;--> statement-breakpoint
ALTER TABLE `skills` ADD `icon_url` text;