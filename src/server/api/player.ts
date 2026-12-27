import { Hono } from "hono";
import { z } from "zod";
import { and, eq, isNull, lte, or, gt } from "drizzle-orm";
import { sign } from "hono/jwt";
import { createDb } from "../db";
import { players, playerBans, accountCurrencyBalances, inventories, playerSkills, friends, gameTitles } from "../db/game-schema";
import { session as authSession } from "../db/auth-schema";
import { playerAuth, type PlayerAuthEnv } from "../middleware/player-auth";

export const playerApi = new Hono<PlayerAuthEnv>();

const PLAYER_INFO_PARAMS = ["profile", "virtualCurrencies", "inventories", "skills"] as const;
type PlayerInfoParam = (typeof PLAYER_INFO_PARAMS)[number];

const getPlayerInfoBodySchema = z.object({
  // 取得するデータの範囲。未指定/空配列の場合は全パラメータを返す。
  // 通信量・DB負荷の両方を絞りたい場合に指定する。
  params: z.array(z.enum(PLAYER_INFO_PARAMS)).optional(),
});

export type ErrorCode = "INVALID_REQUEST" | "UNAUTHORIZED" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "INTERNAL_ERROR";

export function ok<T>(c: { json: (body: unknown, status?: number) => Response }, data: T, status = 200) {
  return c.json({ success: true, data }, status);
}

export function err(
  c: { json: (body: unknown, status?: number) => Response },
  code: ErrorCode,
  message: string,
  status: number,
) {
  return c.json({ success: false, error: { code, message } }, status);
}

export function zodMessage(error: z.ZodError): string {
  const first = error.issues[0];
  if (!first) return "Invalid request.";
  const path = first.path.length > 0 ? `${first.path.join(".")}: ` : "";
  return `${path}${first.message}`;
}


function parseJsonText(value: string | null): unknown {
  if (value == null) return null;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    // 壊れたJSONは内部データ不整合だが、レスポンス全体を落とさずnull扱いにする
    return null;
  }
}

export function isActiveBan(
  ban: { revokedAt: number | null; startsAt: number; expiresAt: number | null },
  nowMs: number,
): boolean {
  if (ban.revokedAt != null) return false;
  if (ban.startsAt > nowMs) return false;
  if (ban.expiresAt != null && nowMs >= ban.expiresAt) return false;
  return true;
}

type TitleApiKeyItem = { secretKey?: unknown; expiry?: unknown };

function getConfiguredTitleApiKeys(raw: string): TitleApiKeyItem[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // 壊れた設定は安全側に倒す
    return [{ secretKey: "__INVALID_API_KEYS_CONFIG__" }];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (k): k is TitleApiKeyItem =>
      !!k && typeof k === "object" && typeof (k as { secretKey?: unknown }).secretKey === "string" && ((k as { secretKey: string }).secretKey.length > 0),
  );
}

function isApiKeyExpired(expiry: unknown, nowMs: number): boolean {
  if (typeof expiry !== "string" || expiry.trim() === "") return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(expiry.trim());
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const endOfDayUtc = Date.UTC(y, mo, d, 23, 59, 59, 999);
  return nowMs > endOfDayUtc;
}

function hasValidTitleApiKey(apiKeys: TitleApiKeyItem[], provided: string, nowMs: number): boolean {
  return apiKeys.some((k) => {
    const secret = (k as { secretKey?: unknown }).secretKey;
    if (typeof secret !== "string" || secret.length === 0) return false;
    if (secret !== provided) return false;
    return !isApiKeyExpired((k as { expiry?: unknown }).expiry, nowMs);
  });
}

export async function verifyTitleApiKeyForRequest(
  c: { req: { header: (name: string) => string | undefined }; json: (body: unknown, status?: number) => Response; env: PlayerAuthEnv["Bindings"] },
  titleId: string,
): Promise<Response | null> {
  const db = createDb(c.env.DB);
  const title = await db
    .select({ id: gameTitles.id, apiKeys: gameTitles.apiKeys })
    .from(gameTitles)
    .where(eq(gameTitles.id, titleId))
    .get();
  if (!title) {
    return err(c, "NOT_FOUND", "Title not found.", 404);
  }
  const configured = getConfiguredTitleApiKeys(title.apiKeys);
  if (configured.length === 0) return null; // APIキー未設定タイトルは無条件パス（既存挙動に合わせる）
  const provided = c.req.header("x-api-key")?.trim();
  if (!provided) {
    return err(c, "UNAUTHORIZED", "API key required.", 401);
  }
  if (!hasValidTitleApiKey(configured, provided, Date.now())) {
    return err(c, "UNAUTHORIZED", "Invalid API key.", 401);
  }
  return null;
}

function newPlayerId(): string {
  return `pl_${crypto.randomUUID().replace(/-/g, "")}`;
}

async function getSessionExpiresAt(db: ReturnType<typeof createDb>, sessionToken: string): Promise<Date | null> {
  const row = await db
    .select({ expiresAt: authSession.expiresAt })
    .from(authSession)
    .where(eq(authSession.token, sessionToken))
    .get();
  return row?.expiresAt ?? null;
}

async function issueGameToken(params: {
  db: ReturnType<typeof createDb>;
  secret: string;
  sessionToken: string;
  userId: string;
  playerId: string;
  titleId: string;
}): Promise<{ token: string; expiresAt: number }> {
  const sessionExpiresAt = await getSessionExpiresAt(params.db, params.sessionToken);
  const expiresAtMs = sessionExpiresAt ? sessionExpiresAt.getTime() : Date.now() + 1000 * 60 * 60 * 24 * 7;
  const exp = Math.floor(expiresAtMs / 1000);
  return {
    token: await sign(
      {
        sub: params.userId,
        playerId: params.playerId,
        titleId: params.titleId,
        sid: params.sessionToken,
        iat: Math.floor(Date.now() / 1000),
        exp,
      },
      params.secret,
      "HS256",
    ),
    expiresAt: expiresAtMs,
  };
}

// /api/v1 配下のプレイヤー認証付きエンドポイント共通:
// - gameToken(Bearer)は必須
// - x-api-key も必須。ただしタイトルにAPIキーが1つも設定されていない場合はAPIキー認証をパス（tokenのみ）
playerApi.use("*", playerAuth);
playerApi.use("*", async (c, next) => {
  const { titleId } = c.get("playerAuth");
  const apiKeyError = await verifyTitleApiKeyForRequest(c, titleId);
  if (apiKeyError) return apiKeyError;
  await next();
});

playerApi.post("/get_player_info", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = getPlayerInfoBodySchema.safeParse(body ?? {});
  if (!parsed.success) {
    return err(c, "INVALID_REQUEST", zodMessage(parsed.error), 400);
  }

  // 対象プレイヤーは認証トークンから特定する（クライアント送信のplayerIdは認可根拠にしない）
  const { playerId, titleId } = c.get("playerAuth");
  const db = createDb(c.env.DB);

  const player = await db
    .select({
      id: players.id,
      userId: players.userId,
      titleId: players.titleId,
      displayName: players.displayName,
      lastLoginAt: players.lastLoginAt,
      createdAt: players.createdAt,
      updatedAt: players.updatedAt,
    })
    .from(players)
    .where(and(eq(players.id, playerId), eq(players.titleId, titleId)))
    .get();

  if (!player) {
    return err(c, "NOT_FOUND", "Player not found.", 404);
  }

  // BAN状態はサーバー側で検証する（active判定はスキーマの規約に従う）
  const nowMs = Date.now();
  const bans = await db
    .select({
      revokedAt: playerBans.revokedAt,
      startsAt: playerBans.startsAt,
      expiresAt: playerBans.expiresAt,
    })
    .from(playerBans)
    .where(
      and(
        eq(playerBans.playerId, playerId),
        isNull(playerBans.revokedAt),
        lte(playerBans.startsAt, nowMs),
        or(isNull(playerBans.expiresAt), gt(playerBans.expiresAt, nowMs)),
      ),
    )
    .limit(1)
    .all();

  if (bans.some((b) => isActiveBan(b, nowMs))) {
    return err(c, "FORBIDDEN", "Player is banned.", 403);
  }

  const requested = parsed.data.params;
  const includeAll = !requested || requested.length === 0;
  const include = new Set<PlayerInfoParam>(includeAll ? PLAYER_INFO_PARAMS : requested);

  const data: Record<string, unknown> = {};

  if (include.has("profile")) {
    data.profile = {
      id: player.id,
      userId: player.userId,
      titleId: player.titleId,
      displayName: player.displayName,
      lastLoginAt: player.lastLoginAt ?? null,
      createdAt: player.createdAt,
      updatedAt: player.updatedAt,
    };
  }

  // 関連データは要求されたグループのみ取得する（通信量とDB読み取りを抑える）
  if (include.has("virtualCurrencies")) {
    // Account-scoped balances (shared across players in the same account/title).
    const rows = await db
      .select({
        id: accountCurrencyBalances.id,
        userId: accountCurrencyBalances.userId,
        titleId: accountCurrencyBalances.titleId,
        currencyCode: accountCurrencyBalances.currencyCode,
        paidBalance: accountCurrencyBalances.paidBalance,
        freeBalance: accountCurrencyBalances.freeBalance,
        version: accountCurrencyBalances.version,
        updatedAt: accountCurrencyBalances.updatedAt,
      })
      .from(accountCurrencyBalances)
      .where(
        and(
          eq(accountCurrencyBalances.userId, player.userId),
          eq(accountCurrencyBalances.titleId, player.titleId),
        ),
      )
      .all();
    data.virtualCurrencies = rows;
  }

  if (include.has("inventories")) {
    const rows = await db
      .select({
        id: inventories.id,
        playerId: inventories.playerId,
        itemInstanceId: inventories.itemInstanceId,
        itemId: inventories.itemId,
        quantity: inventories.quantity,
        level: inventories.level,
        exp: inventories.exp,
        customData: inventories.customData,
        acquiredAt: inventories.acquiredAt,
      })
      .from(inventories)
      .where(eq(inventories.playerId, playerId))
      .all();
    data.inventories = rows.map((row) => ({
      ...row,
      customData: parseJsonText(row.customData),
    }));
  }

  if (include.has("skills")) {
    const rows = await db
      .select({
        id: playerSkills.id,
        playerId: playerSkills.playerId,
        skillId: playerSkills.skillId,
        level: playerSkills.level,
        isEquipped: playerSkills.isEquipped,
        slotIndex: playerSkills.slotIndex,
        acquiredAt: playerSkills.acquiredAt,
      })
      .from(playerSkills)
      .where(eq(playerSkills.playerId, playerId))
      .all();
    data.skills = rows;
  }

  return ok(c, data);
});

const friendApplicationBodySchema = z.object({
  targetPlayerId: z.string().min(1),
});

playerApi.post("/friend_application", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = friendApplicationBodySchema.safeParse(body ?? {});
  if (!parsed.success) {
    return err(c, "INVALID_REQUEST", zodMessage(parsed.error), 400);
  }

  const { playerId, titleId } = c.get("playerAuth");

  const targetPlayerId = parsed.data.targetPlayerId;
  if (targetPlayerId === playerId) {
    return err(c, "INVALID_REQUEST", "Cannot send friend request to yourself.", 400);
  }

  const db = createDb(c.env.DB);

  const [actor, target] = await Promise.all([
    db.select({ id: players.id, titleId: players.titleId, userId: players.userId }).from(players).where(and(eq(players.id, playerId), eq(players.titleId, titleId))).get(),
    db.select({ id: players.id, titleId: players.titleId, userId: players.userId }).from(players).where(eq(players.id, targetPlayerId)).get(),
  ]);

  if (!actor) return err(c, "NOT_FOUND", "Player not found.", 404);
  if (!target || target.titleId !== titleId) {
    return err(c, "NOT_FOUND", "Target player not found.", 404);
  }
  // 同一アカウントに紐づくプレイヤー同士への申請は禁止
  if (actor.userId === target.userId) {
    return err(c, "INVALID_REQUEST", "Cannot send friend request to a player on the same account.", 400);
  }

  // BAN状態のプレイヤーは操作不可
  const nowMs = Date.now();
  const actorBans = await db
    .select({ revokedAt: playerBans.revokedAt, startsAt: playerBans.startsAt, expiresAt: playerBans.expiresAt })
    .from(playerBans)
    .where(and(eq(playerBans.playerId, playerId), isNull(playerBans.revokedAt), lte(playerBans.startsAt, nowMs), or(isNull(playerBans.expiresAt), gt(playerBans.expiresAt, nowMs))))
    .limit(1)
    .all();
  if (actorBans.some((b) => isActiveBan(b, nowMs))) {
    return err(c, "FORBIDDEN", "Player is banned.", 403);
  }

  const existing = await db
    .select()
    .from(friends)
    .where(
      or(
        and(eq(friends.requesterId, playerId), eq(friends.addresseeId, targetPlayerId)),
        and(eq(friends.requesterId, targetPlayerId), eq(friends.addresseeId, playerId)),
      ),
    )
    .get();

  if (existing) {
    if (existing.status === "Accepted") {
      return err(c, "CONFLICT", "Already friends.", 409);
    }
    if (existing.status === "Blocked") {
      return err(c, "FORBIDDEN", "Friend request is not allowed.", 403);
    }
    if (existing.status === "Pending") {
      if (existing.requesterId === playerId) {
        return ok(c, { relationId: existing.id, status: existing.status, message: "Friend request already pending." });
      }
      // 相手から申請済み。承認APIを使うよう案内する。
      return err(c, "CONFLICT", "Friend request already received. Approve the incoming request.", 409);
    }
  }

  const id = `fr_${crypto.randomUUID().replace(/-/g, "")}`;
  const now = Date.now();
  try {
    await db.insert(friends).values({
      id,
      requesterId: playerId,
      addresseeId: targetPlayerId,
      status: "Pending",
      createdAt: now,
      updatedAt: now,
    }).run();
  } catch (e: any) {
    // UNIQUE制約競合など
    const msg = String(e?.message ?? e);
    if (msg.includes("UNIQUE") || msg.includes("unique")) {
      return err(c, "CONFLICT", "Friend relation already exists.", 409);
    }
    throw e;
  }

  return ok(c, { relationId: id, status: "Pending" as const });
});

const friendApprovalBodySchema = z.object({
  requesterPlayerId: z.string().min(1),
});

playerApi.post("/friend_approval", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = friendApprovalBodySchema.safeParse(body ?? {});
  if (!parsed.success) {
    return err(c, "INVALID_REQUEST", zodMessage(parsed.error), 400);
  }

  const { playerId, titleId } = c.get("playerAuth");

  const requesterPlayerId = parsed.data.requesterPlayerId;
  if (requesterPlayerId === playerId) {
    return err(c, "INVALID_REQUEST", "Invalid requesterPlayerId.", 400);
  }

  const db = createDb(c.env.DB);

  const actor = await db
    .select({ id: players.id })
    .from(players)
    .where(and(eq(players.id, playerId), eq(players.titleId, titleId)))
    .get();
  if (!actor) return err(c, "NOT_FOUND", "Player not found.", 404);

  // BAN状態のプレイヤーは操作不可
  const nowMs = Date.now();
  const actorBans = await db
    .select({ revokedAt: playerBans.revokedAt, startsAt: playerBans.startsAt, expiresAt: playerBans.expiresAt })
    .from(playerBans)
    .where(and(eq(playerBans.playerId, playerId), isNull(playerBans.revokedAt), lte(playerBans.startsAt, nowMs), or(isNull(playerBans.expiresAt), gt(playerBans.expiresAt, nowMs))))
    .limit(1)
    .all();
  if (actorBans.some((b) => isActiveBan(b, nowMs))) {
    return err(c, "FORBIDDEN", "Player is banned.", 403);
  }

  const relation = await db
    .select()
    .from(friends)
    .where(and(eq(friends.requesterId, requesterPlayerId), eq(friends.addresseeId, playerId)))
    .get();

  if (!relation) {
    return err(c, "NOT_FOUND", "Friend request not found.", 404);
  }
  if (relation.status === "Accepted") {
    return ok(c, { relationId: relation.id, status: "Accepted" as const, message: "Already accepted." });
  }
  if (relation.status !== "Pending") {
    return err(c, "CONFLICT", "Friend request cannot be approved.", 409);
  }

  const now = Date.now();
  await db
    .update(friends)
    .set({ status: "Accepted", updatedAt: now })
    .where(and(eq(friends.id, relation.id), eq(friends.status, "Pending")))
    .run();

  return ok(c, { relationId: relation.id, status: "Accepted" as const });
});

const createPlayerBodySchema = z.object({
  // 文字数はUnicodeコードポイント数で数える（accounts.tsのdisplayNameと同じ基準）
  displayName: z
    .string()
    .trim()
    .min(1)
    .refine((v) => Array.from(v).length <= 16, {
      message: "displayName must be 16 characters or fewer.",
    })
    .optional(),
});

// 新規プレイヤー作成（同一タイトル・同一アカウントで複数プレイヤーを作成可能）
// 認証: Bearerゲームトークン(必須) + x-api-key(タイトルに設定がある場合必須)
// 認証済みユーザー(sub)のなりすまし防止のためトークン必須。作成先タイトルはトークンのtitleIdを使う。
playerApi.post("/create_player", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createPlayerBodySchema.safeParse(body ?? {});
  if (!parsed.success) {
    return err(c, "INVALID_REQUEST", zodMessage(parsed.error), 400);
  }

  const { sub: userId, sid, titleId } = c.get("playerAuth");
  const { displayName } = parsed.data;
  const db = createDb(c.env.DB);

  // タイトル存在確認（通常はトークン発行済み時点で存在するが、防御的に確認）
  const title = await db
    .select({ id: gameTitles.id, maxPlayers: gameTitles.maxPlayers })
    .from(gameTitles)
    .where(eq(gameTitles.id, titleId))
    .get();
  if (!title) {
    return err(c, "NOT_FOUND", "Title not found.", 404);
  }

  // 同一タイトル・同一アカウントのプレイヤー数上限チェック
  const existingPlayers = await db
    .select({ id: players.id })
    .from(players)
    .where(and(eq(players.userId, userId), eq(players.titleId, titleId)))
    .all();
  if (existingPlayers.length >= title.maxPlayers) {
    return err(c, "CONFLICT", `Player limit reached for this title (max: ${title.maxPlayers}).`, 409);
  }

  const now = Date.now();
  const player = {
    id: newPlayerId(),
    userId,
    titleId,
    displayName: displayName?.trim() || "Player",
    ip_address: null as string | null,
    lastLoginAt: now,
    createdAt: now,
    updatedAt: now,
  };

  await db.insert(players).values(player).run();

  const { token, expiresAt } = await issueGameToken({
    db,
    secret: c.env.BETTER_AUTH_SECRET,
    sessionToken: sid,
    userId,
    playerId: player.id,
    titleId: player.titleId,
  });

  return ok(c, {
    token,
    expiresAt,
    player: {
      id: player.id,
      titleId: player.titleId,
      displayName: player.displayName,
      userId: player.userId,
      createdAt: player.createdAt,
    },
  }, 201);
});

const deletePlayerBodySchema = z.object({
  reason: z.string().trim().min(1).max(500).optional(),
});

// プレイヤー削除（ソフトデリートのみ）
// 物理削除(ハードデリート)は管理画面の上位スタッフ専用操作であり、APIでは提供しない。
playerApi.post("/delete_player", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = deletePlayerBodySchema.safeParse(body ?? {});
  if (!parsed.success) {
    return err(c, "INVALID_REQUEST", zodMessage(parsed.error), 400);
  }

  const { playerId, titleId, sub: userId } = c.get("playerAuth");
  const db = createDb(c.env.DB);

  const player = await db
    .select({ id: players.id, titleId: players.titleId, userId: players.userId })
    .from(players)
    .where(and(eq(players.id, playerId), eq(players.titleId, titleId)))
    .get();
  if (!player) {
    return err(c, "NOT_FOUND", "Player not found.", 404);
  }

  const nowMs = Date.now();
  const activeBans = await db
    .select({
      id: playerBans.id,
      revokedAt: playerBans.revokedAt,
      startsAt: playerBans.startsAt,
      expiresAt: playerBans.expiresAt,
    })
    .from(playerBans)
    .where(
      and(
        eq(playerBans.playerId, playerId),
        isNull(playerBans.revokedAt),
        lte(playerBans.startsAt, nowMs),
        or(isNull(playerBans.expiresAt), gt(playerBans.expiresAt, nowMs)),
      ),
    )
    .limit(1)
    .all();

  if (activeBans.some((b) => isActiveBan(b, nowMs))) {
    // 既にBAN/ソフトデリート済み。冪等に成功扱い。
    return ok(c, { playerId, deleted: true, alreadyDeleted: true });
  }

  const banId = `ban_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  await db.insert(playerBans).values({
    id: banId,
    playerId,
    reason: parsed.data.reason ?? "Deleted by player API (soft delete)",
    bannedByUserId: userId, // 自身の操作として記録（監査上の実行者）
    startsAt: nowMs,
    expiresAt: null, // 無期限 = ソフトデリート
    revokedAt: null,
    revokedByUserId: null,
  }).run();

  return ok(c, { playerId, deleted: true, alreadyDeleted: false });
});
