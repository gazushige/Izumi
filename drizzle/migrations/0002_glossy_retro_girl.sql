ALTER TABLE `players` ADD `last_login_at` integer;--> statement-breakpoint
ALTER TABLE `players` DROP COLUMN `level`;--> statement-breakpoint
ALTER TABLE `players` DROP COLUMN `exp`;