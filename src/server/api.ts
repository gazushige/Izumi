import { Hono } from "hono";
import { sign } from "hono/jwt";
import { z } from "zod";
import { and, eq } from "drizzle-orm";

import { createAuth, type Env } from "./auth";
import { createDb } from "./db";
import { players, gameTitles, session as authSession } from "./db/schema";

// 公開API (/api/v1)
export const gameApi = new Hono<{ Bindings: Env }>();

const CUSTOM_ID_DOMAIN = "customid.internal";

type ErrorCode =
  | "INVALID_REQUEST"
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "CONFLICT"
  | "INTERNAL_ERROR";

function ok<T>(c: { json: (body: unknown, status?: number) => Response }, data: T, status = 200) {
  return c.json({ success: true, data }, status);
}

function err(
  c: { json: (body: unknown, status?: number) => Response },
  code: ErrorCode,
  message: string,
  status: number,
) {
  return c.json({ success: false, error: { code, message } }, status);
}

function zodMessage(error: z.ZodError): string {
  const first = error.issues[0];
  if (!first) return "Invalid request.";
  const path = first.path.length > 0 ? `${first.path.join(".")}: ` : "";
  return `${path}${first.message}`;
}

function toCustomIdEmail(customId: string): string {
  return `${customId}@${CUSTOM_ID_DOMAIN}`;
}

function newPlayerId(): string {
  return `pl_${crypto.randomUUID().replace(/-/g, "")}`;
}

type GameTokenPayload = {
  sub: string; // Better Auth user id
  playerId: string;
  titleId: string;
  sid: string; // Better Auth session token (将来の失効確認用)
  iat: number;
  exp: number;
};

async function getSessionExpiresAt(
  db: ReturnType<typeof createDb>,
  sessionToken: string,
): Promise<Date | null> {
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
  // Better Auth のセッション期限に合わせる。取得できない場合のフォールバックは 7 日。
  const expiresAtMs = sessionExpiresAt
    ? sessionExpiresAt.getTime()
    : Date.now() + 1000 * 60 * 60 * 24 * 7;
  const exp = Math.floor(expiresAtMs / 1000);

  const payload: GameTokenPayload = {
    sub: params.userId,
    playerId: params.playerId,
    titleId: params.titleId,
    sid: params.sessionToken,
    iat: Math.floor(Date.now() / 1000),
    exp,
  };

  return {
    token: await sign(payload, params.secret, "HS256"),
    expiresAt: expiresAtMs,
  };
}

type TitleApiKeyItem = {
  secretKey?: unknown;
  expiry?: unknown;
};

function getConfiguredTitleApiKeys(raw: string): TitleApiKeyItem[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    console.error("[api/v1] Failed to parse game_titles.api_keys JSON");
    // 壊れた設定は安全側に倒す: 空扱いにせず、必ず不一致にする
    return [{ secretKey: "__INVALID_API_KEYS_CONFIG__" }];
  }
  if (!Array.isArray(parsed)) return [];
  // secretKey を持つ要素だけを「設定済みAPIキー」とみなす
  return parsed.filter(
    (k): k is TitleApiKeyItem =>
      !!k && typeof k === "object" && typeof (k as { secretKey?: unknown }).secretKey === "string" && ((k as { secretKey: string }).secretKey.length > 0),
  );
}

function isApiKeyExpired(expiry: unknown, nowMs: number): boolean {
  if (typeof expiry !== "string" || expiry.trim() === "") return false; // 無期限
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(expiry.trim());
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  // 有効期限日はその日の終わり(UTC)まで有効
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

async function getTitleForAuth(
  db: ReturnType<typeof createDb>,
  titleId: string,
): Promise<{ id: string; apiKeys: string } | null> {
  const row = await db
    .select({ id: gameTitles.id, apiKeys: gameTitles.apiKeys })
    .from(gameTitles)
    .where(eq(gameTitles.id, titleId))
    .get();
  return row ?? null;
}

function verifyTitleApiKey(
  c: { req: { header: (name: string) => string | undefined }; json: (body: unknown, status?: number) => Response },
  title: { apiKeys: string },
): Response | null {
  const configured = getConfiguredTitleApiKeys(title.apiKeys);
  // タイトルにAPIキーが設定されていなければ無条件パス
  if (configured.length === 0) return null;

  const provided = c.req.header("x-api-key")?.trim();
  if (!provided) {
    return err(c, "UNAUTHORIZED", "API key required.", 401);
  }
  if (!hasValidTitleApiKey(configured, provided, Date.now())) {
    return err(c, "UNAUTHORIZED", "Invalid API key.", 401);
  }
  return null;
}

async function findPlayerByUserAndTitle(
  db: ReturnType<typeof createDb>,
  userId: string,
  titleId: string,
) {
  return db
    .select()
    .from(players)
    .where(and(eq(players.userId, userId), eq(players.titleId, titleId)))
    .get();
}

async function createPlayer(
  db: ReturnType<typeof createDb>,
  params: { userId: string; titleId: string; displayName: string },
) {
  const id = newPlayerId();
  const now = Date.now();
  const row = {
    id,
    userId: params.userId,
    titleId: params.titleId,
    displayName: params.displayName,
    ip_address: null,
    lastLoginAt: now,
    createdAt: now,
    updatedAt: now,
  };
  await db.insert(players).values(row).run();
  return row;
}

const signUpBodySchema = z.object({
  titleId: z.string().min(1),
  // 文字数はUTF-16コード単位ではなくUnicodeコードポイント数で数える（英数字/日本語/漢字とも1文字）
  displayName: z
    .string()
    .trim()
    .min(1)
    .refine((v) => Array.from(v).length <= 16, {
      message: "displayName must be 16 characters or fewer.",
    })
    .optional(),
});

const signInBodySchema = z.object({
  titleId: z.string().min(1),
  customId: z.uuid(),
});

// 新規アカウント作成（匿名 / CustomID方式）
// サーバー側で UUIDv4 の customId を発行する。customId は ID+Password 相当の秘密情報。
gameApi.post("/signup", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = signUpBodySchema.safeParse(body);
  if (!parsed.success) {
    return err(c, "INVALID_REQUEST", zodMessage(parsed.error), 400);
  }

  const { titleId, displayName } = parsed.data;
  const db = createDb(c.env.DB);

  const title = await getTitleForAuth(db, titleId);
  if (!title) {
    return err(c, "NOT_FOUND", "Title not found.", 404);
  }
  const apiKeyError = verifyTitleApiKey(c, title);
  if (apiKeyError) return apiKeyError;

  const customId = crypto.randomUUID();
  const email = toCustomIdEmail(customId);
  const password = customId;
  const name = displayName?.trim() || "Player";

  const auth = createAuth(c.env);
  let signUpResult: { token: string | null; user: { id: string; name: string; email: string } };
  try {
    signUpResult = await auth.api.signUpEmail({
      body: { email, password, name },
      headers: c.req.raw.headers,
    });
  } catch (e) {
    console.error("[/api/v1/signup] signUpEmail failed:", e);
    return err(c, "INTERNAL_ERROR", "Failed to create account.", 500);
  }

  if (!signUpResult?.user?.id || !signUpResult.token) {
    return err(c, "INTERNAL_ERROR", "Failed to create account.", 500);
  }

  try {
    const player = await createPlayer(db, {
      userId: signUpResult.user.id,
      titleId,
      displayName: name,
    });

    const { token, expiresAt } = await issueGameToken({
      db,
      secret: c.env.BETTER_AUTH_SECRET,
      sessionToken: signUpResult.token,
      userId: signUpResult.user.id,
      playerId: player.id,
      titleId: player.titleId,
    });

    return ok(c, {
      customId,
      token,
      expiresAt, // epoch ms (JWTのexpと同じ期限)
      player: {
        id: player.id,
        titleId: player.titleId,
        displayName: player.displayName,
        userId: player.userId,
      },
    });
  } catch (e) {
    console.error("[/api/v1/signup] player creation failed:", e);
    return err(c, "INTERNAL_ERROR", "Failed to create player.", 500);
  }
});

// 既存アカウントにログイン（CustomID方式）
gameApi.post("/signin", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = signInBodySchema.safeParse(body);
  if (!parsed.success) {
    return err(c, "INVALID_REQUEST", zodMessage(parsed.error), 400);
  }

  const { titleId, customId } = parsed.data;
  const db = createDb(c.env.DB);

  const title = await getTitleForAuth(db, titleId);
  if (!title) {
    return err(c, "NOT_FOUND", "Title not found.", 404);
  }
  const apiKeyError = verifyTitleApiKey(c, title);
  if (apiKeyError) return apiKeyError;

  const auth = createAuth(c.env);
  let signInResult: { token: string; user: { id: string; name: string; email: string } };
  try {
    signInResult = await auth.api.signInEmail({
      body: {
        email: toCustomIdEmail(customId),
        password: customId,
      },
      headers: c.req.raw.headers,
    });
  } catch (e) {
    // Better Auth は認証失敗時に例外を投げる。資格情報の有無を漏らさない汎用メッセージにする。
    console.error("[/api/v1/signin] signInEmail failed:", e);
    return err(c, "UNAUTHORIZED", "Invalid credentials.", 401);
  }

  if (!signInResult?.user?.id || !signInResult?.token) {
    return err(c, "UNAUTHORIZED", "Invalid credentials.", 401);
  }

  try {
    let player = await findPlayerByUserAndTitle(db, signInResult.user.id, titleId);
    if (!player) {
      // 同一アカウントで別タイトルに初回サインインするケースを許容する（冪等寄りの便宜）。
      player = await createPlayer(db, {
        userId: signInResult.user.id,
        titleId,
        displayName: signInResult.user.name || "Player",
      });
    } else {
      await db
        .update(players)
        .set({ lastLoginAt: Date.now(), updatedAt: Date.now() })
        .where(eq(players.id, player.id))
        .run();
      player = { ...player, lastLoginAt: Date.now(), updatedAt: Date.now() };
    }

    const { token, expiresAt } = await issueGameToken({
      db,
      secret: c.env.BETTER_AUTH_SECRET,
      sessionToken: signInResult.token,
      userId: signInResult.user.id,
      playerId: player.id,
      titleId: player.titleId,
    });

    return ok(c, {
      customId,
      token,
      expiresAt, // epoch ms (JWTのexpと同じ期限)
      player: {
        id: player.id,
        titleId: player.titleId,
        displayName: player.displayName,
        userId: player.userId,
      },
    });
  } catch (e) {
    console.error("[/api/v1/signin] player resolution failed:", e);
    return err(c, "INTERNAL_ERROR", "Failed to sign in.", 500);
  }
});

