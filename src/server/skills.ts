import { Hono } from "hono";
import { createDb } from "./db";
import type { Env } from "./auth";
import { skills, effectData, dagGraphs, dagNodes, dagEdges } from "./db/game-schema";
import { eq, and, desc } from "drizzle-orm";
import { adminOnly } from "./middleware/admin";
import { requirePermission } from "./middleware/require-permission";

export const skillsAdminApi = new Hono<{ Bindings: Env }>();

skillsAdminApi.use("*", adminOnly);

// ===========================================================================
// 1. Effects Master API
// ===========================================================================

skillsAdminApi.get("/effects/:titleId", requirePermission("dashboard", "read"), async (c) => {
  const titleId = c.req.param("titleId");
  const db = createDb(c.env.DB);

  const rows = await db.select().from(effectData).where(eq(effectData.titleId, titleId)).all();

  if (rows.length === 0) {
    const defaults = [
      {
        id: "eff_1",
        titleId,
        effectKey: "eff_burn_damage",
        name: "火傷効果",
        description: "継続的な炎ダメージを与える。",
        tags: JSON.stringify(["damage", "fire", "debuff"]),
        effectType: "Damage",
        parameters: JSON.stringify({ dmg: 50, duration: 3 }),
      },
      {
        id: "eff_2",
        titleId,
        effectKey: "eff_hp_heal",
        name: "HP回復",
        description: "対象のHPを即時回復する。",
        tags: JSON.stringify(["heal", "utility"]),
        effectType: "Heal",
        parameters: JSON.stringify({ heal: 100 }),
      },
      {
        id: "eff_3",
        titleId,
        effectKey: "eff_atk_buff",
        name: "攻撃力強化バフ",
        description: "一定時間攻撃力を上昇させる。",
        tags: JSON.stringify(["buff", "status"]),
        effectType: "Buff",
        parameters: JSON.stringify({ rate: 1.2, duration: 10 }),
      },
    ];
    for (const d of defaults) {
      await db.insert(effectData).values(d).run();
    }
  }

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
    effectKey: string;
    name: string;
    description?: string;
    tags?: string[];
    effectType: string;
    parameters?: string;
  }>();

  if (!body.effectKey || !body.name || !body.effectType) {
    return c.json({ success: false, error: "effectKey, name, and effectType are required" }, 400);
  }

  const db = createDb(c.env.DB);
  const id = `eff_${Date.now()}`;
  try {
    await db.insert(effectData).values({
      id,
      titleId,
      effectKey: body.effectKey,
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
// 2. Skills Master API
// ===========================================================================

skillsAdminApi.get("/skills/:titleId", requirePermission("dashboard", "read"), async (c) => {
  const titleId = c.req.param("titleId");
  const db = createDb(c.env.DB);

  const rows = await db.select().from(skills).where(eq(skills.titleId, titleId)).all();

  if (rows.length === 0) {
    const defaults = [
      { id: "sk_1", titleId, skillKey: "root_magus", name: "魔術師の源流", skillType: "Ultimate", element: "Light", mpCost: 0, cooldownSeconds: 0, description: "起源の魔法。", effectData: JSON.stringify({ effectKey: "eff_atk_buff" }), iconUrl: "🌌" },
      { id: "sk_2", titleId, skillKey: "fire_1", name: "ファイアボルト I", skillType: "Active", element: "Fire", mpCost: 10, cooldownSeconds: 2, description: "初級炎魔法。", effectData: JSON.stringify({ effectKey: "eff_burn_damage" }), iconUrl: "🔥" },
      { id: "sk_3", titleId, skillKey: "fire_2", name: "ファイアボルト II", skillType: "Active", element: "Fire", mpCost: 18, cooldownSeconds: 3, description: "中級炎魔法。", effectData: JSON.stringify({ effectKey: "eff_burn_damage" }), iconUrl: "🔥" },
      { id: "sk_4", titleId, skillKey: "flame_strike", name: "フレイムストライク", skillType: "Active", element: "Fire", mpCost: 35, cooldownSeconds: 6, description: "爆発魔法。", effectData: JSON.stringify({ effectKey: "eff_burn_damage" }), iconUrl: "💥" },
      { id: "sk_5", titleId, skillKey: "magic_shield", name: "マジックシールド", skillType: "Buff", element: "Water", mpCost: 15, cooldownSeconds: 10, description: "物理・魔法障壁。", effectData: JSON.stringify({ effectKey: "eff_hp_heal" }), iconUrl: "🛡️" },
      { id: "sk_6", titleId, skillKey: "mana_flow", name: "マナフロー", skillType: "Passive", element: "Light", mpCost: 0, cooldownSeconds: 0, description: "MP回復バフ。", effectData: JSON.stringify({ effectKey: "eff_atk_buff" }), iconUrl: "🌊" },
      { id: "sk_7", titleId, skillKey: "ultimate_fusion", name: "アルカナ・フュージョン", skillType: "Ultimate", element: "Lightning", mpCost: 60, cooldownSeconds: 20, description: "全AND合流究極魔法。", effectData: JSON.stringify({ effectKey: "eff_hp_heal" }), iconUrl: "✨" },
    ];
    for (const d of defaults) {
      await db.insert(skills).values(d).run();
    }
  }

  const list = await db.select().from(skills).where(eq(skills.titleId, titleId)).orderBy(desc(skills.createdAt)).all();
  const formatted = list.map((s) => {
    let effKey = "eff_atk_buff";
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

  if (!body.skillKey || !body.name || !body.skillType) {
    return c.json({ success: false, error: "skillKey, name, and skillType are required" }, 400);
  }

  const db = createDb(c.env.DB);
  const id = `sk_${Date.now()}`;
  try {
    await db.insert(skills).values({
      id,
      titleId,
      skillKey: body.skillKey,
      name: body.name,
      skillType: body.skillType,
      element: body.element || "",
      mpCost: body.mpCost ?? 0,
      cooldownSeconds: body.cooldownSeconds ?? 0,
      description: body.description || "",
      effectData: JSON.stringify({ effectKey: body.effectKey || "" }),
      iconUrl: body.icon || "✨",
    }).run();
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

  return c.json({ success: true });
});

skillsAdminApi.delete("/skills/:titleId/:id", requirePermission("contents", "delete"), async (c) => {
  const titleId = c.req.param("titleId");
  const id = c.req.param("id");
  const db = createDb(c.env.DB);
  await db.delete(skills).where(and(eq(skills.id, id), eq(skills.titleId, titleId))).run();
  return c.json({ success: true });
});


// ===========================================================================
// 3. DAG Trees Master API (dagGraphs, dagNodes, dagEdges)
// ===========================================================================

skillsAdminApi.get("/trees/:titleId", requirePermission("dashboard", "read"), async (c) => {
  const titleId = c.req.param("titleId");
  const db = createDb(c.env.DB);

  const graphRows = await db.select().from(dagGraphs).where(eq(dagGraphs.titleId, titleId)).all();

  if (graphRows.length === 0) {
    const defaultGraphId = "tree_1";
    const defaultGraphKey = "magus_constellation_v1";
    await db.insert(dagGraphs).values({
      id: defaultGraphId,
      titleId,
      graphKey: defaultGraphKey,
      name: "魔術師の星盤ツリー",
      description: "スロットノードをキャンバス上に自由に配置・結線し、スキルをD&Dでリンクさせるツリー構造マスター。",
      tags: JSON.stringify(["magus", "fire", "magic"]),
      version: 1,
    }).run();

    const defaultNodes = [
      { id: "n_root", titleId, graphKey: defaultGraphKey, nodeKey: "n_root", name: "Root スロット", description: JSON.stringify({ skillKey: "root_magus", icon: "🌌", x: 400, y: 70, unlockCostPoints: 1 }) },
      { id: "n_f1", titleId, graphKey: defaultGraphKey, nodeKey: "n_f1", name: "左翼スロット A", description: JSON.stringify({ skillKey: "fire_1", icon: "🔥", x: 220, y: 190, unlockCostPoints: 2 }) },
      { id: "n_shield", titleId, graphKey: defaultGraphKey, nodeKey: "n_shield", name: "中央スロット B", description: JSON.stringify({ skillKey: "magic_shield", icon: "🛡️", x: 400, y: 190, unlockCostPoints: 2 }) },
      { id: "n_flow", titleId, graphKey: defaultGraphKey, nodeKey: "n_flow", name: "右翼スロット C", description: JSON.stringify({ skillKey: "mana_flow", icon: "🌊", x: 580, y: 190, unlockCostPoints: 2 }) },
      { id: "n_f2", titleId, graphKey: defaultGraphKey, nodeKey: "n_f2", name: "発展スロット A-2", description: JSON.stringify({ skillKey: "fire_2", icon: "🔥", x: 220, y: 330, unlockCostPoints: 3 }) },
      { id: "n_strike", titleId, graphKey: defaultGraphKey, nodeKey: "n_strike", name: "奥地スロット A-3", description: JSON.stringify({ skillKey: "flame_strike", icon: "💥", x: 220, y: 470, unlockCostPoints: 4 }) },
      { id: "n_fusion", titleId, graphKey: defaultGraphKey, nodeKey: "n_fusion", name: "究極合流スロット (AND)", description: JSON.stringify({ skillKey: "ultimate_fusion", icon: "✨", x: 400, y: 470, unlockCostPoints: 5 }) },
    ];
    for (const n of defaultNodes) {
      await db.insert(dagNodes).values(n).run();
    }

    const defaultEdges = [
      { id: "e_1", titleId, graphKey: defaultGraphKey, fromNodeId: "n_root", toNodeId: "n_f1" },
      { id: "e_2", titleId, graphKey: defaultGraphKey, fromNodeId: "n_root", toNodeId: "n_shield" },
      { id: "e_3", titleId, graphKey: defaultGraphKey, fromNodeId: "n_root", toNodeId: "n_flow" },
      { id: "e_4", titleId, graphKey: defaultGraphKey, fromNodeId: "n_f1", toNodeId: "n_f2" },
      { id: "e_5", titleId, graphKey: defaultGraphKey, fromNodeId: "n_f2", toNodeId: "n_strike" },
      { id: "e_6", titleId, graphKey: defaultGraphKey, fromNodeId: "n_strike", toNodeId: "n_fusion" },
      { id: "e_7", titleId, graphKey: defaultGraphKey, fromNodeId: "n_shield", toNodeId: "n_fusion" },
    ];
    for (const e of defaultEdges) {
      await db.insert(dagEdges).values(e).run();
    }
  }

  const graphs = await db.select().from(dagGraphs).where(eq(dagGraphs.titleId, titleId)).all();
  const trees = [];

  for (const g of graphs) {
    const nodesList = await db.select().from(dagNodes).where(and(eq(dagNodes.titleId, titleId), eq(dagNodes.graphKey, g.graphKey))).all();
    const edgesList = await db.select().from(dagEdges).where(and(eq(dagEdges.titleId, titleId), eq(dagEdges.graphKey, g.graphKey))).all();

    const nodeIdToKey = new Map(nodesList.map((n) => [n.id, n.nodeKey]));

    // parentKeys の構築: toNodeId に向かう edges から fromNodeId の nodeKey を集める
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

    trees.push({
      id: g.id,
      graphKey: g.graphKey,
      name: g.name,
      description: g.description || "",
      tags: JSON.parse(g.tags || "[]"),
      version: g.version,
      nodes: formattedNodes,
    });
  }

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

  if (!body.graphKey || !body.name) {
    return c.json({ success: false, error: "graphKey and name are required" }, 400);
  }

  const db = createDb(c.env.DB);
  const treeId = body.id || `tree_${Date.now()}`;

  try {
    // 既存削除（更新の場合）
    const existing = await db.select().from(dagGraphs).where(and(eq(dagGraphs.id, treeId), eq(dagGraphs.titleId, titleId))).get();
    if (existing) {
      await db.delete(dagEdges).where(and(eq(dagEdges.titleId, titleId), eq(dagEdges.graphKey, existing.graphKey))).run();
      await db.delete(dagNodes).where(and(eq(dagNodes.titleId, titleId), eq(dagNodes.graphKey, existing.graphKey))).run();
      await db.delete(dagGraphs).where(eq(dagGraphs.id, treeId)).run();
    }

    await db.insert(dagGraphs).values({
      id: treeId,
      titleId,
      graphKey: body.graphKey,
      name: body.name,
      description: body.description || "",
      tags: JSON.stringify(body.tags || []),
      version: body.version ?? 1,
    }).run();

    const nodeKeyToId = new Map<string, string>();
    for (const n of body.nodes) {
      const dbNodeId = `${treeId}_${n.nodeKey}`;
      nodeKeyToId.set(n.nodeKey, dbNodeId);
      await db.insert(dagNodes).values({
        id: dbNodeId,
        titleId,
        graphKey: body.graphKey,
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

    let edgeIdx = 1;
    for (const n of body.nodes) {
      const toId = nodeKeyToId.get(n.nodeKey);
      if (!toId) continue;
      for (const pKey of n.parentKeys) {
        const fromId = nodeKeyToId.get(pKey);
        if (fromId) {
          await db.insert(dagEdges).values({
            id: `edge_${treeId}_${edgeIdx++}`,
            titleId,
            graphKey: body.graphKey,
            fromNodeId: fromId,
            toNodeId: toId,
          }).run();
        }
      }
    }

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
    await db.delete(dagNodes).where(and(eq(dagNodes.titleId, titleId), eq(dagNodes.graphKey, graph.graphKey))).run();
    await db.delete(dagGraphs).where(eq(dagGraphs.id, id)).run();
  }

  return c.json({ success: true });
});
