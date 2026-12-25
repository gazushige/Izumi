import { titlesApi } from "./titles";
import {  isRole, getActor, type Role } from "./admin-shared";

import { Hono } from "hono";
import {  type Env } from "../auth";
import { createDb } from "../db";
import { user, account, passkey } from "../db/auth-schema";
import {  eq, inArray } from "drizzle-orm";

import { adminOnly } from "../middleware/admin";
import { requirePermission } from "../middleware/require-permission";
import { groupApi } from "./groups";

// 管理者専用API
export const adminApi = new Hono<{ Bindings: Env }>();
adminApi.use("*", adminOnly);   // route() より前
adminApi.route("/", titlesApi);
adminApi.route("/",groupApi)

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

const LOW: readonly string[] = ["staff", "user"];

// 操作対象として管理できるか: root は root 以外、senior_staff は staff/user のみ
const canManage = (actor: Role, target: string) =>
  actor === "root" ? target !== "root" : actor === "senior_staff" ? LOW.includes(target) : false;
// 付与できるロールか: root は root 以外、senior_staff は staff/user のみ
const canAssign = (actor: Role, next: Role) =>
  actor === "root" ? next !== "root" : actor === "senior_staff" ? LOW.includes(next) : false;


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
