CREATE TABLE `account_currency_balances` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title_id` text NOT NULL,
	`currency_code` text NOT NULL,
	`paid_balance` integer DEFAULT 0 NOT NULL,
	`free_balance` integer DEFAULT 0 NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "acb_paid_nonneg_chk" CHECK("account_currency_balances"."paid_balance" >= 0),
	CONSTRAINT "acb_free_nonneg_chk" CHECK("account_currency_balances"."free_balance" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `acb_user_title_code_idx` ON `account_currency_balances` (`user_id`,`title_id`,`currency_code`);--> statement-breakpoint
CREATE INDEX `acb_user_title_idx` ON `account_currency_balances` (`user_id`,`title_id`);--> statement-breakpoint
CREATE TABLE `account_currency_transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title_id` text NOT NULL,
	`currency_code` text NOT NULL,
	`transaction_type` text NOT NULL,
	`paid_amount_change` integer NOT NULL,
	`free_amount_change` integer NOT NULL,
	`paid_balance_after` integer NOT NULL,
	`free_balance_after` integer NOT NULL,
	`idempotency_key` text,
	`reason` text NOT NULL,
	`provider` text,
	`provider_transaction_id` text,
	`provider_event_id` text,
	`real_money_amount` integer,
	`real_money_currency` text,
	`metadata` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `act_user_title_idx` ON `account_currency_transactions` (`user_id`,`title_id`);--> statement-breakpoint
CREATE INDEX `act_user_title_code_idx` ON `account_currency_transactions` (`user_id`,`title_id`,`currency_code`);--> statement-breakpoint
CREATE INDEX `act_type_idx` ON `account_currency_transactions` (`transaction_type`);--> statement-breakpoint
CREATE UNIQUE INDEX `act_idempotency_idx` ON `account_currency_transactions` (`user_id`,`title_id`,`currency_code`,`idempotency_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `act_provider_tx_idx` ON `account_currency_transactions` (`provider`,`provider_transaction_id`);--> statement-breakpoint
CREATE TABLE `currency_definitions` (
	`id` text PRIMARY KEY NOT NULL,
	`title_id` text NOT NULL,
	`currency_code` text NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`balance_policy` text DEFAULT 'free_first' NOT NULL,
	`icon_url` text,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `currency_definitions_title_code_idx` ON `currency_definitions` (`title_id`,`currency_code`);--> statement-breakpoint
CREATE INDEX `currency_definitions_title_idx` ON `currency_definitions` (`title_id`);--> statement-breakpoint
DROP TABLE `virtual_currencies`;--> statement-breakpoint
DROP TABLE `virtual_currency_transactions`;--> statement-breakpoint
ALTER TABLE `params_patterns` DROP COLUMN `description`;