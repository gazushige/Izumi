import { and, eq, sql } from "drizzle-orm";
import { createDb } from "../db";
import {
  accountCurrencyBalances,
  accountCurrencyTransactions,
  bundles,
  currencyDefinitions,
  gachaDefinitions,
  gachaDrawLogs,
  inventories,
  itemDefinitions,
  players,
} from "../db/game-schema";
import { applyCurrencyTransaction } from "./economy";

type DB = ReturnType<typeof createDb>;

export type DrawLotteryInput = {
  userId: string;
  playerId: string;
  titleId: string;
  gachaKey: string;
  pullCount: number;
  idempotencyKey: string;
};

export type DrawnPrize = {
  pullIndex: number;
  itemId: string;
  quantity: number;
  itemInstanceId: string;
};

export type DrawLotteryResult = {
  idempotentReplay: boolean;
  drawId: string;
  gachaKey: string;
  pullCount: number;
  currencyCode: string;
  costAmount: number;
  prizes: DrawnPrize[];
  balance: { paidBalance: number; freeBalance: number };
};

function nowMs() { return Date.now(); }
function newId(prefix: string) { return `${prefix}_${crypto.randomUUID()}`; }

function parseJson<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback;
  try { return JSON.parse(text) as T; } catch { return fallback; }
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Small deterministic PRNG (mulberry32) for verifiable draws.
export function mulberry32(seed: number) {
  let t = seed >>> 0;
  return function () {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedFromCrypto(): { seedHex: string; seedNum: number } {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  const seedNum = buf[0] >>> 0;
  return { seedHex: seedNum.toString(16).padStart(8, "0"), seedNum };
}

type BundleItem = { itemId: string; quantity: number; weight: number };

export function pickWeighted(items: BundleItem[], rnd: () => number): BundleItem {
  const total = items.reduce((s, it) => s + (Number(it.weight) > 0 ? Number(it.weight) : 0), 0);
  if (total <= 0) throw new Error("bundle has no positive weight items");
  let r = rnd() * total;
  for (const it of items) {
    const w = Number(it.weight) > 0 ? Number(it.weight) : 0;
    if (r < w) return it;
    r -= w;
  }
  return items[items.length - 1];
}

export function resolveCost(gacha: typeof gachaDefinitions.$inferSelect, pullCount: number): number {
  if (!Number.isInteger(pullCount) || pullCount < 1) throw new Error("invalid pullCount");
  if (pullCount === 1) return gacha.singleCost;
  const options = parseJson<Array<{ count: number; cost: number }>>(gacha.multiCosts, []);
  const opt = options.find((o) => Number(o.count) === pullCount);
  if (!opt) throw new Error("unsupported pullCount for this gacha");
  return Number(opt.cost);
}

async function getExistingDraw(db: DB, userId: string, titleId: string, idempotencyKey: string) {
  return db.select().from(gachaDrawLogs)
    .where(and(
      eq(gachaDrawLogs.userId, userId),
      eq(gachaDrawLogs.titleId, titleId),
      eq(gachaDrawLogs.idempotencyKey, idempotencyKey),
    )).get();
}

async function runTransaction<T>(db: DB, fn: (tx: DB) => Promise<T>): Promise<T> {
  try {
    return await db.transaction(async (tx) => fn(tx as unknown as DB));
  } catch (e: any) {
    const msg = `${String(e?.message ?? e)} ${String(e?.cause?.message ?? "")}`;
    // Local Miniflare D1 (vitest-pool) rejects SQL BEGIN TRANSACTION; fall back to sequential execution.
    // Real D1/production uses the transaction path above.
    if (
      msg.includes("To execute a transaction") ||
      msg.includes("BEGIN TRANSACTION") ||
      msg.includes("Failed query: begin")
    ) {
      return await fn(db);
    }
    throw e;
  }
}

export async function drawLottery(db: DB, input: DrawLotteryInput): Promise<DrawLotteryResult> {
  if (!input.idempotencyKey || input.idempotencyKey.trim().length < 8) {
    throw new Error("idempotencyKey is required (min 8 chars)");
  }
  const idempotencyKey = input.idempotencyKey.trim();

  // Fast path: idempotent replay
  const existing = await getExistingDraw(db, input.userId, input.titleId, idempotencyKey);
  if (existing) {
    const prizes = parseJson<DrawnPrize[]>(existing.resultJson ? JSON.parse(existing.resultJson)?.prizes ? undefined : undefined : undefined, []);
    // resultJson stores full snapshot object; parse properly
    const snap = parseJson<any>(existing.resultJson, null);
    const bal = await db.select().from(accountCurrencyBalances)
      .where(and(eq(accountCurrencyBalances.userId, input.userId), eq(accountCurrencyBalances.titleId, input.titleId), eq(accountCurrencyBalances.currencyCode, existing.currencyCode)))
      .get();
    return {
      idempotentReplay: true,
      drawId: existing.id,
      gachaKey: existing.gachaKeySnapshot,
      pullCount: existing.pullCount,
      currencyCode: existing.currencyCode,
      costAmount: existing.costAmount,
      prizes: (snap?.prizes as DrawnPrize[]) ?? [],
      balance: { paidBalance: bal?.paidBalance ?? 0, freeBalance: bal?.freeBalance ?? 0 },
    };
  }

  // Validate player belongs to authenticated user/title
  const player = await db.select().from(players).where(eq(players.id, input.playerId)).get();
  if (!player || player.userId !== input.userId || player.titleId !== input.titleId) {
    throw new Error("player not found for this account/title");
  }

  const gacha = await db.select().from(gachaDefinitions)
    .where(and(eq(gachaDefinitions.titleId, input.titleId), eq(gachaDefinitions.gachaKey, input.gachaKey)))
    .get();
  if (!gacha) throw new Error("gacha not found");
  if (!gacha.isActive) throw new Error("gacha is inactive");

  const pullCount = Number(input.pullCount);
  const costAmount = resolveCost(gacha, pullCount);

  // For now: gacha uses free gems only.
  // Enforce by requiring free_only currency policy at runtime? We enforce "no paid spend" by using free_only policy.
  // Also validate currency exists; consume will check policy.
  // We explicitly block paid-pool spending for gacha by checking policy before consume.
  // (Policy enforcement happens in economy service; here we additionally require free_only for gacha.)
  // NOTE: This is a product rule ("当面はガチャは無償ジェムのみ").

  const bundle = await db.select().from(bundles).where(eq(bundles.id, gacha.bundleId)).get();
  if (!bundle || bundle.titleId !== input.titleId) throw new Error("bundle not found");
  const bundleItems = parseJson<BundleItem[]>(bundle.items, []).filter((it) => it && typeof it.itemId === "string");
  if (bundleItems.length === 0) throw new Error("bundle has no items");

  // Preload item definitions for prize items
  const defs = await db.select().from(itemDefinitions).where(eq(itemDefinitions.titleId, input.titleId)).all();
  const defByItemId = new Map(defs.map((d) => [d.itemId, d]));

  // Validate all bundle items exist
  for (const bi of bundleItems) {
    if (!defByItemId.has(bi.itemId)) throw new Error(`bundle item definition not found: ${bi.itemId}`);
    if (!Number.isInteger(bi.quantity) || bi.quantity < 1) throw new Error(`invalid bundle quantity for ${bi.itemId}`);
    if (!Number.isInteger(bi.weight) || bi.weight < 1) throw new Error(`invalid bundle weight for ${bi.itemId}`);
  }

  // Server-authoritative draw
  const { seedHex, seedNum } = seedFromCrypto();
  const rnd = mulberry32(seedNum);
  const prizes: DrawnPrize[] = [];
  for (let i = 0; i < pullCount; i++) {
    const picked = pickWeighted(bundleItems, rnd);
    const def = defByItemId.get(picked.itemId)!;
    const isStackable = (def.maxStack ?? 99) !== 1; // heuristic; stackable when maxStack != 1
    const itemInstanceId = isStackable ? `${input.playerId}:${picked.itemId}` : newId("ii");
    prizes.push({ pullIndex: i, itemId: picked.itemId, quantity: picked.quantity, itemInstanceId });
  }

  // Execute in transaction for atomicity. If idempotency conflict happens, return existing.
  try {
    const result = await runTransaction(db, async (tx) => {
      // Re-check idempotency inside transaction
      const existingInTx = await tx.select().from(gachaDrawLogs)
        .where(and(eq(gachaDrawLogs.userId, input.userId), eq(gachaDrawLogs.titleId, input.titleId), eq(gachaDrawLogs.idempotencyKey, idempotencyKey)))
        .get();
      if (existingInTx) {
        const snap = parseJson<any>(existingInTx.resultJson, null);
        return { replay: true as const, row: existingInTx, prizes: (snap?.prizes as DrawnPrize[]) ?? [] };
      }

      // Enforce "free gems only for now" for gacha draws.
      const currency = await tx.select().from(currencyDefinitions)
        .where(and(eq(currencyDefinitions.titleId, input.titleId), eq(currencyDefinitions.currencyCode, gacha.currencyCode)))
        .get();
      if (!currency) throw new Error("currency definition not found");
      if (currency.balancePolicy !== "free_only") {
        // Product rule (temporary): gacha uses free gems only.
        throw new Error("gacha currently supports free_only currencies only");
      }

      // Consume currency (idempotent by key). Use same idempotencyKey.
      const consume = await applyCurrencyTransaction(tx as unknown as DB, {
        userId: input.userId,
        titleId: input.titleId,
        currencyCode: gacha.currencyCode,
        transactionType: "Consume",
        amount: costAmount,
        grantPool: "free",
        idempotencyKey,
        reason: `gacha_draw:${gacha.gachaKey}:${pullCount}`,
        playerIdSnapshot: input.playerId,
        metadata: { kind: "gacha_draw", gachaKey: gacha.gachaKey, pullCount },
      });

      // Grant prizes
      for (const prize of prizes) {
        const def = defByItemId.get(prize.itemId)!;
        const isStackable = (def.maxStack ?? 99) !== 1;
        if (isStackable) {
          await tx.insert(inventories).values({
            id: newId("inv"),
            playerId: input.playerId,
            itemInstanceId: prize.itemInstanceId,
            itemId: prize.itemId,
            quantity: prize.quantity,
            level: null,
            exp: null,
            customData: null,
            acquiredAt: nowMs(),
          }).onConflictDoUpdate({
            target: inventories.itemInstanceId,
            set: { quantity: sql`${inventories.quantity} + ${prize.quantity}` },
          } as any);
        } else {
          // non-stackable: one row per unit
          for (let n = 0; n < prize.quantity; n++) {
            await tx.insert(inventories).values({
              id: newId("inv"),
              playerId: input.playerId,
              itemInstanceId: n === 0 ? prize.itemInstanceId : newId("ii"),
              itemId: prize.itemId,
              quantity: 1,
              level: null,
              exp: null,
              customData: null,
              acquiredAt: nowMs(),
            });
          }
        }
      }

      const drawId = newId("gdraw");
      const snapshot = {
        id: drawId,
        titleId: input.titleId,
        userId: input.userId,
        playerId: input.playerId,
        gachaId: gacha.id,
        gachaKey: gacha.gachaKey,
        pullCount,
        currencyCode: gacha.currencyCode,
        costAmount,
        currencyTransactionId: consume.transaction.id,
        idempotencyKey,
        rngSeed: seedHex,
        prizes,
        createdAt: nowMs(),
      };
      const resultJson = JSON.stringify(snapshot);
      const resultHash = await sha256Hex(resultJson);

      await tx.insert(gachaDrawLogs).values({
        id: drawId,
        titleId: input.titleId,
        userId: input.userId,
        playerId: input.playerId,
        gachaId: gacha.id,
        gachaKeySnapshot: gacha.gachaKey,
        pullCount,
        currencyCode: gacha.currencyCode,
        costAmount,
        currencyTransactionId: consume.transaction.id,
        idempotencyKey,
        rngSeed: seedHex,
        resultJson,
        resultHash,
        createdAt: snapshot.createdAt,
      });

      return {
        replay: false as const,
        row: { ...snapshot, resultHash },
        prizes,
        balance: consume.balance,
      };
    });

    if (result.replay) {
      const bal = await db.select().from(accountCurrencyBalances)
        .where(and(eq(accountCurrencyBalances.userId, input.userId), eq(accountCurrencyBalances.titleId, input.titleId), eq(accountCurrencyBalances.currencyCode, (result.row as any).currencyCode)))
        .get();
      return {
        idempotentReplay: true,
        drawId: (result.row as any).id,
        gachaKey: (result.row as any).gachaKeySnapshot,
        pullCount: (result.row as any).pullCount,
        currencyCode: (result.row as any).currencyCode,
        costAmount: (result.row as any).costAmount,
        prizes: result.prizes,
        balance: { paidBalance: bal?.paidBalance ?? 0, freeBalance: bal?.freeBalance ?? 0 },
      };
    }

    return {
      idempotentReplay: false,
      drawId: (result.row as any).id,
      gachaKey: gacha.gachaKey,
      pullCount,
      currencyCode: gacha.currencyCode,
      costAmount,
      prizes: result.prizes,
      balance: { paidBalance: result.balance.paidBalance, freeBalance: result.balance.freeBalance },
    };
  } catch (e: any) {
    // Unique conflict on idempotency key -> return existing result (idempotent replay)
    const msg = String(e?.message ?? e);
    if (msg.includes("UNIQUE") || msg.includes("constraint")) {
      const existingAfter = await getExistingDraw(db, input.userId, input.titleId, idempotencyKey);
      if (existingAfter) {
        const snap = parseJson<any>(existingAfter.resultJson, null);
        const bal = await db.select().from(accountCurrencyBalances)
          .where(and(eq(accountCurrencyBalances.userId, input.userId), eq(accountCurrencyBalances.titleId, input.titleId), eq(accountCurrencyBalances.currencyCode, existingAfter.currencyCode)))
          .get();
        return {
          idempotentReplay: true,
          drawId: existingAfter.id,
          gachaKey: existingAfter.gachaKeySnapshot,
          pullCount: existingAfter.pullCount,
          currencyCode: existingAfter.currencyCode,
          costAmount: existingAfter.costAmount,
          prizes: (snap?.prizes as DrawnPrize[]) ?? [],
          balance: { paidBalance: bal?.paidBalance ?? 0, freeBalance: bal?.freeBalance ?? 0 },
        };
      }
    }
    throw e;
  }
}
