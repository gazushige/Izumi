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
 * 6.5. ゲームタイトル管理テーブル (Game Titles) - マルチタイトル管理用
 */
export const gameTitles = sqliteTable(
  "game_titles",
  {
    id: text("id").primaryKey(), // タイトルID (例: title-001)
    name: text("name").notNull(), // タイトル名
    environment: text("environment").default("Development").notNull(), // Development, Staging, Production
    activePlayersToday: integer("active_players_today").default(0).notNull(),
    totalRegisteredPlayers: integer("total_registered_players").default(0).notNull(),
    serverStatus: text("server_status").default("Healthy").notNull(),
    dbUsage: text("db_usage").default("0.5 MB / 10 GB").notNull(),
    activeEndpoints: integer("active_endpoints").default(2).notNull(),
    masterVersion: text("master_version").default("v1.0.0").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .$onUpdate(() => new Date())
      .notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  }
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
 * 14. DAG (Directed Acyclic Graph) ノードテーブル
 * スキルツリー、マップ、ストーリー分岐、クエストツリーなどで共通利用できる汎用DAGノード定義
 */
export const dagNodes = sqliteTable(
  "dag_nodes",
  {
    id: text("id").primaryKey(), // ノードID (例: node_fire_ball_1)
    titleId: text("title_id").notNull(), // タイトルID
    graphKey: text("graph_key").notNull(), // グラフ識別子 (例: "skill_tree_mage", "story_act_1", "world_map_zone_a")
    nodeKey: text("node_key").notNull(), // ノード固有キー (例: "FIRE_1")
    name: text("name").notNull(), // 表示名
    description: text("description"), // 説明文
    metadata: text("metadata"), // 任意の拡張プロパティ (JSON: 座標, コスト, アイテム報酬条件など)
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    uniqueIndex("dag_nodes_title_graph_node_idx").on(table.titleId, table.graphKey, table.nodeKey),
    index("dag_nodes_title_graph_idx").on(table.titleId, table.graphKey),
  ]
);

/**
 * 15. DAG (Directed Acyclic Graph) エッジ（依存関係・有向辺）テーブル
 * fromNodeId から toNodeId への有向辺（例: 前提スキル、ストーリー分岐、隣接マップノード）
 */
export const dagEdges = sqliteTable(
  "dag_edges",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    graphKey: text("graph_key").notNull(),
    fromNodeId: text("from_node_id")
      .notNull()
      .references(() => dagNodes.id, { onDelete: "cascade" }), // 前提ノード
    toNodeId: text("to_node_id")
      .notNull()
      .references(() => dagNodes.id, { onDelete: "cascade" }), // 後続・派生ノード
    conditionData: text("condition_data"), // 解放・遷移条件などの拡張JSON (例: レベル要件, 消費SP)
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    uniqueIndex("dag_edges_from_to_idx").on(table.fromNodeId, table.toNodeId),
    index("dag_edges_graph_idx").on(table.titleId, table.graphKey),
  ]
);

/**
 * 16. プレイヤー別 DAG ノード進行・解放状態テーブル (Player DAG Progress)
 * プレイヤーがどのスキルを習得したか、どのストーリー/マップノードを通過・クリアしたかを管理
 */
export const playerDagProgress = sqliteTable(
  "player_dag_progress",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    graphKey: text("graph_key").notNull(), // グラフ識別子
    nodeId: text("node_id")
      .notNull()
      .references(() => dagNodes.id, { onDelete: "cascade" }), // 対象ノード
    status: text("status").notNull(), // "Unlocked", "Completed", "Active" など
    progressData: text("progress_data"), // 進行度に応じたカスタムデータ (JSON)
    unlockedAt: integer("unlocked_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    uniqueIndex("player_dag_progress_player_node_idx").on(table.playerId, table.nodeId),
    index("player_dag_progress_player_graph_idx").on(table.playerId, table.graphKey),
  ]
);

/**
 * 17. スキルマスタテーブル (Skills) - 魔法、戦技、パッシブ等キャラクターが覚えるスキル定義
 * DAGノード (dagNodes) と組み合わせてスキルツリーを構成可能
 */
export const skills = sqliteTable(
  "skills",
  {
    id: text("id").primaryKey(), // スキルID (例: skill_fireball)
    titleId: text("title_id").notNull(), // タイトルID
    skillKey: text("skill_key").notNull(), // スキル固有キー (例: "FIREBALL")
    name: text("name").notNull(), // スキル名 (例: "ファイアボール")
    skillType: text("skill_type").notNull(), // "Active", "Passive", "Buff", "Ultimate"
    element: text("element"), // 属性 (例: "Fire", "Water", "Physical", "Light")
    mpCost: integer("mp_cost").default(0).notNull(), // 消費MP/SP
    cooldownSeconds: integer("cooldown_seconds").default(0).notNull(), // クールダウン時間
    description: text("description").notNull(), // 効果説明
    effectData: text("effect_data"), // 効果量やダメージ倍率などの拡張パラメータ (JSON)
    dagNodeId: text("dag_node_id")
      .references(() => dagNodes.id, { onDelete: "set null" }), // 紐づくDAGツリーノード (任意)
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    uniqueIndex("skills_title_key_idx").on(table.titleId, table.skillKey),
    index("skills_title_type_idx").on(table.titleId, table.skillType),
    index("skills_dag_node_idx").on(table.dagNodeId),
  ]
);

/**
 * 18. プレイヤースキル習得・装備状況テーブル (Player Skills)
 * プレイヤーが習得しているスキルと、現在のスロット装備状態などを管理
 */
export const playerSkills = sqliteTable(
  "player_skills",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    skillId: text("skill_id")
      .notNull()
      .references(() => skills.id, { onDelete: "cascade" }),
    level: integer("level").default(1).notNull(), // スキルレベル（ツリー内で多段階強化される場合）
    isEquipped: integer("is_equipped", { mode: "boolean" }).default(false).notNull(), // ショートカット等に装備中か
    slotIndex: integer("slot_index"), // 装備スロット番号
    acquiredAt: integer("acquired_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    uniqueIndex("player_skills_player_skill_idx").on(table.playerId, table.skillId),
    index("player_skills_player_idx").on(table.playerId),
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
  playerDagProgress: many(playerDagProgress),
  playerSkills: many(playerSkills),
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

export const dagNodesRelations = relations(dagNodes, ({ many }) => ({
  outgoingEdges: many(dagEdges, { relationName: "OutgoingEdges" }),
  incomingEdges: many(dagEdges, { relationName: "IncomingEdges" }),
  playerProgress: many(playerDagProgress),
  skills: many(skills),
}));

export const skillsRelations = relations(skills, ({ one, many }) => ({
  dagNode: one(dagNodes, {
    fields: [skills.dagNodeId],
    references: [dagNodes.id],
  }),
  playerSkills: many(playerSkills),
}));

export const playerSkillsRelations = relations(playerSkills, ({ one }) => ({
  player: one(players, {
    fields: [playerSkills.playerId],
    references: [players.id],
  }),
  skill: one(skills, {
    fields: [playerSkills.skillId],
    references: [skills.id],
  }),
}));

/**
 * 19. スタッフ・ロール申請・承認管理テーブル (Staff Approval Requests)
 * シニアスタッフや一般スタッフのサインアップ申請と承認フローを管理
 */
export const staffApprovalRequests = sqliteTable(
  "staff_approval_requests",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    requestedRole: text(
      "requested_role"
    ).notNull() /* "senior_staff" または "staff" */,
    status: text("status")
      .default("Pending")
      .notNull() /* "Pending", "Approved", "Rejected" */,
    approvedByUserId: text("approved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    index("staff_approval_user_idx").on(table.userId),
    index("staff_approval_status_idx").on(table.status),
  ]
);

export const staffApprovalRequestsRelations = relations(
  staffApprovalRequests,
  ({ one }) => ({
    user: one(user, {
      fields: [staffApprovalRequests.userId],
      references: [user.id],
      relationName: "UserApproval",
    }),
    approver: one(user, {
      fields: [staffApprovalRequests.approvedByUserId],
      references: [user.id],
      relationName: "ApproverUser",
    }),
  })
);


export const dagEdgesRelations = relations(dagEdges, ({ one }) => ({
  fromNode: one(dagNodes, {
    fields: [dagEdges.fromNodeId],
    references: [dagNodes.id],
    relationName: "OutgoingEdges",
  }),
  toNode: one(dagNodes, {
    fields: [dagEdges.toNodeId],
    references: [dagNodes.id],
    relationName: "IncomingEdges",
  }),
}));

export const playerDagProgressRelations = relations(playerDagProgress, ({ one }) => ({
  player: one(players, {
    fields: [playerDagProgress.playerId],
    references: [players.id],
  }),
  node: one(dagNodes, {
    fields: [playerDagProgress.nodeId],
    references: [dagNodes.id],
  }),
}));

