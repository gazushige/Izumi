CREATE TABLE `gacha_pity_counters` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`gacha_id` text NOT NULL,
	`pull_count` integer DEFAULT 0 NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`gacha_id`) REFERENCES `gacha_definitions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gacha_pity_player_gacha_idx` ON `gacha_pity_counters` (`player_id`,`gacha_id`);--> statement-breakpoint
CREATE INDEX `gacha_pity_gacha_idx` ON `gacha_pity_counters` (`gacha_id`);--> statement-breakpoint
ALTER TABLE `gacha_definitions` ADD `pity_type` text;--> statement-breakpoint
ALTER TABLE `gacha_definitions` ADD `pity_threshold` integer;--> statement-breakpoint
ALTER TABLE `gacha_definitions` ADD `pity_item_id` text;--> statement-breakpoint
ALTER TABLE `gacha_definitions` ADD `pity_rate_multiplier` integer;