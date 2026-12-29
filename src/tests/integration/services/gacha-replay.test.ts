import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createDb } from "../../../server/db";
import { drawLottery, replayLotteryDraw, computeDrawSelections } from "../../../server/services/gacha";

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
async function seedItemDef(titleId: string, itemId: string, opts?: { maxStack?: number | null }) {
  const now = Date.now();
  const maxStack = opts?.maxStack === undefined ? 99 : opts.maxStack;
  await env.DB.prepare("INSERT INTO item_definitions (id, title_id, item_id, name, description, icon_url, item_type, category, tags, rarity, max_stack, attributes, level_table_id, skill_tree_id, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(uid("idef"), titleId, itemId, itemId, "", null, "consumable", null, "[]", null, maxStack, null, null, null, 1, now, now).run();
}
async function seedBundle(titleId: string, bundleId: string, items: Array<{ itemId: string; quantity: number; weight: number }>) {
  const now = Date.now();
  await env.DB.prepare("INSERT INTO bundles (id, title_id, bundle_key, name, description, tags, items, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(bundleId, titleId, `bundle_${bundleId}`, "Bundle", "", "[]", JSON.stringify(items), 1, now, now).run();
}
async function seedGacha(params: { titleId: string; gachaKey: string; bundleId: string; currencyCode: string; singleCost: number; multiCosts?: Array<{ count: number; cost: number }>; isActive?: boolean; }) {
  const now = Date.now();
  const gachaId = uid("gacha");
  await env.DB.prepare("INSERT INTO gacha_definitions (id, title_id, gacha_key, name, description, bundle_id, currency_code, single_cost, multi_costs, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(gachaId, params.titleId, params.gachaKey, params.gachaKey, "", params.bundleId, params.currencyCode, params.singleCost, JSON.stringify(params.multiCosts ?? []), params.isActive === false ? 0 : 1, now, now).run();
  return gachaId;
}

describe("replayLotteryDraw (audit replay)", () => {
  it("replays a draw from saved snapshot and verifies hash + recomputed selections", async () => {
    const db = createDb(env.DB);
    const userId = await seedUser();
    const titleId = await seedTitle();
    const playerId = await seedPlayer(userId, titleId);
    await seedCurrency(titleId, "GEM", "free_only");
    await grantFree(userId, titleId, "GEM", 1000);
    await seedItemDef(titleId, "potion", { maxStack: 99 });
    await seedItemDef(titleId, "elixir", { maxStack: 99 });
    const bundleId = uid("bundle");
    const bundleItems = [
      { itemId: "potion", quantity: 1, weight: 1 },
      { itemId: "elixir", quantity: 2, weight: 3 },
    ];
    await seedBundle(titleId, bundleId, bundleItems);
    await seedGacha({ titleId, gachaKey: "starter", bundleId, currencyCode: "GEM", singleCost: 100, multiCosts: [{ count: 3, cost: 250 }] });

    const drawn = await drawLottery(db, { userId, playerId, titleId, gachaKey: "starter", pullCount: 3, idempotencyKey: uid("idem") });
    const replay = await replayLotteryDraw(db, drawn.drawId);

    expect(replay.drawId).toBe(drawn.drawId);
    expect(replay.hashValid).toBe(true);
    expect(replay.recomputed).toBe(true);
    expect(replay.matchesSnapshot).toBe(true);
    expect(replay.prizes).toEqual(drawn.prizes);
    expect(replay.recomputedPrizes).not.toBeNull();
    expect(replay.recomputedPrizes?.map((p) => ({ pullIndex: p.pullIndex, itemId: p.itemId, quantity: p.quantity })))
      .toEqual(drawn.prizes.map((p) => ({ pullIndex: p.pullIndex, itemId: p.itemId, quantity: p.quantity })));

    // Recompute again directly from stored seed+bundle snapshot to prove determinism.
    const snap: any = replay.snapshot;
    const recomputed2 = computeDrawSelections(snap.rngSeed, snap.pullCount, snap.bundleItems);
    expect(recomputed2.map((p) => ({ pullIndex: p.pullIndex, itemId: p.itemId, quantity: p.quantity })))
      .toEqual(replay.recomputedPrizes?.map((p) => ({ pullIndex: p.pullIndex, itemId: p.itemId, quantity: p.quantity })));
  });

  it("detects tampering when resultJson is modified but hash is unchanged", async () => {
    const db = createDb(env.DB);
    const userId = await seedUser();
    const titleId = await seedTitle();
    const playerId = await seedPlayer(userId, titleId);
    await seedCurrency(titleId, "GEM", "free_only");
    await grantFree(userId, titleId, "GEM", 1000);
    await seedItemDef(titleId, "potion", { maxStack: 99 });
    const bundleId = uid("bundle");
    await seedBundle(titleId, bundleId, [{ itemId: "potion", quantity: 1, weight: 1 }]);
    await seedGacha({ titleId, gachaKey: "starter", bundleId, currencyCode: "GEM", singleCost: 100 });
    const drawn = await drawLottery(db, { userId, playerId, titleId, gachaKey: "starter", pullCount: 1, idempotencyKey: uid("idem") });

    // Tamper snapshot but keep stored hash.
    const row = await env.DB.prepare("SELECT result_json, result_hash FROM gacha_draw_logs WHERE id = ?").bind(drawn.drawId).first<{ result_json: string; result_hash: string }>();
    const tampered = JSON.parse(row!.result_json);
    tampered.prizes[0].itemId = "hacked";
    await env.DB.prepare("UPDATE gacha_draw_logs SET result_json = ? WHERE id = ?").bind(JSON.stringify(tampered), drawn.drawId).run();

    const replay = await replayLotteryDraw(db, drawn.drawId);
    expect(replay.hashValid).toBe(false);
    expect(replay.recomputed).toBe(true);
    // recomputed selections come from seed+bundle snapshot (which was also tampered in this case?) actually bundleItems remained same but prizes changed.
    expect(replay.matchesSnapshot).toBe(false);
  });

  it("returns not found for unknown drawId", async () => {
    const db = createDb(env.DB);
    await expect(replayLotteryDraw(db, "gdraw_missing")).rejects.toThrow("gacha draw log not found");
  });

  it("verifies hash for legacy logs without bundleItems snapshot but skips recompute", async () => {
    const db = createDb(env.DB);
    const userId = await seedUser();
    const titleId = await seedTitle();
    const playerId = await seedPlayer(userId, titleId);
    await seedCurrency(titleId, "GEM", "free_only");
    await grantFree(userId, titleId, "GEM", 1000);
    await seedItemDef(titleId, "potion", { maxStack: 99 });
    const bundleId = uid("bundle");
    await seedBundle(titleId, bundleId, [{ itemId: "potion", quantity: 1, weight: 1 }]);
    await seedGacha({ titleId, gachaKey: "starter", bundleId, currencyCode: "GEM", singleCost: 100 });
    const drawn = await drawLottery(db, { userId, playerId, titleId, gachaKey: "starter", pullCount: 1, idempotencyKey: uid("idem") });

    // Simulate legacy snapshot (no bundleItems field) while keeping hash consistent.
    const row = await env.DB.prepare("SELECT result_json FROM gacha_draw_logs WHERE id = ?").bind(drawn.drawId).first<{ result_json: string }>();
    const legacy = JSON.parse(row!.result_json);
    delete legacy.bundleItems;
    delete legacy.algorithm;
    const legacyJson = JSON.stringify(legacy);
    const hashBuf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(legacyJson));
    const legacyHash = Array.from(new Uint8Array(hashBuf)).map((b) => b.toString(16).padStart(2, "0")).join("");
    await env.DB.prepare("UPDATE gacha_draw_logs SET result_json = ?, result_hash = ? WHERE id = ?").bind(legacyJson, legacyHash, drawn.drawId).run();

    const replay = await replayLotteryDraw(db, drawn.drawId);
    expect(replay.hashValid).toBe(true);
    expect(replay.recomputed).toBe(false);
    expect(replay.matchesSnapshot).toBeNull();
    expect(replay.prizes.length).toBe(1);
  });
});
