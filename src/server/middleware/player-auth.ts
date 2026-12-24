import type { MiddlewareHandler } from "hono";
import { verify } from "hono/jwt";
import type { Env } from "../auth";

export type GameTokenPayload = {
  sub: string; // Better Auth user id
  playerId: string;
  titleId: string;
  sid: string;
  iat: number;
  exp: number;
};

export type PlayerAuthEnv = {
  Bindings: Env;
  Variables: {
    playerAuth: GameTokenPayload;
  };
};

function unauthorized(message = "Unauthorized.") {
  return {
    success: false as const,
    error: { code: "UNAUTHORIZED", message },
  };
}

/**
 * プレイヤー向けゲームAPI用のBearer認証。
 * signup/signin が発行するゲームJWTを検証し、playerId/titleId をコンテキストに載せる。
 * 対象プレイヤーはトークンから特定し、リクエストボディのIDを認可根拠にしない。
 */
export const playerAuth: MiddlewareHandler<PlayerAuthEnv> = async (c, next) => {
  const authz = c.req.header("authorization");
  const match = authz?.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();
  if (!token) {
    return c.json(unauthorized("Bearer token required."), 401);
  }

  try {
    const payload = await verify(token, c.env.BETTER_AUTH_SECRET, "HS256");
    // 必須クレームの形を確認（verifyは署名/expのみ保証）
    if (
      typeof payload.sub !== "string" ||
      typeof payload.playerId !== "string" ||
      typeof payload.titleId !== "string" ||
      typeof payload.sid !== "string"
    ) {
      return c.json(unauthorized("Invalid token."), 401);
    }

    c.set("playerAuth", {
      sub: payload.sub,
      playerId: payload.playerId,
      titleId: payload.titleId,
      sid: payload.sid,
      iat: typeof payload.iat === "number" ? payload.iat : 0,
      exp: typeof payload.exp === "number" ? payload.exp : 0,
    });
    await next();
  } catch {
    // 署名不正・期限切れなど。詳細は漏らさない。
    return c.json(unauthorized("Invalid or expired token."), 401);
  }
};
