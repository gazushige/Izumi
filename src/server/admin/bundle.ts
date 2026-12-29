import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import { createDb } from "../db";
import type { Env } from "../auth";
import { bundles } from "../db/game-schema";
import { adminOnly } from "../middleware/admin";
import { requirePermission } from "../middleware/require-permission";
import { getBundlesByTitle, getItemDefinitionsByTitle, invalidateBundleCache } from "../lib/master-data-cache";
import { generateKey, KEY_PREFIX } from "../lib/keys";

export const bundleAdminApi = new Hono<{ Bindings: Env }>();

bundleAdminApi.use("*", adminOnly);

type BundleItemInput = {
  itemId?: unknown;
  quantity?: unknown;
  weight?: unknown;
};

type BundleBody = {
  bundleKey?: unknown;
  name?: unknown;
  description?: unknown;
  tags?: unknown;
  items?: unknown;
};

type NormalizedBundleItem = {
  itemId: string;
  quantity: number;
  weight: number;
};

function parseStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter(Boolean);
}

function normalizeItems(value: unknown): { items: NormalizedBundleItem[]; error?: string } {
  if (!Array.isArray(value)) return { items: [], error: "Items must be an array." };
  if (value.length === 0) return { items: [], error: "At least one item is required." };

  const items: NormalizedBundleItem[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < value.length; i++) {
    const row = (value[i] ?? {}) as BundleItemInput;
    const itemId = typeof row.itemId === "string" ? row.itemId.trim() : "";
    const quantity = Number(row.quantity);
    const weight = Number(row.weight);

    if (!itemId) return { items: [], error: `items[${i}].itemId is required.` };
    if (seen.has(itemId)) return { items: [], error: `Duplicate itemId: ${itemId}` };
    seen.add(itemId);

    if (!Number.isInteger(quantity) || quantity < 1) {
      return { items: [], error: `items[${i}].quantity must be an integer >= 1.` };
    }
    if (!Number.isInteger(weight) || weight < 1) {
      return { items: [], error: `items[${i}].weight must be an integer >= 1.` };
    }

    items.push({ itemId, quantity, weight });
  }

  return { items };
}

async function validateItemsAgainstDefinitions(
  db: ReturnType<typeof createDb>,
  kv: KVNamespace | undefined,
  titleId: string,
  items: NormalizedBundleItem[],
): Promise<string | null> {
  const itemIds = new Set(items.map((it) => it.itemId));
  // Read via title-scoped cache (hot path friendly) and filter in memory.
  const defs = (await getItemDefinitionsByTitle(db, kv, titleId)).filter((d) => itemIds.has(d.itemId));

  const defMap = new Map(defs.map((d) => [d.itemId, d]));

  for (const it of items) {
    const def = defMap.get(it.itemId);
    if (!def) {
      return `Item definition not found in this title: ${it.itemId}`;
    }
    if (def.maxStack !== null && it.quantity > def.maxStack) {
      return `Quantity exceeds maxStack for ${it.itemId} (quantity=${it.quantity}, maxStack=${def.maxStack})`;
    }
  }

  return null;
}

function formatBundle(row: typeof bundles.$inferSelect) {
  let tags: string[] = [];
  let items: NormalizedBundleItem[] = [];
  try {
    const parsedTags = JSON.parse(row.tags || "[]");
    tags = Array.isArray(parsedTags) ? parsedTags.map(String) : [];
  } catch {
    tags = [];
  }
  try {
    const parsedItems = JSON.parse(row.items || "[]");
    if (Array.isArray(parsedItems)) {
      items = parsedItems
        .map((it: any) => ({
          itemId: typeof it?.itemId === "string" ? it.itemId : "",
          quantity: Number(it?.quantity),
          weight: Number(it?.weight),
        }))
        .filter((it: NormalizedBundleItem) => it.itemId && Number.isFinite(it.quantity) && Number.isFinite(it.weight));
    }
  } catch {
    items = [];
  }

  return {
    id: row.id,
    titleId: row.titleId,
    bundleKey: row.bundleKey,
    name: row.name,
    description: row.description ?? "",
    tags,
    items,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

// 1. バンドル一覧取得（同一タイトルのみ）
bundleAdminApi.get("/:titleId", requirePermission("dashboard", "read"), async (c) => {
  const titleId = c.req.param("titleId");
  const db = createDb(c.env.DB);

  const rows = await getBundlesByTitle(db, c.env.CACHE, titleId);
  const sorted = [...rows].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));

  return c.json({ success: true, bundles: sorted.map(formatBundle) });
});

// 2. バンドル作成
bundleAdminApi.post("/:titleId", requirePermission("contents", "create"), async (c) => {
  const titleId = c.req.param("titleId");
  const body = await c.req.json<BundleBody>().catch(() => ({} as BundleBody));

  let bundleKey = typeof body.bundleKey === "string" ? body.bundleKey.trim() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const tags = parseStringArray(body.tags);

  if (!bundleKey) bundleKey = generateKey(KEY_PREFIX.bundle);
  if (!name) return c.json({ error: "name is required." }, 400);

  const normalized = normalizeItems(body.items);
  if (normalized.error) return c.json({ error: normalized.error }, 400);

  const db = createDb(c.env.DB);

  const existing = await db
    .select({ id: bundles.id })
    .from(bundles)
    .where(and(eq(bundles.titleId, titleId), eq(bundles.bundleKey, bundleKey)))
    .get();
  if (existing) {
    return c.json({ error: `Bundle key "${bundleKey}" already exists in this title.` }, 400);
  }

  const itemError = await validateItemsAgainstDefinitions(db, c.env.CACHE, titleId, normalized.items);
  if (itemError) return c.json({ error: itemError }, 400);

  const id = `bundle_${Math.random().toString(36).substring(2, 10)}`;
  await db.insert(bundles).values({
    id,
    titleId,
    bundleKey,
    name,
    description,
    tags: JSON.stringify(tags),
    items: JSON.stringify(normalized.items),
    version: 1,
  }).run();

  await invalidateBundleCache(c.env.CACHE, { titleId, bundleId: id });

  return c.json({ success: true, id });
});

// 3. バンドル更新
bundleAdminApi.put("/:id", requirePermission("contents", "update"), async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json<BundleBody>().catch(() => ({} as BundleBody));
  const db = createDb(c.env.DB);

  const target = await db.select().from(bundles).where(eq(bundles.id, id)).get();
  if (!target) return c.json({ error: "Bundle not found" }, 404);

  const bundleKey = typeof body.bundleKey === "string" ? body.bundleKey.trim() : target.bundleKey;
  const name = typeof body.name === "string" ? body.name.trim() : target.name;
  const description = typeof body.description === "string" ? body.description.trim() : (target.description ?? "");
  const tags = body.tags !== undefined ? parseStringArray(body.tags) : (() => {
    try { const p = JSON.parse(target.tags || "[]"); return Array.isArray(p) ? p.map(String) : []; } catch { return []; }
  })();

  if (!bundleKey) return c.json({ error: "bundleKey is required." }, 400);
  if (!name) return c.json({ error: "name is required." }, 400);

  let items: NormalizedBundleItem[];
  if (body.items !== undefined) {
    const normalized = normalizeItems(body.items);
    if (normalized.error) return c.json({ error: normalized.error }, 400);
    const itemError = await validateItemsAgainstDefinitions(db, c.env.CACHE, target.titleId, normalized.items);
    if (itemError) return c.json({ error: itemError }, 400);
    items = normalized.items;
  } else {
    try {
      const parsed = JSON.parse(target.items || "[]");
      items = Array.isArray(parsed) ? parsed : [];
    } catch {
      items = [];
    }
  }

  if (bundleKey !== target.bundleKey) {
    const conflict = await db
      .select({ id: bundles.id })
      .from(bundles)
      .where(and(eq(bundles.titleId, target.titleId), eq(bundles.bundleKey, bundleKey)))
      .get();
    if (conflict && conflict.id !== id) {
      return c.json({ error: `Bundle key "${bundleKey}" already exists in this title.` }, 400);
    }
  }

  await db.update(bundles).set({
    bundleKey,
    name,
    description,
    tags: JSON.stringify(tags),
    items: JSON.stringify(items),
    version: target.version + 1,
    updatedAt: Date.now(),
  }).where(eq(bundles.id, id)).run();

  await invalidateBundleCache(c.env.CACHE, { titleId: target.titleId, bundleId: id });

  return c.json({ success: true });
});

// 4. バンドル削除
bundleAdminApi.delete("/:id", requirePermission("contents", "delete"), async (c) => {
  const id = c.req.param("id");
  const db = createDb(c.env.DB);

  const target = await db.select({ id: bundles.id }).from(bundles).where(eq(bundles.id, id)).get();
  if (!target) return c.json({ error: "Bundle not found" }, 404);

  await db.delete(bundles).where(eq(bundles.id, id)).run();
  await invalidateBundleCache(c.env.CACHE, { titleId: target.titleId, bundleId: id });
  return c.json({ success: true });
});
