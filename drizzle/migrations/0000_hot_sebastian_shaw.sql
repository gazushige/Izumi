CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `account_userId_idx` ON `account` (`user_id`);--> statement-breakpoint
CREATE TABLE `passkey` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text,
	`public_key` text NOT NULL,
	`user_id` text NOT NULL,
	`credential_id` text NOT NULL,
	`counter` integer NOT NULL,
	`device_type` text NOT NULL,
	`backed_up` integer NOT NULL,
	`transports` text,
	`created_at` integer,
	`aaguid` text,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `passkey_userId_idx` ON `passkey` (`user_id`);--> statement-breakpoint
CREATE INDEX `passkey_credentialID_idx` ON `passkey` (`credential_id`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	`impersonated_by` text,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `session_userId_idx` ON `session` (`user_id`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`role` text,
	`banned` integer DEFAULT false,
	`ban_reason` text,
	`ban_expires` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);--> statement-breakpoint
CREATE TABLE `friends` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`friend_id` text NOT NULL,
	`status` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`friend_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `friends_player_friend_idx` ON `friends` (`player_id`,`friend_id`);--> statement-breakpoint
CREATE INDEX `friends_player_id_idx` ON `friends` (`player_id`);--> statement-breakpoint
CREATE TABLE `guild_bbs_posts` (
	`id` text PRIMARY KEY NOT NULL,
	`guild_id` text NOT NULL,
	`player_id` text NOT NULL,
	`message` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`guild_id`) REFERENCES `guilds`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `guild_bbs_guild_created_idx` ON `guild_bbs_posts` (`guild_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `guild_members` (
	`id` text PRIMARY KEY NOT NULL,
	`guild_id` text NOT NULL,
	`player_id` text NOT NULL,
	`role` text NOT NULL,
	`contribution` integer DEFAULT 0 NOT NULL,
	`joined_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`guild_id`) REFERENCES `guilds`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `guild_members_player_idx` ON `guild_members` (`player_id`);--> statement-breakpoint
CREATE INDEX `guild_members_guild_role_idx` ON `guild_members` (`guild_id`,`role`);--> statement-breakpoint
CREATE TABLE `guilds` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`name` text NOT NULL,
	`notice` text,
	`icon_url` text,
	`level` integer DEFAULT 1 NOT NULL,
	`exp` integer DEFAULT 0 NOT NULL,
	`funds` integer DEFAULT 0 NOT NULL,
	`max_members` integer DEFAULT 30 NOT NULL,
	`join_policy` text DEFAULT 'Approval' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `guilds_title_name_idx` ON `guilds` (`title_id`,`name`);--> statement-breakpoint
CREATE INDEX `guilds_title_id_idx` ON `guilds` (`title_id`);--> statement-breakpoint
CREATE TABLE `inventories` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`item_instance_id` text NOT NULL,
	`item_id` text NOT NULL,
	`item_type` text NOT NULL,
	`quantity` integer DEFAULT 1 NOT NULL,
	`custom_data` text,
	`acquired_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `inventories_item_instance_id_unique` ON `inventories` (`item_instance_id`);--> statement-breakpoint
CREATE INDEX `inventories_player_id_idx` ON `inventories` (`player_id`);--> statement-breakpoint
CREATE INDEX `inventories_item_id_idx` ON `inventories` (`item_id`);--> statement-breakpoint
CREATE TABLE `leaderboards` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`leaderboard_name` text NOT NULL,
	`player_id` text NOT NULL,
	`score` integer NOT NULL,
	`metadata` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `leaderboard_title_name_player_idx` ON `leaderboards` (`title_id`,`leaderboard_name`,`player_id`);--> statement-breakpoint
CREATE INDEX `leaderboard_score_idx` ON `leaderboards` (`title_id`,`leaderboard_name`,`score`);--> statement-breakpoint
CREATE TABLE `mails` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`player_id` text,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`rewards` text,
	`read` integer DEFAULT false NOT NULL,
	`claimed` integer DEFAULT false NOT NULL,
	`expires_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `mails_player_id_idx` ON `mails` (`player_id`);--> statement-breakpoint
CREATE INDEX `mails_title_id_idx` ON `mails` (`title_id`);--> statement-breakpoint
CREATE TABLE `masterData` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`category` text NOT NULL,
	`content_key` text NOT NULL,
	`data` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `masterData_title_cat_key_idx` ON `masterData` (`title_id`,`category`,`content_key`);--> statement-breakpoint
CREATE INDEX `masterData_title_cat_idx` ON `masterData` (`title_id`,`category`);--> statement-breakpoint
CREATE TABLE `players` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title_id` text DEFAULT 'default_title' NOT NULL,
	`display_name` text NOT NULL,
	`level` integer DEFAULT 1 NOT NULL,
	`exp` integer DEFAULT 0 NOT NULL,
	`banned` integer DEFAULT false NOT NULL,
	`ban_reason` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `players_user_id_idx` ON `players` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `players_title_user_idx` ON `players` (`title_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `titleData` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL,
	`access_level` text DEFAULT 'Public' NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `titleData_title_key_idx` ON `titleData` (`title_id`,`key`);--> statement-breakpoint
CREATE TABLE `userData` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL,
	`access_level` text DEFAULT 'Public' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `userData_player_key_idx` ON `userData` (`player_id`,`key`);--> statement-breakpoint
CREATE TABLE `virtual_currencies` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`currency_code` text NOT NULL,
	`paid_balance` integer DEFAULT 0 NOT NULL,
	`free_balance` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `virtual_currencies_player_code_idx` ON `virtual_currencies` (`player_id`,`currency_code`);--> statement-breakpoint
CREATE TABLE `virtual_currency_transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`currency_code` text NOT NULL,
	`transaction_type` text NOT NULL,
	`paid_amount_change` integer NOT NULL,
	`free_amount_change` integer NOT NULL,
	`paid_balance_after` integer NOT NULL,
	`free_balance_after` integer NOT NULL,
	`idempotency_key` text,
	`reason` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `vc_tx_player_id_idx` ON `virtual_currency_transactions` (`player_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `vc_tx_idempotency_idx` ON `virtual_currency_transactions` (`player_id`,`idempotency_key`);