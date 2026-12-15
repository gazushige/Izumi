import { Hono } from "hono";
import type { Context } from "hono";
import { createAuth, type Env } from "./auth";
import { createDb } from "./db";
import { user } from "./db/schema";
import { eq } from "drizzle-orm";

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

app.route("/api/admin", adminApi);

// 公開API
const publicApi = new Hono<{ Bindings: Env }>();

app.route("/api/public", publicApi);
export default app;