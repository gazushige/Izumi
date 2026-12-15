DROP INDEX `user_single_root`;--> statement-breakpoint
ALTER TABLE `user` ADD `role` text;--> statement-breakpoint
CREATE UNIQUE INDEX `user_single_root` ON `user` (`role`) WHERE "user"."role" = 'root';