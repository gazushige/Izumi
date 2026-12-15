ALTER TABLE `user` RENAME COLUMN "role" TO "requested_role";--> statement-breakpoint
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
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`dag_node_id`) REFERENCES `dag_nodes`(`id`) ON UPDATE no action ON DELETE set null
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
CREATE UNIQUE INDEX `user_single_root` ON `user` (`requested_role`) WHERE "user"."requested_role" = 'root';