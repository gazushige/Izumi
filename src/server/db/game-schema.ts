import { relations, sql } from "drizzle-orm";
import { sqliteTable, text, integer, index, uniqueIndex } from "drizzle-orm/sqlite-core";
import { user } from "./auth-schema";

/**
 * 1. プレイヤーテーブル (Better Auth User と 1:1 または 1:N)
 */
export const players = sqliteTable(
  "players",
  {
    id: text("id").primaryKey(), // 独自の Player ID (例: pl_xxx)
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }), // Better Auth の User ID
    titleId: text("title_id").notNull().default("default_title"), // タイトルID (マルチタイトル対応)
    displayName: text("display_name").notNull(), // ゲーム内表示名
    level: integer("level").default(1).notNull(), // プレイヤーレベル
    exp: integer("exp").default(0).notNull(), // 経験値
    banned: integer("banned", { mode: "boolean" }).default(false).notNull(), // BAN状態
    banReason: text("ban_reason"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("players_user_id_idx").on(table.userId),
    uniqueIndex("players_title_user_idx").on(table.titleId, table.userId),
  ]
);

/**
 * 2. プレミアム通貨管理テーブル (Virtual Currencies: 有償/無償分離)
 */
export const virtualCurrencies = sqliteTable(
  "virtual_currencies",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    currencyCode: text("currency_code").notNull(), // 通貨コード (例: "GEM")
    paidBalance: integer("paid_balance").default(0).notNull(), // 有償残高
    freeBalance: integer("free_balance").default(0).notNull(), // 無償残高
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("virtual_currencies_player_code_idx").on(table.playerId, table.currencyCode),
  ]
);

/**
 * 3. プレミアム通貨トランザクションログ (Virtual Currency Transactions)
 */
export const virtualCurrencyTransactions = sqliteTable(
  "virtual_currency_transactions",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    currencyCode: text("currency_code").notNull(),
    transactionType: text("transaction_type").notNull(), // "Grant", "Consume", "Purchase", "Refund"
    paidAmountChange: integer("paid_amount_change").notNull(),
    freeAmountChange: integer("free_amount_change").notNull(),
    paidBalanceAfter: integer("paid_balance_after").notNull(),
    freeBalanceAfter: integer("free_balance_after").notNull(),
    idempotencyKey: text("idempotency_key"),
    reason: text("reason").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    index("vc_tx_player_id_idx").on(table.playerId),
    uniqueIndex("vc_tx_idempotency_idx").on(table.playerId, table.idempotencyKey),
  ]
);

/**
 * 4. インベントリテーブル (Inventory) - 所持アイテム ＆ 通常ゲーム内通貨（ゴールド等）
 */
export const inventories = sqliteTable(
  "inventories",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    itemInstanceId: text("item_instance_id").notNull().unique(),
    itemId: text("item_id").notNull(),
    itemType: text("item_type").notNull(), // "Weapon", "Consumable", "Currency"
    quantity: integer("quantity").default(1).notNull(),
    customData: text("custom_data"),
    acquiredAt: integer("acquired_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    index("inventories_player_id_idx").on(table.playerId),
    index("inventories_item_id_idx").on(table.itemId),
  ]
);

/**
 * 5. プレイヤーデータテーブル (User Data) - プレイヤーごとの任意KVストレージ
 */
export const userData = sqliteTable(
  "userData",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    value: text("value").notNull(),
    accessLevel: text("access_level").default("Public").notNull(),
    version: integer("version").default(1).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("userData_player_key_idx").on(table.playerId, table.key),
  ]
);

/**
 * 6. タイトルデータテーブル (Title Data) - ゲーム全体の共有KVストレージ
 */
export const titleData = sqliteTable(
  "titleData",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    key: text("key").notNull(),
    value: text("value").notNull(),
    accessLevel: text("access_level").default("Public").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("titleData_title_key_idx").on(table.titleId, table.key),
  ]
);

/**
 * 7. マスターデータテーブル (Master Data) - アイテム、ステージ、ショップ等の定義情報
 */
export const masterData = sqliteTable(
  "masterData",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    category: text("category").notNull(),
    contentKey: text("content_key").notNull(),
    data: text("data").notNull(),
    version: integer("version").default(1).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("masterData_title_cat_key_idx").on(table.titleId, table.category, table.contentKey),
    index("masterData_title_cat_idx").on(table.titleId, table.category),
  ]
);

/**
 * 8. フレンド関係テーブル (Friends)
 */
export const friends = sqliteTable(
  "friends",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    friendId: text("friend_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    status: text("status").notNull(), // "Pending", "Accepted", "Blocked"
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("friends_player_friend_idx").on(table.playerId, table.friendId),
    index("friends_player_id_idx").on(table.playerId),
  ]
);

/**
 * 9. ランキングテーブル (Leaderboards)
 */
export const leaderboards = sqliteTable(
  "leaderboards",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    leaderboardName: text("leaderboard_name").notNull(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    score: integer("score").notNull(),
    metadata: text("metadata"),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("leaderboard_title_name_player_idx").on(table.titleId, table.leaderboardName, table.playerId),
    index("leaderboard_score_idx").on(table.titleId, table.leaderboardName, table.score),
  ]
);

/**
 * 10. メール・お知らせテーブル (Mails & Notices)
 */
export const mails = sqliteTable(
  "mails",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    playerId: text("player_id")
      .references(() => players.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body").notNull(),
    rewards: text("rewards"),
    read: integer("read", { mode: "boolean" }).default(false).notNull(),
    claimed: integer("claimed", { mode: "boolean" }).default(false).notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    index("mails_player_id_idx").on(table.playerId),
    index("mails_title_id_idx").on(table.titleId),
  ]
);

/**
 * 11. ギルドテーブル (Guilds) - ギルド本体
 */
export const guilds = sqliteTable(
  "guilds",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    name: text("name").notNull(), // ギルド名
    notice: text("notice"), // ギルド掲示板・お知らせ
    iconUrl: text("icon_url"),
    level: integer("level").default(1).notNull(), // ギルドレベル
    exp: integer("exp").default(0).notNull(), // ギルド経験値
    funds: integer("funds").default(0).notNull(), // ギルド資産 (ゴールドなど)
    maxMembers: integer("max_members").default(30).notNull(), // 最大人数上限
    joinPolicy: text("join_policy").default("Approval").notNull(), // "Open" (自由参加), "Approval" (承認制)
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("guilds_title_name_idx").on(table.titleId, table.name),
    index("guilds_title_id_idx").on(table.titleId),
  ]
);

/**
 * 12. ギルドメンバーテーブル (Guild Members) - 所属メンバーとロール管理 (Master, R4, R3, R2, R1)
 */
export const guildMembers = sqliteTable(
  "guild_members",
  {
    id: text("id").primaryKey(),
    guildId: text("guild_id")
      .notNull()
      .references(() => guilds.id, { onDelete: "cascade" }),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    role: text("role").notNull(), // "Master", "R4", "R3", "R2", "R1"
    contribution: integer("contribution").default(0).notNull(), // 貢献度
    joinedAt: integer("joined_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    uniqueIndex("guild_members_player_idx").on(table.playerId),
    index("guild_members_guild_role_idx").on(table.guildId, table.role),
  ]
);

/**
 * 13. ギルドBBSテーブル (Guild BBS / Bulletin Board) - 非同期掲示板
 */
export const guildBbsPosts = sqliteTable(
  "guild_bbs_posts",
  {
    id: text("id").primaryKey(),
    guildId: text("guild_id")
      .notNull()
      .references(() => guilds.id, { onDelete: "cascade" }),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    message: text("message").notNull(), // 投稿内容
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    index("guild_bbs_guild_created_idx").on(table.guildId, table.createdAt),
  ]
);

/**
 * リレーション定義
 */
export const playersRelations = relations(players, ({ one, many }) => ({
  user: one(user, {
    fields: [players.userId],
    references: [user.id],
  }),
  virtualCurrencies: many(virtualCurrencies),
  virtualCurrencyTransactions: many(virtualCurrencyTransactions),
  inventories: many(inventories),
  userData: many(userData),
  friends: many(friends, { relationName: "PlayerFriends" }),
  leaderboards: many(leaderboards),
  mails: many(mails),
  guildMember: one(guildMembers, {
    fields: [players.id],
    references: [guildMembers.playerId],
  }),
  guildBbsPosts: many(guildBbsPosts),
}));

export const virtualCurrenciesRelations = relations(virtualCurrencies, ({ one }) => ({
  player: one(players, {
    fields: [virtualCurrencies.playerId],
    references: [players.id],
  }),
}));

export const virtualCurrencyTransactionsRelations = relations(virtualCurrencyTransactions, ({ one }) => ({
  player: one(players, {
    fields: [virtualCurrencyTransactions.playerId],
    references: [players.id],
  }),
}));

export const inventoriesRelations = relations(inventories, ({ one }) => ({
  player: one(players, {
    fields: [inventories.playerId],
    references: [players.id],
  }),
}));

export const userDataRelations = relations(userData, ({ one }) => ({
  player: one(players, {
    fields: [userData.playerId],
    references: [players.id],
  }),
}));

export const friendsRelations = relations(friends, ({ one }) => ({
  player: one(players, {
    fields: [friends.playerId],
    references: [players.id],
    relationName: "PlayerFriends",
  }),
  friend: one(players, {
    fields: [friends.friendId],
    references: [players.id],
  }),
}));

export const leaderboardsRelations = relations(leaderboards, ({ one }) => ({
  player: one(players, {
    fields: [leaderboards.playerId],
    references: [players.id],
  }),
}));

export const mailsRelations = relations(mails, ({ one }) => ({
  player: one(players, {
    fields: [mails.playerId],
    references: [players.id],
  }),
}));

export const guildsRelations = relations(guilds, ({ many }) => ({
  members: many(guildMembers),
  bbsPosts: many(guildBbsPosts),
}));

export const guildMembersRelations = relations(guildMembers, ({ one }) => ({
  guild: one(guilds, {
    fields: [guildMembers.guildId],
    references: [guilds.id],
  }),
  player: one(players, {
    fields: [guildMembers.playerId],
    references: [players.id],
  }),
}));

export const guildBbsPostsRelations = relations(guildBbsPosts, ({ one }) => ({
  guild: one(guilds, {
    fields: [guildBbsPosts.guildId],
    references: [guilds.id],
  }),
  player: one(players, {
    fields: [guildBbsPosts.playerId],
    references: [players.id],
  }),
}));
