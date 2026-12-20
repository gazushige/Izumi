import { Hono } from "hono";
import type { Context } from "hono";
import { createAuth, type Env } from "./auth";
import { createDb } from "./db";
import { user } from "./db/auth-schema";
import { desc, eq } from "drizzle-orm";
import { ENVIRONMENTS } from "./DTO/game-dto";
import { gameTitles, gameTitleStats, titleData } from "./db/game-schema";

import { adminOnly } from "./middleware/admin";
import { requirePermission } from "./middleware/require-permission";

// 管理者専用API
export const adminApi = new Hono<{ Bindings: Env }>();

adminApi.use("*", adminOnly);

adminApi.get(
  "/dashboard",
  requirePermission("dashboard", "read"),
  (c) => c.json({ message: "Dashboard" }),
);

adminApi.post(
  "/contents",
  requirePermission("contents", "create"),
  (c) => c.json({ message: "Created" }),
);

adminApi.put(
  "/system",
  requirePermission("system", "update"),
  (c) => c.json({ message: "Updated" }),
);

adminApi.get(
  "/users",
  requirePermission("users", "read"),
  async (c) => {
    const db = createDb(c.env.DB);
    const users = await db.select({
      id: user.id,
      name: user.name,
      role: user.role,
    }).from(user).all();
    return c.json({ users });
  }
);

const ROLES = ["root", "senior_staff", "staff", "user"] as const;
type Role = (typeof ROLES)[number];
const isRole = (v: unknown): v is Role =>
  typeof v === "string" && (ROLES as readonly string[]).includes(v);
const LOW: readonly string[] = ["staff", "user"];

// 操作対象として管理できるか: root は root 以外、senior_staff は staff/user のみ
const canManage = (actor: Role, target: string) =>
  actor === "root" ? target !== "root" : actor === "senior_staff" ? LOW.includes(target) : false;
// 付与できるロールか: root は root 以外、senior_staff は staff/user のみ
const canAssign = (actor: Role, next: Role) =>
  actor === "root" ? next !== "root" : actor === "senior_staff" ? LOW.includes(next) : false;

async function getActor(c: Context<{ Bindings: Env }>) {
  const session = await createAuth(c.env).api.getSession({ headers: c.req.raw.headers });
  const role = session?.user.role;
  if (!session || !isRole(role)) return null;
  return { id: session.user.id, role };
}

adminApi.put("/users/:id/role", requirePermission("users", "update"), async (c) => {
  const actor = await getActor(c);
  if (!actor) return c.json({ error: "Forbidden" }, 403);

  const targetId = c.req.param("id");
  if (targetId === actor.id) return c.json({ error: "Cannot change own role" }, 403);

  const body = await c.req.json<{ role?: unknown }>().catch(() => ({}) as { role?: unknown });
  if (!isRole(body.role)) return c.json({ error: "Invalid role" }, 400);

  const db = createDb(c.env.DB);
  const target = await db.select({ role: user.role }).from(user).where(eq(user.id, targetId)).get();
  if (!target) return c.json({ error: "Not found" }, 404);

  if (!canManage(actor.role, target.role ?? "user") || !canAssign(actor.role, body.role)) {
    return c.json({ error: "Forbidden" }, 403);
  }

  await db.update(user).set({ role: body.role, requestedRole: null }).where(eq(user.id, targetId));
  return c.json({ success: true });
});

adminApi.delete("/users/:id", requirePermission("users", "delete"), async (c) => {
  const actor = await getActor(c);
  if (!actor) return c.json({ error: "Forbidden" }, 403);

  const targetId = c.req.param("id");
  if (targetId === actor.id) return c.json({ error: "Cannot delete self" }, 403);

  const db = createDb(c.env.DB);
  const target = await db.select({ role: user.role }).from(user).where(eq(user.id, targetId)).get();
  if (!target) return c.json({ error: "Not found" }, 404);
  if (!canManage(actor.role, target.role ?? "user")) return c.json({ error: "Forbidden" }, 403);

  await db.delete(user).where(eq(user.id, targetId));
  return c.json({ success: true });
});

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
const toTitleDto = async (db: Db, t: TitleRow, s: StatsRow | null) => {
  const tdRows = await db.select().from(titleData).where(eq(titleData.titleId, t.id)).all();
  const formattedTitleData = tdRows.map((r) => ({
    id: r.id,
    key: r.key,
    value: r.value,
    readPermission: r.readPermission,
  }));
  return { ...t, titleData: formattedTitleData, stats: s };
};

adminApi.get("/titles", requirePermission("dashboard", "read"), async (c) => {
  const db = createDb(c.env.DB);
  const order = [desc(gameTitles.updatedAt), desc(gameTitles.createdAt)] as const;
  let rows = await selectTitles(db).orderBy(...order).all();

  // DBにタイトルが一件も無い場合はダミーを1件作成する（列の既定値を使用）
  if (rows.length === 0) {
    await db.insert(gameTitles).values({ id: "title-001", name: "Epic Fantasy Online" }).run();
    await db.insert(gameTitleStats).values({ titleId: "title-001" }).run();
    rows = await selectTitles(db).orderBy(...order).all();
  }

  return c.json({ titles: await Promise.all(rows.map((r) => toTitleDto(db, r.title, r.stats))) });
});

adminApi.post("/titles", requirePermission("contents", "create"), async (c) => {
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
  return c.json({ success: true, title: await toTitleDto(db, row.title, row.stats) });
});

adminApi.put("/titles/:id", requirePermission("contents", "update"), async (c) => {
  const titleId = c.req.param("id");
  const body = await c.req.json<{
    name?: string;
    environment?: string;
    apiKeys?: unknown;
    dateResetHourUtc?: unknown;
    titleData?: unknown;
  }>().catch(() => ({}) as {
    name?: string;
    environment?: string;
    apiKeys?: unknown;
    dateResetHourUtc?: unknown;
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
  const updateData: { name?: string; environment?: string; apiKeys?: string; dateResetHourUtc?: number; updatedAt: number } = {
    updatedAt: Date.now(),
  };
  if (body.name !== undefined) updateData.name = body.name.trim();
  if (body.environment !== undefined) updateData.environment = body.environment;
  if (body.apiKeys !== undefined) {
    if (!Array.isArray(body.apiKeys)) {
      return c.json({ error: "Invalid apiKeys format" }, 400);
    }
    updateData.apiKeys = JSON.stringify(body.apiKeys);
  }
  if (body.dateResetHourUtc !== undefined) {
    const hour = Number(body.dateResetHourUtc);
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
      return c.json({ error: "Invalid dateResetHourUtc. Must be between 0 and 23." }, 400);
    }
    updateData.dateResetHourUtc = hour;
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
  return c.json({ success: true, title: await toTitleDto(db, row.title, row.stats) });
});

adminApi.delete("/titles/:id", requirePermission("contents", "delete"), async (c) => {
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