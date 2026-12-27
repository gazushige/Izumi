import { Hono } from "hono";
import type { Context } from "hono";
import { createAuth, type Env } from "../auth";
import { createDb } from "../db";
import { user } from "../db/auth-schema";
import { players, playerBans, accountCurrencyBalances, friends, guildMembers, guilds } from "../db/game-schema";
import { eq, and, isNull, or, inArray } from "drizzle-orm";
import { adminOnly } from "../middleware/admin";
import { requirePermission } from "../middleware/require-permission";

const ROLES = ["root", "senior_staff", "staff", "user"] as const;
type Role = (typeof ROLES)[number];
const isRole = (v: unknown): v is Role =>
  typeof v === "string" && (ROLES as readonly string[]).includes(v);

async function getActor(c: Context<{ Bindings: Env }>) {
  const session = await createAuth(c.env).api.getSession({ headers: c.req.raw.headers });
  const role = session?.user.role;
  if (!session || !isRole(role)) return null;
  return { id: session.user.id, role };
}

export const playersAdminApi = new Hono<{ Bindings: Env }>();

playersAdminApi.use("*", adminOnly);

// 1. 指定タイトルのプレイヤー一覧取得 (タイトルごとにフィルター)
playersAdminApi.get("/:titleId", requirePermission("users", "read"), async (c) => {
  const titleId = c.req.param("titleId");
  const db = createDb(c.env.DB);

  // プレイヤー一覧と紐づくユーザー情報、通貨残高、最新BAN履歴などを取得
  const rows = await db
    .select({
      player: players,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
      },
    })
    .from(players)
    .innerJoin(user, eq(players.userId, user.id))
    .where(eq(players.titleId, titleId))
    .all();

  // 各プレイヤーの通貨残高やBAN状態を付与して整形
  const result = await Promise.all(
    rows.map(async ({ player, user: u }) => {
      // 通貨残高合計
      // Account-scoped balances (user_id + title_id). Shared across players in same account/title.
      const currencies = await db
        .select()
        .from(accountCurrencyBalances)
        .where(and(eq(accountCurrencyBalances.userId, player.userId), eq(accountCurrencyBalances.titleId, player.titleId)))
        .all();

      const goldRecord = currencies.find((vc) => vc.currencyCode === "GOLD");
      const gemRecord = currencies.find((vc) => vc.currencyCode === "GEM");

      // アクティブなBAN履歴があるか確認 (revoked_at is null)
      const activeBan = await db
        .select()
        .from(playerBans)
        .where(and(eq(playerBans.playerId, player.id), isNull(playerBans.revokedAt)))
        .get();

      let status: "active" | "suspended" | "banned" = "active";
      if (activeBan) {
        status = activeBan.expiresAt ? "suspended" : "banned";
      }

      // 所属ギルド (1プレイヤーにつき最大1ギルド)
      const membership = await db
        .select({
          guildId: guildMembers.guildId,
          guildName: guilds.name,
          role: guildMembers.role,
        })
        .from(guildMembers)
        .innerJoin(guilds, eq(guildMembers.guildId, guilds.id))
        .where(eq(guildMembers.playerId, player.id))
        .get();

      return {
        account_id: u.id,
        user_id: player.id, // 独自の Player ID
        display_name: player.displayName,
        email: u.email,
        ip: player.ip_address || "127.0.0.1",
        last_login_at: player.lastLoginAt ? new Date(player.lastLoginAt).toISOString().replace("T", " ").substring(0, 19) : "Never",
        created_at: player.createdAt ? new Date(player.createdAt).toISOString().replace("T", " ").substring(0, 19) : "",
        status,
        level: 1, // TODO: レベルテーブル連携時に反映
        gold: goldRecord ? goldRecord.freeBalance + goldRecord.paidBalance : 0,
        gems: gemRecord ? gemRecord.paidBalance + gemRecord.freeBalance : 0,
        guild: membership
          ? { id: membership.guildId, name: membership.guildName, role: membership.role }
          : null,
      };
    })
  );

  return c.json({ success: true, players: result });
});

// 2. プレイヤーのフレンド関係一覧 (閲覧のみ・管理者は介入しない)
playersAdminApi.get("/:playerId/friends", requirePermission("users", "read"), async (c) => {
  const playerId = c.req.param("playerId");
  const db = createDb(c.env.DB);

  const player = await db.select({ id: players.id }).from(players).where(eq(players.id, playerId)).get();
  if (!player) return c.json({ error: "Player not found" }, 404);

  const rows = await db
    .select({
      id: friends.id,
      requesterId: friends.requesterId,
      addresseeId: friends.addresseeId,
      status: friends.status,
      createdAt: friends.createdAt,
      updatedAt: friends.updatedAt,
    })
    .from(friends)
    .where(or(eq(friends.requesterId, playerId), eq(friends.addresseeId, playerId)))
    .all();

  const otherIds = [...new Set(rows.map((r) => (r.requesterId === playerId ? r.addresseeId : r.requesterId)))];
  const otherPlayers = otherIds.length > 0
    ? await db
        .select({ id: players.id, displayName: players.displayName })
        .from(players)
        .where(inArray(players.id, otherIds))
        .all()
    : [];
  const nameById = new Map(otherPlayers.map((p) => [p.id, p.displayName]));

  const result = rows.map((r) => {
    const outgoing = r.requesterId === playerId;
    const otherId = outgoing ? r.addresseeId : r.requesterId;
    return {
      id: r.id,
      other_player_id: otherId,
      other_display_name: nameById.get(otherId) ?? "(Unknown player)",
      status: r.status as "Pending" | "Accepted" | "Blocked",
      direction: outgoing ? ("outgoing" as const) : ("incoming" as const),
      created_at: r.createdAt ? new Date(r.createdAt).toISOString().replace("T", " ").substring(0, 19) : "",
      updated_at: r.updatedAt ? new Date(r.updatedAt).toISOString().replace("T", " ").substring(0, 19) : "",
    };
  });

  return c.json({ success: true, friends: result });
});

// 3. プレイヤーのステータス変更 (Active / Suspended / Banned) - 要 senior_staff 以上
playersAdminApi.put("/:playerId/status", requirePermission("users", "update"), async (c) => {
  const actor = await getActor(c);
  if (!actor || (actor.role !== "root" && actor.role !== "senior_staff")) {
    return c.json({ error: "Forbidden. Senior staff or root admin role is required to modify player status." }, 403);
  }

  const playerId = c.req.param("playerId");
  const body = await c.req.json<{ status?: string; reason?: string }>().catch(() => ({}) as { status?: string; reason?: string });
  const newStatus = body.status;

  if (!["active", "suspended", "banned"].includes(newStatus || "")) {
    return c.json({ error: "Invalid status" }, 400);
  }

  const db = createDb(c.env.DB);
  const player = await db.select().from(players).where(eq(players.id, playerId)).get();
  if (!player) return c.json({ error: "Player not found" }, 404);

  // 既存のアクティブなBANを解除
  await db
    .update(playerBans)
    .set({ revokedAt: Date.now(), revokedByUserId: actor.id })
    .where(and(eq(playerBans.playerId, playerId), isNull(playerBans.revokedAt)))
    .run();

  // 新たにステータスに応じたBANレコードを作成 (suspended または banned の場合)
  if (newStatus === "banned" || newStatus === "suspended") {
    const banId = `ban_${Math.random().toString(36).substring(2, 10)}`;
    const expiresAt = newStatus === "suspended" ? Date.now() + 7 * 24 * 60 * 60 * 1000 : null; // サスペンドは7日間
    await db.insert(playerBans).values({
      id: banId,
      playerId,
      reason: body.reason || `Administrative action: ${newStatus}`,
      bannedByUserId: actor.id,
      startsAt: Date.now(),
      expiresAt,
    }).run();
  }

  return c.json({ success: true });
});

// 4. プレイヤーのハードデリート (法的トラブル・ユーザーからの完全削除要請等のための非常用) - root のみ
playersAdminApi.delete("/:playerId", requirePermission("users", "delete"), async (c) => {
  const actor = await getActor(c);
  if (!actor || actor.role !== "root") {
    return c.json({ error: "Forbidden. Only root admin can perform hard deletion of player data." }, 403);
  }

  const playerId = c.req.param("playerId");
  const db = createDb(c.env.DB);

  const player = await db.select().from(players).where(eq(players.id, playerId)).get();
  if (!player) return c.json({ error: "Player not found" }, 404);

  // DBの外部キー cascade により関連データも一括削除される
  await db.delete(players).where(eq(players.id, playerId)).run();

  return c.json({ success: true });
});
