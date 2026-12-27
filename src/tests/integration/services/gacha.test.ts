import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createDb } from "../../../server/db";
import { drawLottery } from "../../../server/services/gacha";

function uid(prefix: string) {
  return `${prefix}_${crypto.randomUUID()}`;
}

async function seedUser(userId = uid("user")) {
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
  )
    .bind(userId, "Test User", `${userId}@example.test`, 0, now, now)
    .run();
  return userId;
}

async function seedTitle(titleId = uid("title")) {
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO game_titles (id, name, environment, master_version, api_keys, date_reset_hour_utc, max_players, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(titleId, "Test Title", "Development", "v1.0.0", "[]", 0, 10, now, now)
    .run();
  return titleId;
}

async function seedPlayer(userId: string, titleId: string, playerId = uid("pl")) {
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO players (id, user_id, title_id, display_name, ip_address, last_login_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(playerId, userId, titleId, "Player", null, null, now, now)
    .run();
  return playerId;
}

async function seedCurrency(titleId: string, currencyCode: string, balancePolicy: "free_only" | "free_first" | "paid_only" = "free_only") {
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO currency_definitions (id, title_id, currency_code, name, description, balance_policy, icon_url, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(uid("cur"), titleId, currencyCode, currencyCode, "", balancePolicy, null, 1, now, now)
    .run();
}

async function grantFree(userId: string, titleId: string, currencyCode: string, amount: number) {
  const now = Date.now();
  // upsert-like: insert balance row; for tests we insert fresh.
  await env.DB.prepare(
    "INSERT INTO account_currency_balances (id, user_id, title_id, currency_code, paid_balance, free_balance, version, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(uid("bal"), userId, titleId, currencyCode, 0, amount, 1, now)
    .run();
}

async function seedItemDef(titleId: string, itemId: string, opts?: { maxStack?: number | null }) {
  const now = Date.now();
  const maxStack = opts?.maxStack === undefined ? 99 : opts.maxStack;
  await env.DB.prepare(
    "INSERT INTO item_definitions (id, title_id, item_id, name, description, icon_url, item_type, category, tags, rarity, max_stack, attributes, level_table_id, skill_tree_id, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(uid("idef"), titleId, itemId, itemId, "", null, "consumable", null, "[]", null, maxStack, null, null, null, 1, now, now)
    .run();
}

async function seedBundle(titleId: string, bundleId: string, items: Array<{ itemId: string; quantity: number; weight: number }>) {
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO bundles (id, title_id, bundle_key, name, description, tags, items, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(bundleId, titleId, `bundle_${bundleId}`, "Bundle", "", "[]", JSON.stringify(items), 1, now, now)
    .run();
}

async function seedGacha(params: {
  titleId: string;
  gachaId?: string;
  gachaKey: string;
  bundleId: string;
  currencyCode: string;
  singleCost: number;
  multiCosts?: Array<{ count: number; cost: number }>;
  isActive?: boolean;
}) {
  const now = Date.now();
  const gachaId = params.gachaId ?? uid("gacha");
  await env.DB.prepare(
    "INSERT INTO gacha_definitions (id, title_id, gacha_key, name, description, bundle_id, currency_code, single_cost, multi_costs, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(gachaId, params.titleId, params.gachaKey, params.gachaKey, "", params.bundleId, params.currencyCode, params.singleCost, JSON.stringify(params.multiCosts ?? []), params.isActive === false ? 0 : 1, now, now)
    .run();
  return gachaId;
}

describe("drawLottery (D1 integration)", () => {
  it("draws once, consumes free currency, grants inventory, and records a log", async () => {
    const db = createDb(env.DB);
    const userId = await seedUser();
    const titleId = await seedTitle();
    const playerId = await seedPlayer(userId, titleId);
    await seedCurrency(titleId, "GEM", "free_only");
    await grantFree(userId, titleId, "GEM", 1000);
    await seedItemDef(titleId, "potion", { maxStack: 99 });
    await seedItemDef(titleId, "elixir", { maxStack: 99 });
    const bundleId = uid("bundle");
    await seedBundle(titleId, bundleId, [
      { itemId: "potion", quantity: 1, weight: 1 },
      { itemId: "elixir", quantity: 2, weight: 0 + 1 },
    ]);
    await seedGacha({ titleId, gachaKey: "starter", bundleId, currencyCode: "GEM", singleCost: 100 });

    const result = await drawLottery(db, {
      userId,
      playerId,
      titleId,
      gachaKey: "starter",
      pullCount: 1,
      idempotencyKey: uid("idem"),
    });

    expect(result.idempotentReplay).toBe(false);
    expect(result.gachaKey).toBe("starter");
    expect(result.pullCount).toBe(1);
    expect(result.currencyCode).toBe("GEM");
    expect(result.costAmount).toBe(100);
    expect(result.balance.freeBalance).toBe(900);
    expect(result.balance.paidBalance).toBe(0);
    expect(result.prizes).toHaveLength(1);
    expect(["potion", "elixir"]).toContain(result.prizes[0].itemId);
    expect(result.prizes[0].pullIndex).toBe(0);
    expect(result.prizes[0].quantity).toBeGreaterThanOrEqual(1);

    const inv = await env.DB.prepare(
      "SELECT item_id AS itemId, quantity, item_instance_id AS itemInstanceId FROM inventories WHERE player_id = ?",
    ).bind(playerId).all<{ itemId: string; quantity: number; itemInstanceId: string }>();
    expect(inv.results.length).toBe(1);
    expect(inv.results[0].itemId).toBe(result.prizes[0].itemId);
    expect(inv.results[0].quantity).toBe(result.prizes[0].quantity);
    expect(inv.results[0].itemInstanceId).toBe(`${playerId}:${result.prizes[0].itemId}`);

    const log = await env.DB.prepare(
      "SELECT pull_count AS pullCount, cost_amount AS costAmount, idempotency_key AS idempotencyKey, result_hash AS resultHash FROM gacha_draw_logs WHERE id = ?",
    ).bind(result.drawId).first<{ pullCount: number; costAmount: number; idempotencyKey: string; resultHash: string }>();
    expect(log?.pullCount).toBe(1);
    expect(log?.costAmount).toBe(100);
    expect(typeof log?.resultHash).toBe("string");
    expect((log?.resultHash ?? "").length).toBe(64);
  });

  it("is idempotent for the same idempotencyKey (no double consume/grant)", async () => {
    const db = createDb(env.DB);
    const userId = await seedUser();
    const titleId = await seedTitle();
    const playerId = await seedPlayer(userId, titleId);
    await seedCurrency(titleId, "GEM", "free_only");
    await grantFree(userId, titleId, "GEM", 500);
    await seedItemDef(titleId, "potion", { maxStack: 99 });
    const bundleId = uid("bundle");
    await seedBundle(titleId, bundleId, [{ itemId: "potion", quantity: 1, weight: 1 }]);
    await seedGacha({ titleId, gachaKey: "single", bundleId, currencyCode: "GEM", singleCost: 100 });
    const idempotencyKey = uid("idem");

    const first = await drawLottery(db, { userId, playerId, titleId, gachaKey: "single", pullCount: 1, idempotencyKey });
    const second = await drawLottery(db, { userId, playerId, titleId, gachaKey: "single", pullCount: 1, idempotencyKey });

    expect(first.idempotentReplay).toBe(false);
    expect(second.idempotentReplay).toBe(true);
    expect(second.drawId).toBe(first.drawId);
    expect(second.prizes).toEqual(first.prizes);
    expect(second.balance.freeBalance).toBe(400);

    const bal = await env.DB.prepare(
      "SELECT free_balance AS freeBalance FROM account_currency_balances WHERE user_id = ? AND title_id = ? AND currency_code = ?",
    ).bind(userId, titleId, "GEM").first<{ freeBalance: number }>();
    expect(bal?.freeBalance).toBe(400);

    const inv = await env.DB.prepare(
      "SELECT quantity FROM inventories WHERE player_id = ? AND item_id = ?",
    ).bind(playerId, "potion").first<{ quantity: number }>();
    expect(inv?.quantity).toBe(1);

    const logs = await env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM gacha_draw_logs WHERE user_id = ? AND title_id = ? AND idempotency_key = ?",
    ).bind(userId, titleId, idempotencyKey).first<{ cnt: number }>();
    expect(logs?.cnt).toBe(1);
  });

  it("supports multi-pull cost and grants N prizes", async () => {
    const db = createDb(env.DB);
    const userId = await seedUser();
    const titleId = await seedTitle();
    const playerId = await seedPlayer(userId, titleId);
    await seedCurrency(titleId, "GEM", "free_only");
    await grantFree(userId, titleId, "GEM", 1000);
    await seedItemDef(titleId, "potion", { maxStack: 99 });
    const bundleId = uid("bundle");
    await seedBundle(titleId, bundleId, [{ itemId: "potion", quantity: 1, weight: 1 }]);
    await seedGacha({
      titleId,
      gachaKey: "multi",
      bundleId,
      currencyCode: "GEM",
      singleCost: 100,
      multiCosts: [{ count: 10, cost: 900 }],
    });

    const result = await drawLottery(db, {
      userId, playerId, titleId, gachaKey: "multi", pullCount: 10, idempotencyKey: uid("idem"),
    });

    expect(result.pullCount).toBe(10);
    expect(result.costAmount).toBe(900);
    expect(result.balance.freeBalance).toBe(100);
    expect(result.prizes).toHaveLength(10);
    expect(result.prizes.map((p) => p.pullIndex)).toEqual([0,1,2,3,4,5,6,7,8,9]);
    // All same stackable item => should aggregate into one inventory row
    const inv = await env.DB.prepare(
      "SELECT quantity FROM inventories WHERE player_id = ? AND item_id = ?",
    ).bind(playerId, "potion").first<{ quantity: number }>();
    expect(inv?.quantity).toBe(10);
  });

  it("fails when balance is insufficient and does not create a draw log", async () => {
    const db = createDb(env.DB);
    const userId = await seedUser();
    const titleId = await seedTitle();
    const playerId = await seedPlayer(userId, titleId);
    await seedCurrency(titleId, "GEM", "free_only");
    await grantFree(userId, titleId, "GEM", 50);
    await seedItemDef(titleId, "potion", { maxStack: 99 });
    const bundleId = uid("bundle");
    await seedBundle(titleId, bundleId, [{ itemId: "potion", quantity: 1, weight: 1 }]);
    await seedGacha({ titleId, gachaKey: "costly", bundleId, currencyCode: "GEM", singleCost: 100 });
    const idempotencyKey = uid("idem");

    await expect(
      drawLottery(db, { userId, playerId, titleId, gachaKey: "costly", pullCount: 1, idempotencyKey }),
    ).rejects.toThrow(/insufficient/);

    const bal = await env.DB.prepare(
      "SELECT free_balance AS freeBalance FROM account_currency_balances WHERE user_id = ? AND title_id = ? AND currency_code = ?",
    ).bind(userId, titleId, "GEM").first<{ freeBalance: number }>();
    expect(bal?.freeBalance).toBe(50);

    const logs = await env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM gacha_draw_logs WHERE user_id = ? AND idempotency_key = ?",
    ).bind(userId, idempotencyKey).first<{ cnt: number }>();
    expect(logs?.cnt).toBe(0);
  });

  it("rejects inactive gacha / unknown gacha / non-free_only currency / bad idempotencyKey", async () => {
    const db = createDb(env.DB);
    const userId = await seedUser();
    const titleId = await seedTitle();
    const playerId = await seedPlayer(userId, titleId);
    await seedCurrency(titleId, "GEM", "free_only");
    await grantFree(userId, titleId, "GEM", 1000);
    await seedItemDef(titleId, "potion", { maxStack: 99 });
    const bundleId = uid("bundle");
    await seedBundle(titleId, bundleId, [{ itemId: "potion", quantity: 1, weight: 1 }]);
    await seedGacha({ titleId, gachaKey: "inactive", bundleId, currencyCode: "GEM", singleCost: 100, isActive: false });

    await expect(
      drawLottery(db, { userId, playerId, titleId, gachaKey: "inactive", pullCount: 1, idempotencyKey: uid("idem") }),
    ).rejects.toThrow("gacha is inactive");

    await expect(
      drawLottery(db, { userId, playerId, titleId, gachaKey: "missing", pullCount: 1, idempotencyKey: uid("idem") }),
    ).rejects.toThrow("gacha not found");

    await expect(
      drawLottery(db, { userId, playerId, titleId, gachaKey: "inactive", pullCount: 1, idempotencyKey: "short" }),
    ).rejects.toThrow("idempotencyKey is required");

    // non-free_only currency is rejected by product rule
    await seedCurrency(titleId, "PAID", "paid_only");
    await seedGacha({ titleId, gachaKey: "paidgacha", bundleId, currencyCode: "PAID", singleCost: 100 });
    await expect(
      drawLottery(db, { userId, playerId, titleId, gachaKey: "paidgacha", pullCount: 1, idempotencyKey: uid("idem") }),
    ).rejects.toThrow("gacha currently supports free_only currencies only");
  });
});
