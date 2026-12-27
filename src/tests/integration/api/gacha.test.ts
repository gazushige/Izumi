import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import { sign } from "hono/jwt";
import { gachaApi } from "../../../server/api/gacha";
import type { Env } from "../../../server/auth";

const TEST_SECRET = "test-secret-for-gacha-endpoint";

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

async function seedCurrency(titleId: string, currencyCode: string, balancePolicy = "free_only") {
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO currency_definitions (id, title_id, currency_code, name, description, balance_policy, icon_url, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(uid("cur"), titleId, currencyCode, currencyCode, "", balancePolicy, null, 1, now, now)
    .run();
}

async function grantFree(userId: string, titleId: string, currencyCode: string, amount: number) {
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO account_currency_balances (id, user_id, title_id, currency_code, paid_balance, free_balance, version, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(uid("bal"), userId, titleId, currencyCode, 0, amount, 1, now)
    .run();
}

async function seedItemDef(titleId: string, itemId: string, maxStack: number | null = 99) {
  const now = Date.now();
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
  gachaKey: string;
  bundleId: string;
  currencyCode: string;
  singleCost: number;
  multiCosts?: Array<{ count: number; cost: number }>;
  isActive?: boolean;
}) {
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO gacha_definitions (id, title_id, gacha_key, name, description, bundle_id, currency_code, single_cost, multi_costs, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(uid("gacha"), params.titleId, params.gachaKey, params.gachaKey, "", params.bundleId, params.currencyCode, params.singleCost, JSON.stringify(params.multiCosts ?? []), params.isActive === false ? 0 : 1, now, now)
    .run();
}

async function makeToken(payload: { sub: string; playerId: string; titleId: string; sid?: string }) {
  const now = Math.floor(Date.now() / 1000);
  return sign(
    {
      sub: payload.sub,
      playerId: payload.playerId,
      titleId: payload.titleId,
      sid: payload.sid ?? uid("sid"),
      iat: now,
      exp: now + 3600,
    },
    TEST_SECRET,
    "HS256",
  );
}

function makeApp() {
  const app = new Hono<{ Bindings: Env }>();
  app.route("/api/v1/client", gachaApi);
  return app;
}

function testEnv(): Env {
  return { ...env, BETTER_AUTH_SECRET: TEST_SECRET } as unknown as Env;
}

describe("POST /api/v1/client/draw_lottery (endpoint)", () => {
  it("returns 401 without bearer token", async () => {
    const app = makeApp();
    const res = await app.request(
      "/api/v1/client/draw_lottery",
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) },
      testEnv(),
    );
    expect(res.status).toBe(401);
    const body = await res.json<any>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("UNAUTHORIZED");
  });

  it("returns 400 for invalid body", async () => {
    const app = makeApp();
    const userId = await seedUser();
    const titleId = await seedTitle();
    const playerId = await seedPlayer(userId, titleId);
    const token = await makeToken({ sub: userId, playerId, titleId });

    const res = await app.request(
      "/api/v1/client/draw_lottery",
      {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ gachaKey: "", pullCount: 0, idempotencyKey: "short" }),
      },
      testEnv(),
    );
    expect(res.status).toBe(400);
    const body = await res.json<any>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INVALID_REQUEST");
  });

  it("draws successfully and returns result payload", async () => {
    const app = makeApp();
    const userId = await seedUser();
    const titleId = await seedTitle();
    const playerId = await seedPlayer(userId, titleId);
    await seedCurrency(titleId, "GEM", "free_only");
    await grantFree(userId, titleId, "GEM", 500);
    await seedItemDef(titleId, "potion", 99);
    const bundleId = uid("bundle");
    await seedBundle(titleId, bundleId, [{ itemId: "potion", quantity: 2, weight: 1 }]);
    await seedGacha({ titleId, gachaKey: "starter", bundleId, currencyCode: "GEM", singleCost: 100 });
    const token = await makeToken({ sub: userId, playerId, titleId });
    const idempotencyKey = uid("idem");

    const res = await app.request(
      "/api/v1/client/draw_lottery",
      {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ gachaKey: "starter", pullCount: 1, idempotencyKey }),
      },
      testEnv(),
    );

    expect(res.status).toBe(200);
    const body = await res.json<any>();
    expect(body.success).toBe(true);
    expect(body.data.idempotentReplay).toBe(false);
    expect(body.data.gachaKey).toBe("starter");
    expect(body.data.pullCount).toBe(1);
    expect(body.data.currencyCode).toBe("GEM");
    expect(body.data.costAmount).toBe(100);
    expect(body.data.balance).toEqual({ paidBalance: 0, freeBalance: 400 });
    expect(body.data.prizes).toHaveLength(1);
    expect(body.data.prizes[0]).toMatchObject({ pullIndex: 0, itemId: "potion", quantity: 2 });

    // Same request again => idempotent replay
    const res2 = await app.request(
      "/api/v1/client/draw_lottery",
      {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ gachaKey: "starter", pullCount: 1, idempotencyKey }),
      },
      testEnv(),
    );
    expect(res2.status).toBe(200);
    const body2 = await res2.json<any>();
    expect(body2.data.idempotentReplay).toBe(true);
    expect(body2.data.drawId).toBe(body.data.drawId);
    expect(body2.data.prizes).toEqual(body.data.prizes);
    expect(body2.data.balance.freeBalance).toBe(400);
  });

  it("returns 409 when balance is insufficient", async () => {
    const app = makeApp();
    const userId = await seedUser();
    const titleId = await seedTitle();
    const playerId = await seedPlayer(userId, titleId);
    await seedCurrency(titleId, "GEM", "free_only");
    await grantFree(userId, titleId, "GEM", 10);
    await seedItemDef(titleId, "potion", 99);
    const bundleId = uid("bundle");
    await seedBundle(titleId, bundleId, [{ itemId: "potion", quantity: 1, weight: 1 }]);
    await seedGacha({ titleId, gachaKey: "costly", bundleId, currencyCode: "GEM", singleCost: 100 });
    const token = await makeToken({ sub: userId, playerId, titleId });

    const res = await app.request(
      "/api/v1/client/draw_lottery",
      {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ gachaKey: "costly", pullCount: 1, idempotencyKey: uid("idem") }),
      },
      testEnv(),
    );
    expect(res.status).toBe(409);
    const body = await res.json<any>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("CONFLICT");
  });

  it("returns 404 for unknown gacha", async () => {
    const app = makeApp();
    const userId = await seedUser();
    const titleId = await seedTitle();
    const playerId = await seedPlayer(userId, titleId);
    const token = await makeToken({ sub: userId, playerId, titleId });

    const res = await app.request(
      "/api/v1/client/draw_lottery",
      {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ gachaKey: "nope", pullCount: 1, idempotencyKey: uid("idem") }),
      },
      testEnv(),
    );
    expect(res.status).toBe(404);
    const body = await res.json<any>();
    expect(body.error.code).toBe("NOT_FOUND");
  });
});
