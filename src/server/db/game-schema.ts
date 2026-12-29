import { relations, sql } from "drizzle-orm";
import {
  sqliteTable,
  text,
  integer,
  index,
  uniqueIndex,
  primaryKey,
  check,
} from "drizzle-orm/sqlite-core";
import { user } from "./auth-schema";

/**
 * 共通カラムヘルパー。
 * 日時は DTO (EpochMs = number) に合わせて mode: "number" で持つ。
 * 保存形式は auth-schema の timestamp_ms と同じ「epoch ms の integer」なので、
 * SQL 上の比較・結合は auth テーブルとそのまま整合する (TS 側の型だけが Date と number で異なる)。
 */
const nowMs = () => sql`(cast(unixepoch('subsecond') * 1000 as integer))`;
const epochMs = (name: string) => integer(name, { mode: "number" });
const createdAtCol = () => epochMs("created_at").default(nowMs()).notNull();
const updatedAtCol = () =>
  epochMs("updated_at")
    .default(nowMs())
    .$onUpdate(() => Date.now())
    .notNull();

/**
 * JSON を保存するカラムは text とし、DTO への変換 (JSON.parse / stringify) は
 * repository 層で行う。閉じた union (status 等) も DB 上は text で、検証はアプリ層で行う。
 */

// ===========================================================================
// Player
// ===========================================================================

/**
 * 1. プレイヤーテーブル (Better Auth User と 1:N。同一タイトル・同一アカウントで複数プレイヤーを許可)
 * レベル定義は level_tables (tableKey = "player") を参照する。
 * BAN 状態は player_bans から導出する (旧 banned / ban_reason は廃止)。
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
    ip_address: text("ip_address"), // 最終ログイン時の IP アドレス
    lastLoginAt: epochMs("last_login_at"), // 最終ログイン日時 (NULL は未ログイン)
    createdAt: createdAtCol(),
    updatedAt: updatedAtCol(),
  },
  (table) => [
    index("players_user_id_idx").on(table.userId),
    index("players_title_user_idx").on(table.titleId, table.userId),
  ]
);

/**
 * 1.5. プレイヤー BAN 履歴 (Player Bans)
 * 現在 BAN 中かどうか: revoked_at が NULL かつ starts_at <= now かつ
 * (expires_at が NULL または now < expires_at) の行が存在するか。
 * アカウント全体の BAN は auth-schema の user.banned / ban_reason / ban_expires が担う。
 */
export const playerBans = sqliteTable(
  "player_bans",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    // 監査のため、BAN 実行者のユーザー削除は restrict (削除をブロック) にしている
    bannedByUserId: text("banned_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    startsAt: epochMs("starts_at").default(nowMs()).notNull(),
    expiresAt: epochMs("expires_at"), // NULL は無期限
    revokedAt: epochMs("revoked_at"),
    revokedByUserId: text("revoked_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: createdAtCol(),
  },
  (table) => [
    index("player_bans_player_idx").on(table.playerId),
    check(
      "player_bans_period_chk",
      sql`${table.expiresAt} is null or ${table.expiresAt} > ${table.startsAt}`
    ),
  ]
);

// ===========================================================================
// Virtual Currency (game economy currency) - BETA mechanism
// Account-scoped (1 account : N players). auth-schema.ts is NOT modified.
// Paid/free pools are separated. Consumption order is fixed: free -> paid.
// Money-related history (Purchase/Refund) is stored in the same ledger; gacha draw logs are separate.
// ===========================================================================

/**
 * Currency definition (title-scoped master).
 * balance_policy: "free_first" | "paid_only" | "free_only"
 */
export const currencyDefinitions = sqliteTable(
  "currency_definitions",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    currencyCode: text("currency_code").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    balancePolicy: text("balance_policy").notNull().default("free_first"),
    iconUrl: text("icon_url"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: createdAtCol(),
    updatedAt: updatedAtCol(),
  },
  (table) => [
    uniqueIndex("currency_definitions_title_code_idx").on(table.titleId, table.currencyCode),
    index("currency_definitions_title_idx").on(table.titleId),
  ]
);

/**
 * Account-scoped currency balance.
 * - Scoped by (user_id, title_id, currency_code): shared across players in the same account/title.
 * - paid/free pools are separated; consumption is fixed free -> paid (service rule).
 * - Updates use optimistic lock (WHERE version = ?).
 */
export const accountCurrencyBalances = sqliteTable(
  "account_currency_balances",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    titleId: text("title_id").notNull(),
    currencyCode: text("currency_code").notNull(),
    paidBalance: integer("paid_balance").notNull().default(0),
    freeBalance: integer("free_balance").notNull().default(0),
    version: integer("version").notNull().default(1),
    updatedAt: updatedAtCol(),
  },
  (table) => [
    uniqueIndex("acb_user_title_code_idx").on(table.userId, table.titleId, table.currencyCode),
    index("acb_user_title_idx").on(table.userId, table.titleId),
    check("acb_paid_nonneg_chk", sql`${table.paidBalance} >= 0`),
    check("acb_free_nonneg_chk", sql`${table.freeBalance} >= 0`),
  ]
);

/**
 * Account-scoped currency transaction ledger (BETA).
 * - transaction_type: "Grant" | "Consume" | "Purchase" | "Refund"
 * - Money-related history (purchase history) = Purchase/Refund (and other money-related types).
 * - Gacha draw history is NOT stored here (separate table with RNG seed / verification metadata).
 * - Provider receipt identifiers are normalized for dedupe/audit; provider payload goes to metadata JSON.
 */
/**
 * Account-scoped currency transaction ledger (BETA).
 * - transaction_type: "Grant" | "Consume" | "Purchase" | "Refund"
 * - Money-related history (purchase history) = Purchase/Refund (and other money-related types).
 * - Gacha draw history is NOT stored here (separate table with RNG seed / verification metadata).
 * - Provider receipt identifiers are normalized for dedupe/audit; provider payload goes to metadata JSON.
 * - AUDIT PROTECTION: append-only ledger. No UPDATE/DELETE in service. FK is RESTRICT to prevent account deletion from erasing records.
 * - snapshot_json/snapshot_hash freeze the full record at creation time for tamper detection.
 */
export const accountCurrencyTransactions = sqliteTable(
  "account_currency_transactions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    titleId: text("title_id").notNull(),
    currencyCode: text("currency_code").notNull(),
    transactionType: text("transaction_type").notNull(),
    paidAmountChange: integer("paid_amount_change").notNull(),
    freeAmountChange: integer("free_amount_change").notNull(),
    paidBalanceAfter: integer("paid_balance_after").notNull(),
    freeBalanceAfter: integer("free_balance_after").notNull(),
    idempotencyKey: text("idempotency_key"),
    reason: text("reason").notNull(),
    // Payment provider fields (BETA, money-related records)
    provider: text("provider"),
    providerTransactionId: text("provider_transaction_id"),
    providerEventId: text("provider_event_id"),
    realMoneyAmount: integer("real_money_amount"),
    realMoneyCurrency: text("real_money_currency"),
    metadata: text("metadata"), // JSON
    // Audit snapshots (immutable)
    accountIdSnapshot: text("account_id_snapshot").notNull(),
    playerIdSnapshot: text("player_id_snapshot"),
    snapshotJson: text("snapshot_json").notNull(), // full record snapshot at creation
    snapshotHash: text("snapshot_hash").notNull(), // SHA-256 hex of snapshot_json
    createdAt: createdAtCol(),
  },
  (table) => [
    index("act_user_title_idx").on(table.userId, table.titleId),
    index("act_user_title_code_idx").on(table.userId, table.titleId, table.currencyCode),
    index("act_type_idx").on(table.transactionType),
    uniqueIndex("act_idempotency_idx").on(
      table.userId,
      table.titleId,
      table.currencyCode,
      table.idempotencyKey,
    ),
    uniqueIndex("act_provider_tx_idx").on(table.provider, table.providerTransactionId),
  ]
);
export const paramsPatterns = sqliteTable(
  "params_patterns",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    patternKey: text("pattern_key").notNull(), // 繝代ち繝ｼ繝ｳ隴伜挨繧ｭ繝ｼ (萓・ "standard_rpg_stats")
    name: text("name").notNull(), // 繝代ち繝ｼ繝ｳ蜷・    
    description: text("description"),
    paramDefs: text("param_defs").default("[]").notNull(), // JSON: LevelParamDefDTO[]
    createdAt: createdAtCol(),
    updatedAt: updatedAtCol(),
  },
  (table) => [
    uniqueIndex("params_patterns_title_key_idx").on(table.titleId, table.patternKey),
  ]
);
// ===========================================================================
// Level (マスタ: レベルテーブル)
// ===========================================================================

/**
 * 3.5. レベルテーブル (ヘッダ)
 * - tableKey: タイトル共通の規約キー ("player", "guild") または個別キー ("skill.fireball" 等)
 * - param_defs: LevelParamDefDTO[] の JSON
 * 行 (rows) は level_table_rows に分離。LevelTableDTO への組み立ては repository 層で行う。
 *
 * 書き込み時のバリデーション (アプリ層で必須。DB では表現できない):
 * - rows が level 1..max_level を欠番・重複なく含む
 * - cumulative_exp は level 1 で 0、以降は厳密な単調増加
 * - 各 row.params のキー集合が param_defs の key と一致し、値が min..max に収まる
 * - effects は登録済みの type のみで、type ごとの payload スキーマに適合する
 */
export const levelTables = sqliteTable(
  "level_tables",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    tableKey: text("table_key").notNull(),
    description: text("description"),
    maxLevel: integer("max_level").notNull(),
    tags: text("tags").default("[]").notNull(), // JSON: string[]
    paramsPatternId: text("params_pattern_id").references(() => paramsPatterns.id, {
      onDelete: "set null",
    }), // 共通パラメータパターン参照
    version: integer("version").default(1).notNull(),
    createdAt: createdAtCol(),
    updatedAt: updatedAtCol(),
  },
  (table) => [
    uniqueIndex("level_tables_title_key_idx").on(table.titleId, table.tableKey),
    check("level_tables_max_level_chk", sql`${table.maxLevel} >= 1`),
  ]
);

/**
 * 3.6. レベルテーブル行
 * 行単位で持つことで、(table_id, level) の直接参照と、
 * 経験値からのレベル判定 (cumulative_exp <= exp の最大 level) を索引で行える。
 * パラメータ定義 (`params`) は親の level_tables -> paramsPatterns で一元管理するため、行テーブルからは重複を排除。
 */
export const levelTableRows = sqliteTable(
  "level_table_rows",
  {
    tableId: text("table_id")
      .notNull()
      .references(() => levelTables.id, { onDelete: "cascade" }),
    level: integer("level").notNull(), // 1 始まり
    cumulativeExp: integer("cumulative_exp").notNull(), // 到達に必要な累積経験値 (level 1 は 0)
    params: text("params").default("{}").notNull(), // JSON: Record<string, number> (パターン定義に基づく各レベルの実値)
    effects: text("effects"), // JSON: LevelEffectDTO[] | NULL (通常は NULL)
  },
  (table) => [
    primaryKey({ columns: [table.tableId, table.level] }),
    index("level_table_rows_exp_idx").on(table.tableId, table.cumulativeExp),
    check("level_table_rows_level_chk", sql`${table.level} >= 1`),
    check("level_table_rows_exp_chk", sql`${table.cumulativeExp} >= 0`),
  ]
);

// ===========================================================================
// Item / Inventory
// ===========================================================================

/**
 * 4. アイテム定義テーブル (Item Definitions / カタログ・マスタ)
 * - item_type: "Equipment" | "Consumable" | "Material" | "Currency" | "Character" | "miscellaneous" (挙動を決める種別)
 *   Currency はゴールド等のゲーム内通貨 (課金通貨 virtual_currencies とは別物)
 * - category / tags: 表示・検索用の自由分類 (挙動には使わない)
 * - attributes: 種別固有の属性 JSON (item_type ごとの判別付き union でアプリ層検証)
 * - level_table_id: レベルを持つ定義のみ設定。参照中のテーブルは削除不可 (restrict)
 * - skill_tree_id: アイテムに紐づくスキルツリー(DAGグラフ) 1件。未設定は NULL。参照中のグラフは削除不可 (restrict)
 */
export const itemDefinitions = sqliteTable(
  "item_definitions",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    itemId: text("item_id").notNull(), // inventories.item_id が参照する業務キー (title 内で一意)
    name: text("name").notNull(),
    description: text("description").notNull(),
    iconUrl: text("icon_url"),
    itemType: text("item_type").notNull(),
    category: text("category"),
    tags: text("tags").default("[]").notNull(), // JSON: string[]
    rarity: integer("rarity"),
    maxStack: integer("max_stack"), // NULL は上限なし
    attributes: text("attributes"), // JSON
    levelTableId: text("level_table_id").references(() => levelTables.id, {
      onDelete: "restrict",
    }),
    skillTreeId: text("skill_tree_id").references(() => dagGraphs.id, {
      onDelete: "restrict",
    }),
    version: integer("version").default(1).notNull(),
    createdAt: createdAtCol(),
    updatedAt: updatedAtCol(),
  },
  (table) => [
    uniqueIndex("item_definitions_title_item_idx").on(table.titleId, table.itemId),
    index("item_definitions_title_type_idx").on(table.titleId, table.itemType),
    check(
      "item_definitions_max_stack_chk",
      sql`${table.maxStack} is null or ${table.maxStack} > 0`
    ),
  ]
);

/**
 * 5. インベントリテーブル (Inventory) - 所持アイテム全般 (ゴールド等のゲーム内通貨・キャラクター個体を含む)
 *
 * stackable な定義 (ゴールド、消耗品、素材など):
 *   item_instance_id を決定的な値 `${playerId}:${itemId}` にする。
 *   item_instance_id の UNIQUE 制約により 1 プレイヤー 1 アイテム 1 行が DB で保証され、
 *   INSERT ... ON CONFLICT (item_instance_id) DO UPDATE SET quantity = quantity + excluded.quantity
 *   でアトミックに加算できる。
 * 非 stackable な定義 (武器、キャラクター個体など):
 *   1 個体ごとに一意なランダム ID を割り当て、quantity は常に 1。
 *
 * item_id は item_definitions.item_id (title 内一意) を指すが、inventories が title_id を
 * 持たないため FK は張っていない。存在検証は付与処理 (アプリ層) で行う。
 */
/**
 * Bundles (タイトル単位のアイテム集合: 報酬/ドロップ/ガチャ等で再利用)
 * - items は JSON 配列 [{ itemId, quantity, weight }]
 * - itemId は item_definitions.item_id (同一title内の論理キー) を参照
 * - quantity / weight / maxStack / 重複 / 存在確認はアプリ層で検証する
 */
export const bundles = sqliteTable(
  "bundles",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id")
      .notNull()
      .references(() => gameTitles.id, { onDelete: "cascade" }),
    bundleKey: text("bundle_key").notNull(),
    name: text("name").notNull(),
    description: text("description").default("").notNull(),
    tags: text("tags").default("[]").notNull(), // JSON string[]
    items: text("items").default("[]").notNull(), // JSON BundleItemDTO[]
    version: integer("version").default(1).notNull(),
    createdAt: createdAtCol(),
    updatedAt: updatedAtCol(),
  },
  (table) => [
    uniqueIndex("bundles_title_bundle_key_idx").on(table.titleId, table.bundleKey),
    index("bundles_title_id_idx").on(table.titleId),
  ]
);

export const GACHA_PITY_TYPES = ["hard", "rate_up"] as const;
export type GachaPityType = (typeof GACHA_PITY_TYPES)[number];

export const gachaDefinitions = sqliteTable(
  "gacha_definitions",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id")
      .notNull()
      .references(() => gameTitles.id, { onDelete: "cascade" }),
    gachaKey: text("gacha_key").notNull(),
    name: text("name").notNull(),
    description: text("description").default("").notNull(),
    bundleId: text("bundle_id")
      .notNull()
      .references(() => bundles.id, { onDelete: "restrict" }),
    currencyCode: text("currency_code").notNull(),
    singleCost: integer("single_cost").notNull().default(0),
    // JSON: Array<{ count: number; cost: number }>
    multiCosts: text("multi_costs").default("[]").notNull(),
    // Pity (天井). null = pity disabled.
    // pityType: "hard" (guaranteed at threshold) | "rate_up" (weight multiplier at/after threshold until hit)
    pityType: text("pity_type"),
    pityThreshold: integer("pity_threshold"), // number of pulls to trigger pity (>=1)
    pityItemId: text("pity_item_id"), // target itemId (must exist in bundle)
    pityRateMultiplier: integer("pity_rate_multiplier"), // for rate_up: weight multiplier (>=2)
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: createdAtCol(),
    updatedAt: updatedAtCol(),
  },
  (table) => [
    uniqueIndex("gacha_def_title_key_idx").on(table.titleId, table.gachaKey),
    index("gacha_def_title_idx").on(table.titleId),
  ]
);

/**
 * Gacha draw log (append-only audit record).
 * - Server-authoritative draw result snapshot.
 * - Idempotency key prevents duplicate draws/consumption/rewards.
 * - RNG seed + result snapshot stored for verification.
 */
export const gachaDrawLogs = sqliteTable(
  "gacha_draw_logs",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "restrict" }),
    gachaId: text("gacha_id")
      .notNull()
      .references(() => gachaDefinitions.id, { onDelete: "restrict" }),
    gachaKeySnapshot: text("gacha_key_snapshot").notNull(),
    pullCount: integer("pull_count").notNull(),
    currencyCode: text("currency_code").notNull(),
    costAmount: integer("cost_amount").notNull(),
    currencyTransactionId: text("currency_transaction_id"),
    idempotencyKey: text("idempotency_key").notNull(),
    rngSeed: text("rng_seed").notNull(),
    resultJson: text("result_json").notNull(), // immutable snapshot
    resultHash: text("result_hash").notNull(),
    createdAt: createdAtCol(),
  },
  (table) => [
    uniqueIndex("gacha_draw_idempotency_idx").on(table.userId, table.titleId, table.idempotencyKey),
    index("gacha_draw_player_idx").on(table.playerId),
    index("gacha_draw_gacha_idx").on(table.gachaId),
  ]
);

/**
 * Per-player pity counter (天井). Scope: (playerId, gachaId).
 * pullCount = number of pulls since last pity reset for this gacha.
 * Updated atomically with draw transaction; reset rule depends on gacha pityType.
 */
export const gachaPityCounters = sqliteTable(
  "gacha_pity_counters",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    gachaId: text("gacha_id")
      .notNull()
      .references(() => gachaDefinitions.id, { onDelete: "cascade" }),
    pullCount: integer("pull_count").notNull().default(0),
    updatedAt: updatedAtCol(),
  },
  (table) => [
    uniqueIndex("gacha_pity_player_gacha_idx").on(table.playerId, table.gachaId),
    index("gacha_pity_gacha_idx").on(table.gachaId),
  ]
);
export const inventories = sqliteTable(
  "inventories",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    itemInstanceId: text("item_instance_id").notNull().unique(),
    itemId: text("item_id").notNull(),
    quantity: integer("quantity").default(1).notNull(),
    level: integer("level"), // 定義に level_table_id がなければ NULL
    exp: integer("exp"), // 累積経験値 (level_table_rows.cumulative_exp と同じ基準)
    customData: text("custom_data"), // JSON: 個体ごとのその他のデータ
    acquiredAt: epochMs("acquired_at").default(nowMs()).notNull(),
  },
  (table) => [
    index("inventories_player_id_idx").on(table.playerId),
    index("inventories_item_id_idx").on(table.itemId),
    check("inventories_quantity_chk", sql`${table.quantity} >= 0`),
    check("inventories_level_exp_pair_chk", sql`(${table.level} is null) = (${table.exp} is null)`),
  ]
);

// ===========================================================================
// User Data / Title Data
// ===========================================================================

/**
 * 6. プレイヤーデータテーブル (User Data) - プレイヤーごとの任意KVストレージ
 * read_permission : "Public" (他プレイヤーも可) | "Private" (本人のみ) | "Internal" (サーバーのみ)
 * write_permission: "Client" (本人のクライアントから可) | "Server" (サーバー/管理のみ)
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
    readPermission: text("read_permission").default("Private").notNull(),
    writePermission: text("write_permission").default("Server").notNull(),
    version: integer("version").default(1).notNull(),
    updatedAt: updatedAtCol(),
  },
  (table) => [
    uniqueIndex("userData_player_key_idx").on(table.playerId, table.key),
  ]
);

/**
 * 7. タイトルデータテーブル (Title Data) - ゲーム全体の共有KVストレージ
 * read_permission: "Public" | "Internal"。書き込みは常にサーバー/管理のみ。
 */
export const titleData = sqliteTable(
  "titleData",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    key: text("key").notNull(),
    value: text("value").notNull(),
    readPermission: text("read_permission").default("Public").notNull(),
    updatedAt: updatedAtCol(),
  },
  (table) => [
    uniqueIndex("titleData_title_key_idx").on(table.titleId, table.key),
  ]
);

// ===========================================================================
// Game Title (設定) / Stats (監視・集計値)
// ===========================================================================

/**
 * 7.5. ゲームタイトル管理テーブル (Game Titles) - 設定のみ
 * environment: "Development" | "Staging" | "Production"
 */
export const gameTitles = sqliteTable("game_titles", {
  id: text("id").primaryKey(), // タイトルID (例: title-001)
  name: text("name").notNull(),
  environment: text("environment").default("Development").notNull(),
  masterVersion: text("master_version").default("v1.0.0").notNull(),
  apiKeys: text("api_keys").default("[]").notNull(), // JSON: ApiKeyItem[] (id, name, secretKey, role, expiry)
  dateResetHourUtc: integer("date_reset_hour_utc").default(0).notNull(), // ???????? (UTC -23?+23???????0)
  maxInventorySlotsPerPlayer: integer("max_inventory_slots_per_player").default(1000).notNull(), // ?????1?????????????????????????????????UserData(ReadOnly/Internal)???????????????
  maxPlayers: integer("max_players").default(1).notNull(), // 同一タイトル・同一アカウントで作成可能なプレイヤー数の上限（デフォルト1）
  createdAt: createdAtCol(),
  updatedAt: updatedAtCol(),
});

/**
 * 7.6. ゲームタイトル統計テーブル (Game Title Stats)
 * 監視・集計値。更新主体・頻度が設定と異なるため分離。タイトルごとに最新スナップショット 1 行。
 * server_status: "Healthy" | "Degraded" | "Down"
 */
export const gameTitleStats = sqliteTable("game_title_stats", {
  titleId: text("title_id")
    .primaryKey()
    .references(() => gameTitles.id, { onDelete: "cascade" }),
  activePlayersToday: integer("active_players_today").default(0).notNull(),
  totalRegisteredPlayers: integer("total_registered_players").default(0).notNull(),
  serverStatus: text("server_status").default("Healthy").notNull(),
  dbUsage: text("db_usage").default("0.5 MB / 10 GB").notNull(),
  activeEndpoints: integer("active_endpoints").default(2).notNull(),
  measuredAt: epochMs("measured_at").default(nowMs()).notNull(),
});

// ===========================================================================
// Master Data
// ===========================================================================

/**
 * 8. マスターデータテーブル (Master Data) - ステージ、ショップ等の汎用定義情報
 * アイテム定義は item_definitions、レベル定義は level_tables に分離済み。
 * data は JSON (repository 層でパース)。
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
    updatedAt: updatedAtCol(),
  },
  (table) => [
    uniqueIndex("masterData_title_cat_key_idx").on(table.titleId, table.category, table.contentKey),
    index("masterData_title_cat_idx").on(table.titleId, table.category),
  ]
);

// ===========================================================================
// Friend
// ===========================================================================

/**
 * 9. フレンド関係テーブル (Friends)
 * 1 関係 = 1 行。申請方向を requester_id / addressee_id で保持する。
 * 順不同ペアにユニーク索引 (式インデックス) を張り、重複申請・逆方向申請を防ぐ。
 * status: "Pending" | "Accepted" | "Blocked" (Blocked は requester がブロックした側)
 *
 * 注意: 式インデックスを使っている。drizzle-kit が生成するマイグレーション SQL を要確認。
 */
export const friends = sqliteTable(
  "friends",
  {
    id: text("id").primaryKey(),
    requesterId: text("requester_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    addresseeId: text("addressee_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    status: text("status").notNull(),
    createdAt: createdAtCol(),
    updatedAt: updatedAtCol(),
  },
  (table) => [
    // 順不同ペアの一意性。min()/max() はカンマを含み drizzle-kit が式を誤分割するため、
    // カンマを使わない CASE 式で「小さい方:大きい方」のキーを作る
    uniqueIndex("friends_pair_idx").on(
      sql`(case when ${table.requesterId} < ${table.addresseeId} then ${table.requesterId} || ':' || ${table.addresseeId} else ${table.addresseeId} || ':' || ${table.requesterId} end)`
    ),
    index("friends_requester_idx").on(table.requesterId),
    index("friends_addressee_idx").on(table.addresseeId),
    check("friends_not_self_chk", sql`${table.requesterId} <> ${table.addresseeId}`),
  ]
);

// ===========================================================================
// Leaderboard
// ===========================================================================

export const LEADERBOARD_SORT_ORDERS = ["desc", "asc"] as const;
export type LeaderboardSortOrder = (typeof LEADERBOARD_SORT_ORDERS)[number];

export const LEADERBOARD_RECORD_MODES = ["best", "append"] as const;
export type LeaderboardRecordMode = (typeof LEADERBOARD_RECORD_MODES)[number];

/**
 * 10. ランキング定義テーブル (Leaderboard Definitions)
 * タイトル内に複数のランキング（戦闘力・勝率・財産など）を作成できる。
 * seasonKey は将来スケジュール管理（期間限定ランキング等）と連携するための任意キー（今回は未使用）。
 */
export const leaderboardDefinitions = sqliteTable(
  "leaderboard_definitions",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    leaderboardName: text("leaderboard_name").notNull(), // machine key (unique per title)
    displayName: text("display_name").notNull(),
    description: text("description").default("").notNull(),
    sortOrder: text("sort_order").notNull().default("desc"), // "desc"(高いほど上位) | "asc"(低いほど上位)
    recordMode: text("record_mode").notNull().default("best"), // "best"(1人1件・自己ベスト更新) | "append"(複数件可)
    seasonKey: text("season_key"), // nullable: 将来のスケジュール/シーズン連携用
    isArchived: integer("is_archived", { mode: "boolean" }).default(false).notNull(),
    createdAt: createdAtCol(),
    updatedAt: updatedAtCol(),
  },
  (table) => [
    uniqueIndex("leaderboard_def_title_name_idx").on(table.titleId, table.leaderboardName),
    index("leaderboard_def_title_idx").on(table.titleId),
  ]
);

/**
 * 10.5. ランキングエントリテーブル (Leaderboards)
 * recordMode="best" の場合は (titleId, leaderboardName, playerId) で1行にする運用（アプリ層で保証）。
 * recordMode="append" の場合は同一プレイヤーの複数行を許可する。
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
    metadata: text("metadata"), // JSON
    createdAt: createdAtCol(),
    updatedAt: updatedAtCol(),
  },
  (table) => [
    index("leaderboard_title_name_player_idx").on(table.titleId, table.leaderboardName, table.playerId),
    index("leaderboard_score_idx").on(table.titleId, table.leaderboardName, table.score),
    index("leaderboard_title_name_idx").on(table.titleId, table.leaderboardName),
  ]
);

// ===========================================================================
// Mail
// ===========================================================================

/**
 * 11. メール本体テーブル (Mails) - 全プレイヤー共通の内容
 * target_player_id が NULL の場合は全体配信。
 * rewards は MailRewardDTO[] の JSON (Item / VirtualCurrency の判別付き union)。
 * 既読・受取状態は player_mail_states でプレイヤーごとに持つ。
 */
export const mails = sqliteTable(
  "mails",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    targetPlayerId: text("target_player_id").references(() => players.id, {
      onDelete: "cascade",
    }),
    title: text("title").notNull(),
    body: text("body").notNull(),
    rewards: text("rewards").default("[]").notNull(), // JSON: MailRewardDTO[]
    expiresAt: epochMs("expires_at"),
    createdAt: createdAtCol(),
  },
  (table) => [
    index("mails_target_player_idx").on(table.targetPlayerId),
    index("mails_title_id_idx").on(table.titleId),
  ]
);

/**
 * 11.5. プレイヤー別メール状態テーブル (Player Mail States)
 * 個別宛は送信時に作成、全体配信は初回参照/開封時に遅延作成する運用を想定。
 */
export const playerMailStates = sqliteTable(
  "player_mail_states",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    mailId: text("mail_id")
      .notNull()
      .references(() => mails.id, { onDelete: "cascade" }),
    read: integer("read", { mode: "boolean" }).default(false).notNull(),
    claimed: integer("claimed", { mode: "boolean" }).default(false).notNull(),
    readAt: epochMs("read_at"),
    claimedAt: epochMs("claimed_at"),
  },
  (table) => [
    uniqueIndex("player_mail_states_player_mail_idx").on(table.playerId, table.mailId),
    index("player_mail_states_mail_idx").on(table.mailId),
  ]
);

// ===========================================================================
// Guild
// ===========================================================================

/**
 * 12. ギルドテーブル (Guilds) - ギルド本体
 * レベル定義は level_tables (tableKey = "guild") を参照する。
 * join_policy: "Open" | "Approval"
 */
export const guilds = sqliteTable(
  "guilds",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    name: text("name").notNull(),
    notice: text("notice"),
    iconUrl: text("icon_url"),
    tags: text("tags").default("[]").notNull(), // JSON: string[]
    level: integer("level").default(1).notNull(),
    exp: integer("exp").default(0).notNull(), // 累積経験値
    funds: integer("funds").default(0).notNull(),
    maxMembers: integer("max_members").default(20).notNull(),
    joinPolicy: text("join_policy").default("Approval").notNull(),
    createdAt: createdAtCol(),
    updatedAt: updatedAtCol(),
  },
  (table) => [
    uniqueIndex("guilds_title_name_idx").on(table.titleId, table.name),
    index("guilds_title_id_idx").on(table.titleId),
  ]
);

/**
 * 13. ギルドメンバーテーブル (Guild Members)
 * role: "Master" | "R4" | "R3" | "R2" | "R1"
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
    role: text("role").notNull(),
    contribution: integer("contribution").default(0).notNull(),
    joinedAt: epochMs("joined_at").default(nowMs()).notNull(),
  },
  (table) => [
    uniqueIndex("guild_members_player_idx").on(table.playerId),
    index("guild_members_guild_role_idx").on(table.guildId, table.role),
  ]
);

/**
 * 14. ギルドスレッド掲示板テーブル (Guild Threads)
 */
export const guildThreads = sqliteTable(
  "guild_threads",
  {
    id: text("id").primaryKey(),
    guildId: text("guild_id")
      .notNull()
      .references(() => guilds.id, { onDelete: "cascade" }),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    title: text("title").notNull(), // 純テキスト (ファイル添付・リンク禁止)
    createdAt: createdAtCol(),
    updatedAt: updatedAtCol(),
  },
  (table) => [
    index("guild_threads_guild_updated_idx").on(table.guildId, table.updatedAt),
  ]
);

/**
 * 14.5. ギルドスレッドレスポンステーブル (Guild Thread Responses)
 * テキストのみ。URL・リンクはアプリ層のバリデーションで拒否する。
 */
export const guildThreadResponses = sqliteTable(
  "guild_thread_responses",
  {
    id: text("id").primaryKey(),
    threadId: text("thread_id")
      .notNull()
      .references(() => guildThreads.id, { onDelete: "cascade" }),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    resNumber: integer("res_number").notNull(), // スレッド内で一意の連番
    createdAt: createdAtCol(),
  },
  (table) => [
    // 一意索引が (thread_id, res_number) の検索も兼ねるため、通常の索引は不要
    uniqueIndex("guild_thread_responses_thread_number_idx").on(table.threadId, table.resNumber),
  ]
);

// ===========================================================================
// DAG (スキルツリー等)
// ===========================================================================

/**
 * 15. DAG グラフテーブル (Dag Graphs) - グラフ単位のバージョン管理
 * マスタ更新時に進行中プレイヤーをどう扱うかは version を基準に方針を決める。
 * ノード/エッジの書き込み時には循環検出を必ずアプリ層で行うこと。
 */
export const dagGraphs = sqliteTable(
  "dag_graphs",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    graphKey: text("graph_key").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    tags: text("tags").default("[]").notNull(), // JSON: string[]
    metadata: text("metadata"), // JSON
    version: integer("version").default(1).notNull(),
    createdAt: createdAtCol(),
    updatedAt: updatedAtCol(),
  },
  (table) => [
    uniqueIndex("dag_graphs_title_graph_idx").on(table.titleId, table.graphKey),
  ]
);

/**
 * 16. DAG ノードテーブル
 */
export const dagNodes = sqliteTable(
  "dag_nodes",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    graphKey: text("graph_key").notNull(),
    nodeKey: text("node_key").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    metadata: text("metadata"), // JSON
    createdAt: createdAtCol(),
  },
  (table) => [
    uniqueIndex("dag_nodes_title_graph_node_idx").on(table.titleId, table.graphKey, table.nodeKey),
    index("dag_nodes_title_graph_idx").on(table.titleId, table.graphKey),
  ]
);

/**
 * 17. DAG エッジ (有向辺) テーブル
 */
export const dagEdges = sqliteTable(
  "dag_edges",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    graphKey: text("graph_key").notNull(),
    fromNodeId: text("from_node_id")
      .notNull()
      .references(() => dagNodes.id, { onDelete: "cascade" }),
    toNodeId: text("to_node_id")
      .notNull()
      .references(() => dagNodes.id, { onDelete: "cascade" }),
    conditionData: text("condition_data"), // JSON
    createdAt: createdAtCol(),
  },
  (table) => [
    uniqueIndex("dag_edges_from_to_idx").on(table.fromNodeId, table.toNodeId),
    index("dag_edges_graph_idx").on(table.titleId, table.graphKey),
  ]
);

/**
 * 18. プレイヤー別 DAG ノード進行・解放状態テーブル
 * status: "Unlocked" | "Completed" | "Active"
 */
export const playerDagProgress = sqliteTable(
  "player_dag_progress",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    graphKey: text("graph_key").notNull(),
    nodeId: text("node_id")
      .notNull()
      .references(() => dagNodes.id, { onDelete: "cascade" }),
    status: text("status").notNull(),
    progressData: text("progress_data"), // JSON
    unlockedAt: epochMs("unlocked_at").default(nowMs()).notNull(),
  },
  (table) => [
    uniqueIndex("player_dag_progress_player_node_idx").on(table.playerId, table.nodeId),
    index("player_dag_progress_player_graph_idx").on(table.playerId, table.graphKey),
  ]
);

// ===========================================================================
// Skill
// ===========================================================================

/**
 * 19. スキルマスタテーブル (Skills)
 * mp_cost / cooldown_seconds は「基準値」。レベルテーブルの param_defs に同名キー
 * ("mpCost" / "cooldownSeconds") があれば、そのレベルの値で上書きする。
 * effect_data は基準の効果。level_table_rows.effects は基準効果に「追加で」適用する (上書きしない)。
 * skill_type: "Active" | "Passive" | "Buff" | "Ultimate"
 */
export const skills = sqliteTable(
  "skills",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    skillKey: text("skill_key").notNull(),
    name: text("name").notNull(),
    skillType: text("skill_type").notNull(),
    element: text("element"),
    mpCost: integer("mp_cost").default(0).notNull(),
    cooldownSeconds: integer("cooldown_seconds").default(0).notNull(),
    description: text("description").notNull(),
    iconUrl: text("icon_url"),
    effectData: text("effect_data"), // JSON
    dagNodeId: text("dag_node_id").references(() => dagNodes.id, { onDelete: "set null" }),
    levelTableId: text("level_table_id").references(() => levelTables.id, {
      onDelete: "restrict",
    }),
    createdAt: createdAtCol(),
  },
  (table) => [
    uniqueIndex("skills_title_key_idx").on(table.titleId, table.skillKey),
    index("skills_title_type_idx").on(table.titleId, table.skillType),
    index("skills_dag_node_idx").on(table.dagNodeId),
  ]
);

/**
 * 20. プレイヤースキル習得・装備状況テーブル (Player Skills)
 * スキルの所有主体はプレイヤー (キャラクター個体ではない)。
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
    level: integer("level").default(1).notNull(),
    isEquipped: integer("is_equipped", { mode: "boolean" }).default(false).notNull(),
    slotIndex: integer("slot_index"),
    acquiredAt: epochMs("acquired_at").default(nowMs()).notNull(),
  },
  (table) => [
    uniqueIndex("player_skills_player_skill_idx").on(table.playerId, table.skillId),
    index("player_skills_player_idx").on(table.playerId),
  ]
);

// ===========================================================================
// Staff Approval (管理画面ドメイン。auth-schema の user を参照)
// ===========================================================================

/**
 * 21. スタッフ・ロール申請・承認管理テーブル (Staff Approval Requests)
 * requested_role: "senior_staff" | "staff"
 * status: "Pending" | "Approved" | "Rejected"
 *
 * 不変条件 (アプリ層のトランザクションで維持):
 * - Pending の申請が存在する ⇔ user.requested_role が非 NULL かつ申請内容と一致
 * - 承認時は user.role を更新し user.requested_role を NULL に戻す
 * 1 ユーザーにつき Pending は 1 件まで (部分ユニーク索引で保証)。
 */
// ===========================================================================
// Support / Report / Feedback
// ===========================================================================
// Player-submitted records. 1 per player per UTC day per category (enforced by UNIQUE(player_id, day_key)).

/** Support ticket (player -> ops). status: open|in_progress|waiting|resolved|closed */
export const supportTickets = sqliteTable(
  "support_tickets",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    dayKey: text("day_key").notNull(), // UTC YYYY-MM-DD
    category: text("category").notNull(), // account|billing|gameplay|bug|other
    subject: text("subject").notNull(),
    status: text("status").default("open").notNull(),
    priority: text("priority").default("medium").notNull(), // low|medium|high|urgent
    assignedToUserId: text("assigned_to_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    internalNote: text("internal_note").default("").notNull(),
    createdAt: createdAtCol(),
    updatedAt: updatedAtCol(),
  },
  (table) => [
    uniqueIndex("support_tickets_player_day_idx").on(table.playerId, table.dayKey),
    index("support_tickets_title_idx").on(table.titleId),
    index("support_tickets_title_status_idx").on(table.titleId, table.status),
    index("support_tickets_player_idx").on(table.playerId),
  ]
);

/** Support ticket message. author_type: player|staff */
export const supportTicketMessages = sqliteTable(
  "support_ticket_messages",
  {
    id: text("id").primaryKey(),
    ticketId: text("ticket_id")
      .notNull()
      .references(() => supportTickets.id, { onDelete: "cascade" }),
    authorType: text("author_type").notNull(),
    authorUserId: text("author_user_id").references(() => user.id, { onDelete: "set null" }),
    authorPlayerId: text("author_player_id").references(() => players.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    createdAt: createdAtCol(),
  },
  (table) => [
    index("support_ticket_messages_ticket_idx").on(table.ticketId),
  ]
);

/** Player report (player -> player). status: new|investigating|action_taken|dismissed */
export const playerReports = sqliteTable(
  "player_reports",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    reporterPlayerId: text("reporter_player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    targetPlayerId: text("target_player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    dayKey: text("day_key").notNull(), // UTC YYYY-MM-DD
    reason: text("reason").notNull(), // cheating|harassment|inappropriate_name|spam|other
    severity: text("severity").default("medium").notNull(), // low|medium|high|critical
    status: text("status").default("new").notNull(),
    summary: text("summary").notNull(),
    evidence: text("evidence"),
    handledByUserId: text("handled_by_user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAtCol(),
    updatedAt: updatedAtCol(),
  },
  (table) => [
    uniqueIndex("player_reports_reporter_day_idx").on(table.reporterPlayerId, table.dayKey),
    index("player_reports_title_idx").on(table.titleId),
    index("player_reports_title_status_idx").on(table.titleId, table.status),
    index("player_reports_target_idx").on(table.targetPlayerId),
  ]
);

/** Player feedback. status: new|reviewing|planned|done|declined */
export const playerFeedbacks = sqliteTable(
  "player_feedbacks",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    dayKey: text("day_key").notNull(), // UTC YYYY-MM-DD
    type: text("type").notNull(), // bug|suggestion|opinion|other
    feedbackTitle: text("feedback_title").notNull(),
    body: text("body").notNull(),
    rating: integer("rating"),
    status: text("status").default("new").notNull(),
    adminNote: text("admin_note").default("").notNull(),
    linkedIssue: text("linked_issue").default("").notNull(),
    createdAt: createdAtCol(),
    updatedAt: updatedAtCol(),
  },
  (table) => [
    uniqueIndex("player_feedbacks_player_day_idx").on(table.playerId, table.dayKey),
    index("player_feedbacks_title_idx").on(table.titleId),
    index("player_feedbacks_title_status_idx").on(table.titleId, table.status),
  ]
);

export const staffApprovalRequests = sqliteTable(
  "staff_approval_requests",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    requestedRole: text("requested_role").notNull(),
    status: text("status").default("Pending").notNull(),
    approvedByUserId: text("approved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: createdAtCol(),
  },
  (table) => [
    index("staff_approval_user_idx").on(table.userId),
    index("staff_approval_status_idx").on(table.status),
    uniqueIndex("staff_approval_pending_user_idx")
      .on(table.userId)
      .where(sql`${table.status} = 'Pending'`),
  ]
);

export const globalSettings = sqliteTable("global_settings", {
  id: text("id").primaryKey(),
  key: text("key").notNull(),
  isUseR2:integer("isUseR2",{mode:"boolean"}).notNull().default(false),
  updatedAt: updatedAtCol(),
}, (table) => [
  uniqueIndex("global_settings_key_language_idx").on(table.key),
]);

export const effectData = sqliteTable("effect_data", {
  id: text("id").primaryKey(),
  titleId: text("title_id").notNull(),
  effectKey: text("effect_key").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  tags: text("tags").default("[]").notNull(), // JSON: string[]
  effectType: text("effect_type").notNull(),
  parameters: text("parameters"), // JSON
  createdAt: createdAtCol(),
}, (table) => [
  uniqueIndex("effect_data_title_key_idx").on(table.titleId, table.effectKey),
]); 


// ===========================================================================
// Relations
// ===========================================================================

export const playersRelations = relations(players, ({ one, many }) => ({
  user: one(user, {
    fields: [players.userId],
    references: [user.id],
  }),
  bans: many(playerBans),
  inventories: many(inventories),
  userData: many(userData),
  sentFriendRequests: many(friends, { relationName: "FriendRequester" }),
  receivedFriendRequests: many(friends, { relationName: "FriendAddressee" }),
  leaderboards: many(leaderboards),
  targetedMails: many(mails),
  mailStates: many(playerMailStates),
  guildMember: one(guildMembers, {
    fields: [players.id],
    references: [guildMembers.playerId],
  }),
  guildThreads: many(guildThreads),
  guildThreadResponses: many(guildThreadResponses),
  playerDagProgress: many(playerDagProgress),
  playerSkills: many(playerSkills),
}));

export const playerBansRelations = relations(playerBans, ({ one }) => ({
  player: one(players, {
    fields: [playerBans.playerId],
    references: [players.id],
  }),
  bannedBy: one(user, {
    fields: [playerBans.bannedByUserId],
    references: [user.id],
    relationName: "PlayerBanBannedBy",
  }),
  revokedBy: one(user, {
    fields: [playerBans.revokedByUserId],
    references: [user.id],
    relationName: "PlayerBanRevokedBy",
  }),
}));

export const currencyDefinitionsRelations = relations(currencyDefinitions, ({ many }) => ({
  balances: many(accountCurrencyBalances),
  transactions: many(accountCurrencyTransactions),
}));

export const accountCurrencyBalancesRelations = relations(accountCurrencyBalances, ({ one }) => ({
  user: one(user, {
    fields: [accountCurrencyBalances.userId],
    references: [user.id],
  }),
}));

export const accountCurrencyTransactionsRelations = relations(accountCurrencyTransactions, ({ one }) => ({
  user: one(user, {
    fields: [accountCurrencyTransactions.userId],
    references: [user.id],
  }),
}));

export const paramsPatternsRelations = relations(paramsPatterns, ({ many }) => ({
  levelTables: many(levelTables),
}));

export const levelTablesRelations = relations(levelTables, ({ one, many }) => ({
  paramsPattern: one(paramsPatterns, {
    fields: [levelTables.paramsPatternId],
    references: [paramsPatterns.id],
  }),
  rows: many(levelTableRows),
}));

export const levelTableRowsRelations = relations(levelTableRows, ({ one }) => ({
  table: one(levelTables, {
    fields: [levelTableRows.tableId],
    references: [levelTables.id],
  }),
}));

export const itemDefinitionsRelations = relations(itemDefinitions, ({ one }) => ({
  levelTable: one(levelTables, {
    fields: [itemDefinitions.levelTableId],
    references: [levelTables.id],
  }),
  skillTree: one(dagGraphs, {
    fields: [itemDefinitions.skillTreeId],
    references: [dagGraphs.id],
  }),
}));

export const bundlesRelations = relations(bundles, ({ one }) => ({
  title: one(gameTitles, {
    fields: [bundles.titleId],
    references: [gameTitles.id],
  }),
}));

export const gachaDefinitionsRelations = relations(gachaDefinitions, ({ one, many }) => ({
  title: one(gameTitles, { fields: [gachaDefinitions.titleId], references: [gameTitles.id] }),
  bundle: one(bundles, { fields: [gachaDefinitions.bundleId], references: [bundles.id] }),
  draws: many(gachaDrawLogs),
  pityCounters: many(gachaPityCounters),
}));

export const gachaDrawLogsRelations = relations(gachaDrawLogs, ({ one }) => ({
  user: one(user, { fields: [gachaDrawLogs.userId], references: [user.id] }),
  player: one(players, { fields: [gachaDrawLogs.playerId], references: [players.id] }),
  gacha: one(gachaDefinitions, { fields: [gachaDrawLogs.gachaId], references: [gachaDefinitions.id] }),
}));

export const gachaPityCountersRelations = relations(gachaPityCounters, ({ one }) => ({
  player: one(players, { fields: [gachaPityCounters.playerId], references: [players.id] }),
  gacha: one(gachaDefinitions, { fields: [gachaPityCounters.gachaId], references: [gachaDefinitions.id] }),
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

export const gameTitlesRelations = relations(gameTitles, ({ one }) => ({
  stats: one(gameTitleStats, {
    fields: [gameTitles.id],
    references: [gameTitleStats.titleId],
  }),
}));

export const gameTitleStatsRelations = relations(gameTitleStats, ({ one }) => ({
  title: one(gameTitles, {
    fields: [gameTitleStats.titleId],
    references: [gameTitles.id],
  }),
}));

export const friendsRelations = relations(friends, ({ one }) => ({
  requester: one(players, {
    fields: [friends.requesterId],
    references: [players.id],
    relationName: "FriendRequester",
  }),
  addressee: one(players, {
    fields: [friends.addresseeId],
    references: [players.id],
    relationName: "FriendAddressee",
  }),
}));

export const leaderboardsRelations = relations(leaderboards, ({ one }) => ({
  player: one(players, {
    fields: [leaderboards.playerId],
    references: [players.id],
  }),
}));

export const mailsRelations = relations(mails, ({ one, many }) => ({
  targetPlayer: one(players, {
    fields: [mails.targetPlayerId],
    references: [players.id],
  }),
  playerStates: many(playerMailStates),
}));

export const playerMailStatesRelations = relations(playerMailStates, ({ one }) => ({
  player: one(players, {
    fields: [playerMailStates.playerId],
    references: [players.id],
  }),
  mail: one(mails, {
    fields: [playerMailStates.mailId],
    references: [mails.id],
  }),
}));

export const guildsRelations = relations(guilds, ({ many }) => ({
  members: many(guildMembers),
  threads: many(guildThreads),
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

export const guildThreadsRelations = relations(guildThreads, ({ one, many }) => ({
  guild: one(guilds, {
    fields: [guildThreads.guildId],
    references: [guilds.id],
  }),
  player: one(players, {
    fields: [guildThreads.playerId],
    references: [players.id],
  }),
  responses: many(guildThreadResponses),
}));

export const guildThreadResponsesRelations = relations(guildThreadResponses, ({ one }) => ({
  thread: one(guildThreads, {
    fields: [guildThreadResponses.threadId],
    references: [guildThreads.id],
  }),
  player: one(players, {
    fields: [guildThreadResponses.playerId],
    references: [players.id],
  }),
}));

export const dagNodesRelations = relations(dagNodes, ({ many }) => ({
  outgoingEdges: many(dagEdges, { relationName: "OutgoingEdges" }),
  incomingEdges: many(dagEdges, { relationName: "IncomingEdges" }),
  playerProgress: many(playerDagProgress),
  skills: many(skills),
}));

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

export const skillsRelations = relations(skills, ({ one, many }) => ({
  dagNode: one(dagNodes, {
    fields: [skills.dagNodeId],
    references: [dagNodes.id],
  }),
  levelTable: one(levelTables, {
    fields: [skills.levelTableId],
    references: [levelTables.id],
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

export const supportTicketsRelations = relations(supportTickets, ({ one, many }) => ({
  player: one(players, { fields: [supportTickets.playerId], references: [players.id] }),
  assignedTo: one(user, { fields: [supportTickets.assignedToUserId], references: [user.id] }),
  messages: many(supportTicketMessages),
}));

export const supportTicketMessagesRelations = relations(supportTicketMessages, ({ one }) => ({
  ticket: one(supportTickets, { fields: [supportTicketMessages.ticketId], references: [supportTickets.id] }),
  authorUser: one(user, { fields: [supportTicketMessages.authorUserId], references: [user.id] }),
  authorPlayer: one(players, { fields: [supportTicketMessages.authorPlayerId], references: [players.id] }),
}));

export const playerReportsRelations = relations(playerReports, ({ one }) => ({
  reporter: one(players, { fields: [playerReports.reporterPlayerId], references: [players.id], relationName: "ReportReporter" }),
  target: one(players, { fields: [playerReports.targetPlayerId], references: [players.id], relationName: "ReportTarget" }),
  handledBy: one(user, { fields: [playerReports.handledByUserId], references: [user.id] }),
}));

export const playerFeedbacksRelations = relations(playerFeedbacks, ({ one }) => ({
  player: one(players, { fields: [playerFeedbacks.playerId], references: [players.id] }),
}));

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
