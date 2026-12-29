import { Hono } from "hono";
import { createDb } from "../db";
import type { Env } from "../auth";
import { itemDefinitions, levelTables, dagGraphs } from "../db/game-schema";
import { eq, and } from "drizzle-orm";
import { adminOnly } from "../middleware/admin";
import { requirePermission } from "../middleware/require-permission";
import { generateItemKey } from "../lib/keys";
import {
  getDagGraphsByTitle,
  getItemDefinitionsByTitle,
  getLevelTablesByTitle,
  invalidateItemDefinitionsCache,
} from "../lib/master-data-cache";

export const masterAdminApi = new Hono<{ Bindings: Env }>();

masterAdminApi.use("*", adminOnly);

// 1. アイテム定義一覧取得
masterAdminApi.get("/items/:titleId", requirePermission("dashboard", "read"), async (c) => {
  const titleId = c.req.param("titleId");
  const db = createDb(c.env.DB);

  let rows = await getItemDefinitionsByTitle(db, c.env.CACHE, titleId);

  // 初期データが一件も無い場合はデフォルトのモックデータを挿入する
  if (rows.length === 0) {
    const defaults = [
      {
        id: "item-001",
        titleId,
        itemId: "weapon_excalibur",
        name: "Excalibur Sword",
        description: "Legendary holy sword blessed with radiant light.",
        iconUrl: null,
        itemType: "Equipment",
        category: "Weapon",
        tags: JSON.stringify(["sword", "holy", "rare", "melee"]),
        rarity: 5,
        maxStack: 1,
        attributes: null,
        levelTableId: null,
        skillTreeId: null,
        version: 1,
      },
      {
        id: "item-002",
        titleId,
        itemId: "potion_health_large",
        name: "Elixir of Life",
        description: "Restores 100% HP instantly.",
        iconUrl: null,
        itemType: "Consumable",
        category: "Potion",
        tags: JSON.stringify(["heal", "consumable", "potion"]),
        rarity: 3,
        maxStack: 99,
        attributes: null,
        levelTableId: null,
        skillTreeId: null,
        version: 1,
      },
    ];
    for (const d of defaults) {
      await db.insert(itemDefinitions).values(d).run();
    }
    // Defaults were inserted directly; invalidate so the next read repopulates cache.
    await invalidateItemDefinitionsCache(c.env.CACHE, titleId);
    rows = await getItemDefinitionsByTitle(db, c.env.CACHE, titleId);
  }

  // Preserve existing response ordering (updatedAt desc).
  const items = [...rows].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));

  const formatted = items.map((i) => ({
    id: i.id,
    itemId: i.itemId,
    name: i.name,
    description: i.description,
    iconUrl: i.iconUrl,
    itemType: i.itemType,
    category: i.category || "",
    tags: JSON.parse(i.tags || "[]"),
    rarity: i.rarity || 1,
    maxStack: i.maxStack,
    levelTableId: i.levelTableId,
    skillTreeId: i.skillTreeId ?? null,
    version: i.version,
    updatedAt: i.updatedAt ? new Date(i.updatedAt).toISOString().replace("T", " ").substring(0, 19) : "",
  }));

  // レベルテーブル一覧もあわせて返す（モーダル用）
  const ltRows = await getLevelTablesByTitle(db, c.env.CACHE, titleId);
  const levelTablesList = ltRows.map((lt) => ({
    id: lt.id,
    tableKey: lt.tableKey,
    maxLevel: lt.maxLevel,
  }));

  // スキルツリー（DAGグラフ）一覧もあわせて返す（モーダル用）
  const stRows = await getDagGraphsByTitle(db, c.env.CACHE, titleId);
  const skillTreesList = stRows.map((st) => ({
    id: st.id,
    graphKey: st.graphKey,
    name: st.name,
  }));

  return c.json({ success: true, items: formatted, levelTables: levelTablesList, skillTrees: skillTreesList });
});

// 2. アイテム定義作成
masterAdminApi.post("/items/:titleId", requirePermission("contents", "create"), async (c) => {
  const titleId = c.req.param("titleId");
  const body = await c.req.json<ItemBody>().catch((): ItemBody => ({}));

  if (!body.name || !body.itemType) {
    return c.json({ error: "Name and Item Type are required" }, 400);
  }

  const db = createDb(c.env.DB);

  // itemId は新規作成時に自動生成（未指定/空の場合）。指定があればそれを採用（緩いルール: 作成後も編集可）。
  const itemId = body.itemId?.trim() || generateItemKey(body.itemType);

  // 同一タイトル内で itemId が重複していないか確認
  const existing = await db
    .select({ id: itemDefinitions.id })
    .from(itemDefinitions)
    .where(and(eq(itemDefinitions.titleId, titleId), eq(itemDefinitions.itemId, itemId)))
    .get();

  if (existing) {
    return c.json({ error: `Item ID "${itemId}" already exists in this title.` }, 400);
  }

  // level_table_id の存在確認
  if (body.levelTableId) {
    const lt = await db.select({ id: levelTables.id, titleId: levelTables.titleId }).from(levelTables).where(eq(levelTables.id, body.levelTableId)).get();
    if (!lt || lt.titleId !== titleId) {
      return c.json({ error: `Selected level table ID "${body.levelTableId}" does not exist.` }, 400);
    }
  }

  // skill_tree_id の存在確認
  if (body.skillTreeId) {
    const st = await db.select({ id: dagGraphs.id, titleId: dagGraphs.titleId }).from(dagGraphs).where(eq(dagGraphs.id, body.skillTreeId)).get();
    if (!st || st.titleId !== titleId) {
      return c.json({ error: `Selected skill tree ID "${body.skillTreeId}" does not exist.` }, 400);
    }
  }

  const newId = `item_${Math.random().toString(36).substring(2, 10)}`;
  await db.insert(itemDefinitions).values({
    id: newId,
    titleId,
    itemId,
    name: body.name.trim(),
    description: body.description?.trim() || "",
    iconUrl: body.iconUrl?.trim() || null,
    itemType: body.itemType,
    category: body.category?.trim() || "General",
    tags: JSON.stringify(body.tags || []),
    rarity: Number(body.rarity) || 1,
    maxStack: body.maxStack !== undefined && body.maxStack !== null ? Number(body.maxStack) : null,
    attributes: null,
    levelTableId: body.levelTableId || null,
    skillTreeId: body.skillTreeId || null,
    version: 1,
  }).run();

  await invalidateItemDefinitionsCache(c.env.CACHE, titleId);

  return c.json({ success: true, id: newId });
});

// 3. アイテム定義更新
masterAdminApi.put("/items/:id", requirePermission("contents", "update"), async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json<ItemBody>().catch((): ItemBody => ({}));

  const db = createDb(c.env.DB);
  const target = await db.select().from(itemDefinitions).where(eq(itemDefinitions.id, id)).get();
  if (!target) return c.json({ error: "Item definition not found" }, 404);

  if (body.levelTableId) {
    const lt = await db.select({ id: levelTables.id, titleId: levelTables.titleId }).from(levelTables).where(eq(levelTables.id, body.levelTableId)).get();
    if (!lt || lt.titleId !== target.titleId) {
      return c.json({ error: `Selected level table ID "${body.levelTableId}" does not exist.` }, 400);
    }
  }

  if (body.skillTreeId) {
    const st = await db.select({ id: dagGraphs.id, titleId: dagGraphs.titleId }).from(dagGraphs).where(eq(dagGraphs.id, body.skillTreeId)).get();
    if (!st || st.titleId !== target.titleId) {
      return c.json({ error: `Selected skill tree ID "${body.skillTreeId}" does not exist.` }, 400);
    }
  }

  const nextItemId = body.itemId !== undefined ? (body.itemId.trim() || target.itemId) : target.itemId;
  if (nextItemId !== target.itemId) {
    const dup = await db
      .select({ id: itemDefinitions.id })
      .from(itemDefinitions)
      .where(and(eq(itemDefinitions.titleId, target.titleId), eq(itemDefinitions.itemId, nextItemId)))
      .get();
    if (dup) {
      return c.json({ error: `Item ID "${nextItemId}" already exists in this title.` }, 400);
    }
  }

  await db.update(itemDefinitions).set({
    itemId: nextItemId,
    name: body.name !== undefined ? body.name.trim() : target.name,
    description: body.description !== undefined ? body.description.trim() : target.description,
    iconUrl: body.iconUrl !== undefined ? (body.iconUrl?.trim() || null) : target.iconUrl,
    itemType: body.itemType !== undefined ? body.itemType : target.itemType,
    category: body.category !== undefined ? body.category.trim() : target.category,
    tags: body.tags !== undefined ? JSON.stringify(body.tags) : target.tags,
    rarity: body.rarity !== undefined ? Number(body.rarity) : target.rarity,
    maxStack: body.maxStack !== undefined ? body.maxStack : target.maxStack,
    attributes: target.attributes,
    levelTableId: body.levelTableId !== undefined ? (body.levelTableId || null) : target.levelTableId,
    skillTreeId: body.skillTreeId !== undefined ? (body.skillTreeId || null) : target.skillTreeId,
    version: target.version + 1,
    updatedAt: Date.now(),
  }).where(eq(itemDefinitions.id, id)).run();

  await invalidateItemDefinitionsCache(c.env.CACHE, target.titleId);

  return c.json({ success: true });
});

// 4. アイテム定義削除
masterAdminApi.delete("/items/:id", requirePermission("contents", "delete"), async (c) => {
  const id = c.req.param("id");
  const db = createDb(c.env.DB);

  const target = await db
    .select({ id: itemDefinitions.id, titleId: itemDefinitions.titleId })
    .from(itemDefinitions)
    .where(eq(itemDefinitions.id, id))
    .get();
  if (!target) return c.json({ error: "Item definition not found" }, 404);

  await db.delete(itemDefinitions).where(eq(itemDefinitions.id, id)).run();
  await invalidateItemDefinitionsCache(c.env.CACHE, target.titleId);
  return c.json({ success: true });
});

type ItemBody = {
  itemId?: string;
  name?: string;
  description?: string;
  iconUrl?: string | null;
  itemType?: string;
  category?: string;
  tags?: string[];
  rarity?: number;
  maxStack?: number | null;
  attributes?: string | null;
  levelTableId?: string | null;
  skillTreeId?: string | null;
};
