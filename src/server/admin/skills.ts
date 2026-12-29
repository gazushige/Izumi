import { Hono } from "hono";
import { createDb } from "../db";
import type { Env } from "../auth";
import { skills, effectData, dagGraphs, dagNodes, dagEdges } from "../db/game-schema";
import { eq, and, desc } from "drizzle-orm";
import { adminOnly } from "../middleware/admin";
import { requirePermission } from "../middleware/require-permission";
import {
  getOrSetMasterCache,
  getSkillsByTitle,
  invalidateDagGraphsCache,
  invalidateSkillsCache,
  masterCacheKeys,
} from "../lib/master-data-cache";
import { generateKey, KEY_PREFIX } from "../lib/keys";

export const skillsAdminApi = new Hono<{ Bindings: Env }>();

skillsAdminApi.use("*", adminOnly);

const generateId = (prefix: string) => {
  const rand = Math.random().toString(36).substring(2, 9);
  return `${prefix}_${Date.now()}_${rand}`;
};

// ===========================================================================
// 1. Effects Master API (titleId ごとに完全分離)
// ===========================================================================

skillsAdminApi.get("/effects/:titleId", requirePermission("dashboard", "read"), async (c) => {
  const titleId = c.req.param("titleId");
  const db = createDb(c.env.DB);

  const list = await db.select().from(effectData).where(eq(effectData.titleId, titleId)).orderBy(desc(effectData.createdAt)).all();
  const formatted = list.map((e) => ({
    id: e.id,
    effectKey: e.effectKey,
    name: e.name,
    description: e.description || "",
    tags: JSON.parse(e.tags || "[]"),
    effectType: e.effectType,
    parameters: e.parameters || "{}",
  }));

  return c.json({ success: true, effects: formatted });
});

skillsAdminApi.post("/effects/:titleId", requirePermission("contents", "create"), async (c) => {
  const titleId = c.req.param("titleId");
  const body = await c.req.json<{
    effectKey?: string;
    name: string;
    description?: string;
    tags?: string[];
    effectType: string;
    parameters?: string;
  }>();

  if (!body.name || !body.effectType) {
    return c.json({ success: false, error: "name and effectType are required" }, 400);
  }

  const db = createDb(c.env.DB);
  const id = generateId("eff");
  const effectKey = String(body.effectKey || "").trim() || generateKey(KEY_PREFIX.effect);
  try {
    await db.insert(effectData).values({
      id,
      titleId,
      effectKey,
      name: body.name,
      description: body.description || "",
      tags: JSON.stringify(body.tags || []),
      effectType: body.effectType,
      parameters: body.parameters || "{}",
    }).run();
    return c.json({ success: true, id });
  } catch (e: any) {
    return c.json({ success: false, error: e.message || "Failed to create effect" }, 400);
  }
});

skillsAdminApi.put("/effects/:titleId/:id", requirePermission("contents", "update"), async (c) => {
  const titleId = c.req.param("titleId");
  const id = c.req.param("id");
  const body = await c.req.json<{
    effectKey: string;
    name: string;
    description?: string;
    tags?: string[];
    effectType: string;
    parameters?: string;
  }>();

  const db = createDb(c.env.DB);
  await db.update(effectData).set({
    effectKey: body.effectKey,
    name: body.name,
    description: body.description || "",
    tags: JSON.stringify(body.tags || []),
    effectType: body.effectType,
    parameters: body.parameters || "{}",
  }).where(and(eq(effectData.id, id), eq(effectData.titleId, titleId))).run();

  return c.json({ success: true });
});

skillsAdminApi.delete("/effects/:titleId/:id", requirePermission("contents", "delete"), async (c) => {
  const titleId = c.req.param("titleId");
  const id = c.req.param("id");
  const db = createDb(c.env.DB);
  await db.delete(effectData).where(and(eq(effectData.id, id), eq(effectData.titleId, titleId))).run();
  return c.json({ success: true });
});


// ===========================================================================
// 2. Skills Master API (titleId ごとに完全分離)
// ===========================================================================

skillsAdminApi.get("/skills/:titleId", requirePermission("dashboard", "read"), async (c) => {
  const titleId = c.req.param("titleId");
  const db = createDb(c.env.DB);

  const rows = await getSkillsByTitle(db, c.env.CACHE, titleId);
  const list = [...rows].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  const formatted = list.map((s) => {
    let effKey = "";
    try {
      if (s.effectData) {
        const parsed = JSON.parse(s.effectData);
        if (parsed.effectKey) effKey = parsed.effectKey;
      }
    } catch {}
    return {
      id: s.id,
      skillKey: s.skillKey,
      name: s.name,
      skillType: s.skillType,
      element: s.element || "",
      mpCost: s.mpCost,
      cooldownSeconds: s.cooldownSeconds,
      description: s.description,
      effectKey: effKey,
      levelTableKey: s.levelTableId || "",
      icon: s.iconUrl || "✨",
    };
  });

  return c.json({ success: true, skills: formatted });
});

skillsAdminApi.post("/skills/:titleId", requirePermission("contents", "create"), async (c) => {
  const titleId = c.req.param("titleId");
  const body = await c.req.json<{
    skillKey?: string;
    name: string;
    skillType: string;
    element?: string;
    mpCost?: number;
    cooldownSeconds?: number;
    description: string;
    effectKey?: string;
    levelTableKey?: string;
    icon?: string;
  }>();

  if (!body.name || !body.skillType) {
    return c.json({ success: false, error: "name and skillType are required" }, 400);
  }

  const db = createDb(c.env.DB);
  const id = generateId("sk");
  const skillKey = String(body.skillKey || "").trim() || generateKey(KEY_PREFIX.skill);
  try {
    await db.insert(skills).values({
      id,
      titleId,
      skillKey,
      name: body.name,
      skillType: body.skillType,
      element: body.element || "",
      mpCost: body.mpCost ?? 0,
      cooldownSeconds: body.cooldownSeconds ?? 0,
      description: body.description || "",
      effectData: JSON.stringify({ effectKey: body.effectKey || "" }),
      iconUrl: body.icon || "✨",
    }).run();
    await invalidateSkillsCache(c.env.CACHE, titleId);
    return c.json({ success: true, id });
  } catch (e: any) {
    return c.json({ success: false, error: e.message || "Failed to create skill" }, 400);
  }
});

skillsAdminApi.put("/skills/:titleId/:id", requirePermission("contents", "update"), async (c) => {
  const titleId = c.req.param("titleId");
  const id = c.req.param("id");
  const body = await c.req.json<{
    skillKey: string;
    name: string;
    skillType: string;
    element?: string;
    mpCost?: number;
    cooldownSeconds?: number;
    description: string;
    effectKey?: string;
    levelTableKey?: string;
    icon?: string;
  }>();

  const db = createDb(c.env.DB);
  await db.update(skills).set({
    skillKey: body.skillKey,
    name: body.name,
    skillType: body.skillType,
    element: body.element || "",
    mpCost: body.mpCost ?? 0,
    cooldownSeconds: body.cooldownSeconds ?? 0,
    description: body.description || "",
    effectData: JSON.stringify({ effectKey: body.effectKey || "" }),
    iconUrl: body.icon || "✨",
  }).where(and(eq(skills.id, id), eq(skills.titleId, titleId))).run();

  await invalidateSkillsCache(c.env.CACHE, titleId);
  return c.json({ success: true });
});

skillsAdminApi.delete("/skills/:titleId/:id", requirePermission("contents", "delete"), async (c) => {
  const titleId = c.req.param("titleId");
  const id = c.req.param("id");
  const db = createDb(c.env.DB);
  await db.delete(skills).where(and(eq(skills.id, id), eq(skills.titleId, titleId))).run();
  await invalidateSkillsCache(c.env.CACHE, titleId);
  return c.json({ success: true });
});


// ===========================================================================
// 3. DAG Trees Master API (titleId ごとに完全分離)
// ===========================================================================

skillsAdminApi.get("/trees/:titleId", requirePermission("dashboard", "read"), async (c) => {
  const titleId = c.req.param("titleId");
  const db = createDb(c.env.DB);

  const trees = await getOrSetMasterCache(c.env.CACHE, masterCacheKeys.dagTreesByTitle(titleId), async () => {
    const graphs = await db.select().from(dagGraphs).where(eq(dagGraphs.titleId, titleId)).all();
    const result: any[] = [];

    for (const g of graphs) {
    const nodesList = await db.select().from(dagNodes).where(and(eq(dagNodes.titleId, titleId), eq(dagNodes.graphKey, g.graphKey))).all();
    const edgesList = await db.select().from(dagEdges).where(and(eq(dagEdges.titleId, titleId), eq(dagEdges.graphKey, g.graphKey))).all();

    const nodeIdToKey = new Map(nodesList.map((n) => [n.id, n.nodeKey]));

    const parentMap = new Map<string, string[]>();
    for (const n of nodesList) parentMap.set(n.nodeKey, []);
    for (const edge of edgesList) {
      const fromKey = nodeIdToKey.get(edge.fromNodeId);
      const toKey = nodeIdToKey.get(edge.toNodeId);
      if (fromKey && toKey) {
        const parents = parentMap.get(toKey) || [];
        parents.push(fromKey);
        parentMap.set(toKey, parents);
      }
    }

    const formattedNodes = nodesList.map((n) => {
      let meta: any = { skillKey: null, icon: "⭐", x: 300, y: 150, unlockCostPoints: 1 };
      try {
        if (n.description) meta = JSON.parse(n.description);
      } catch {}
      return {
        nodeKey: n.nodeKey,
        name: n.name,
        skillKey: meta.skillKey || null,
        icon: meta.icon || "⭐",
        x: meta.x ?? 300,
        y: meta.y ?? 150,
        unlockCostPoints: meta.unlockCostPoints ?? 1,
        parentKeys: parentMap.get(n.nodeKey) || [],
      };
    });

    result.push({
      id: g.id,
      graphKey: g.graphKey,
      name: g.name,
      description: g.description || "",
      tags: JSON.parse(g.tags || "[]"),
      version: g.version,
      nodes: formattedNodes,
    });
  }

    return result;
  });

  return c.json({ success: true, trees });
});

skillsAdminApi.post("/trees/:titleId", requirePermission("contents", "create"), async (c) => {
  const titleId = c.req.param("titleId");
  const body = await c.req.json<{
    id?: string;
    graphKey: string;
    name: string;
    description?: string;
    tags?: string[];
    version?: number;
    nodes: Array<{
      nodeKey: string;
      name: string;
      skillKey: string | null;
      icon: string;
      x: number;
      y: number;
      unlockCostPoints: number;
      parentKeys: string[];
    }>;
  }>();

  if (!body.name) {
    return c.json({ success: false, error: "name is required" }, 400);
  }

  const db = createDb(c.env.DB);
  const treeId = body.id && body.id.startsWith("tree_") ? body.id : generateId("tree");

  try {
    const existing = await db.select().from(dagGraphs).where(and(eq(dagGraphs.id, treeId), eq(dagGraphs.titleId, titleId))).get();
    const graphKey = String(body.graphKey || "").trim() || existing?.graphKey || generateKey(KEY_PREFIX.skillTree);
    if (existing) {
      await db.delete(dagEdges).where(and(eq(dagEdges.titleId, titleId), eq(dagEdges.graphKey, existing.graphKey))).run();
      await db.delete(dagNodes).where(and(eq(dagEdges.titleId, titleId), eq(dagEdges.graphKey, existing.graphKey))).run();
      await db.delete(dagGraphs).where(eq(dagGraphs.id, treeId)).run();
    }

    await db.insert(dagGraphs).values({
      id: treeId,
      titleId,
      graphKey,
      name: body.name,
      description: body.description || "",
      tags: JSON.stringify(body.tags || []),
      version: body.version ?? 1,
    }).run();

    const nodeKeyToId = new Map<string, string>();
    for (const n of body.nodes) {
      const dbNodeId = generateId("node");
      nodeKeyToId.set(n.nodeKey, dbNodeId);
      await db.insert(dagNodes).values({
        id: dbNodeId,
        titleId,
        graphKey,
        nodeKey: n.nodeKey,
        name: n.name,
        description: JSON.stringify({
          skillKey: n.skillKey,
          icon: n.icon,
          x: n.x,
          y: n.y,
          unlockCostPoints: n.unlockCostPoints,
        }),
      }).run();
    }

    // let edgeIdx = 1;
    for (const n of body.nodes) {
      const toId = nodeKeyToId.get(n.nodeKey);
      if (!toId) continue;
      for (const pKey of n.parentKeys) {
        const fromId = nodeKeyToId.get(pKey);
        if (fromId) {
          await db.insert(dagEdges).values({
            id: generateId("edge"),
            titleId,
            graphKey,
            fromNodeId: fromId,
            toNodeId: toId,
          }).run();
        }
      }
    }

    await invalidateDagGraphsCache(c.env.CACHE, titleId);
    return c.json({ success: true, id: treeId });
  } catch (e: any) {
    return c.json({ success: false, error: e.message || "Failed to save tree" }, 400);
  }
});

skillsAdminApi.delete("/trees/:titleId/:id", requirePermission("contents", "delete"), async (c) => {
  const titleId = c.req.param("titleId");
  const id = c.req.param("id");
  const db = createDb(c.env.DB);

  const graph = await db.select().from(dagGraphs).where(and(eq(dagGraphs.id, id), eq(dagGraphs.titleId, titleId))).get();
  if (graph) {
    await db.delete(dagEdges).where(and(eq(dagEdges.titleId, titleId), eq(dagEdges.graphKey, graph.graphKey))).run();
    await db.delete(dagNodes).where(and(eq(dagEdges.titleId, titleId), eq(dagEdges.graphKey, graph.graphKey))).run();
    await db.delete(dagGraphs).where(eq(dagGraphs.id, id)).run();
    await invalidateDagGraphsCache(c.env.CACHE, titleId);
  }

  return c.json({ success: true });
});
