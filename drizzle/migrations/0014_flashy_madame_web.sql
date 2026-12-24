DROP INDEX `players_title_user_idx`;--> statement-breakpoint
CREATE INDEX `players_title_user_idx` ON `players` (`title_id`,`user_id`);