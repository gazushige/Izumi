CREATE TABLE `assets` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`asset_key` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`tags` text DEFAULT '[]' NOT NULL,
	`visibility` text NOT NULL,
	`object_key` text NOT NULL,
	`size` integer NOT NULL,
	`sha256` text NOT NULL,
	`content_type` text NOT NULL,
	`status` text NOT NULL,
	`metadata` text,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	CONSTRAINT "assets_visibility_chk" CHECK("assets"."visibility" in ('internal','public')),
	CONSTRAINT "assets_status_chk" CHECK("assets"."status" in ('pending','ready','failed')),
	CONSTRAINT "assets_size_chk" CHECK("assets"."size" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `assets_title_key_uq` ON `assets` (`title_id`,`asset_key`) WHERE "assets"."deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX `assets_bucket_object_uq` ON `assets` (`visibility`,`object_key`);--> statement-breakpoint
CREATE INDEX `assets_title_created_idx` ON `assets` (`title_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `channel_pointers` (
	`title_id` text NOT NULL,
	`platform` text NOT NULL,
	`channel` text NOT NULL,
	`release_id` text NOT NULL,
	`updated_by` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`title_id`, `platform`, `channel`),
	FOREIGN KEY (`release_id`) REFERENCES `releases`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `channel_pointers_release_idx` ON `channel_pointers` (`release_id`);--> statement-breakpoint
CREATE TABLE `releases` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`platform` text NOT NULL,
	`name` text NOT NULL,
	`prefix` text NOT NULL,
	`file_count` integer DEFAULT 0 NOT NULL,
	`total_size` integer DEFAULT 0 NOT NULL,
	`status` text NOT NULL,
	`metadata` text,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "releases_status_chk" CHECK("releases"."status" in ('uploading','ready','failed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `releases_title_platform_name_uq` ON `releases` (`title_id`,`platform`,`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `releases_prefix_uq` ON `releases` (`prefix`);--> statement-breakpoint
CREATE INDEX `releases_title_platform_created_idx` ON `releases` (`title_id`,`platform`,`created_at`);