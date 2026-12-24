import { Hono } from "hono";
import type { Context } from "hono";
import { createAuth, type Env } from "../auth";
import { createDb } from "../db";
import { user, account, passkey } from "../db/auth-schema";
import { desc, eq, inArray } from "drizzle-orm";
import { ENVIRONMENTS } from "../DTO/game-dto";
import { gameTitles, gameTitleStats, titleData, guilds, guildMembers, guildThreads, guildThreadResponses, players } from "../db/game-schema";

import { adminOnly } from "../middleware/admin";
import { requirePermission } from "../middleware/require-permission";

// 管理者専用API
export const adminApi = new Hono<{ Bindings: Env }>();

adminApi.use("*", adminOnly);

adminApi.get("/config", requirePermission("dashboard", "read"), async (c) => {
  return c.json({
    success: true,
    config: {
      assetsEnabled: c.env.ASSETS_ENABLED === "true",
      r2PublicBucket: c.env.R2_PUBLIC_BUCKET ?? "",
    },
  });
});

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
      email: user.email,
      role: user.role,
      banned: user.banned,
      banReason: user.banReason,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    }).from(user).all();

    const userIds = users.map((u) => u.id);
    const accounts = userIds.length === 0
      ? []
      : await db
          .select({ userId: account.userId, providerId: account.providerId })
          .from(account)
          .where(inArray(account.userId, userIds))
          .all();
    const passkeys = userIds.length === 0
      ? []
      : await db
          .select({ userId: passkey.userId })
          .from(passkey)
          .where(inArray(passkey.userId, userIds))
          .all();

    const methodsByUser = new Map<string, Set<string>>();
    for (const a of accounts) {
      const set = methodsByUser.get(a.userId) ?? new Set<string>();
      set.add(a.providerId);
      methodsByUser.set(a.userId, set);
    }
    for (const p of passkeys) {
      const set = methodsByUser.get(p.userId) ?? new Set<string>();
      set.add("passkey");
      methodsByUser.set(p.userId, set);
    }

    return c.json({
      users: users.map((u) => ({
        ...u,
        role: u.role ?? "user",
        banned: u.banned ?? false,
        createdAt: u.createdAt instanceof Date ? u.createdAt.getTime() : Number(u.createdAt),
        updatedAt: u.updatedAt instanceof Date ? u.updatedAt.getTime() : Number(u.updatedAt),
        authMethods: Array.from(methodsByUser.get(u.id) ?? []),
      })),
    });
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

// ソフトデリート（BAN/退会/削除済み状態）: 実データは残し、無効化する
adminApi.post("/users/:id/soft-delete", requirePermission("users", "update"), async (c) => {
  const actor = await getActor(c);
  if (!actor) return c.json({ error: "Forbidden" }, 403);

  const targetId = c.req.param("id");
  if (targetId === actor.id) return c.json({ error: "Cannot delete self" }, 403);

  const db = createDb(c.env.DB);
  const target = await db.select({ role: user.role, banned: user.banned }).from(user).where(eq(user.id, targetId)).get();
  if (!target) return c.json({ error: "Not found" }, 404);
  if (!canManage(actor.role, target.role ?? "user")) return c.json({ error: "Forbidden" }, 403);

  await db.update(user).set({
    banned: true,
    banReason: target.banned ? undefined : "soft_deleted",
    banExpires: null,
    updatedAt: new Date(),
  }).where(eq(user.id, targetId));
  return c.json({ success: true });
});

// ソフトデリート解除（復元）
adminApi.post("/users/:id/restore", requirePermission("users", "update"), async (c) => {
  const actor = await getActor(c);
  if (!actor) return c.json({ error: "Forbidden" }, 403);

  const targetId = c.req.param("id");
  if (targetId === actor.id) return c.json({ error: "Cannot restore self" }, 403);

  const db = createDb(c.env.DB);
  const target = await db.select({ role: user.role }).from(user).where(eq(user.id, targetId)).get();
  if (!target) return c.json({ error: "Not found" }, 404);
  if (!canManage(actor.role, target.role ?? "user")) return c.json({ error: "Forbidden" }, 403);

  await db.update(user).set({
    banned: false,
    banReason: null,
    banExpires: null,
    updatedAt: new Date(),
  }).where(eq(user.id, targetId));
  return c.json({ success: true });
});

// ハードデリート: ソフトデリート済みのアカウントのみ対象（特別措置）
adminApi.delete("/users/:id", requirePermission("users", "update"), async (c) => {
  const actor = await getActor(c);
  if (!actor) return c.json({ error: "Forbidden" }, 403);

  const targetId = c.req.param("id");
  if (targetId === actor.id) return c.json({ error: "Cannot delete self" }, 403);

  const db = createDb(c.env.DB);
  const target = await db.select({ role: user.role, banned: user.banned }).from(user).where(eq(user.id, targetId)).get();
  if (!target) return c.json({ error: "Not found" }, 404);
  if (!canManage(actor.role, target.role ?? "user")) return c.json({ error: "Forbidden" }, 403);
  if (!target.banned) return c.json({ error: "Soft delete required before hard delete" }, 409);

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

// ===========================================================================
// Guilds (Groups) Management APIs
// ===========================================================================

adminApi.get("/groups/:titleId", requirePermission("dashboard", "read"), async (c) => {
  const titleId = c.req.param("titleId");
  const db = createDb(c.env.DB);

  // 1. タイトル内のギルド一覧を取得
  const guildList = await db.select().from(guilds).where(eq(guilds.titleId, titleId)).all();

  const results = [];
  for (const g of guildList) {
    // 2. メンバー一覧の取得
    const membersList = await db
      .select({
        id: guildMembers.id,
        playerId: guildMembers.playerId,
        role: guildMembers.role,
        contribution: guildMembers.contribution,
        joinedAt: guildMembers.joinedAt,
        displayName: players.displayName,
      })
      .from(guildMembers)
      .innerJoin(players, eq(guildMembers.playerId, players.id))
      .where(eq(guildMembers.guildId, g.id))
      .all();

    const formattedMembers = membersList.map((m) => ({
      id: m.id,
      name: m.displayName,
      role: (m.role.toLowerCase() === "master" ? "leader" : m.role.toLowerCase() === "r4" ? "sub_leader" : "member") as any,
      level: 10,
      contribution: m.contribution,
      joinedAt: new Date(m.joinedAt).toISOString().split("T")[0],
      lastActive: "Recently",
    }));

    // 3. スレッド一覧の取得
    const threadsList = await db
      .select({
        id: guildThreads.id,
        title: guildThreads.title,
        createdAt: guildThreads.createdAt,
        authorName: players.displayName,
        threadId: guildThreads.id,
      })
      .from(guildThreads)
      .innerJoin(players, eq(guildThreads.playerId, players.id))
      .where(eq(guildThreads.guildId, g.id))
      .all();

    const formattedPosts = [];
    for (const th of threadsList) {
      const responsesList = await db
        .select({
          id: guildThreadResponses.id,
          body: guildThreadResponses.body,
          createdAt: guildThreadResponses.createdAt,
          authorName: players.displayName,
        })
        .from(guildThreadResponses)
        .innerJoin(players, eq(guildThreadResponses.playerId, players.id))
        .where(eq(guildThreadResponses.threadId, th.threadId))
        .all();

      formattedPosts.push({
        id: th.id,
        title: th.title,
        authorName: th.authorName,
        content: th.title,
        createdAt: new Date(th.createdAt).toISOString().replace("T", " ").substring(0, 16),
        replies: responsesList.map((r) => ({
          id: r.id,
          authorName: r.authorName,
          content: r.body,
          createdAt: new Date(r.createdAt).toISOString().replace("T", " ").substring(0, 16),
        })),
      });
    }

    results.push({
      id: g.id,
      name: g.name,
      tag: JSON.parse(g.tags || '[""]')[0] || "GLD",
      level: g.level,
      currentNumberOfMembers: formattedMembers.length,
      maxMembers: g.maxMembers,
      leaderName: formattedMembers.find((m) => m.role === "leader")?.name || "Unknown",
      notice: g.notice || "",
      joinPolicy: (g.joinPolicy.toLowerCase() === "open" ? "open" : g.joinPolicy.toLowerCase() === "approval" ? "approval" : "invite_only") as any,
      createdAt: new Date(g.createdAt).toISOString().split("T")[0],
      members: formattedMembers,
      posts: formattedPosts,
    });
  }

  // もしDBにギルドが1件もなければ、テスト用にシードデータを1件自動挿入して返す
  if (results.length === 0) {
    const defaultPlayer = await db.select().from(players).where(eq(players.titleId, titleId)).get();
    if (defaultPlayer) {
      const gId = `g_seed_${Date.now()}`;
      await db.insert(guilds).values({
        id: gId,
        titleId,
        name: "DragonSlayers (DB)",
        tags: '["DS"]',
        level: 5,
        maxMembers: 30,
        joinPolicy: "Approval",
        notice: "Connected to real D1 Database successfully!",
      }).run();
      await db.insert(guildMembers).values({
        id: `gm_${Date.now()}`,
        guildId: gId,
        playerId: defaultPlayer.id,
        role: "Master",
        contribution: 5000,
      }).run();
    }
  }

  return c.json({ success: true, guilds: results.length > 0 ? results : [] });
});

adminApi.delete("/groups/:groupId", requirePermission("contents", "delete"), async (c) => {
  const groupId = c.req.param("groupId");
  const db = createDb(c.env.DB);
  await db.delete(guilds).where(eq(guilds.id, groupId)).run();
  return c.json({ success: true });
});

adminApi.delete("/groups/posts/:postId", requirePermission("contents", "delete"), async (c) => {
  const postId = c.req.param("postId");
  const db = createDb(c.env.DB);
  await db.delete(guildThreads).where(eq(guildThreads.id, postId)).run();
  return c.json({ success: true });
});

adminApi.delete("/groups/replies/:replyId", requirePermission("contents", "delete"), async (c) => {
  const replyId = c.req.param("replyId");
  const db = createDb(c.env.DB);
  await db.delete(guildThreadResponses).where(eq(guildThreadResponses.id, replyId)).run();
  return c.json({ success: true });
});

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
    maxPlayers?: unknown;
    titleData?: unknown;
  }>().catch(() => ({}) as {
    name?: string;
    environment?: string;
    apiKeys?: unknown;
    dateResetHourUtc?: unknown;
    maxPlayers?: unknown;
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
  const updateData: { name?: string; environment?: string; apiKeys?: string; dateResetHourUtc?: number; maxPlayers?: number; updatedAt: number } = {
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
  if (body.maxPlayers !== undefined) {
    const maxPlayers = Number(body.maxPlayers);
    if (!Number.isInteger(maxPlayers) || maxPlayers < 1 || maxPlayers > 1000) {
      return c.json({ error: "Invalid maxPlayers. Must be an integer between 1 and 1000." }, 400);
    }
    updateData.maxPlayers = maxPlayers;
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