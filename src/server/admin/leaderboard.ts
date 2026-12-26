import { Hono } from "hono";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { type Env } from "../auth";
import { createDb } from "../db";
import { leaderboardDefinitions, leaderboards, players } from "../db/game-schema";
import { requirePermission } from "../middleware/require-permission";

export const leaderboardAdminApi = new Hono<{ Bindings: Env }>();

type DefRow = typeof leaderboardDefinitions.$inferSelect;
type EntryRow = typeof leaderboards.$inferSelect;

function toDefDto(row: DefRow, entryCount?: number) {
  return {
    id: row.id,
    titleId: row.titleId,
    leaderboardName: row.leaderboardName,
    displayName: row.displayName,
    description: row.description ?? "",
    sortOrder: (row.sortOrder === "asc" ? "asc" : "desc") as "asc" | "desc",
    recordMode: (row.recordMode === "append" ? "append" : "best") as "append" | "best",
    seasonKey: row.seasonKey ?? null,
    isArchived: !!row.isArchived,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    entryCount: entryCount ?? 0,
  };
}

function toEntryDto(row: EntryRow, displayName?: string | null) {
  let metadata: unknown = null;
  if (row.metadata) {
    try {
      metadata = JSON.parse(row.metadata);
    } catch {
      metadata = null;
    }
  }
  return {
    id: row.id,
    titleId: row.titleId,
    leaderboardName: row.leaderboardName,
    playerId: row.playerId,
    playerDisplayName: displayName ?? null,
    score: row.score,
    metadata,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function normalizeName(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function isValidName(name: string): boolean {
  // URL/運用上扱いやすいキーに制限（日本語表示名は displayName を使う）
  return /^[a-zA-Z0-9_.-]{1,64}$/.test(name);
}

// 1. ボード定義一覧（閲覧: staff+）
leaderboardAdminApi.get("/boards/:titleId", requirePermission("contents", "read"), async (c) => {
  const titleId = c.req.param("titleId");
  const db = createDb(c.env.DB);

  const defs = await db
    .select()
    .from(leaderboardDefinitions)
    .where(eq(leaderboardDefinitions.titleId, titleId))
    .orderBy(asc(leaderboardDefinitions.leaderboardName))
    .all();

  const counts = await db
    .select({
      leaderboardName: leaderboards.leaderboardName,
      entryCount: sql<number>`count(*)`,
    })
    .from(leaderboards)
    .where(eq(leaderboards.titleId, titleId))
    .groupBy(leaderboards.leaderboardName)
    .all();
  const countMap = new Map(counts.map((r) => [r.leaderboardName, Number(r.entryCount ?? 0)]));

  return c.json({ success: true, boards: defs.map((d) => toDefDto(d, countMap.get(d.leaderboardName) ?? 0)) });
});

// 2. ボード作成（senior+）
leaderboardAdminApi.post("/boards/:titleId", requirePermission("contents", "create"), async (c) => {
  const titleId = c.req.param("titleId");
  const body = await c.req.json<any>().catch(() => null);
  const leaderboardName = normalizeName(body?.leaderboardName);
  const displayName = normalizeName(body?.displayName) || leaderboardName;
  const description = typeof body?.description === "string" ? body.description : "";
  const sortOrder = body?.sortOrder === "asc" ? "asc" : "desc";
  const recordMode = body?.recordMode === "append" ? "append" : "best";
  const seasonKey = typeof body?.seasonKey === "string" && body.seasonKey.trim() ? body.seasonKey.trim() : null;

  if (!leaderboardName) return c.json({ error: "leaderboardName is required" }, 400);
  if (!isValidName(leaderboardName)) {
    return c.json({ error: "leaderboardName must match /^[a-zA-Z0-9_.-]{1,64}$/" }, 400);
  }
  if (!displayName) return c.json({ error: "displayName is required" }, 400);

  const db = createDb(c.env.DB);
  const existing = await db
    .select({ id: leaderboardDefinitions.id })
    .from(leaderboardDefinitions)
    .where(and(eq(leaderboardDefinitions.titleId, titleId), eq(leaderboardDefinitions.leaderboardName, leaderboardName)))
    .get();
  if (existing) return c.json({ error: "Leaderboard already exists" }, 409);

  const now = Date.now();
  const id = `lbd_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  await db.insert(leaderboardDefinitions).values({
    id,
    titleId,
    leaderboardName,
    displayName,
    description,
    sortOrder,
    recordMode,
    seasonKey,
    isArchived: false,
    createdAt: now,
    updatedAt: now,
  }).run();

  return c.json({
    success: true,
    board: { id, titleId, leaderboardName, displayName, description, sortOrder, recordMode, seasonKey, isArchived: false, createdAt: now, updatedAt: now },
  }, 201);
});

// 3. ボード削除（senior+）※定義とエントリを削除
leaderboardAdminApi.delete("/boards/:titleId/:leaderboardName", requirePermission("contents", "delete"), async (c) => {
  const titleId = c.req.param("titleId");
  const leaderboardName = decodeURIComponent(c.req.param("leaderboardName"));
  if (!leaderboardName) return c.json({ error: "leaderboardName is required" }, 400);

  const db = createDb(c.env.DB);
  await db
    .delete(leaderboards)
    .where(and(eq(leaderboards.titleId, titleId), eq(leaderboards.leaderboardName, leaderboardName)))
    .run();
  await db
    .delete(leaderboardDefinitions)
    .where(and(eq(leaderboardDefinitions.titleId, titleId), eq(leaderboardDefinitions.leaderboardName, leaderboardName)))
    .run();
  return c.json({ success: true });
});

// 4. エントリ一覧（閲覧: staff+）
leaderboardAdminApi.get("/entries/:titleId", requirePermission("contents", "read"), async (c) => {
  const titleId = c.req.param("titleId");
  const name = normalizeName(c.req.query("name"));
  const limitRaw = Number(c.req.query("limit") ?? "100");
  const offsetRaw = Number(c.req.query("offset") ?? "0");
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 1), 500) : 100;
  const offset = Number.isFinite(offsetRaw) ? Math.max(Math.floor(offsetRaw), 0) : 0;

  const db = createDb(c.env.DB);

  // sortOrderはボード定義から決める（未指定/未定義ならdesc）
  let sort: "asc" | "desc" = c.req.query("sort") === "asc" ? "asc" : c.req.query("sort") === "desc" ? "desc" : "desc";
  if (name) {
    const def = await db
      .select({ sortOrder: leaderboardDefinitions.sortOrder })
      .from(leaderboardDefinitions)
      .where(and(eq(leaderboardDefinitions.titleId, titleId), eq(leaderboardDefinitions.leaderboardName, name)))
      .get();
    if (def?.sortOrder === "asc" || def?.sortOrder === "desc") sort = def.sortOrder;
    if (c.req.query("sort") === "asc" || c.req.query("sort") === "desc") sort = c.req.query("sort") as "asc" | "desc";
  }

  const where = name
    ? and(eq(leaderboards.titleId, titleId), eq(leaderboards.leaderboardName, name))
    : eq(leaderboards.titleId, titleId);

  const scoreOrder = sort === "asc" ? asc(leaderboards.score) : desc(leaderboards.score);
  // 同点時は updatedAt 昇順（先に到達した方が上位）、最後に id で安定化
  const rows = await db
    .select({
      entry: leaderboards,
      playerDisplayName: players.displayName,
    })
    .from(leaderboards)
    .leftJoin(players, eq(leaderboards.playerId, players.id))
    .where(where)
    .orderBy(scoreOrder, asc(leaderboards.updatedAt), asc(leaderboards.id))
    .limit(limit)
    .offset(offset)
    .all();

  const totalRow = await db
    .select({ count: sql<number>`count(*)` })
    .from(leaderboards)
    .where(where)
    .get();

  return c.json({
    success: true,
    entries: rows.map((r) => toEntryDto(r.entry, r.playerDisplayName)),
    total: totalRow?.count ?? 0,
    limit,
    offset,
    sort,
  });
});

// 5. エントリ登録（APIのみ・senior+）
// - recordMode="best": 1プレイヤー1行。mode=bestなら自己ベストのみ更新、mode=alwaysなら常に上書き
// - recordMode="append": 常に新規行を追加（同一プレイヤー複数行OK）
leaderboardAdminApi.post("/entries/:titleId", requirePermission("contents", "update"), async (c) => {
  const titleId = c.req.param("titleId");
  const body = await c.req.json<any>().catch(() => null);
  const leaderboardName = normalizeName(body?.leaderboardName);
  const playerId = normalizeName(body?.playerId);
  const score = Number(body?.score);
  const mode = body?.mode === "always" ? "always" : "best";

  if (!leaderboardName) return c.json({ error: "leaderboardName is required" }, 400);
  if (!playerId) return c.json({ error: "playerId is required" }, 400);
  if (!Number.isFinite(score) || !Number.isInteger(score)) {
    return c.json({ error: "score must be an integer" }, 400);
  }

  let metadata: string | null = null;
  if (body?.metadata !== undefined && body?.metadata !== null) {
    try {
      metadata = JSON.stringify(body.metadata);
    } catch {
      return c.json({ error: "metadata must be JSON-serializable" }, 400);
    }
  }

  const db = createDb(c.env.DB);

  const def = await db
    .select()
    .from(leaderboardDefinitions)
    .where(and(eq(leaderboardDefinitions.titleId, titleId), eq(leaderboardDefinitions.leaderboardName, leaderboardName)))
    .get();
  if (!def) return c.json({ error: "Leaderboard definition not found" }, 404);

  const player = await db
    .select({ id: players.id, titleId: players.titleId })
    .from(players)
    .where(eq(players.id, playerId))
    .get();
  if (!player) return c.json({ error: "Player not found" }, 404);
  if (player.titleId !== titleId) return c.json({ error: "Player does not belong to this title" }, 400);

  const now = Date.now();
  const sortOrder = def.sortOrder === "asc" ? "asc" : "desc";

  if (def.recordMode === "append") {
    const id = `lb_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    await db.insert(leaderboards).values({
      id,
      titleId,
      leaderboardName,
      playerId,
      score,
      metadata,
      createdAt: now,
      updatedAt: now,
    }).run();
    return c.json({ success: true, id, created: true, mode: "append" }, 201);
  }

  const existing = await db
    .select()
    .from(leaderboards)
    .where(
      and(
        eq(leaderboards.titleId, titleId),
        eq(leaderboards.leaderboardName, leaderboardName),
        eq(leaderboards.playerId, playerId),
      ),
    )
    .get();

  if (existing) {
    if (mode === "best") {
      const isBetter = sortOrder === "asc" ? score < existing.score : score > existing.score;
      if (!isBetter) {
        return c.json({
          success: true,
          id: existing.id,
          updated: false,
          skipped: true,
          reason: "Score is not better than current best.",
          currentScore: existing.score,
        });
      }
    }
    await db
      .update(leaderboards)
      .set({ score, metadata, updatedAt: now })
      .where(eq(leaderboards.id, existing.id))
      .run();
    return c.json({ success: true, id: existing.id, updated: true, skipped: false });
  }

  const id = `lb_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  await db.insert(leaderboards).values({
    id,
    titleId,
    leaderboardName,
    playerId,
    score,
    metadata,
    createdAt: now,
    updatedAt: now,
  }).run();

  return c.json({ success: true, id, updated: false, skipped: false, created: true });
});

// 6. エントリ削除（APIのみ・senior+）
leaderboardAdminApi.delete("/entries/:entryId", requirePermission("contents", "delete"), async (c) => {
  const entryId = c.req.param("entryId");
  const db = createDb(c.env.DB);
  const existing = await db.select({ id: leaderboards.id }).from(leaderboards).where(eq(leaderboards.id, entryId)).get();
  if (!existing) return c.json({ error: "Entry not found" }, 404);
  await db.delete(leaderboards).where(eq(leaderboards.id, entryId)).run();
  return c.json({ success: true });
});
