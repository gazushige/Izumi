import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { createDb } from "../db";
import { gameTitles } from "../db/game-schema";
import type { Env } from "../auth";
import { err, ok, verifyTitleApiKeyForRequest } from "./player";

/**
 * タイトル公開API（プレイヤートークン不要、x-api-key認証）
 * - タイトルにAPIキーが設定されていない場合はAPIキー認証をパス（既存挙動に合わせる）
 */
export const titlePublicApi = new Hono<{ Bindings: Env }>();

function getAdjustedGameDate(nowMs: number, dateResetHourUtc: number): string {
  // dateResetHourUtc 時に日付が切り替わるため、現在時刻からその時間分を引いたUTC日付を「ゲーム内日付」とする
  const adjusted = new Date(nowMs - dateResetHourUtc * 60 * 60 * 1000);
  return adjusted.toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
}

// GET /api/v1/client/titles/:titleId/game-date
// 現在の「切り替え調整後の日付」を返す（ログインボーナス/期間限定イベント用）
titlePublicApi.get("/titles/:titleId/game-date", async (c) => {
  const titleId = c.req.param("titleId");

  const apiKeyError = await verifyTitleApiKeyForRequest(c, titleId);
  if (apiKeyError) return apiKeyError;

  const db = createDb(c.env.DB);
  const title = await db
    .select({
      id: gameTitles.id,
      dateResetHourUtc: gameTitles.dateResetHourUtc,
    })
    .from(gameTitles)
    .where(eq(gameTitles.id, titleId))
    .get();

  if (!title) {
    return err(c, "NOT_FOUND", "Title not found.", 404);
  }

  const nowMs = Date.now();
  const gameDate = getAdjustedGameDate(nowMs, title.dateResetHourUtc ?? 0);

  return ok(c, {
    titleId: title.id,
    dateResetHourUtc: title.dateResetHourUtc ?? 0,
    gameDate,
    calculatedAt: nowMs,
  });
});
