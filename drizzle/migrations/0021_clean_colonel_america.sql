PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_account_currency_transactions` (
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
	`account_id_snapshot` text NOT NULL,
	`player_id_snapshot` text,
	`snapshot_json` text NOT NULL,
	`snapshot_hash` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
INSERT INTO `__new_account_currency_transactions`("id", "user_id", "title_id", "currency_code", "transaction_type", "paid_amount_change", "free_amount_change", "paid_balance_after", "free_balance_after", "idempotency_key", "reason", "provider", "provider_transaction_id", "provider_event_id", "real_money_amount", "real_money_currency", "metadata", "account_id_snapshot", "player_id_snapshot", "snapshot_json", "snapshot_hash", "created_at") SELECT "id", "user_id", "title_id", "currency_code", "transaction_type", "paid_amount_change", "free_amount_change", "paid_balance_after", "free_balance_after", "idempotency_key", "reason", "provider", "provider_transaction_id", "provider_event_id", "real_money_amount", "real_money_currency", "metadata", "account_id_snapshot", "player_id_snapshot", "snapshot_json", "snapshot_hash", "created_at" FROM `account_currency_transactions`;--> statement-breakpoint
DROP TABLE `account_currency_transactions`;--> statement-breakpoint
ALTER TABLE `__new_account_currency_transactions` RENAME TO `account_currency_transactions`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `act_user_title_idx` ON `account_currency_transactions` (`user_id`,`title_id`);--> statement-breakpoint
CREATE INDEX `act_user_title_code_idx` ON `account_currency_transactions` (`user_id`,`title_id`,`currency_code`);--> statement-breakpoint
CREATE INDEX `act_type_idx` ON `account_currency_transactions` (`transaction_type`);--> statement-breakpoint
CREATE UNIQUE INDEX `act_idempotency_idx` ON `account_currency_transactions` (`user_id`,`title_id`,`currency_code`,`idempotency_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `act_provider_tx_idx` ON `account_currency_transactions` (`provider`,`provider_transaction_id`);