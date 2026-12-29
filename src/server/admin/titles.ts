import { Hono } from "hono";
import type { Env } from "../auth";
import { getActor, type Role } from "./admin-shared";
// import { titlesApi, getActor, type Role } from "./admin"; は削除

export const titlesApi = new Hono<{ Bindings: Env }>();

import { z } from "zod";

import { createDb } from "../db";

import { desc, eq } from "drizzle-orm";
import { ENVIRONMENTS } from "../DTO/game-dto";
import { gameTitles, gameTitleStats, titleData } from "../db/game-schema";

import { requirePermission } from "../middleware/require-permission";

// タイトル管理API
type Db = ReturnType<typeof createDb>;
type TitleRow = typeof gameTitles.$inferSelect;
type StatsRow = typeof gameTitleStats.$inferSelect;

// タイトル設定と統計を LEFT JOIN で取得（統計行が無いタイトルも返す）
const selectTitles = (db: Db) =>
  db
    .select({ title: gameTitles, stats: gameTitleStats })
    .from(gameTitles)
    .leftJoin(gameTitleStats, eq(gameTitleStats.titleId, gameTitles.id));

// 設定(GameTitleDTO)と統計(GameTitleStatsDTO)を分けたまま返す。
// 統計行がまだ無い（未計測の）タイトルは stats: null とする
const toTitleDto = async (db: Db, t: TitleRow, s: StatsRow | null, showKeys: boolean) => {
  const tdRows = await db.select().from(titleData).where(eq(titleData.titleId, t.id)).all();
  const formattedTitleData = tdRows.map((r) => ({
    id: r.id,
    key: r.key,
    value: r.value,
    readPermission: r.readPermission,
  }));
  return { ...t, apiKeys: showKeys ? t.apiKeys : "[]", titleData: formattedTitleData, stats: s };
};


titlesApi.get("/titles", requirePermission("dashboard", "read"), async (c) => {
  const db = createDb(c.env.DB);
  const order = [desc(gameTitles.updatedAt), desc(gameTitles.createdAt)] as const;
  let rows = await selectTitles(db).orderBy(...order).all();
  const showKeys = canManageKeys((await getActor(c))?.role);
  return c.json({ titles: await Promise.all(rows.map((r) => toTitleDto(db, r.title, r.stats,showKeys))) });
});

titlesApi.post("/titles", requirePermission("contents", "create"), async (c) => {
  const body = await c.req.json<{ name?: string }>().catch(() => ({}) as { name?: string });
  const name = body.name?.trim();
  if (!name) return c.json({ error: "Title name is required" }, 400);

  const db = createDb(c.env.DB);
  const countRes = await db.select({ count: gameTitles.id }).from(gameTitles).all();
  const newId = `title-${String(countRes.length + 1).padStart(3, "0")}`;

  // environment / masterVersion / 日時は列の既定値を使う
  await db.insert(gameTitles).values({ id: newId, name }).run();
  await db.insert(gameTitleStats).values({ titleId: newId }).run();

  const row = await selectTitles(db).where(eq(gameTitles.id, newId)).get();
  if (!row) return c.json({ error: "Failed to create title" }, 500);
  const showKeys = canManageKeys((await getActor(c))?.role);
  return c.json({ success: true, title: await toTitleDto(db, row.title, row.stats,showKeys) });
});

const canManageKeys = (role?: Role) => role === "root" || role === "senior_staff";

const apiKeysSchema = z.array(z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1),
  role: z.enum(["senior", "staff", "user"]),
  expiry: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  secretKey: z.string().min(30),
}));


titlesApi.put("/titles/:id", requirePermission("contents", "update"), async (c) => {
  const titleId = c.req.param("id");
  const body = await c.req.json<{
    name?: string;
    environment?: string;
    apiKeys?: unknown;
    dateResetHourUtc?: unknown;
    maxPlayers?: unknown;
    maxInventorySlotsPerPlayer?: unknown;
    titleData?: unknown;
  }>().catch(() => ({}) as {
    name?: string;
    environment?: string;
    apiKeys?: unknown;
    dateResetHourUtc?: unknown;
    maxPlayers?: unknown;
    maxInventorySlotsPerPlayer?: unknown;
    titleData?: unknown;
  });
  const env = body.environment;
  if (env !== undefined && !(ENVIRONMENTS as readonly string[]).includes(env)) {
    return c.json({ error: "Invalid environment" }, 400);
  }

  const db = createDb(c.env.DB);
  const existing = await db.select().from(gameTitles).where(eq(gameTitles.id, titleId)).get();
  if (!existing) return c.json({ error: "Title not found" }, 404);

  // 日時は epoch ms の number で扱う（スキーマが mode: "number" のため）
  const updateData: { name?: string; environment?: string; apiKeys?: string; dateResetHourUtc?: number; maxPlayers?: number; maxInventorySlotsPerPlayer?: number; updatedAt: number } = {
    updatedAt: Date.now(),
  };
  if (body.name !== undefined) updateData.name = body.name.trim();
  if (body.environment !== undefined) updateData.environment = body.environment;
  if (body.apiKeys !== undefined) {
  const actor = await getActor(c);
  if (!actor || !canManageKeys(actor.role)) return c.json({ error: "Forbidden" }, 403);
  const parsed = apiKeysSchema.safeParse(body.apiKeys);
  if (!parsed.success) return c.json({ error: "Invalid apiKeys format" }, 400);
  updateData.apiKeys = JSON.stringify(parsed.data);
}
  if (body.dateResetHourUtc !== undefined) {
    const hour = Number(body.dateResetHourUtc);
    if (!Number.isInteger(hour) || hour < -23 || hour > 23) {
      return c.json({ error: "Invalid dateResetHourUtc. Must be an integer between -23 and 23." }, 400);
    }
    updateData.dateResetHourUtc = hour;
  }
  if (body.maxPlayers !== undefined) {
    const maxPlayers = Number(body.maxPlayers);
    if (!Number.isInteger(maxPlayers) || maxPlayers < 1 || maxPlayers > 1000) {
      return c.json({ error: "Invalid maxPlayers. Must be an integer between 1 and 1000." }, 400);
    }
    updateData.maxPlayers = maxPlayers;
  }
  if (body.maxInventorySlotsPerPlayer !== undefined) {
    const v = Number(body.maxInventorySlotsPerPlayer);
    if (!Number.isInteger(v) || v < 1 || v > 100000) {
      return c.json({ error: "Invalid maxInventorySlotsPerPlayer. Must be an integer between 1 and 100000." }, 400);
    }
    updateData.maxInventorySlotsPerPlayer = v;
  }

  await db.update(gameTitles).set(updateData).where(eq(gameTitles.id, titleId)).run();

  // titleData の同期処理
  if (body.titleData !== undefined) {
    if (!Array.isArray(body.titleData)) {
      return c.json({ error: "Invalid titleData format" }, 400);
    }

    // 既存の titleData を取得して差分更新 or 全入れ替え
    // 確実かつシンプルに、既存を全削除して一括挿入（トランザクション）
    await db.delete(titleData).where(eq(titleData.titleId, titleId)).run();

    for (const item of body.titleData) {
      if (!item || typeof item !== "object") continue;
      const td = item as { id?: string; key?: string; value?: string; readPermission?: string };
      const key = td.key?.trim();
      if (!key) continue;
      const value = typeof td.value === "string" ? td.value : JSON.stringify(td.value ?? {});
      const readPermission = td.readPermission === "ReadOnly" || td.readPermission === "Internal" ? td.readPermission : "Public";
      const id = td.id || `td_${Math.random().toString(36).substring(2, 9)}`;

      await db.insert(titleData).values({
        id,
        titleId,
        key,
        value,
        readPermission,
      }).run();
    }
  }

  const row = await selectTitles(db).where(eq(gameTitles.id, titleId)).get();
  if (!row) return c.json({ error: "Title not found" }, 404);
  const showKeys = canManageKeys((await getActor(c))?.role);
  return c.json({ success: true, title: await toTitleDto(db, row.title, row.stats,showKeys) });
});

titlesApi.delete("/titles/:id", requirePermission("contents", "delete"), async (c) => {
  const actor = await getActor(c);
  if (!actor || actor.role !== "root") {
    return c.json({ error: "Forbidden. Only root admin can delete titles." }, 403);
  }

  const titleId = c.req.param("id");
  const db = createDb(c.env.DB);

  const allTitles = await db.select({ id: gameTitles.id }).from(gameTitles).all();
  if (allTitles.length <= 1) {
    return c.json({ error: "Cannot delete the last remaining title." }, 400);
  }

  // 外部キーの cascade に頼らず、統計も明示的に削除する
  await db.delete(gameTitleStats).where(eq(gameTitleStats.titleId, titleId)).run();
  await db.delete(gameTitles).where(eq(gameTitles.id, titleId)).run();
  return c.json({ success: true });
});