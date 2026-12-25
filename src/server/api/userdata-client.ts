import { Hono } from "hono";
import { z } from "zod";
import { and, eq, isNull } from "drizzle-orm";
import { createDb } from "../db";
import { userData, titleData, players, playerBans } from "../db/game-schema";
import { playerAuth, type PlayerAuthEnv } from "../middleware/player-auth";
import { ok, err, zodMessage, isActiveBan } from "./player";

export const userDataApi = new Hono<PlayerAuthEnv>();

const KEY_REGEX = /^[a-zA-Z0-9_\-./]+$/;

const valueSchema = z.string().refine((val) => {
  return Array.from(val).length <= 512;
}, {
  message: "value must be 512 characters or fewer.",
});

const playerQuerySchema = z.object({
  key: z.string().min(1).max(128).regex(KEY_REGEX, "Invalid key format."),
});

const playerPostBodySchema = z.object({
  key: z.string().min(1).max(128).regex(KEY_REGEX, "Invalid key format."),
  value: valueSchema,
});

const titleQuerySchema = z.object({
  key: z.string().min(1).max(128).regex(KEY_REGEX, "Invalid key format."),
});

// ============================================================================
// UserData Client用 (/userdata, /readonly)
// ============================================================================

userDataApi.get("/userdata", playerAuth, async (c) => {
  const parsed = playerQuerySchema.safeParse(c.req.query());
  if (!parsed.success) return err(c, "INVALID_REQUEST", zodMessage(parsed.error), 400);

  const { playerId, titleId } = c.get("playerAuth");
  const { key } = parsed.data;
  const db = createDb(c.env.DB);

  const player = await db.select({ id: players.id }).from(players).where(and(eq(players.id, playerId), eq(players.titleId, titleId))).get();
  if (!player) return err(c, "NOT_FOUND", "Player not found.", 404);

  const nowMs = Date.now();
  const bans = await db.select().from(playerBans).where(and(eq(playerBans.playerId, playerId), isNull(playerBans.revokedAt))).all();
  if (bans.some((b) => isActiveBan(b, nowMs))) return err(c, "FORBIDDEN", "Player is banned.", 403);

  const record = await db.select().from(userData).where(and(eq(userData.playerId, playerId), eq(userData.key, key))).get();
  if (!record || record.readPermission === "Internal") return err(c, "NOT_FOUND", "Data not found.", 404);

  return ok(c, { key: record.key, value: record.value, readPermission: record.readPermission, writePermission: record.writePermission, version: record.version, updatedAt: record.updatedAt });
});

userDataApi.post("/userdata", playerAuth, async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = playerPostBodySchema.safeParse(body ?? {});
  if (!parsed.success) return err(c, "INVALID_REQUEST", zodMessage(parsed.error), 400);

  const { playerId, titleId } = c.get("playerAuth");
  const { key, value } = parsed.data;
  const db = createDb(c.env.DB);

  const player = await db.select({ id: players.id }).from(players).where(and(eq(players.id, playerId), eq(players.titleId, titleId))).get();
  if (!player) return err(c, "NOT_FOUND", "Player not found.", 404);

  const nowMs = Date.now();
  const bans = await db.select().from(playerBans).where(and(eq(playerBans.playerId, playerId), isNull(playerBans.revokedAt))).all();
  if (bans.some((b) => isActiveBan(b, nowMs))) return err(c, "FORBIDDEN", "Player is banned.", 403);

  const existing = await db.select().from(userData).where(and(eq(userData.playerId, playerId), eq(userData.key, key))).get();

  if (existing) {
    if (existing.writePermission !== "Client") return err(c, "FORBIDDEN", "Write permission denied for this key.", 403);
    const nextVersion = existing.version + 1;
    await db.update(userData).set({ value, version: nextVersion, updatedAt: nowMs }).where(eq(userData.id, existing.id)).run();
    return ok(c, { key, value, version: nextVersion, updatedAt: nowMs });
  } else {
    const id = `ud_${crypto.randomUUID().replace(/-/g, "")}`;
    await db.insert(userData).values({ id, playerId, key, value, readPermission: "Private", writePermission: "Client", version: 1, updatedAt: nowMs }).run();
    return ok(c, { key, value, version: 1, updatedAt: nowMs }, 201);
  }
});

userDataApi.get("/readonly", playerAuth, async (c) => {
  const parsed = playerQuerySchema.safeParse(c.req.query());
  if (!parsed.success) return err(c, "INVALID_REQUEST", zodMessage(parsed.error), 400);

  const { playerId, titleId } = c.get("playerAuth");
  const { key } = parsed.data;
  const db = createDb(c.env.DB);

  const player = await db.select({ id: players.id }).from(players).where(and(eq(players.id, playerId), eq(players.titleId, titleId))).get();
  if (!player) return err(c, "NOT_FOUND", "Player not found.", 404);

  const nowMs = Date.now();
  const bans = await db.select().from(playerBans).where(and(eq(playerBans.playerId, playerId), isNull(playerBans.revokedAt))).all();
  if (bans.some((b) => isActiveBan(b, nowMs))) return err(c, "FORBIDDEN", "Player is banned.", 403);

  const record = await db.select().from(userData).where(and(eq(userData.playerId, playerId), eq(userData.key, key))).get();
  if (!record || record.readPermission === "Internal") return err(c, "NOT_FOUND", "Data not found.", 404);

  return ok(c, { key: record.key, value: record.value, readPermission: record.readPermission, writePermission: record.writePermission, version: record.version, updatedAt: record.updatedAt });
});


// ============================================================================
// TitleData Client用 (/titledata, /title_readonly)
// ============================================================================

userDataApi.get("/titledata", playerAuth, async (c) => {
  const parsed = titleQuerySchema.safeParse(c.req.query());
  if (!parsed.success) return err(c, "INVALID_REQUEST", zodMessage(parsed.error), 400);

  const { titleId, playerId } = c.get("playerAuth");
  const { key } = parsed.data;
  const db = createDb(c.env.DB);

  const player = await db.select({ id: players.id }).from(players).where(and(eq(players.id, playerId), eq(players.titleId, titleId))).get();
  if (!player) return err(c, "NOT_FOUND", "Player not found.", 404);

  const record = await db.select().from(titleData).where(and(eq(titleData.titleId, titleId), eq(titleData.key, key))).get();
  if (!record || record.readPermission === "Internal") return err(c, "NOT_FOUND", "Title data not found.", 404);

  return ok(c, { key: record.key, value: record.value, readPermission: record.readPermission, updatedAt: record.updatedAt });
});

userDataApi.get("/title_readonly", playerAuth, async (c) => {
  const parsed = titleQuerySchema.safeParse(c.req.query());
  if (!parsed.success) return err(c, "INVALID_REQUEST", zodMessage(parsed.error), 400);

  const { titleId, playerId } = c.get("playerAuth");
  const { key } = parsed.data;
  const db = createDb(c.env.DB);

  const player = await db.select({ id: players.id }).from(players).where(and(eq(players.id, playerId), eq(players.titleId, titleId))).get();
  if (!player) return err(c, "NOT_FOUND", "Player not found.", 404);

  const record = await db.select().from(titleData).where(and(eq(titleData.titleId, titleId), eq(titleData.key, key))).get();
  if (!record || record.readPermission === "Internal") return err(c, "NOT_FOUND", "Title data not found.", 404);

  return ok(c, { key: record.key, value: record.value, readPermission: record.readPermission, updatedAt: record.updatedAt });
});
