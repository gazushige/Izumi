import { createDb } from "../db";

import {  eq } from "drizzle-orm";

import {  guilds, guildMembers, guildThreads, guildThreadResponses, players } from "../db/game-schema";

import { requirePermission } from "../middleware/require-permission";
import { Hono } from "hono";
import type { Env } from "../auth";

export const groupApi = new Hono<{ Bindings: Env }>();

// ===========================================================================
// Guilds (Groups) Management APIs
// ===========================================================================

groupApi.get("/groups/:titleId", requirePermission("dashboard", "read"), async (c) => {
  const titleId = c.req.param("titleId");
  const db = createDb(c.env.DB);

  // 1. タイトル内のギルド一覧を取得
  const guildList = await db.select().from(guilds).where(eq(guilds.titleId, titleId)).all();

  const results = [];
  for (const g of guildList) {
    // 2. メンバー一覧の取得
    const membersList = await db
      .select({
        id: guildMembers.id,
        playerId: guildMembers.playerId,
        role: guildMembers.role,
        contribution: guildMembers.contribution,
        joinedAt: guildMembers.joinedAt,
        displayName: players.displayName,
      })
      .from(guildMembers)
      .innerJoin(players, eq(guildMembers.playerId, players.id))
      .where(eq(guildMembers.guildId, g.id))
      .all();

    const formattedMembers = membersList.map((m) => ({
      id: m.id,
      name: m.displayName,
      role: (m.role.toLowerCase() === "master" ? "leader" : m.role.toLowerCase() === "r4" ? "sub_leader" : "member") as any,
      level: 10,
      contribution: m.contribution,
      joinedAt: new Date(m.joinedAt).toISOString().split("T")[0],
      lastActive: "Recently",
    }));

    // 3. スレッド一覧の取得
    const threadsList = await db
      .select({
        id: guildThreads.id,
        title: guildThreads.title,
        createdAt: guildThreads.createdAt,
        authorName: players.displayName,
        threadId: guildThreads.id,
      })
      .from(guildThreads)
      .innerJoin(players, eq(guildThreads.playerId, players.id))
      .where(eq(guildThreads.guildId, g.id))
      .all();

    const formattedPosts = [];
    for (const th of threadsList) {
      const responsesList = await db
        .select({
          id: guildThreadResponses.id,
          body: guildThreadResponses.body,
          createdAt: guildThreadResponses.createdAt,
          authorName: players.displayName,
        })
        .from(guildThreadResponses)
        .innerJoin(players, eq(guildThreadResponses.playerId, players.id))
        .where(eq(guildThreadResponses.threadId, th.threadId))
        .all();

      formattedPosts.push({
        id: th.id,
        title: th.title,
        authorName: th.authorName,
        content: th.title,
        createdAt: new Date(th.createdAt).toISOString().replace("T", " ").substring(0, 16),
        replies: responsesList.map((r) => ({
          id: r.id,
          authorName: r.authorName,
          content: r.body,
          createdAt: new Date(r.createdAt).toISOString().replace("T", " ").substring(0, 16),
        })),
      });
    }

    results.push({
      id: g.id,
      name: g.name,
      tag: JSON.parse(g.tags || '[""]')[0] || "GLD",
      level: g.level,
      currentNumberOfMembers: formattedMembers.length,
      maxMembers: g.maxMembers,
      leaderName: formattedMembers.find((m) => m.role === "leader")?.name || "Unknown",
      notice: g.notice || "",
      joinPolicy: (g.joinPolicy.toLowerCase() === "open" ? "open" : g.joinPolicy.toLowerCase() === "approval" ? "approval" : "invite_only") as any,
      createdAt: new Date(g.createdAt).toISOString().split("T")[0],
      members: formattedMembers,
      posts: formattedPosts,
    });
  }

  // もしDBにギルドが1件もなければ、テスト用にシードデータを1件自動挿入して返す
  if (results.length === 0) {
    const defaultPlayer = await db.select().from(players).where(eq(players.titleId, titleId)).get();
    if (defaultPlayer) {
      const gId = `g_seed_${Date.now()}`;
      await db.insert(guilds).values({
        id: gId,
        titleId,
        name: "DragonSlayers (DB)",
        tags: '["DS"]',
        level: 5,
        maxMembers: 30,
        joinPolicy: "Approval",
        notice: "Connected to real D1 Database successfully!",
      }).run();
      await db.insert(guildMembers).values({
        id: `gm_${Date.now()}`,
        guildId: gId,
        playerId: defaultPlayer.id,
        role: "Master",
        contribution: 5000,
      }).run();
    }
  }

  return c.json({ success: true, guilds: results.length > 0 ? results : [] });
});

groupApi.delete("/groups/:groupId", requirePermission("contents", "delete"), async (c) => {
  const groupId = c.req.param("groupId");
  const db = createDb(c.env.DB);
  await db.delete(guilds).where(eq(guilds.id, groupId)).run();
  return c.json({ success: true });
});

groupApi.delete("/groups/posts/:postId", requirePermission("contents", "delete"), async (c) => {
  const postId = c.req.param("postId");
  const db = createDb(c.env.DB);
  await db.delete(guildThreads).where(eq(guildThreads.id, postId)).run();
  return c.json({ success: true });
});

groupApi.delete("/groups/replies/:replyId", requirePermission("contents", "delete"), async (c) => {
  const replyId = c.req.param("replyId");
  const db = createDb(c.env.DB);
  await db.delete(guildThreadResponses).where(eq(guildThreadResponses.id, replyId)).run();
  return c.json({ success: true });
});
