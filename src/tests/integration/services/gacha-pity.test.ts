import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createDb } from "../../../server/db";
import { computeDrawSelectionsWithPity, drawLottery, replayLotteryDraw } from "../../../server/services/gacha";

function uid(prefix: string) { return `${prefix}_${crypto.randomUUID()}`; }

async function seedUser(userId = uid("user")) {
  const now = Date.now();
  await env.DB.prepare("INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(userId, "Test User", `${userId}@example.test`, 0, now, now).run();
  return userId;
}
async function seedTitle(titleId = uid("title")) {
  const now = Date.now();
  await env.DB.prepare("INSERT INTO game_titles (id, name, environment, master_version, api_keys, date_reset_hour_utc, max_players, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(titleId, "Test Title", "Development", "v1.0.0", "[]", 0, 10, now, now).run();
  return titleId;
}
async function seedPlayer(userId: string, titleId: string, playerId = uid("pl")) {
  const now = Date.now();
  await env.DB.prepare("INSERT INTO players (id, user_id, title_id, display_name, ip_address, last_login_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(playerId, userId, titleId, "Player", null, null, now, now).run();
  return playerId;
}
async function seedCurrency(titleId: string, currencyCode: string, balancePolicy = "free_only") {
  const now = Date.now();
  await env.DB.prepare("INSERT INTO currency_definitions (id, title_id, currency_code, name, description, balance_policy, icon_url, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(uid("cur"), titleId, currencyCode, currencyCode, "", balancePolicy, null, 1, now, now).run();
}
async function grantFree(userId: string, titleId: string, currencyCode: string, amount: number) {
  const now = Date.now();
  await env.DB.prepare("INSERT INTO account_currency_balances (id, user_id, title_id, currency_code, paid_balance, free_balance, version, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(uid("bal"), userId, titleId, currencyCode, 0, amount, 1, now).run();
}
async function seedItemDef(titleId: string, itemId: string, maxStack: number | null = 99) {
  const now = Date.now();
  await env.DB.prepare("INSERT INTO item_definitions (id, title_id, item_id, name, description, icon_url, item_type, category, tags, rarity, max_stack, attributes, level_table_id, skill_tree_id, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(uid("idef"), titleId, itemId, itemId, "", null, "consumable", null, "[]", null, maxStack, null, null, null, 1, now, now).run();
}
async function seedBundle(titleId: string, bundleId: string, items: Array<{ itemId: string; quantity: number; weight: number }>) {
  const now = Date.now();
  await env.DB.prepare("INSERT INTO bundles (id, title_id, bundle_key, name, description, tags, items, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(bundleId, titleId, `bundle_${bundleId}`, "Bundle", "", "[]", JSON.stringify(items), 1, now, now).run();
}
async function seedGacha(params: { titleId: string; gachaKey: string; bundleId: string; currencyCode: string; singleCost: number; pityType?: "hard" | "rate_up" | null; pityThreshold?: number | null; pityItemId?: string | null; pityRateMultiplier?: number | null; }) {
  const now = Date.now();
  await env.DB.prepare("INSERT INTO gacha_definitions (id, title_id, gacha_key, name, description, bundle_id, currency_code, single_cost, multi_costs, pity_type, pity_threshold, pity_item_id, pity_rate_multiplier, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(uid("gacha"), params.titleId, params.gachaKey, params.gachaKey, "", params.bundleId, params.currencyCode, params.singleCost, "[]", params.pityType ?? null, params.pityThreshold ?? null, params.pityItemId ?? null, params.pityRateMultiplier ?? null, 1, now, now).run();
}

async function getPityCounter(playerId: string, gachaKey: string, titleId: string) {
  const g = await env.DB.prepare("SELECT id FROM gacha_definitions WHERE title_id=? AND gacha_key=?").bind(titleId, gachaKey).first<any>();
  if (!g) return null;
  const row = await env.DB.prepare("SELECT pull_count FROM gacha_pity_counters WHERE player_id=? AND gacha_id=?").bind(playerId, g.id).first<any>();
  return row ? Number(row.pull_count) : 0;
}

describe("gacha pity (天井)", () => {
  it("hard pity: guarantees pity item at threshold and resets counter (natural hit does not reset)", async () => {
    const db = createDb(env.DB);
    const userId = await seedUser();
    const titleId = await seedTitle();
    const playerId = await seedPlayer(userId, titleId);
    await seedCurrency(titleId, "GEM", "free_only");
    await grantFree(userId, titleId, "GEM", 10000);
    await seedItemDef(titleId, "common");
    await seedItemDef(titleId, "ssr");
    const bundleId = uid("bundle");
    // ssr has tiny weight so it is unlikely naturally; threshold 3
    await seedBundle(titleId, bundleId, [
      { itemId: "common", quantity: 1, weight: 100000 },
      { itemId: "ssr", quantity: 1, weight: 1 },
    ]);
    await seedGacha({ titleId, gachaKey: "pityhard", bundleId, currencyCode: "GEM", singleCost: 10, pityType: "hard", pityThreshold: 3, pityItemId: "ssr", pityRateMultiplier: null });

    // 1st and 2nd pulls: no guarantee (threshold 3). counter should become 2.
    const r1 = await drawLottery(db, { userId, playerId, titleId, gachaKey: "pityhard", pullCount: 1, idempotencyKey: uid("idem") });
    const r2 = await drawLottery(db, { userId, playerId, titleId, gachaKey: "pityhard", pullCount: 1, idempotencyKey: uid("idem") });
    expect(r1.prizes[0].pityForced).toBe(false);
    expect(r2.prizes[0].pityForced).toBe(false);
    expect(await getPityCounter(playerId, "pityhard", titleId)).toBe(2);

    // 3rd pull hits threshold => forced ssr, counter resets to 0
    const r3 = await drawLottery(db, { userId, playerId, titleId, gachaKey: "pityhard", pullCount: 1, idempotencyKey: uid("idem") });
    expect(r3.prizes[0].pityForced).toBe(true);
    expect(r3.prizes[0].itemId).toBe("ssr");
    expect(r3.pity?.triggeredPullIndexes).toEqual([0]);
    expect(r3.pity?.counterAfter).toBe(0);
    expect(await getPityCounter(playerId, "pityhard", titleId)).toBe(0);

    // 4th pull is after reset (counter becomes 1), not forced
    const r4 = await drawLottery(db, { userId, playerId, titleId, gachaKey: "pityhard", pullCount: 1, idempotencyKey: uid("idem") });
    expect(r4.prizes[0].pityForced).toBe(false);
    expect(r4.pity?.counterBefore).toBe(0);
    expect(await getPityCounter(playerId, "pityhard", titleId)).toBe(1);
  });

  it("hard pity: works mid-multi-pull and snapshot is replay-verifiable", async () => {
    const db = createDb(env.DB);
    const userId = await seedUser();
    const titleId = await seedTitle();
    const playerId = await seedPlayer(userId, titleId);
    await seedCurrency(titleId, "GEM", "free_only");
    await grantFree(userId, titleId, "GEM", 10000);
    await seedItemDef(titleId, "common");
    await seedItemDef(titleId, "ssr");
    const bundleId = uid("bundle");
    await seedBundle(titleId, bundleId, [
      { itemId: "common", quantity: 1, weight: 100000 },
      { itemId: "ssr", quantity: 1, weight: 1 },
    ]);
    // threshold 2, do a 3-pull from counter 0 => pull#2 (index 1) should be forced, pull#3 resets/continues
    await seedGacha({ titleId, gachaKey: "pitymulti", bundleId, currencyCode: "GEM", singleCost: 10, pityType: "hard", pityThreshold: 2, pityItemId: "ssr", pityRateMultiplier: null });
    // allow 3-pull cost via multiCosts by inserting directly? easiest: just use pullCount 1 three times? no, want multi-pull.
    // Instead seed multiCosts by direct DB update.
    await env.DB.prepare("UPDATE gacha_definitions SET multi_costs=? WHERE title_id=? AND gacha_key=?").bind(JSON.stringify([{ count: 3, cost: 30 }]), titleId, "pitymulti").run();

    const r = await drawLottery(db, { userId, playerId, titleId, gachaKey: "pitymulti", pullCount: 3, idempotencyKey: uid("idem") });
    expect(r.prizes).toHaveLength(3);
    expect(r.prizes[0].pityForced).toBe(false);
    expect(r.prizes[1].pityForced).toBe(true);
    expect(r.prizes[1].itemId).toBe("ssr");
    // after forced at index 1, counter reset to 0 then index 2 increments to 1
    expect(r.pity?.counterBefore).toBe(0);
    expect(r.pity?.counterAfter).toBe(1);

    const replay = await replayLotteryDraw(db, r.drawId);
    expect(replay.hashValid).toBe(true);
    expect(replay.recomputed).toBe(true);
    expect(replay.matchesSnapshot).toBe(true);
  });

  it("rate_up pity: boosts after threshold and resets when target is obtained", async () => {
    const db = createDb(env.DB);
    const userId = await seedUser();
    const titleId = await seedTitle();
    const playerId = await seedPlayer(userId, titleId);
    await seedCurrency(titleId, "GEM", "free_only");
    await grantFree(userId, titleId, "GEM", 100000);
    await seedItemDef(titleId, "common");
    await seedItemDef(titleId, "pickup");
    const bundleId = uid("bundle");
    // pickup very rare normally; with huge multiplier after threshold it becomes dominant
    await seedBundle(titleId, bundleId, [
      { itemId: "common", quantity: 1, weight: 1000 },
      { itemId: "pickup", quantity: 1, weight: 1 },
    ]);
    await seedGacha({ titleId, gachaKey: "pityrate", bundleId, currencyCode: "GEM", singleCost: 1, pityType: "rate_up", pityThreshold: 2, pityItemId: "pickup", pityRateMultiplier: 100000 });

    // pull 1: counter becomes 1 (<2) no boost
    const r1 = await drawLottery(db, { userId, playerId, titleId, gachaKey: "pityrate", pullCount: 1, idempotencyKey: uid("idem") });
    expect(r1.prizes[0].pityRateUpApplied).toBe(false);
    expect(await getPityCounter(playerId, "pityrate", titleId)).toBe(1);

    // pull 2: counter becomes 2 (>=2) boosted; with huge multiplier pickup should be drawn and counter resets
    const r2 = await drawLottery(db, { userId, playerId, titleId, gachaKey: "pityrate", pullCount: 1, idempotencyKey: uid("idem") });
    expect(r2.prizes[0].pityRateUpApplied).toBe(true);
    expect(r2.prizes[0].itemId).toBe("pickup");
    expect(r2.pity?.counterAfter).toBe(0);
    expect(await getPityCounter(playerId, "pityrate", titleId)).toBe(0);
  });

  it("idempotent replay does not advance pity counter", async () => {
    const db = createDb(env.DB);
    const userId = await seedUser();
    const titleId = await seedTitle();
    const playerId = await seedPlayer(userId, titleId);
    await seedCurrency(titleId, "GEM", "free_only");
    await grantFree(userId, titleId, "GEM", 10000);
    await seedItemDef(titleId, "common");
    await seedItemDef(titleId, "ssr");
    const bundleId = uid("bundle");
    await seedBundle(titleId, bundleId, [
      { itemId: "common", quantity: 1, weight: 1000 },
      { itemId: "ssr", quantity: 1, weight: 1 },
    ]);
    await seedGacha({ titleId, gachaKey: "pityidem", bundleId, currencyCode: "GEM", singleCost: 10, pityType: "hard", pityThreshold: 10, pityItemId: "ssr", pityRateMultiplier: null });

    const idem = uid("idem");
    const r1 = await drawLottery(db, { userId, playerId, titleId, gachaKey: "pityidem", pullCount: 1, idempotencyKey: idem });
    const c1 = await getPityCounter(playerId, "pityidem", titleId);
    const r2 = await drawLottery(db, { userId, playerId, titleId, gachaKey: "pityidem", pullCount: 1, idempotencyKey: idem });
    const c2 = await getPityCounter(playerId, "pityidem", titleId);

    expect(r1.idempotentReplay).toBe(false);
    expect(r2.idempotentReplay).toBe(true);
    expect(r2.drawId).toBe(r1.drawId);
    expect(c2).toBe(c1);
    expect(r2.pity?.counterAfter).toBe(r1.pity?.counterAfter);
  });
});

describe("computeDrawSelectionsWithPity (pure)", () => {
  it("hard pity forces at threshold", () => {
    const items = [
      { itemId: "common", quantity: 1, weight: 100000 },
      { itemId: "ssr", quantity: 1, weight: 1 },
    ];
    const res = computeDrawSelectionsWithPity({
      seedHex: "00000001",
      pullCount: 3,
      items,
      pity: { type: "hard", threshold: 3, itemId: "ssr", rateMultiplier: null },
      counterBefore: 0,
    });
    expect(res.pulls[2].pityForced).toBe(true);
    expect(res.pulls[2].itemId).toBe("ssr");
    expect(res.counterAfter).toBe(0);
  });
});
