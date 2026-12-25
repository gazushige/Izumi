import { Hono, type Context } from "hono";
import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { createDb } from "../db";
import { userData, titleData, players, gameTitles } from "../db/game-schema";
import { ok, err, zodMessage } from "./player";

declare global {
  interface SubtleCrypto {
    timingSafeEqual(a: ArrayBuffer | ArrayBufferView, b: ArrayBuffer | ArrayBufferView): boolean;
  }
}

export const serverDataApi = new Hono<{ Bindings: any }>();

// ============================================================================
// APIキー認証
// ============================================================================

type ApiKeyItem = { secretKey?: string; expiresAt?: number | null };

// 未設定(null/undefined)は無期限。数値以外は期限切れ扱い
function isExpired(expiresAt: unknown) {
  if (expiresAt === undefined || expiresAt === null) return false;
  return typeof expiresAt !== "number" || !(Date.now() < expiresAt);
}

const sha256 = (s: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));

async function checkApiKey(c: Context<any>, apiKeysJson: string) {
  let keys: unknown;
  try {
    keys = JSON.parse(apiKeysJson);
  } catch {
    keys = null;
  }
  // 壊れた設定は認証スキップにせず、拒否する
  if (!Array.isArray(keys)) return err(c, "INTERNAL_ERROR", "Invalid API key settings.", 500);
  if (keys.length === 0) return null; // キー未設定なら認証スキップ

  const provided = c.req.header("x-api-key")?.trim();
  if (!provided) return err(c, "UNAUTHORIZED", "API key required.", 401);

  const providedHash = await sha256(provided);
  for (const item of keys as (ApiKeyItem | null)[]) {
    if (!item?.secretKey || isExpired(item.expiresAt)) continue;
    // Workers独自API。ハッシュ化して長さを揃え、タイミング攻撃を避けて比較
    if (crypto.subtle.timingSafeEqual(providedHash, await sha256(item.secretKey))) return null;
  }
  return err(c, "UNAUTHORIZED", "Invalid API key.", 401);
}

async function verifyTitleApiKey(c: Context<any>, titleId: string) {
  const db = createDb(c.env.DB);
  const title = await db.select({ apiKeys: gameTitles.apiKeys }).from(gameTitles).where(eq(gameTitles.id, titleId)).get();
  if (!title) return { error: err(c, "NOT_FOUND", "Title not found.", 404) };
  return { error: await checkApiKey(c, title.apiKeys) };
}

async function verifyTitleApiKeyForPlayer(c: Context<any>, playerId: string) {
  const db = createDb(c.env.DB);
  const player = await db.select({ titleId: players.titleId }).from(players).where(eq(players.id, playerId)).get();
  if (!player) return { error: err(c, "NOT_FOUND", "Player not found.", 404) };
  return verifyTitleApiKey(c, player.titleId);
}

// ============================================================================
// バリデーション
// ============================================================================

const keySchema = z.string().min(1).max(128).regex(/^[a-zA-Z0-9_\-./]+$/, "Invalid key format.");

const valueSchema = z.string().refine((val) => Array.from(val).length <= 512, {
  message: "value must be 512 characters or fewer.",
});

const playerQuerySchema = z.object({ playerId: z.string().min(1), key: keySchema });
const playerPostBodySchema = playerQuerySchema.extend({ value: valueSchema });
const titleQuerySchema = z.object({ titleId: z.string().min(1), key: keySchema });
const titlePostBodySchema = titleQuerySchema.extend({ value: valueSchema });

// ============================================================================
// 共通ハンドラ (POSTは1文のupsert)
// ============================================================================

const newId = (prefix: "ud" | "td") => `${prefix}_${crypto.randomUUID().replace(/-/g, "")}`;

// permissions を指定した場合は、新規・更新の両方で上書きする。
// 省略した場合は、新規は Private / Server、更新は既存の権限を維持する。
async function postUserData(
  c: Context<any>,
  permissions: { readPermission?: "Public" | "Internal"; writePermission?: "Server" } = {},
) {
  const body = await c.req.json().catch(() => null);
  const parsed = playerPostBodySchema.safeParse(body ?? {});
  if (!parsed.success) return err(c, "INVALID_REQUEST", zodMessage(parsed.error), 400);

  const { playerId, key, value } = parsed.data;
  const authCheck = await verifyTitleApiKeyForPlayer(c, playerId);
  if (authCheck.error) return authCheck.error;

  const db = createDb(c.env.DB);
  const nowMs = Date.now();
  const id = newId("ud");

  const row = await db
    .insert(userData)
    .values({ id, playerId, key, value, readPermission: "Private", writePermission: "Server", ...permissions, version: 1, updatedAt: nowMs })
    .onConflictDoUpdate({
      target: [userData.playerId, userData.key],
      set: { value, ...permissions, version: sql`${userData.version} + 1`, updatedAt: nowMs },
    })
    .returning({ id: userData.id, version: userData.version })
    .get();

  // 返ったidが今回生成したものなら新規作成
  return ok(c, { key, value, version: row.version, updatedAt: nowMs }, row.id === id ? 201 : 200);
}

// readPermission を省略した場合は、新規は Public、更新は既存の権限を維持する。
async function postTitleData(c: Context<any>, readPermission?: "Public" | "Internal") {
  const body = await c.req.json().catch(() => null);
  const parsed = titlePostBodySchema.safeParse(body ?? {});
  if (!parsed.success) return err(c, "INVALID_REQUEST", zodMessage(parsed.error), 400);

  const { titleId, key, value } = parsed.data;
  const authCheck = await verifyTitleApiKey(c, titleId);
  if (authCheck.error) return authCheck.error;

  const db = createDb(c.env.DB);
  const nowMs = Date.now();
  const id = newId("td");

  const row = await db
    .insert(titleData)
    .values({ id, titleId, key, value, readPermission: readPermission ?? "Public", updatedAt: nowMs })
    .onConflictDoUpdate({
      target: [titleData.titleId, titleData.key],
      set: { value, ...(readPermission && { readPermission }), updatedAt: nowMs },
    })
    .returning({ id: titleData.id, readPermission: titleData.readPermission })
    .get();

  return ok(c, { key, value, readPermission: row.readPermission, updatedAt: nowMs }, row.id === id ? 201 : 200);
}

async function getUserData(c: Context<any>) {
  const parsed = playerQuerySchema.safeParse(c.req.query());
  if (!parsed.success) return err(c, "INVALID_REQUEST", zodMessage(parsed.error), 400);

  const { playerId, key } = parsed.data;
  const authCheck = await verifyTitleApiKeyForPlayer(c, playerId);
  if (authCheck.error) return authCheck.error;

  const db = createDb(c.env.DB);
  const record = await db.select().from(userData).where(and(eq(userData.playerId, playerId), eq(userData.key, key))).get();
  if (!record) return err(c, "NOT_FOUND", "Data not found.", 404);

  return ok(c, { key: record.key, value: record.value, readPermission: record.readPermission, writePermission: record.writePermission, version: record.version, updatedAt: record.updatedAt });
}

async function getTitleData(c: Context<any>) {
  const parsed = titleQuerySchema.safeParse(c.req.query());
  if (!parsed.success) return err(c, "INVALID_REQUEST", zodMessage(parsed.error), 400);

  const { titleId, key } = parsed.data;
  const authCheck = await verifyTitleApiKey(c, titleId);
  if (authCheck.error) return authCheck.error;

  const db = createDb(c.env.DB);
  const record = await db.select().from(titleData).where(and(eq(titleData.titleId, titleId), eq(titleData.key, key))).get();
  if (!record) return err(c, "NOT_FOUND", "Title data not found.", 404);

  return ok(c, { key: record.key, value: record.value, readPermission: record.readPermission, updatedAt: record.updatedAt });
}

// ============================================================================
// UserData Server用エンドポイント (/userdata, /readonly, /internal)
// ============================================================================

serverDataApi.get("/userdata", getUserData);
serverDataApi.post("/userdata", (c) => postUserData(c));
serverDataApi.post("/readonly", (c) => postUserData(c, { readPermission: "Public", writePermission: "Server" }));
serverDataApi.get("/internal", getUserData);
serverDataApi.post("/internal", (c) => postUserData(c, { readPermission: "Internal", writePermission: "Server" }));

// ============================================================================
// TitleData Server用エンドポイント (/titledata, /title_readonly, /title_internal)
// GET /title_readonly は clientApi 側
// ============================================================================

serverDataApi.get("/titledata", getTitleData);
serverDataApi.post("/titledata", (c) => postTitleData(c));
serverDataApi.post("/title_readonly", (c) => postTitleData(c, "Public"));
serverDataApi.get("/title_internal", getTitleData);
serverDataApi.post("/title_internal", (c) => postTitleData(c, "Internal"));