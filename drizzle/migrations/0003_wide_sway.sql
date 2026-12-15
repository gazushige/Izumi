CREATE TABLE `game_titles` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`environment` text DEFAULT 'Development' NOT NULL,
	`active_players_today` integer DEFAULT 0 NOT NULL,
	`total_registered_players` integer DEFAULT 0 NOT NULL,
	`server_status` text DEFAULT 'Healthy' NOT NULL,
	`db_usage` text DEFAULT '0.5 MB / 10 GB' NOT NULL,
	`active_endpoints` integer DEFAULT 2 NOT NULL,
	`master_version` text DEFAULT 'v1.0.0' NOT NULL,
	`updated_at` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
