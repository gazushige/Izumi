import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createDb } from "../../../server/db";
import { applyCurrencyTransaction } from "../../../server/services/economy";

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

describe("applyCurrencyTransaction (D1 integration)", () => {
  it("grants paid currency and records a ledger transaction", async () => {
    const db = createDb(env.DB);
    const userId = await seedUser();
    const titleId = uid("title");
    const currencyCode = "GEM";

    const result = await applyCurrencyTransaction(db, {
      userId,
      titleId,
      currencyCode,
      transactionType: "Grant",
      amount: 100,
      grantPool: "paid",
      idempotencyKey: uid("idem"),
      reason: "test_grant",
    });

    expect(result.idempotentReplay).toBe(false);
    expect(result.balance.userId).toBe(userId);
    expect(result.balance.titleId).toBe(titleId);
    expect(result.balance.currencyCode).toBe(currencyCode);
    expect(result.balance.paidBalance).toBe(100);
    expect(result.balance.freeBalance).toBe(0);
    expect(result.transaction.transactionType).toBe("Grant");
    expect(result.transaction.paidAmountChange).toBe(100);
    expect(result.transaction.freeAmountChange).toBe(0);
    expect(result.transaction.paidBalanceAfter).toBe(100);
    expect(result.transaction.freeBalanceAfter).toBe(0);
    expect(result.transaction.reason).toBe("test_grant");
  });

  it("is idempotent when the same idempotencyKey is replayed", async () => {
    const db = createDb(env.DB);
    const userId = await seedUser();
    const titleId = uid("title");
    const currencyCode = "GEM";
    const idempotencyKey = uid("idem");

    const first = await applyCurrencyTransaction(db, {
      userId,
      titleId,
      currencyCode,
      transactionType: "Grant",
      amount: 50,
      grantPool: "free",
      idempotencyKey,
      reason: "login_bonus",
    });

    const second = await applyCurrencyTransaction(db, {
      userId,
      titleId,
      currencyCode,
      transactionType: "Grant",
      amount: 50,
      grantPool: "free",
      idempotencyKey,
      reason: "login_bonus",
    });

    expect(first.idempotentReplay).toBe(false);
    expect(second.idempotentReplay).toBe(true);
    expect(second.balance.paidBalance).toBe(0);
    expect(second.balance.freeBalance).toBe(50);
    expect(second.transaction.id).toBe(first.transaction.id);

    // Ledger should contain exactly one row for this idempotency key.
    const rows = await env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM account_currency_transactions WHERE user_id = ? AND title_id = ? AND currency_code = ? AND idempotency_key = ?",
    )
      .bind(userId, titleId, currencyCode, idempotencyKey)
      .first<{ cnt: number }>();

    expect(rows?.cnt).toBe(1);
  });

  it("consumes free balance first, then paid balance", async () => {
    const db = createDb(env.DB);
    const userId = await seedUser();
    const titleId = uid("title");
    const currencyCode = "GEM";

    await applyCurrencyTransaction(db, {
      userId,
      titleId,
      currencyCode,
      transactionType: "Grant",
      amount: 30,
      grantPool: "free",
      idempotencyKey: uid("idem"),
      reason: "free_grant",
    });
    await applyCurrencyTransaction(db, {
      userId,
      titleId,
      currencyCode,
      transactionType: "Grant",
      amount: 70,
      grantPool: "paid",
      idempotencyKey: uid("idem"),
      reason: "paid_grant",
    });

    const spent = await applyCurrencyTransaction(db, {
      userId,
      titleId,
      currencyCode,
      transactionType: "Consume",
      amount: 50,
      idempotencyKey: uid("idem"),
      reason: "gacha",
    });

    expect(spent.balance.freeBalance).toBe(0);
    expect(spent.balance.paidBalance).toBe(50);
    expect(spent.transaction.freeAmountChange).toBe(-30);
    expect(spent.transaction.paidAmountChange).toBe(-20);
    expect(spent.transaction.freeBalanceAfter).toBe(0);
    expect(spent.transaction.paidBalanceAfter).toBe(50);
  });

  it("rejects consume when balance is insufficient", async () => {
    const db = createDb(env.DB);
    const userId = await seedUser();
    const titleId = uid("title");
    const currencyCode = "GEM";

    await applyCurrencyTransaction(db, {
      userId,
      titleId,
      currencyCode,
      transactionType: "Grant",
      amount: 10,
      grantPool: "free",
      idempotencyKey: uid("idem"),
      reason: "free_grant",
    });

    await expect(
      applyCurrencyTransaction(db, {
        userId,
        titleId,
        currencyCode,
        transactionType: "Consume",
        amount: 20,
        idempotencyKey: uid("idem"),
        reason: "too_much",
      }),
    ).rejects.toThrow("insufficient balance");

    // Balance must remain unchanged after failed consume.
    const balance = await env.DB.prepare(
      "SELECT paid_balance AS paidBalance, free_balance AS freeBalance FROM account_currency_balances WHERE user_id = ? AND title_id = ? AND currency_code = ?",
    )
      .bind(userId, titleId, currencyCode)
      .first<{ paidBalance: number; freeBalance: number }>();

    expect(balance).toEqual({ paidBalance: 0, freeBalance: 10 });
  });
});
