import { Hono } from "hono";
import { z } from "zod";
import { createDb } from "../db";
import { playerAuth, type PlayerAuthEnv } from "../middleware/player-auth";
import { drawLottery } from "../services/gacha";
import { err, ok, zodMessage } from "./player";

export const gachaApi = new Hono<PlayerAuthEnv>();

const drawLotteryBodySchema = z.object({
  gachaKey: z.string().min(1).max(128),
  pullCount: z.number().int().positive().max(100),
  idempotencyKey: z.string().min(8).max(128),
});

// Player-facing gacha draw endpoint (server-authoritative).
// - Uses authenticated player/title from token (never trusts client playerId/titleId)
// - Server performs draw + currency consume + inventory grant + logs atomically
// - Returns only result
// - Idempotent by idempotencyKey (safe to retry)
gachaApi.post("/draw_lottery", playerAuth, async (c) => {
  const parsed = drawLotteryBodySchema.safeParse(await c.req.json().catch(() => undefined));
  if (!parsed.success) {
    return err(c, "INVALID_REQUEST", zodMessage(parsed.error), 400);
  }

  const auth = c.get("playerAuth");
  const db = createDb(c.env.DB);

  try {
    const result = await drawLottery(
      db,
      {
        userId: auth.sub,
        playerId: auth.playerId,
        titleId: auth.titleId,
        gachaKey: parsed.data.gachaKey,
        pullCount: parsed.data.pullCount,
        idempotencyKey: parsed.data.idempotencyKey,
      },
      c.env.CACHE,
    );

    return ok(c, {
      idempotentReplay: result.idempotentReplay,
      drawId: result.drawId,
      gachaKey: result.gachaKey,
      pullCount: result.pullCount,
      currencyCode: result.currencyCode,
      costAmount: result.costAmount,
      prizes: result.prizes,
      balance: result.balance,
      pity: result.pity,
    });
  } catch (e: any) {
    const msg = String(e?.message ?? "draw failed");
    if (msg.includes("not found")) return err(c, "NOT_FOUND", msg, 404);
    if (msg.includes("insufficient")) return err(c, "CONFLICT", msg, 409);
    if (msg.includes("inactive") || msg.includes("unsupported") || msg.includes("invalid") || msg.includes("free_only")) {
      return err(c, "INVALID_REQUEST", msg, 400);
    }
    console.error("draw_lottery error:", e);
    return err(c, "INTERNAL_ERROR", "Failed to draw lottery.", 500);
  }
});
