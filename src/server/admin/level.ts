import { Hono } from "hono";
import { type Env } from "../auth";
import { createDb } from "../db";
import { levelTables, levelTableRows, effectData, paramsPatterns } from "../db/game-schema";
import { eq } from "drizzle-orm";
import { requirePermission } from "../middleware/require-permission";
import { invalidateLevelTablesCache } from "../lib/master-data-cache";
import { generateKey, KEY_PREFIX } from "../lib/keys";

export const levelAdminApi = new Hono<{ Bindings: Env }>();

// 0. Params Patterns 取得 (タイトル単位)
levelAdminApi.get("/params-patterns/:titleId", requirePermission("contents", "read"), async (c) => {
  const titleId = c.req.param("titleId");
  const db = createDb(c.env.DB);
  try {
    const rows = await db.select().from(paramsPatterns).where(eq(paramsPatterns.titleId, titleId)).all();
    const patterns = rows.map((p) => {
      let paramDefs: any[] = [];
      try {
        if (p.paramDefs) paramDefs = JSON.parse(p.paramDefs);
      } catch {}
      return {
        id: p.id,
        titleId: p.titleId,
        patternKey: p.patternKey,
        name: p.name,
        description: p.description || "",
        paramDefs,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
      };
    });
    return c.json({ success: true, patterns });
  } catch (err: any) {
    return c.json({ success: true, patterns: [], error: err?.message });
  }
});

// 0.5. Params Pattern 保存 (作成・更新)
levelAdminApi.post("/params-patterns/:titleId", requirePermission("contents", "update"), async (c) => {
  const titleId = c.req.param("titleId");
  const body = await c.req.json<any>().catch(() => null);
  if (!body || !body.name) return c.json({ error: "Invalid payload" }, 400);

  const db = createDb(c.env.DB);
  const patternId = body.id || `pp_${Date.now()}`;
  const patternKey = String(body.patternKey || "").trim() || generateKey(KEY_PREFIX.paramsPattern);

  try {
    const existing = await db.select().from(paramsPatterns).where(eq(paramsPatterns.id, patternId)).get();

    if (existing) {
      await db.update(paramsPatterns).set({
        patternKey,
        name: body.name,
        description: body.description || "",
        paramDefs: JSON.stringify(body.paramDefs || []),
        updatedAt: Date.now(),
      }).where(eq(paramsPatterns.id, patternId)).run();
    } else {
      await db.insert(paramsPatterns).values({
        id: patternId,
        titleId,
        patternKey,
        name: body.name,
        description: body.description || "",
        paramDefs: JSON.stringify(body.paramDefs || []),
      }).run();
    }

    return c.json({ success: true, id: patternId });
  } catch (err: any) {
    return c.json({ error: err?.message || "Failed to save params pattern" }, 500);
  }
});

// 0.6. Params Pattern 削除
levelAdminApi.delete("/params-patterns/:id", requirePermission("contents", "delete"), async (c) => {
  const id = c.req.param("id");
  const db = createDb(c.env.DB);
  try {
    await db.delete(paramsPatterns).where(eq(paramsPatterns.id, id)).run();
    return c.json({ success: true });
  } catch (err: any) {
    return c.json({ error: err?.message || "Failed to delete params pattern" }, 500);
  }
});

// 1. Level Tables 取得 (タイトル単位)
levelAdminApi.get("/level-tables/:titleId", requirePermission("contents", "read"), async (c) => {
  const titleId = c.req.param("titleId");
  const db = createDb(c.env.DB);

  try {
    const tables = await db.select().from(levelTables).where(eq(levelTables.titleId, titleId)).all();
    
    // 各テーブルの行 (rows) と パターン定義 などを組み立て
    const result = [];
    for (const tbl of tables) {
      const rows = await db.select().from(levelTableRows).where(eq(levelTableRows.tableId, tbl.id)).all();
      
      const parsedRows = rows.map((r) => {
        let effectIds: string[] = [];
        try {
          if (r.effects) {
            const parsed = JSON.parse(r.effects);
            if (Array.isArray(parsed)) effectIds = parsed;
          }
        } catch {}

        let params: Record<string, number> = {};
        try {
          if (r.params) params = JSON.parse(r.params);
        } catch {}

        return {
          level: r.level,
          cumulativeExp: r.cumulativeExp,
          params,
          effectIds,
        };
      });

      let tags: string[] = [];
      try {
        if (tbl.tags) tags = JSON.parse(tbl.tags);
      } catch {}

      result.push({
        id: tbl.id,
        titleId: tbl.titleId,
        tableKey: tbl.tableKey,
        name: tbl.tableKey, // 簡易名
        description: tbl.description || "",
        maxLevel: tbl.maxLevel,
        version: tbl.version,
        paramsPatternId: tbl.paramsPatternId || null,
        createdAt: tbl.createdAt,
        updatedAt: tbl.updatedAt,
        tags,
        rows: parsedRows,
      });
    }

    return c.json({ success: true, tables: result });
  } catch (err: any) {
    return c.json({ success: true, tables: [], error: err?.message });
  }
});

// 2. Level Table 保存 / 作成 / 更新
levelAdminApi.post("/level-tables/:titleId", requirePermission("contents", "update"), async (c) => {
  const titleId = c.req.param("titleId");
  const body = await c.req.json<any>().catch(() => null);
  if (!body) return c.json({ error: "Invalid payload" }, 400);

  const db = createDb(c.env.DB);
  const tableId = body.id || `lt_${Date.now()}`;
  const tableKey = String(body.tableKey || "").trim() || generateKey(KEY_PREFIX.levelTable);

  try {
    // 既存チェック
    const existing = await db.select().from(levelTables).where(eq(levelTables.id, tableId)).get();

    if (existing) {
      await db.update(levelTables).set({
        tableKey,
        description: body.description,
        maxLevel: body.maxLevel,
        tags: JSON.stringify(body.tags || []),
        paramsPatternId: body.paramsPatternId || null,
        version: body.version || 1,
        updatedAt: Date.now(),
      }).where(eq(levelTables.id, tableId)).run();

      // 既存行を削除して再登録
      await db.delete(levelTableRows).where(eq(levelTableRows.tableId, tableId)).run();
    } else {
      await db.insert(levelTables).values({
        id: tableId,
        titleId,
        tableKey,
        description: body.description || "",
        maxLevel: body.maxLevel || 1,
        tags: JSON.stringify(body.tags || []),
        paramsPatternId: body.paramsPatternId || null,
        version: body.version || 1,
      }).run();
    }

    // 行の登録
    if (Array.isArray(body.rows)) {
      for (const row of body.rows) {
        await db.insert(levelTableRows).values({
          tableId,
          level: row.level,
          cumulativeExp: row.cumulativeExp || 0,
          params: JSON.stringify(row.params || {}),
          effects: JSON.stringify(row.effectIds || []),
        }).run();
      }
    }

    await invalidateLevelTablesCache(c.env.CACHE, titleId);
    return c.json({ success: true, tableId });
  } catch (err: any) {
    return c.json({ error: err?.message || "Failed to save level table" }, 500);
  }
});

// 3. Level Table 削除
levelAdminApi.delete("/level-tables/:tableId", requirePermission("contents", "delete"), async (c) => {
  const tableId = c.req.param("tableId");
  const db = createDb(c.env.DB);
  try {
    const target = await db.select({ titleId: levelTables.titleId }).from(levelTables).where(eq(levelTables.id, tableId)).get();
    await db.delete(levelTableRows).where(eq(levelTableRows.tableId, tableId)).run();
    await db.delete(levelTables).where(eq(levelTables.id, tableId)).run();
    if (target) await invalidateLevelTablesCache(c.env.CACHE, target.titleId);
    return c.json({ success: true });
  } catch (err: any) {
    return c.json({ error: err?.message || "Failed to delete" }, 500);
  }
});

// 4. Effect Data 一覧
levelAdminApi.get("/effect-data/:titleId", requirePermission("contents", "read"), async (c) => {
  const titleId = c.req.param("titleId");
  const db = createDb(c.env.DB);
  try {
    const rows = await db.select().from(effectData).where(eq(effectData.titleId, titleId)).all();
    const effects = rows.map((e) => {
      let tags: string[] = [];
      try {
        if (e.tags) tags = JSON.parse(e.tags);
      } catch {}
      return {
        id: e.id,
        titleId: e.titleId,
        effectKey: e.effectKey,
        name: e.name,
        description: e.description || "",
        tags,
        effectType: e.effectType,
        parameters: e.parameters || "{}",
      };
    });
    return c.json({ success: true, effects });
  } catch (err: any) {
    return c.json({ success: true, effects: [], error: err?.message });
  }
});

// 5. Effect Data 保存 (作成・更新)
levelAdminApi.post("/effect-data/:titleId", requirePermission("contents", "update"), async (c) => {
  const titleId = c.req.param("titleId");
  const body = await c.req.json<any>().catch(() => null);
  if (!body || !body.name) return c.json({ error: "Invalid payload" }, 400);

  const db = createDb(c.env.DB);
  const effId = body.id || `eff_${Date.now()}`;
  const effectKey = String(body.effectKey || "").trim() || generateKey(KEY_PREFIX.effect);

  try {
    const existing = await db.select().from(effectData).where(eq(effectData.id, effId)).get();

    if (existing) {
      await db.update(effectData).set({
        effectKey,
        name: body.name,
        description: body.description || "",
        tags: JSON.stringify(body.tags || []),
        effectType: body.effectType || "Passive",
        parameters: body.parameters || "{}",
      }).where(eq(effectData.id, effId)).run();
    } else {
      await db.insert(effectData).values({
        id: effId,
        titleId,
        effectKey,
        name: body.name,
        description: body.description || "",
        tags: JSON.stringify(body.tags || []),
        effectType: body.effectType || "Passive",
        parameters: body.parameters || "{}",
      }).run();
    }

    return c.json({ success: true, id: effId });
  } catch (err: any) {
    return c.json({ error: err?.message || "Failed to save effect" }, 500);
  }
});

// 6. Effect Data 削除
levelAdminApi.delete("/effect-data/:id", requirePermission("contents", "delete"), async (c) => {
  const id = c.req.param("id");
  const db = createDb(c.env.DB);
  try {
    await db.delete(effectData).where(eq(effectData.id, id)).run();
    return c.json({ success: true });
  } catch (err: any) {
    return c.json({ error: err?.message || "Failed to delete effect" }, 500);
  }
});
