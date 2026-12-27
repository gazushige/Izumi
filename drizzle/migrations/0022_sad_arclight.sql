CREATE TABLE `gacha_definitions` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`gacha_key` text NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`bundle_id` text NOT NULL,
	`currency_code` text NOT NULL,
	`single_cost` integer DEFAULT 0 NOT NULL,
	`multi_costs` text DEFAULT '[]' NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`title_id`) REFERENCES `game_titles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`bundle_id`) REFERENCES `bundles`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gacha_def_title_key_idx` ON `gacha_definitions` (`title_id`,`gacha_key`);--> statement-breakpoint
CREATE INDEX `gacha_def_title_idx` ON `gacha_definitions` (`title_id`);--> statement-breakpoint
CREATE TABLE `gacha_draw_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`user_id` text NOT NULL,
	`player_id` text NOT NULL,
	`gacha_id` text NOT NULL,
	`gacha_key_snapshot` text NOT NULL,
	`pull_count` integer NOT NULL,
	`currency_code` text NOT NULL,
	`cost_amount` integer NOT NULL,
	`currency_transaction_id` text,
	`idempotency_key` text NOT NULL,
	`rng_seed` text NOT NULL,
	`result_json` text NOT NULL,
	`result_hash` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`gacha_id`) REFERENCES `gacha_definitions`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gacha_draw_idempotency_idx` ON `gacha_draw_logs` (`user_id`,`title_id`,`idempotency_key`);--> statement-breakpoint
CREATE INDEX `gacha_draw_player_idx` ON `gacha_draw_logs` (`player_id`);--> statement-breakpoint
CREATE INDEX `gacha_draw_gacha_idx` ON `gacha_draw_logs` (`gacha_id`);