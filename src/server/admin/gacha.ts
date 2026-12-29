import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import { createDb } from "../db";
import type { Env } from "../auth";
import { gachaDefinitions } from "../db/game-schema";
import { adminOnly } from "../middleware/admin";
import { requirePermission } from "../middleware/require-permission";
import { replayLotteryDraw } from "../services/gacha";
import { getBundleById, invalidateGachaDefinitionCache } from "../lib/master-data-cache";
import { generateKey, KEY_PREFIX } from "../lib/keys";

export const gachaAdminApi = new Hono<{ Bindings: Env }>();
gachaAdminApi.use("*", adminOnly);

function parseMultiCosts(v: unknown): Array<{ count: number; cost: number }> {
  if (!Array.isArray(v)) return [];
  return v.map((x: any) => ({ count: Number(x?.count), cost: Number(x?.cost) }))
    .filter((x) => Number.isInteger(x.count) && x.count >= 2 && Number.isInteger(x.cost) && x.cost >= 0);
}

function parsePityInput(body: any): { pityType: "hard" | "rate_up" | null; pityThreshold: number | null; pityItemId: string | null; pityRateMultiplier: number | null; error?: string } {
  const rawType = body.pityType;
  const pityType = rawType === null || rawType === undefined || rawType === "" ? null : String(rawType);
  if (pityType !== null && pityType !== "hard" && pityType !== "rate_up") {
    return { pityType: null, pityThreshold: null, pityItemId: null, pityRateMultiplier: null, error: "pityType must be 'hard', 'rate_up', or null" };
  }
  if (pityType === null) {
    return { pityType: null, pityThreshold: null, pityItemId: null, pityRateMultiplier: null };
  }
  const pityThreshold = Number(body.pityThreshold);
  if (!Number.isInteger(pityThreshold) || pityThreshold < 1) {
    return { pityType, pityThreshold: null, pityItemId: null, pityRateMultiplier: null, error: "pityThreshold must be an integer >= 1" };
  }
  const pityItemId = String(body.pityItemId ?? "").trim();
  if (!pityItemId) {
    return { pityType, pityThreshold, pityItemId: null, pityRateMultiplier: null, error: "pityItemId is required when pity is enabled" };
  }
  let pityRateMultiplier: number | null = null;
  if (pityType === "rate_up") {
    pityRateMultiplier = Number(body.pityRateMultiplier);
    if (!Number.isInteger(pityRateMultiplier) || pityRateMultiplier < 2) {
      return { pityType, pityThreshold, pityItemId, pityRateMultiplier: null, error: "pityRateMultiplier must be an integer >= 2 for rate_up" };
    }
  }
  return { pityType, pityThreshold, pityItemId, pityRateMultiplier };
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
    pityType: (row.pityType as "hard" | "rate_up" | null) ?? null,
    pityThreshold: row.pityThreshold ?? null,
    pityItemId: row.pityItemId ?? null,
    pityRateMultiplier: row.pityRateMultiplier ?? null,
    isActive: !!row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function validatePityAgainstBundle(db: ReturnType<typeof createDb>, kv: KVNamespace | undefined, titleId: string, bundleId: string, pityItemId: string) {
  const bundle = await getBundleById(db, kv, bundleId);
  if (!bundle || bundle.titleId !== titleId) return "bundle not found in this title";
  let items: any[] = [];
  try { const p = JSON.parse(bundle.items || "[]"); if (Array.isArray(p)) items = p; } catch {}
  const found = items.some((it: any) => String(it?.itemId) === pityItemId);
  if (!found) return "pityItemId must exist in the selected bundle";
  return null;
}

// Replay/verify a recorded gacha draw from saved snapshot (audit use). No side effects.
const replayHandler = async (c: any) => {
  const drawId = c.req.param("drawId");
  const db = createDb(c.env.DB);
  try {
    const result = await replayLotteryDraw(db, drawId);
    return c.json({
      success: true,
      replay: {
        ...result,
        // Convenience flags for auditors.
        verified: result.hashValid && (result.matchesSnapshot === null || result.matchesSnapshot === true),
      },
    });
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    if (msg.includes("not found")) return c.json({ success: false, error: "gacha draw log not found" }, 404);
    return c.json({ success: false, error: "failed to replay gacha draw" }, 500);
  }
};

gachaAdminApi.get("/replay/:drawId", requirePermission("contents", "read"), replayHandler);
gachaAdminApi.get("/replay_lottery/:drawId", requirePermission("contents", "read"), replayHandler);

gachaAdminApi.get("/:titleId", requirePermission("contents", "read"), async (c) => {
  const titleId = c.req.param("titleId");
  const db = createDb(c.env.DB);
  const rows = await db.select().from(gachaDefinitions).where(eq(gachaDefinitions.titleId, titleId)).all();
  return c.json({ success: true, gachas: rows.map(toDto) });
});

gachaAdminApi.post("/:titleId", requirePermission("contents", "create"), async (c) => {
  const titleId = c.req.param("titleId");
  const body = await c.req.json<any>().catch(() => ({}));
  let gachaKey = String(body.gachaKey ?? "").trim();
  const name = String(body.name ?? "").trim();
  const description = String(body.description ?? "");
  const bundleId = String(body.bundleId ?? "").trim();
  const currencyCode = String(body.currencyCode ?? "").trim();
  const singleCost = Number(body.singleCost ?? 0);
  const multiCosts = parseMultiCosts(body.multiCosts);
  const isActive = body.isActive !== false;
  if (!gachaKey) gachaKey = generateKey(KEY_PREFIX.gacha);
  if (!name) return c.json({ success: false, error: "name is required" }, 400);
  if (!bundleId) return c.json({ success: false, error: "bundleId is required" }, 400);
  if (!currencyCode) return c.json({ success: false, error: "currencyCode is required" }, 400);
  if (!Number.isInteger(singleCost) || singleCost < 0) return c.json({ success: false, error: "singleCost must be integer >= 0" }, 400);
  const pity = parsePityInput(body);
  if (pity.error) return c.json({ success: false, error: pity.error }, 400);

  const db = createDb(c.env.DB);
  const bundle = await getBundleById(db, c.env.CACHE, bundleId);
  if (!bundle || bundle.titleId !== titleId) return c.json({ success: false, error: "bundle not found in this title" }, 400);
  if (pity.pityItemId) {
    const perr = await validatePityAgainstBundle(db, c.env.CACHE, titleId, bundleId, pity.pityItemId);
    if (perr) return c.json({ success: false, error: perr }, 400);
  }

  const id = `gacha_${crypto.randomUUID()}`;
  const now = Date.now();
  try {
    await db.insert(gachaDefinitions).values({ id, titleId, gachaKey, name, description, bundleId, currencyCode, singleCost, multiCosts: JSON.stringify(multiCosts), pityType: pity.pityType, pityThreshold: pity.pityThreshold, pityItemId: pity.pityItemId, pityRateMultiplier: pity.pityRateMultiplier, isActive, createdAt: now, updatedAt: now } as any);
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    if (msg.includes("UNIQUE")) return c.json({ success: false, error: "gachaKey already exists" }, 409);
    throw e;
  }
  await invalidateGachaDefinitionCache(c.env.CACHE, { titleId, gachaKey });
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

  // Pity: if any pity field present in body, parse; else keep existing.
  const hasPityField = ["pityType","pityThreshold","pityItemId","pityRateMultiplier"].some((k) => Object.prototype.hasOwnProperty.call(body, k));
  const pity = hasPityField
    ? parsePityInput(body)
    : { pityType: (existing.pityType as any) ?? null, pityThreshold: existing.pityThreshold ?? null, pityItemId: existing.pityItemId ?? null, pityRateMultiplier: existing.pityRateMultiplier ?? null, error: undefined as string | undefined };
  if (pity.error) return c.json({ success: false, error: pity.error }, 400);

  const bundle = await getBundleById(db, c.env.CACHE, bundleId);
  if (!bundle || bundle.titleId !== existing.titleId) return c.json({ success: false, error: "bundle not found in this title" }, 400);
  if (pity.pityItemId) {
    const perr = await validatePityAgainstBundle(db, c.env.CACHE, existing.titleId, bundleId, pity.pityItemId);
    if (perr) return c.json({ success: false, error: perr }, 400);
  }

  try {
    await db.update(gachaDefinitions).set({ gachaKey, name, description, bundleId, currencyCode, singleCost, multiCosts: JSON.stringify(multiCosts), pityType: pity.pityType, pityThreshold: pity.pityThreshold, pityItemId: pity.pityItemId, pityRateMultiplier: pity.pityRateMultiplier, isActive, updatedAt: Date.now() } as any).where(eq(gachaDefinitions.id, id));
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    if (msg.includes("UNIQUE")) return c.json({ success: false, error: "gachaKey already exists" }, 409);
    throw e;
  }
  // Invalidate both old and new keys (key may have changed).
  await invalidateGachaDefinitionCache(c.env.CACHE, { titleId: existing.titleId, gachaKey: existing.gachaKey });
  if (gachaKey !== existing.gachaKey) {
    await invalidateGachaDefinitionCache(c.env.CACHE, { titleId: existing.titleId, gachaKey });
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
  await invalidateGachaDefinitionCache(c.env.CACHE, { titleId: existing.titleId, gachaKey: existing.gachaKey });
  return c.json({ success: true });
});
