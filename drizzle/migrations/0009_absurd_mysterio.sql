DROP INDEX `global_settings_key_language_idx`;--> statement-breakpoint
ALTER TABLE `global_settings` ADD `isUseR2` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `global_settings` ADD `privateBucket` text;--> statement-breakpoint
ALTER TABLE `global_settings` ADD `publicBucket` text;--> statement-breakpoint
CREATE UNIQUE INDEX `global_settings_key_language_idx` ON `global_settings` (`key`);--> statement-breakpoint
ALTER TABLE `global_settings` DROP COLUMN `language`;