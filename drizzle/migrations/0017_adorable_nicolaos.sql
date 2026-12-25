CREATE TABLE `player_feedbacks` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`player_id` text NOT NULL,
	`day_key` text NOT NULL,
	`type` text NOT NULL,
	`feedback_title` text NOT NULL,
	`body` text NOT NULL,
	`rating` integer,
	`status` text DEFAULT 'new' NOT NULL,
	`admin_note` text DEFAULT '' NOT NULL,
	`linked_issue` text DEFAULT '' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `player_feedbacks_player_day_idx` ON `player_feedbacks` (`player_id`,`day_key`);--> statement-breakpoint
CREATE INDEX `player_feedbacks_title_idx` ON `player_feedbacks` (`title_id`);--> statement-breakpoint
CREATE INDEX `player_feedbacks_title_status_idx` ON `player_feedbacks` (`title_id`,`status`);--> statement-breakpoint
CREATE TABLE `player_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`reporter_player_id` text NOT NULL,
	`target_player_id` text NOT NULL,
	`day_key` text NOT NULL,
	`reason` text NOT NULL,
	`severity` text DEFAULT 'medium' NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	`summary` text NOT NULL,
	`evidence` text,
	`handled_by_user_id` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`reporter_player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`target_player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`handled_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `player_reports_reporter_day_idx` ON `player_reports` (`reporter_player_id`,`day_key`);--> statement-breakpoint
CREATE INDEX `player_reports_title_idx` ON `player_reports` (`title_id`);--> statement-breakpoint
CREATE INDEX `player_reports_title_status_idx` ON `player_reports` (`title_id`,`status`);--> statement-breakpoint
CREATE INDEX `player_reports_target_idx` ON `player_reports` (`target_player_id`);--> statement-breakpoint
CREATE TABLE `support_ticket_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`ticket_id` text NOT NULL,
	`author_type` text NOT NULL,
	`author_user_id` text,
	`author_player_id` text,
	`body` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`ticket_id`) REFERENCES `support_tickets`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`author_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`author_player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `support_ticket_messages_ticket_idx` ON `support_ticket_messages` (`ticket_id`);--> statement-breakpoint
CREATE TABLE `support_tickets` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`player_id` text NOT NULL,
	`day_key` text NOT NULL,
	`category` text NOT NULL,
	`subject` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`priority` text DEFAULT 'medium' NOT NULL,
	`assigned_to_user_id` text,
	`internal_note` text DEFAULT '' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`assigned_to_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `support_tickets_player_day_idx` ON `support_tickets` (`player_id`,`day_key`);--> statement-breakpoint
CREATE INDEX `support_tickets_title_idx` ON `support_tickets` (`title_id`);--> statement-breakpoint
CREATE INDEX `support_tickets_title_status_idx` ON `support_tickets` (`title_id`,`status`);--> statement-breakpoint
CREATE INDEX `support_tickets_player_idx` ON `support_tickets` (`player_id`);