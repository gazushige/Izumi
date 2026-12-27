import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

describe("test environment", () => {
  it("applies migrations and can query local D1", async () => {
    const tables = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    ).all<{ name: string }>();

    const names = tables.results.map((row) => row.name);

    // Spot-check core tables from migrations (local Miniflare D1 only).
    expect(names).toContain("account_currency_balances");
    expect(names).toContain("account_currency_transactions");
    expect(names).toContain("gacha_draw_logs");
  });
});
