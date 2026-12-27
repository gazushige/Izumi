import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import { createDb } from "../db";
import type { Env } from "../auth";
import { currencyDefinitions } from "../db/game-schema";
import { adminOnly } from "../middleware/admin";
import { requirePermission } from "../middleware/require-permission";

export const currencyAdminApi = new Hono<{ Bindings: Env }>();
currencyAdminApi.use("*", adminOnly);

const POLICIES = ["free_first", "paid_only", "free_only"] as const;

function toDto(row: typeof currencyDefinitions.$inferSelect) {
  return {
    id: row.id,
    titleId: row.titleId,
    currencyCode: row.currencyCode,
    name: row.name,
    description: row.description ?? "",
    balancePolicy: row.balancePolicy,
    iconUrl: row.iconUrl ?? null,
    isActive: !!row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

currencyAdminApi.get("/:titleId", requirePermission("contents", "read"), async (c) => {
  const titleId = c.req.param("titleId");
  const db = createDb(c.env.DB);
  const rows = await db.select().from(currencyDefinitions).where(eq(currencyDefinitions.titleId, titleId)).all();
  return c.json({ success: true, currencies: rows.map(toDto) });
});

currencyAdminApi.post("/:titleId", requirePermission("contents", "create"), async (c) => {
  const titleId = c.req.param("titleId");
  const body = await c.req.json<any>().catch(() => ({}));
  const currencyCode = String(body.currencyCode ?? "").trim();
  const name = String(body.name ?? "").trim();
  const description = String(body.description ?? "");
  const balancePolicy = String(body.balancePolicy ?? "free_first");
  const iconUrl = body.iconUrl ? String(body.iconUrl) : null;
  const isActive = body.isActive !== false;
  if (!currencyCode) return c.json({ success: false, error: "currencyCode is required" }, 400);
  if (!name) return c.json({ success: false, error: "name is required" }, 400);
  if (!POLICIES.includes(balancePolicy as any)) return c.json({ success: false, error: "invalid balancePolicy" }, 400);

  const db = createDb(c.env.DB);
  const id = `cur_${crypto.randomUUID()}`;
  const now = Date.now();
  try {
    await db.insert(currencyDefinitions).values({ id, titleId, currencyCode, name, description, balancePolicy, iconUrl, isActive, createdAt: now, updatedAt: now });
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    if (msg.includes("UNIQUE")) return c.json({ success: false, error: "currencyCode already exists" }, 409);
    throw e;
  }
  const row = await db.select().from(currencyDefinitions).where(eq(currencyDefinitions.id, id)).get();
  return c.json({ success: true, currency: row ? toDto(row) : null });
});

currencyAdminApi.put("/:id", requirePermission("contents", "update"), async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json<any>().catch(() => ({}));
  const db = createDb(c.env.DB);
  const existing = await db.select().from(currencyDefinitions).where(eq(currencyDefinitions.id, id)).get();
  if (!existing) return c.json({ success: false, error: "not found" }, 404);

  const currencyCode = body.currencyCode != null ? String(body.currencyCode).trim() : existing.currencyCode;
  const name = body.name != null ? String(body.name).trim() : existing.name;
  const description = body.description != null ? String(body.description) : existing.description;
  const balancePolicy = body.balancePolicy != null ? String(body.balancePolicy) : existing.balancePolicy;
  const iconUrl = body.iconUrl !== undefined ? (body.iconUrl ? String(body.iconUrl) : null) : existing.iconUrl;
  const isActive = body.isActive != null ? !!body.isActive : !!existing.isActive;
  if (!currencyCode || !name) return c.json({ success: false, error: "currencyCode and name are required" }, 400);
  if (!POLICIES.includes(balancePolicy as any)) return c.json({ success: false, error: "invalid balancePolicy" }, 400);

  try {
    await db.update(currencyDefinitions).set({ currencyCode, name, description, balancePolicy, iconUrl, isActive, updatedAt: Date.now() }).where(eq(currencyDefinitions.id, id));
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    if (msg.includes("UNIQUE")) return c.json({ success: false, error: "currencyCode already exists" }, 409);
    throw e;
  }
  const row = await db.select().from(currencyDefinitions).where(eq(currencyDefinitions.id, id)).get();
  return c.json({ success: true, currency: row ? toDto(row) : null });
});

currencyAdminApi.delete("/:id", requirePermission("contents", "delete"), async (c) => {
  const id = c.req.param("id");
  const db = createDb(c.env.DB);
  const existing = await db.select().from(currencyDefinitions).where(eq(currencyDefinitions.id, id)).get();
  if (!existing) return c.json({ success: false, error: "not found" }, 404);
  await db.delete(currencyDefinitions).where(eq(currencyDefinitions.id, id));
  return c.json({ success: true });
});
