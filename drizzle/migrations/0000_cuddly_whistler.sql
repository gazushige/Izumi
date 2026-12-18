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
	`requested_role` text,
	`banned` integer DEFAULT false,
	`ban_reason` text,
	`ban_expires` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `user_single_root` ON `user` (`role`) WHERE "user"."role" = 'root';--> statement-breakpoint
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
CREATE TABLE `dag_edges` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`graph_key` text NOT NULL,
	`from_node_id` text NOT NULL,
	`to_node_id` text NOT NULL,
	`condition_data` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`from_node_id`) REFERENCES `dag_nodes`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`to_node_id`) REFERENCES `dag_nodes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `dag_edges_from_to_idx` ON `dag_edges` (`from_node_id`,`to_node_id`);--> statement-breakpoint
CREATE INDEX `dag_edges_graph_idx` ON `dag_edges` (`title_id`,`graph_key`);--> statement-breakpoint
CREATE TABLE `dag_graphs` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`graph_key` text NOT NULL,
	`name` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `dag_graphs_title_graph_idx` ON `dag_graphs` (`title_id`,`graph_key`);--> statement-breakpoint
CREATE TABLE `dag_nodes` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`graph_key` text NOT NULL,
	`node_key` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`metadata` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `dag_nodes_title_graph_node_idx` ON `dag_nodes` (`title_id`,`graph_key`,`node_key`);--> statement-breakpoint
CREATE INDEX `dag_nodes_title_graph_idx` ON `dag_nodes` (`title_id`,`graph_key`);--> statement-breakpoint
CREATE TABLE `friends` (
	`id` text PRIMARY KEY NOT NULL,
	`requester_id` text NOT NULL,
	`addressee_id` text NOT NULL,
	`status` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`requester_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`addressee_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "friends_not_self_chk" CHECK("friends"."requester_id" <> "friends"."addressee_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `friends_pair_idx` ON `friends` ((case when "requester_id" < "addressee_id" then "requester_id" || ':' || "addressee_id" else "addressee_id" || ':' || "requester_id" end));--> statement-breakpoint
CREATE INDEX `friends_requester_idx` ON `friends` (`requester_id`);--> statement-breakpoint
CREATE INDEX `friends_addressee_idx` ON `friends` (`addressee_id`);--> statement-breakpoint
CREATE TABLE `game_title_stats` (
	`title_id` text PRIMARY KEY NOT NULL,
	`active_players_today` integer DEFAULT 0 NOT NULL,
	`total_registered_players` integer DEFAULT 0 NOT NULL,
	`server_status` text DEFAULT 'Healthy' NOT NULL,
	`db_usage` text DEFAULT '0.5 MB / 10 GB' NOT NULL,
	`active_endpoints` integer DEFAULT 2 NOT NULL,
	`measured_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`title_id`) REFERENCES `game_titles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `game_titles` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`environment` text DEFAULT 'Development' NOT NULL,
	`master_version` text DEFAULT 'v1.0.0' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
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
CREATE TABLE `guild_thread_responses` (
	`id` text PRIMARY KEY NOT NULL,
	`thread_id` text NOT NULL,
	`player_id` text NOT NULL,
	`body` text NOT NULL,
	`res_number` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`thread_id`) REFERENCES `guild_threads`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `guild_thread_responses_thread_number_idx` ON `guild_thread_responses` (`thread_id`,`res_number`);--> statement-breakpoint
CREATE TABLE `guild_threads` (
	`id` text PRIMARY KEY NOT NULL,
	`guild_id` text NOT NULL,
	`player_id` text NOT NULL,
	`title` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`guild_id`) REFERENCES `guilds`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `guild_threads_guild_updated_idx` ON `guild_threads` (`guild_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `guilds` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`name` text NOT NULL,
	`notice` text,
	`icon_url` text,
	`level` integer DEFAULT 1 NOT NULL,
	`exp` integer DEFAULT 0 NOT NULL,
	`funds` integer DEFAULT 0 NOT NULL,
	`max_members` integer DEFAULT 20 NOT NULL,
	`join_policy` text DEFAULT 'Approval' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `guilds_title_name_idx` ON `guilds` (`title_id`,`name`);--> statement-breakpoint
CREATE INDEX `guilds_title_id_idx` ON `guilds` (`title_id`);--> statement-breakpoint
CREATE TABLE `inventories` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`item_instance_id` text NOT NULL,
	`item_id` text NOT NULL,
	`quantity` integer DEFAULT 1 NOT NULL,
	`level` integer,
	`exp` integer,
	`custom_data` text,
	`acquired_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "inventories_quantity_chk" CHECK("inventories"."quantity" >= 0),
	CONSTRAINT "inventories_level_exp_pair_chk" CHECK(("inventories"."level" is null) = ("inventories"."exp" is null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `inventories_item_instance_id_unique` ON `inventories` (`item_instance_id`);--> statement-breakpoint
CREATE INDEX `inventories_player_id_idx` ON `inventories` (`player_id`);--> statement-breakpoint
CREATE INDEX `inventories_item_id_idx` ON `inventories` (`item_id`);--> statement-breakpoint
CREATE TABLE `item_definitions` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`item_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`item_type` text NOT NULL,
	`category` text,
	`tags` text DEFAULT '[]' NOT NULL,
	`rarity` integer,
	`stackable` integer NOT NULL,
	`max_stack` integer,
	`attributes` text,
	`level_table_id` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`level_table_id`) REFERENCES `level_tables`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "item_definitions_max_stack_chk" CHECK("item_definitions"."max_stack" is null or "item_definitions"."max_stack" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `item_definitions_title_item_idx` ON `item_definitions` (`title_id`,`item_id`);--> statement-breakpoint
CREATE INDEX `item_definitions_title_type_idx` ON `item_definitions` (`title_id`,`item_type`);--> statement-breakpoint
CREATE TABLE `leaderboards` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`leaderboard_name` text NOT NULL,
	`player_id` text NOT NULL,
	`score` integer NOT NULL,
	`metadata` text,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `leaderboard_title_name_player_idx` ON `leaderboards` (`title_id`,`leaderboard_name`,`player_id`);--> statement-breakpoint
CREATE INDEX `leaderboard_score_idx` ON `leaderboards` (`title_id`,`leaderboard_name`,`score`);--> statement-breakpoint
CREATE TABLE `level_table_rows` (
	`table_id` text NOT NULL,
	`level` integer NOT NULL,
	`cumulative_exp` integer NOT NULL,
	`params` text DEFAULT '{}' NOT NULL,
	`effects` text,
	PRIMARY KEY(`table_id`, `level`),
	FOREIGN KEY (`table_id`) REFERENCES `level_tables`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "level_table_rows_level_chk" CHECK("level_table_rows"."level" >= 1),
	CONSTRAINT "level_table_rows_exp_chk" CHECK("level_table_rows"."cumulative_exp" >= 0)
);
--> statement-breakpoint
CREATE INDEX `level_table_rows_exp_idx` ON `level_table_rows` (`table_id`,`cumulative_exp`);--> statement-breakpoint
CREATE TABLE `level_tables` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`table_key` text NOT NULL,
	`max_level` integer NOT NULL,
	`param_defs` text DEFAULT '[]' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT "level_tables_max_level_chk" CHECK("level_tables"."max_level" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `level_tables_title_key_idx` ON `level_tables` (`title_id`,`table_key`);--> statement-breakpoint
CREATE TABLE `mails` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`target_player_id` text,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`rewards` text DEFAULT '[]' NOT NULL,
	`expires_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`target_player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `mails_target_player_idx` ON `mails` (`target_player_id`);--> statement-breakpoint
CREATE INDEX `mails_title_id_idx` ON `mails` (`title_id`);--> statement-breakpoint
CREATE TABLE `masterData` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`category` text NOT NULL,
	`content_key` text NOT NULL,
	`data` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `masterData_title_cat_key_idx` ON `masterData` (`title_id`,`category`,`content_key`);--> statement-breakpoint
CREATE INDEX `masterData_title_cat_idx` ON `masterData` (`title_id`,`category`);--> statement-breakpoint
CREATE TABLE `player_bans` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`reason` text NOT NULL,
	`banned_by_user_id` text NOT NULL,
	`starts_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`expires_at` integer,
	`revoked_at` integer,
	`revoked_by_user_id` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`banned_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`revoked_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "player_bans_period_chk" CHECK("player_bans"."expires_at" is null or "player_bans"."expires_at" > "player_bans"."starts_at")
);
--> statement-breakpoint
CREATE INDEX `player_bans_player_idx` ON `player_bans` (`player_id`);--> statement-breakpoint
CREATE TABLE `player_dag_progress` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`graph_key` text NOT NULL,
	`node_id` text NOT NULL,
	`status` text NOT NULL,
	`progress_data` text,
	`unlocked_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`node_id`) REFERENCES `dag_nodes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `player_dag_progress_player_node_idx` ON `player_dag_progress` (`player_id`,`node_id`);--> statement-breakpoint
CREATE INDEX `player_dag_progress_player_graph_idx` ON `player_dag_progress` (`player_id`,`graph_key`);--> statement-breakpoint
CREATE TABLE `player_mail_states` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`mail_id` text NOT NULL,
	`read` integer DEFAULT false NOT NULL,
	`claimed` integer DEFAULT false NOT NULL,
	`read_at` integer,
	`claimed_at` integer,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`mail_id`) REFERENCES `mails`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `player_mail_states_player_mail_idx` ON `player_mail_states` (`player_id`,`mail_id`);--> statement-breakpoint
CREATE INDEX `player_mail_states_mail_idx` ON `player_mail_states` (`mail_id`);--> statement-breakpoint
CREATE TABLE `player_skills` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`skill_id` text NOT NULL,
	`level` integer DEFAULT 1 NOT NULL,
	`is_equipped` integer DEFAULT false NOT NULL,
	`slot_index` integer,
	`acquired_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`skill_id`) REFERENCES `skills`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `player_skills_player_skill_idx` ON `player_skills` (`player_id`,`skill_id`);--> statement-breakpoint
CREATE INDEX `player_skills_player_idx` ON `player_skills` (`player_id`);--> statement-breakpoint
CREATE TABLE `players` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title_id` text DEFAULT 'default_title' NOT NULL,
	`display_name` text NOT NULL,
	`level` integer DEFAULT 1 NOT NULL,
	`exp` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `players_user_id_idx` ON `players` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `players_title_user_idx` ON `players` (`title_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `skills` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`skill_key` text NOT NULL,
	`name` text NOT NULL,
	`skill_type` text NOT NULL,
	`element` text,
	`mp_cost` integer DEFAULT 0 NOT NULL,
	`cooldown_seconds` integer DEFAULT 0 NOT NULL,
	`description` text NOT NULL,
	`effect_data` text,
	`dag_node_id` text,
	`level_table_id` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`dag_node_id`) REFERENCES `dag_nodes`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`level_table_id`) REFERENCES `level_tables`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `skills_title_key_idx` ON `skills` (`title_id`,`skill_key`);--> statement-breakpoint
CREATE INDEX `skills_title_type_idx` ON `skills` (`title_id`,`skill_type`);--> statement-breakpoint
CREATE INDEX `skills_dag_node_idx` ON `skills` (`dag_node_id`);--> statement-breakpoint
CREATE TABLE `staff_approval_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`requested_role` text NOT NULL,
	`status` text DEFAULT 'Pending' NOT NULL,
	`approved_by_user_id` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`approved_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `staff_approval_user_idx` ON `staff_approval_requests` (`user_id`);--> statement-breakpoint
CREATE INDEX `staff_approval_status_idx` ON `staff_approval_requests` (`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `staff_approval_pending_user_idx` ON `staff_approval_requests` (`user_id`) WHERE "staff_approval_requests"."status" = 'Pending';--> statement-breakpoint
CREATE TABLE `titleData` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL,
	`read_permission` text DEFAULT 'Public' NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `titleData_title_key_idx` ON `titleData` (`title_id`,`key`);--> statement-breakpoint
CREATE TABLE `userData` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL,
	`read_permission` text DEFAULT 'Private' NOT NULL,
	`write_permission` text DEFAULT 'Server' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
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
	`version` integer DEFAULT 1 NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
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