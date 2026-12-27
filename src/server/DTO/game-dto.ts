/**
 * App DTO (Data Transfer Object) and Application Types for Game Backend.
 *
 * 用語:
 * - Player        : データ・インベントリ・スキルを所有する「主体(アクター)」
 * - Item          : インベントリに保存されるもの全般
 *                   (武器・消耗品・素材・ゲーム内通貨(ゴールド等)・ガチャで集めるキャラクター個体)
 * - VirtualCurrency: 課金通貨。Item の Currency (ゲーム内通貨) とは意味も管理も別物
 *
 * 設計方針:
 * - 日時は epoch ms (number) に統一する (JSON 経由で Date が string 化する不整合を避ける)
 * - サーバーが検証する文字列は閉じた union (as const 配列から導出し、zod 等で再利用可能にする)
 * - JSON を文字列で持つ項目は DTO 上ではパース済みの JsonValue とし、
 *   repository 層で JSON.parse / stringify する
 * - マスタ(定義)とランタイム状態(プレイヤー所有データ)は別エンティティに分離する
 * - レベル成長は継承ではなく LevelTable(マスタ)への参照で表現する
 */

// ---------------------------------------------------------------------------
// Common
// ---------------------------------------------------------------------------

/** Unix epoch milliseconds */
export type EpochMs = number;

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

// ---------------------------------------------------------------------------
// Level (マスタ: HasLevel の代替)
// ---------------------------------------------------------------------------

/**
 * レベルテーブルへの参照を持つことを示すマーカー。
 * 定義そのもの (LevelTableDTO) はここには持たない。
 * 定義ごとに成長曲線が異なるもの (Item / Skill) は、この levelTableId で個別に参照する。
 */
export interface HasLevelTableRef {
  levelTableId?: string | null;
}

/**
 * 「タイトルに1つだけ存在する」レベルテーブルの tableKey 規約。
 * Player / Guild は個体ごとに参照を持たず、この key で解決する。
 * (Item / Skill は定義ごとに曲線が違うため、ここには含めず levelTableId で参照する)
 */
export const LEVEL_TABLE_KEYS = {
  player: "player",
  guild: "guild",
} as const;

export interface LevelParamDefDTO {
  /** 安定キー。コード・データからはこの key で参照する (label は表示用で変更可) */
  key: string;
  label: string;
  default: number;
  /** パラメータ値の下限 */
  min: number;
  /** パラメータ値の上限 */
  max: number;
}

/**
 * 数値では表せない特殊効果 (スキル解放、特殊能力の付与など)。
 * type ごとの payload は判別付き union (zod 等) で定義し、書き込み時に検証すること。
 * 数値は effects ではなく params に置く (paramDefs の min/max 検証をすり抜けないため)。
 */
export interface LevelEffectDTO {
  /** 効果種別 (例: "UnlockSkill")。登録済みの type のみ許可する */
  type: string;
  payload: JsonValue;
}

export interface LevelRowDTO {
  /** 1 始まり */
  level: number;
  /**
   * このレベルに到達するために必要な「累積」経験値。
   * level 1 は 0。単調増加であること。
   * (累積値で固定する: exp の保存値と直接比較でき、差分方式より整合性を保ちやすい)
   */
  cumulativeExp: number;
  /** key は paramDefs[].key と一致すること */
  params: Record<string, number>;
  /** 特殊効果がある場合のみ設定。通常は null */
  effects: LevelEffectDTO[] | null;
}

/**
 * 書き込み時のバリデーション規約:
 * - rows は level 1..maxLevel を欠番・重複なく含む (rows.length === maxLevel)
 * - cumulativeExp は level 1 で 0、以降は厳密な単調増加
 * - 各 row.params のキー集合は paramDefs の key 集合と一致し、値は各 def の min..max に収まる
 * - effects は登録済みの type のみで、type ごとの payload スキーマに適合する
 */
export interface LevelTableDTO {
  id: string;
  titleId: string;
  /** 例: "player", "guild", "skill.fireball" (titleId 内で一意) */
  tableKey: string;
  maxLevel: number;
  paramDefs: LevelParamDefDTO[];
  /** 行数が多い場合、永続化は行単位の別テーブルにしてもよい */
  rows: LevelRowDTO[];
  version: number;
  createdAt: EpochMs;
  updatedAt: EpochMs;
}

// ---------------------------------------------------------------------------
// Player
// ---------------------------------------------------------------------------

/**
 * userId は auth-schema の user.id (text) を参照する。
 * 1 ユーザー : タイトルごとに 1 プレイヤー → (userId, titleId) に一意制約を張る。
 * レベル定義は LEVEL_TABLE_KEYS.player のレベルテーブルを参照する。
 */
export interface PlayerDTO {
  id: string;
  userId: string;
  titleId: string;
  displayName: string;

  ipAddress?: string | null; // 最終ログイン時の IP アドレス
  lastLoginAt?: EpochMs | null;
  createdAt: EpochMs;
  updatedAt: EpochMs;
}

/**
 * BAN 履歴。現在 BAN 中かどうかは「revokedAt が null かつ
 * startsAt <= now かつ (expiresAt が null または now < expiresAt)」の行の有無で判定する。
 * (旧 PlayerDTO.banned / banReason の代替)
 *
 * スコープ: これは「タイトル内のプレイヤー」に対する BAN。
 * アカウント全体の BAN は auth-schema の user.banned / banReason / banExpires が担うため、
 * ここでは重複して持たない。expiresAt の null=無期限は user.banExpires の扱いに揃えている。
 * bannedByUserId / revokedByUserId は user.id を指す。
 */
export interface PlayerBanDTO {
  id: string;
  playerId: string;
  reason: string;
  bannedByUserId: string;
  startsAt: EpochMs;
  /** null は無期限 */
  expiresAt?: EpochMs | null;
  revokedAt?: EpochMs | null;
  revokedByUserId?: string | null;
  createdAt: EpochMs;
}

// ---------------------------------------------------------------------------
// Virtual Currency (game economy currency). Account-scoped (1 account : N players).
// NOTE: "Billing/payment" integration is BETA (mechanism only). Gacha currently uses free gems only.
// ---------------------------------------------------------------------------

export const BALANCE_POLICIES = ["free_first", "paid_only", "free_only"] as const;
export type BalancePolicy = (typeof BALANCE_POLICIES)[number];

/** Currency definition (title-scoped master). */
export interface CurrencyDefinitionDTO {
  id: string;
  titleId: string;
  currencyCode: string;
  name: string;
  description: string;
  balancePolicy: BalancePolicy;
  iconUrl?: string | null;
  isActive: boolean;
  createdAt: EpochMs;
  updatedAt: EpochMs;
}

/** Account-scoped balance. paid/free pools are separated; consumption is fixed free -> paid. */
export interface AccountCurrencyBalanceDTO {
  id: string;
  userId: string;
  titleId: string;
  currencyCode: string;
  paidBalance: number;
  freeBalance: number;
  /** Optimistic lock. Update with WHERE version = ?. */
  version: number;
  updatedAt: EpochMs;
}

export const VIRTUAL_CURRENCY_TRANSACTION_TYPES = [
  "Grant",
  "Consume",
  "Purchase",
  "Refund",
] as const;
export type VirtualCurrencyTransactionType =
  (typeof VIRTUAL_CURRENCY_TRANSACTION_TYPES)[number];

/**
 * Account-scoped currency transaction ledger.
 * Money-related history = Purchase/Refund (gacha draw logs are separate).
 * Provider receipt identifiers are stored in normalized columns for dedupe/audit;
 * provider-specific payload goes to metadata JSON.
 */
export interface AccountCurrencyTransactionDTO {
  id: string;
  userId: string;
  titleId: string;
  currencyCode: string;
  transactionType: VirtualCurrencyTransactionType;
  paidAmountChange: number;
  freeAmountChange: number;
  paidBalanceAfter: number;
  freeBalanceAfter: number;
  /** Unique per (userId,titleId,currencyCode,idempotencyKey) when present. */
  idempotencyKey?: string | null;
  reason: string;
  // Payment provider fields (BETA). Used for money-related records.
  provider?: string | null;
  providerTransactionId?: string | null;
  providerEventId?: string | null;
  realMoneyAmount?: number | null;
  realMoneyCurrency?: string | null;
  metadata?: JsonValue | null;
  // Audit snapshot (immutable)
  accountIdSnapshot: string;
  playerIdSnapshot?: string | null;
  snapshotJson: string;
  snapshotHash: string;
  createdAt: EpochMs;
}

// Backward-compatible aliases during migration to account-scoped model.
export type VirtualCurrencyDTO = AccountCurrencyBalanceDTO;
export type VirtualCurrencyTransactionDTO = AccountCurrencyTransactionDTO;
// ---------------------------------------------------------------------------
// Item / Inventory
// ---------------------------------------------------------------------------

/**
 * 挙動を決める閉じた種別 (サーバーロジックが種別で分岐する)。
 * 表示・検索用の分類は ItemDefinitionDTO.category / tags (自由文字列) で表す。
 */
export const ITEM_TYPES = [
  "Equipment",
  "Consumable",
  "Material",
  "Currency",
  "Character",
  "miscellaneous",
] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

/**
 * アイテム定義 (カタログ / マスタ)。
 * - Currency: ゴールド等のゲーム内通貨。インベントリで数量管理する (課金通貨 VirtualCurrency とは別物)
 * - Character: ガチャで集める個体。非 stackable で、個体ごとに level / exp を持つ
 *   (重複入手を別個体とするか変換するかは、ガチャ仕様側で決める)
 */
export interface ItemDefinitionDTO extends HasLevelTableRef {
  id: string;
  titleId: string;
  /** InventoryItemDTO.itemId が参照するキー (titleId 内で一意) */
  itemId: string;
  name: string;
  description: string;
  iconUrl?: string | null;
  itemType: ItemType;
  /** 表示・検索用の自由分類 (例: "sword", "gem")。挙動には使わない */
  category?: string | null;
  tags: string[];
  /** 絞り込み・排出管理で頻繁に使う想定のため列に昇格 (不要なら null) */
  rarity?: number | null;
  /**
   * true: 1 行に quantity を集約 (ゴールド、消耗品、素材など)
   *   → itemInstanceId を決定的な値 `${playerId}:${itemId}` とし、
   *     itemInstanceId の UNIQUE 制約で「1 プレイヤー 1 アイテム 1 行」を DB で保証する
   *     (インベントリ側に stackable 列がなく、部分ユニーク索引を張れないため)
   * false: 1 個ごとに itemInstanceId を持つ行を作る (武器、キャラクターなど)
   */
  /** stackable のときの 1 行あたり上限。null は上限なし */
  maxStack?: number | null;
  /**
   * 種別固有の属性。itemType ごとの判別付き union (zod 等) で検証すること。
   * 絞り込みに使う項目は列に昇格させる。
   */
  attributes?: JsonValue | null;
  levelTableId?: string | null;
  version: number;
  createdAt: EpochMs;
  updatedAt: EpochMs;
}

/**
 * 不変条件 (DB 制約 / 書き込み規約で担保すること):
 * - quantity >= 0 (CHECK)。加減算は quantity = quantity + ? のアトミック更新で行う
 * - 非 stackable の行は quantity = 1
 * - 定義に levelTableId がある場合のみ level / exp を持つ (ない場合は null)
 */
export interface InventoryItemDTO {
  id: string;
  playerId: string;
  itemInstanceId: string;
  itemId: string;
  quantity: number;
  /** 個体のレベル。定義に levelTableId がなければ null */
  level?: number | null;
  /** 個体の累積経験値。LevelRowDTO.cumulativeExp と同じ基準 */
  exp?: number | null;
  /** 個体ごとのその他のデータ (強化値など)。検索・集計が必要な項目は列に昇格させる */
  customData?: JsonValue | null;
  acquiredAt: EpochMs;
}

// ---------------------------------------------------------------------------
// User Data / Title Data
// ---------------------------------------------------------------------------

/** 読み取り権限: Public=他プレイヤーも可, Private=本人のみ, Internal=サーバーのみ */
export const DATA_READ_PERMISSIONS = ["Public", "Private", "Internal"] as const;
export type DataReadPermission = (typeof DATA_READ_PERMISSIONS)[number];

/** 書き込み権限: Client=本人のクライアントから可, Server=サーバー/管理のみ */
export const DATA_WRITE_PERMISSIONS = ["Client", "Server"] as const;
export type DataWritePermission = (typeof DATA_WRITE_PERMISSIONS)[number];

export interface UserDataDTO {
  id: string;
  playerId: string;
  key: string;
  value: string;
  readPermission: DataReadPermission;
  writePermission: DataWritePermission;
  version: number;
  updatedAt: EpochMs;
}

/** TitleData はタイトル共通の設定値。書き込みは常にサーバー/管理のみ。 */
export const TITLE_DATA_READ_PERMISSIONS = ["Public", "Internal"] as const;
export type TitleDataReadPermission =
  (typeof TITLE_DATA_READ_PERMISSIONS)[number];

export interface TitleDataDTO {
  id: string;
  titleId: string;
  key: string;
  value: string;
  readPermission: TitleDataReadPermission;
  updatedAt: EpochMs;
}

// ---------------------------------------------------------------------------
// Game Title (設定) / Stats (監視・集計値)
// ---------------------------------------------------------------------------

export const ENVIRONMENTS = ["Development", "Staging", "Production"] as const;
export type Environment = (typeof ENVIRONMENTS)[number];

export interface GameTitleDTO {
  id: string;
  name: string;
  environment: Environment;
  masterVersion: string;
  datePeriod?:EpochMs | null;
  createdAt: EpochMs;
  updatedAt: EpochMs;
}

export const SERVER_STATUSES = ["Healthy", "Degraded", "Down"] as const;
export type ServerStatus = (typeof SERVER_STATUSES)[number];

/** 更新主体・頻度が設定と異なるため分離した監視/集計スナップショット */
export interface GameTitleStatsDTO {
  titleId: string;
  activePlayersToday: number;
  apiKeys:string[];
  totalRegisteredPlayers: number;
  serverStatus: ServerStatus;
  dbUsage: string;
  activeEndpoints: number;
  measuredAt: EpochMs;
}

// ---------------------------------------------------------------------------
// Master Data (汎用マスタコンテナ。レベル情報は LevelTableDTO に分離)
// ---------------------------------------------------------------------------

export interface MasterDataDTO {
  id: string;
  titleId: string;
  category: string;
  contentKey: string;
  data: JsonValue;
  version: number;
  updatedAt: EpochMs;
}

// ---------------------------------------------------------------------------
// Bundle (アイテム集合: 報酬/ドロップ/ガチャ等)
// ---------------------------------------------------------------------------

export interface BundleItemDTO {
  /** ItemDefinitionDTO.itemId (同一title内の論理キー) */
  itemId: string;
  /** 付与/ドロップ個数。整数>=1 かつ maxStack 以下(nullは上限なし) */
  quantity: number;
  /** 相対重み(ドロップ/ガチャ用)。整数>=1。固定報酬では1でよい */
  weight: number;
}

export interface BundleDTO {
  id: string;
  titleId: string;
  /** title内で一意な論理キー */
  bundleKey: string;
  name: string;
  description: string;
  tags: string[];
  items: BundleItemDTO[];
  version: number;
  createdAt: EpochMs;
  updatedAt: EpochMs;
}

// ---------------------------------------------------------------------------
// Friend
// ---------------------------------------------------------------------------

export const FRIEND_STATUSES = ["Pending", "Accepted", "Blocked"] as const;
export type FriendStatus = (typeof FRIEND_STATUSES)[number];

/**
 * 1 関係 = 1 行。申請方向を requesterId / addresseeId で保持する。
 * 順不同ペア (min(a,b), max(a,b)) に一意制約を張り、重複申請・逆方向申請を防ぐ。
 * Blocked の場合、requesterId がブロックした側。
 */
export interface FriendDTO {
  id: string;
  requesterId: string;
  addresseeId: string;
  status: FriendStatus;
  createdAt: EpochMs;
  updatedAt: EpochMs;
}

// ---------------------------------------------------------------------------
// Leaderboard
// ---------------------------------------------------------------------------

export const LEADERBOARD_SORT_ORDERS = ["desc", "asc"] as const;
export type LeaderboardSortOrder = (typeof LEADERBOARD_SORT_ORDERS)[number];

export const LEADERBOARD_RECORD_MODES = ["best", "append"] as const;
export type LeaderboardRecordMode = (typeof LEADERBOARD_RECORD_MODES)[number];

/** ランキング定義（タイトル内に複数作成可能）。seasonKey は将来のスケジュール連携用（今回は未使用）。 */
export interface LeaderboardDefinitionDTO {
  id: string;
  titleId: string;
  leaderboardName: string;
  displayName: string;
  description: string;
  sortOrder: LeaderboardSortOrder;
  recordMode: LeaderboardRecordMode;
  seasonKey?: string | null;
  isArchived: boolean;
  createdAt: EpochMs;
  updatedAt: EpochMs;
}

export interface LeaderboardEntryDTO {
  id: string;
  titleId: string;
  leaderboardName: string;
  playerId: string;
  score: number;
  metadata?: JsonValue | null;
  createdAt: EpochMs;
  updatedAt: EpochMs;
}

// ---------------------------------------------------------------------------
// Mail
// ---------------------------------------------------------------------------

export const REWARD_KINDS = ["Item", "VirtualCurrency"] as const;
export type RewardKind = (typeof REWARD_KINDS)[number];

export type MailRewardDTO =
  | {
      kind: "Item";
      /** ItemDefinitionDTO.itemId (ゴールド等の Currency / Character も含む) */
      itemId: string;
      quantity: number;
    }
  | {
      kind: "VirtualCurrency";
      currencyCode: string;
      /** 付与は無償分(freeBalance)として扱う想定。有償付与が必要なら別途定義すること */
      freeAmount: number;
    };

/**
 * メール本体 (全プレイヤー共通の内容)。
 * targetPlayerId が null の場合は全体配信。
 * 既読・受取状態は PlayerMailStateDTO でプレイヤーごとに持つ。
 */
export interface MailDTO {
  id: string;
  titleId: string;
  targetPlayerId?: string | null;
  title: string;
  body: string;
  rewards: MailRewardDTO[];
  expiresAt?: EpochMs | null;
  createdAt: EpochMs;
}

/**
 * 個別宛は送信時に作成、全体配信は初回参照/開封時に遅延作成する運用を想定。
 * (playerId, mailId) で一意。
 */
export interface PlayerMailStateDTO {
  id: string;
  playerId: string;
  mailId: string;
  read: boolean;
  claimed: boolean;
  readAt?: EpochMs | null;
  claimedAt?: EpochMs | null;
}

// ---------------------------------------------------------------------------
// Guild
// ---------------------------------------------------------------------------

export const GUILD_JOIN_POLICIES = ["Open", "Approval"] as const;
export type GuildJoinPolicy = (typeof GUILD_JOIN_POLICIES)[number];

/** レベル定義は LEVEL_TABLE_KEYS.guild のレベルテーブルを参照する */
export interface GuildDTO {
  id: string;
  titleId: string;
  name: string;
  notice?: string | null;
  iconUrl?: string | null;
  level: number;
  exp: number;
  funds: number;
  maxMembers: number;
  joinPolicy: GuildJoinPolicy;
  createdAt: EpochMs;
  updatedAt: EpochMs;
}

export const GUILD_ROLES = ["Master", "R4", "R3", "R2", "R1"] as const;
export type GuildRole = (typeof GUILD_ROLES)[number];

export interface GuildMemberDTO {
  id: string;
  guildId: string;
  playerId: string;
  role: GuildRole;
  contribution: number;
  joinedAt: EpochMs;
}

export interface GuildThreadDTO {
  id: string;
  guildId: string;
  playerId: string;
  title: string;
  createdAt: EpochMs;
  updatedAt: EpochMs;
}

export interface GuildThreadResponseDTO {
  id: string;
  threadId: string;
  playerId: string;
  body: string;
  /** スレッド内で一意の連番 */
  resNumber: number;
  createdAt: EpochMs;
}

// ---------------------------------------------------------------------------
// DAG (スキルツリー等)
// ---------------------------------------------------------------------------

/**
 * グラフ単位のバージョン管理。
 * マスタ更新時に進行中プレイヤーをどう扱うかは version を基準に方針を決める。
 * ノード/エッジの書き込み時には循環検出を必ず行うこと。
 */
export interface DagGraphDTO {
  id: string;
  titleId: string;
  graphKey: string;
  name: string;
  version: number;
  updatedAt: EpochMs;
}

export interface DagNodeDTO {
  id: string;
  titleId: string;
  graphKey: string;
  nodeKey: string;
  name: string;
  description?: string | null;
  metadata?: JsonValue | null;
  createdAt: EpochMs;
}

export interface DagEdgeDTO {
  id: string;
  titleId: string;
  graphKey: string;
  fromNodeId: string;
  toNodeId: string;
  conditionData?: JsonValue | null;
  createdAt: EpochMs;
}

export const DAG_PROGRESS_STATUSES = ["Unlocked", "Completed", "Active"] as const;
export type DagProgressStatus = (typeof DAG_PROGRESS_STATUSES)[number];

export interface PlayerDagProgressDTO {
  id: string;
  playerId: string;
  graphKey: string;
  nodeId: string;
  status: DagProgressStatus;
  progressData?: JsonValue | null;
  unlockedAt: EpochMs;
}

// ---------------------------------------------------------------------------
// Skill
// ---------------------------------------------------------------------------

export const SKILL_TYPES = ["Active", "Passive", "Buff", "Ultimate"] as const;
export type SkillType = (typeof SKILL_TYPES)[number];

/**
 * mpCost / cooldownSeconds は「基準値」。
 * レベルテーブルの paramDefs に同名キー ("mpCost" / "cooldownSeconds") が存在する場合は、
 * そのレベルの値で上書きする (解決規則を実装側で固定すること)。
 *
 * effectData は基準の効果。レベルテーブルの row.effects は
 * 「基準効果に追加で適用する」ものとする (上書きではなく加算)。
 */
export interface SkillDTO extends HasLevelTableRef {
  id: string;
  titleId: string;
  skillKey: string;
  name: string;
  skillType: SkillType;
  element?: string | null;
  mpCost: number;
  cooldownSeconds: number;
  description: string;
  effectData?: JsonValue | null;
  dagNodeId?: string | null;
  createdAt: EpochMs;
}

/** スキルの所有主体はプレイヤー (キャラクター個体ではない) */
export interface PlayerSkillDTO {
  id: string;
  playerId: string;
  skillId: string;
  level: number;
  isEquipped: boolean;
  slotIndex?: number | null;
  acquiredAt: EpochMs;
}
type Visibility = "internal" | "public";   // entitled は将来追加

// 単体ファイル用(アイコン等)。Version は後付け可能にしておく
export interface AssetDTO {
  id: string;
  titleId: string;
  assetKey: string;
  name: string;
  description?: string | null;
  visibility: Visibility;
  objectKey: string;          // URL は持たない
  size: number;
  sha256: string;
  contentType: string;
  status: "pending" | "ready" | "failed";
  metadata?: JsonValue | null;
  createdBy: string;
  createdAt: EpochMs;
  updatedAt: EpochMs;
  deletedAt?: EpochMs | null;
}

// ビルド一式(パッチ配信の単位)
export interface ReleaseDTO {
  id: string;
  titleId: string;
  platform: string;           // "windows" | "android" | "ios" ...
  channel: string;            // "dev" | "stg" | "prod" 等
  name: string;               // 例: ビルド番号
  prefix: string;             // 例 "{titleId}/{platform}/{releaseId}/"
  fileCount: number;
  totalSize: number;
  status: "uploading" | "ready" | "failed";
  metadata?: JsonValue | null;   // エンジン固有情報はここ
  createdBy: string;
  createdAt: EpochMs;
}

// チャンネルが現在どの Release を指すか(公開切り替え・ロールバック用)
export interface ChannelPointerDTO {
  titleId: string;
  platform: string;
  channel: string;
  releaseId: string;
  updatedAt: EpochMs;
}