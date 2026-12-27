import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import { createDb } from "../db";
import type { Env } from "../auth";
import { bundles, gachaDefinitions } from "../db/game-schema";
import { adminOnly } from "../middleware/admin";
import { requirePermission } from "../middleware/require-permission";

export const gachaAdminApi = new Hono<{ Bindings: Env }>();
gachaAdminApi.use("*", adminOnly);

function parseMultiCosts(v: unknown): Array<{ count: number; cost: number }> {
  if (!Array.isArray(v)) return [];
  return v.map((x: any) => ({ count: Number(x?.count), cost: Number(x?.cost) }))
    .filter((x) => Number.isInteger(x.count) && x.count >= 2 && Number.isInteger(x.cost) && x.cost >= 0);
}

function toDto(row: typeof gachaDefinitions.$inferSelect) {
  let multiCosts: Array<{ count: number; cost: number }> = [];
  try { const p = JSON.parse(row.multiCosts || "[]"); if (Array.isArray(p)) multiCosts = parseMultiCosts(p); } catch {}
  return {
    id: row.id,
    titleId: row.titleId,
    gachaKey: row.gachaKey,
    name: row.name,
    description: row.description ?? "",
    bundleId: row.bundleId,
    currencyCode: row.currencyCode,
    singleCost: row.singleCost,
    multiCosts,
    isActive: !!row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

gachaAdminApi.get("/:titleId", requirePermission("contents", "read"), async (c) => {
  const titleId = c.req.param("titleId");
  const db = createDb(c.env.DB);
  const rows = await db.select().from(gachaDefinitions).where(eq(gachaDefinitions.titleId, titleId)).all();
  return c.json({ success: true, gachas: rows.map(toDto) });
});

gachaAdminApi.post("/:titleId", requirePermission("contents", "create"), async (c) => {
  const titleId = c.req.param("titleId");
  const body = await c.req.json<any>().catch(() => ({}));
  const gachaKey = String(body.gachaKey ?? "").trim();
  const name = String(body.name ?? "").trim();
  const description = String(body.description ?? "");
  const bundleId = String(body.bundleId ?? "").trim();
  const currencyCode = String(body.currencyCode ?? "").trim();
  const singleCost = Number(body.singleCost ?? 0);
  const multiCosts = parseMultiCosts(body.multiCosts);
  const isActive = body.isActive !== false;
  if (!gachaKey) return c.json({ success: false, error: "gachaKey is required" }, 400);
  if (!name) return c.json({ success: false, error: "name is required" }, 400);
  if (!bundleId) return c.json({ success: false, error: "bundleId is required" }, 400);
  if (!currencyCode) return c.json({ success: false, error: "currencyCode is required" }, 400);
  if (!Number.isInteger(singleCost) || singleCost < 0) return c.json({ success: false, error: "singleCost must be integer >= 0" }, 400);

  const db = createDb(c.env.DB);
  const bundle = await db.select().from(bundles).where(and(eq(bundles.id, bundleId), eq(bundles.titleId, titleId))).get();
  if (!bundle) return c.json({ success: false, error: "bundle not found in this title" }, 400);

  const id = `gacha_${crypto.randomUUID()}`;
  const now = Date.now();
  try {
    await db.insert(gachaDefinitions).values({ id, titleId, gachaKey, name, description, bundleId, currencyCode, singleCost, multiCosts: JSON.stringify(multiCosts), isActive, createdAt: now, updatedAt: now });
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    if (msg.includes("UNIQUE")) return c.json({ success: false, error: "gachaKey already exists" }, 409);
    throw e;
  }
  const row = await db.select().from(gachaDefinitions).where(eq(gachaDefinitions.id, id)).get();
  return c.json({ success: true, gacha: row ? toDto(row) : null });
});

gachaAdminApi.put("/:id", requirePermission("contents", "update"), async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json<any>().catch(() => ({}));
  const db = createDb(c.env.DB);
  const existing = await db.select().from(gachaDefinitions).where(eq(gachaDefinitions.id, id)).get();
  if (!existing) return c.json({ success: false, error: "not found" }, 404);

  const gachaKey = body.gachaKey != null ? String(body.gachaKey).trim() : existing.gachaKey;
  const name = body.name != null ? String(body.name).trim() : existing.name;
  const description = body.description != null ? String(body.description) : existing.description;
  const bundleId = body.bundleId != null ? String(body.bundleId).trim() : existing.bundleId;
  const currencyCode = body.currencyCode != null ? String(body.currencyCode).trim() : existing.currencyCode;
  const singleCost = body.singleCost != null ? Number(body.singleCost) : existing.singleCost;
  const multiCosts = body.multiCosts != null ? parseMultiCosts(body.multiCosts) : parseMultiCosts(JSON.parse(existing.multiCosts || "[]"));
  const isActive = body.isActive != null ? !!body.isActive : !!existing.isActive;
  if (!gachaKey || !name || !bundleId || !currencyCode) return c.json({ success: false, error: "gachaKey,name,bundleId,currencyCode are required" }, 400);
  if (!Number.isInteger(singleCost) || singleCost < 0) return c.json({ success: false, error: "singleCost must be integer >= 0" }, 400);

  const bundle = await db.select().from(bundles).where(and(eq(bundles.id, bundleId), eq(bundles.titleId, existing.titleId))).get();
  if (!bundle) return c.json({ success: false, error: "bundle not found in this title" }, 400);

  try {
    await db.update(gachaDefinitions).set({ gachaKey, name, description, bundleId, currencyCode, singleCost, multiCosts: JSON.stringify(multiCosts), isActive, updatedAt: Date.now() }).where(eq(gachaDefinitions.id, id));
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    if (msg.includes("UNIQUE")) return c.json({ success: false, error: "gachaKey already exists" }, 409);
    throw e;
  }
  const row = await db.select().from(gachaDefinitions).where(eq(gachaDefinitions.id, id)).get();
  return c.json({ success: true, gacha: row ? toDto(row) : null });
});

gachaAdminApi.delete("/:id", requirePermission("contents", "delete"), async (c) => {
  const id = c.req.param("id");
  const db = createDb(c.env.DB);
  const existing = await db.select().from(gachaDefinitions).where(eq(gachaDefinitions.id, id)).get();
  if (!existing) return c.json({ success: false, error: "not found" }, 404);
  await db.delete(gachaDefinitions).where(eq(gachaDefinitions.id, id));
  return c.json({ success: true });
});
