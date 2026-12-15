import { Hono } from "hono";
import type { Context } from "hono";
import { createAuth, type Env } from "./auth";
import { createDb } from "./db";
import { user } from "./db/auth-schema";
import { gameTitles } from "./db/game-schema";
import { desc, eq } from "drizzle-orm";

import { adminOnly } from "./middleware/admin";
import { requirePermission } from "./middleware/require-permission";

const app = new Hono<{ Bindings: Env }>();

// ルートユーザー自動シード用ミドルウェア / フック
let rootEnsured = false; // isolate 単位のフラグ

app.use("*", async (c, next) => {
  if (!rootEnsured && c.env.ROOT_EMAIL) {
    rootEnsured = true; // 失敗時もリクエスト毎の再試行はしない
    const password = c.env.ROOT_PASSWORD;
    if (!password) {
      console.error("[Bootstrap] ROOT_PASSWORD is not set. Root user was not created.");
    } else {
      try {
        const auth = createAuth(c.env);
        const db = createDb(c.env.DB);
        const existing = await db
          .select({ id: user.id })
          .from(user)
          .where(eq(user.email, c.env.ROOT_EMAIL))
          .get();
        if (!existing) {
          await auth.api.signUpEmail({
            body: {
              email: c.env.ROOT_EMAIL,
              password,
              name: c.env.ROOT_USER_NAME || "Root Admin",
            },
          });
          await db.update(user).set({ role: "root" }).where(eq(user.email, c.env.ROOT_EMAIL));
          console.log(`[Bootstrap] Root user created: ${c.env.ROOT_EMAIL}`);
        }
      } catch (e) {
        console.error("[Bootstrap] Failed:", e);
      }
    }
  }
  await next();
});

// Better Auth のハンドラー設定
app.on(["POST", "GET"], "/api/auth/*", (c) => {
  const auth = createAuth(c.env);
  return auth.handler(c.req.raw);
});

app.get("/api/health", (c) => {
  return c.json({ message: "API is running",status:200 });
});

// 管理者専用API
const adminApi = new Hono<{ Bindings: Env }>();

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
adminApi.get("/titles", requirePermission("dashboard", "read"), async (c) => {
  const db = createDb(c.env.DB);
  let allTitles = await db.select().from(gameTitles).orderBy(desc(gameTitles.updatedAt), desc(gameTitles.createdAt)).all();

  // DBにタイトルが一件も無い場合はシンプルなダミーデータを作成しDB保存する
  if (allTitles.length === 0) {
    // GET /titles のダミー作成
    const now = new Date();
    const dummyTitle = {
      id: "title-001",
      name: "Epic Fantasy Online",
      environment: "Development",
      activePlayersToday: 1428,
      totalRegisteredPlayers: 25600,
      serverStatus: "Healthy",
      dbUsage: "42.8 MB / 10 GB",
      activeEndpoints: 14,
      masterVersion: "v2.4.0-stable",
      updatedAt: now,
      createdAt: now,
    };
    await db.insert(gameTitles).values(dummyTitle).run();
    allTitles = [dummyTitle];
  }

  return c.json({ titles: allTitles });
});

adminApi.post("/titles", requirePermission("contents", "create"), async (c) => {
  const body = await c.req.json<{ name?: string }>().catch(() => ({}) as { name?: string });
  const name = body.name?.trim();
  if (!name) return c.json({ error: "Title name is required" }, 400);

  const db = createDb(c.env.DB);
  const countRes = await db.select({ count: gameTitles.id }).from(gameTitles).all();
  const newId = `title-${String(countRes.length + 1).padStart(3, "0")}`;
  const now = new Date();

  const newTitleObj = {
    id: newId,
    name,
    environment: "Development", // 新規タイトル作成時は自動で development (Development) で作成される
    activePlayersToday: 0,
    totalRegisteredPlayers: 0,
    serverStatus: "Healthy",
    dbUsage: "0.5 MB / 10 GB",
    activeEndpoints: 2,
    masterVersion: "v1.0.0",
    updatedAt: now,
    createdAt: now,
  };

  await db.insert(gameTitles).values(newTitleObj).run();
  return c.json({ success: true, title: newTitleObj });
});

adminApi.put("/titles/:id", requirePermission("contents", "update"), async (c) => {
  const titleId = c.req.param("id");
  const body = await c.req.json<{ name?: string; environment?: string }>().catch(() => ({}) as { name?: string; environment?: string });
  
  const db = createDb(c.env.DB);
  const existing = await db.select().from(gameTitles).where(eq(gameTitles.id, titleId)).get();
  if (!existing) return c.json({ error: "Title not found" }, 404);

  const updateData: { name?: string; environment?: string; updatedAt: Date } = {
    updatedAt: new Date(),
  };
  if (body.name !== undefined) updateData.name = body.name.trim();
  if (body.environment !== undefined) updateData.environment = body.environment;

  await db.update(gameTitles).set(updateData).where(eq(gameTitles.id, titleId)).run();
  const updated = await db.select().from(gameTitles).where(eq(gameTitles.id, titleId)).get();

  return c.json({ success: true, title: updated });
});

adminApi.delete("/titles/:id", requirePermission("contents", "delete"), async (c) => {
  const titleId = c.req.param("id");
  const db = createDb(c.env.DB);
  
  const allTitles = await db.select().from(gameTitles).all();
  if (allTitles.length <= 1) {
    return c.json({ error: "Cannot delete the last remaining title." }, 400);
  }

  await db.delete(gameTitles).where(eq(gameTitles.id, titleId)).run();
  return c.json({ success: true });
});

app.route("/api/admin", adminApi);

// 公開API
const publicApi = new Hono<{ Bindings: Env }>();

app.route("/api/public", publicApi);
export default app;