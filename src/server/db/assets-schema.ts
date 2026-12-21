import { sql } from "drizzle-orm";
import {
  sqliteTable,
  text,
  integer,
  index,
  uniqueIndex,
  primaryKey,
  check,
} from "drizzle-orm/sqlite-core";

// 自プロジェクトの型に置き換えてください
type EpochMs = number;
type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

// ---------------------------------------------------------------
// assets: 単体ファイル用(アイコン等)
// ---------------------------------------------------------------
export const assets = sqliteTable(
  "assets",
  {
    id: text("id").primaryKey(), // アプリ側で UUID/ULID を生成
    titleId: text("title_id").notNull(),
    assetKey: text("asset_key").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    tags: text("tags").default("[]").notNull(), // JSON: string[]
    visibility: text("visibility", { enum: ["internal", "public"] }).notNull(),
    objectKey: text("object_key").notNull(), // バケット内キー。URL は持たない
    size: integer("size").notNull(),
    sha256: text("sha256").notNull(),
    contentType: text("content_type").notNull(),
    status: text("status", { enum: ["pending", "ready", "failed"] }).notNull(),
    metadata: text("metadata", { mode: "json" }).$type<JsonValue>(),
    createdBy: text("created_by").notNull(),
    createdAt: integer("created_at").$type<EpochMs>().notNull(),
    updatedAt: integer("updated_at").$type<EpochMs>().notNull(),
    deletedAt: integer("deleted_at").$type<EpochMs>(),
  },
  (t) => [
    // 論理削除済みを除いて assetKey を titleId 内で一意にする(部分ユニークインデックス)
    uniqueIndex("assets_title_key_uq")
      .on(t.titleId, t.assetKey)
      .where(sql`${t.deletedAt} is null`),
    uniqueIndex("assets_bucket_object_uq").on(t.visibility, t.objectKey),
    index("assets_title_created_idx").on(t.titleId, t.createdAt),
    check("assets_visibility_chk", sql`${t.visibility} in ('internal','public')`),
    check("assets_status_chk", sql`${t.status} in ('pending','ready','failed')`),
    check("assets_size_chk", sql`${t.size} >= 0`),
  ],
);

// ---------------------------------------------------------------
// releases: ビルド一式(パッチ配信の単位)。不変。
// ---------------------------------------------------------------
export const releases = sqliteTable(
  "releases",
  {
    id: text("id").primaryKey(),
    titleId: text("title_id").notNull(),
    platform: text("platform").notNull(),
    name: text("name").notNull(), // ビルド番号等
    prefix: text("prefix").notNull(), // 例 "{titleId}/{platform}/{releaseId}/"
    fileCount: integer("file_count").notNull().default(0),
    totalSize: integer("total_size").notNull().default(0),
    status: text("status", { enum: ["uploading", "ready", "failed"] }).notNull(),
    metadata: text("metadata", { mode: "json" }).$type<JsonValue>(),
    createdBy: text("created_by").notNull(),
    createdAt: integer("created_at").$type<EpochMs>().notNull(),
  },
  (t) => [
    uniqueIndex("releases_title_platform_name_uq").on(t.titleId, t.platform, t.name),
    uniqueIndex("releases_prefix_uq").on(t.prefix),
    index("releases_title_platform_created_idx").on(t.titleId, t.platform, t.createdAt),
    check("releases_status_chk", sql`${t.status} in ('uploading','ready','failed')`),
  ],
);

// ---------------------------------------------------------------
// channel_pointers: チャンネルが現在指す Release(公開切替・ロールバック)
// ---------------------------------------------------------------
export const channelPointers = sqliteTable(
  "channel_pointers",
  {
    titleId: text("title_id").notNull(),
    platform: text("platform").notNull(),
    channel: text("channel").notNull(), // "dev" | "stg" | "prod" 等
    releaseId: text("release_id")
      .notNull()
      .references(() => releases.id), // 参照中の Release は削除不可
    updatedBy: text("updated_by").notNull(),
    updatedAt: integer("updated_at").$type<EpochMs>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.titleId, t.platform, t.channel] }),
    index("channel_pointers_release_idx").on(t.releaseId),
  ],
);

export type AssetRow = typeof assets.$inferSelect;
export type NewAssetRow = typeof assets.$inferInsert;
export type ReleaseRow = typeof releases.$inferSelect;
export type NewReleaseRow = typeof releases.$inferInsert;
export type ChannelPointerRow = typeof channelPointers.$inferSelect;