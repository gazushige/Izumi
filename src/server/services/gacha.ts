import { and, eq, sql } from "drizzle-orm";
import { createDb } from "../db";
import {
  accountCurrencyBalances,
  bundles,
  currencyDefinitions,
  gachaDefinitions,
  gachaDrawLogs,
  gachaPityCounters,
  inventories,
  players,
} from "../db/game-schema";
import { applyCurrencyTransaction } from "./economy";
import { getItemDefinitionsByTitle } from "../lib/item-definition-cache";

type DB = ReturnType<typeof createDb>;

export type PityType = "hard" | "rate_up";
export type PityConfig = {
  type: PityType;
  threshold: number;
  itemId: string;
  rateMultiplier: number | null; // required for rate_up (>=2)
};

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
  pityForced?: boolean;
  pityRateUpApplied?: boolean;
  pityCounter?: number; // counter value AFTER increment for this pull (before reset)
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
  pity: {
    type: PityType;
    threshold: number;
    itemId: string;
    rateMultiplier: number | null;
    counterBefore: number;
    counterAfter: number;
    triggeredPullIndexes: number[];
  } | null;
};

export type ReplayLotteryResult = {
  drawId: string;
  gachaKey: string;
  pullCount: number;
  currencyCode: string;
  costAmount: number;
  rngSeed: string;
  resultHash: string;
  hashValid: boolean;
  recomputed: boolean;
  matchesSnapshot: boolean | null;
  prizes: DrawnPrize[];
  recomputedPrizes: Array<Pick<DrawnPrize, "pullIndex" | "itemId" | "quantity" | "pityForced" | "pityRateUpApplied" | "pityCounter">> | null;
  snapshot: Record<string, unknown>;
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

export type BundleItem = { itemId: string; quantity: number; weight: number };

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

export function seedNumFromHex(seedHex: string): number {
  const n = Number.parseInt(seedHex, 16);
  if (!Number.isFinite(n) || Number.isNaN(n)) throw new Error("invalid rngSeed");
  return n >>> 0;
}

export function resolveCost(gacha: typeof gachaDefinitions.$inferSelect, pullCount: number): number {
  if (!Number.isInteger(pullCount) || pullCount < 1) throw new Error("invalid pullCount");
  if (pullCount === 1) return gacha.singleCost;
  const options = parseJson<Array<{ count: number; cost: number }>>(gacha.multiCosts, []);
  const opt = options.find((o) => Number(o.count) === pullCount);
  if (!opt) throw new Error("unsupported pullCount for this gacha");
  return Number(opt.cost);
}

export function normalizePityConfig(gacha: typeof gachaDefinitions.$inferSelect): PityConfig | null {
  const type = gacha.pityType as PityType | null | undefined;
  if (type == null || type === ("" as any)) return null;
  if (type !== "hard" && type !== "rate_up") throw new Error("invalid pityType");
  const threshold = Number(gacha.pityThreshold);
  if (!Number.isInteger(threshold) || threshold < 1) throw new Error("invalid pityThreshold");
  const itemId = String(gacha.pityItemId ?? "").trim();
  if (!itemId) throw new Error("pityItemId is required when pity is enabled");
  const rateMultiplier = gacha.pityRateMultiplier == null ? null : Number(gacha.pityRateMultiplier);
  if (type === "rate_up") {
    if (!Number.isInteger(rateMultiplier) || (rateMultiplier as number) < 2) {
      throw new Error("pityRateMultiplier must be an integer >= 2 for rate_up pity");
    }
  }
  return { type, threshold, itemId, rateMultiplier: type === "rate_up" ? (rateMultiplier as number) : null };
}

function applyRateUp(items: BundleItem[], pityItemId: string, multiplier: number): BundleItem[] {
  let found = false;
  const out = items.map((it) => {
    if (it.itemId === pityItemId) {
      found = true;
      return { ...it, weight: Number(it.weight) * multiplier };
    }
    return it;
  });
  if (!found) throw new Error(`pity item not found in bundle: ${pityItemId}`);
  return out;
}

export type PityPull = Pick<DrawnPrize, "pullIndex" | "itemId" | "quantity" | "pityForced" | "pityRateUpApplied" | "pityCounter">;

/** Deterministic draw selection (itemId/quantity per pull) from seed + bundle items. */
export function computeDrawSelections(seedHex: string, pullCount: number, items: BundleItem[]): Array<Pick<DrawnPrize, "pullIndex" | "itemId" | "quantity">> {
  if (!Number.isInteger(pullCount) || pullCount < 1) throw new Error("invalid pullCount");
  const rnd = mulberry32(seedNumFromHex(seedHex));
  const out: Array<Pick<DrawnPrize, "pullIndex" | "itemId" | "quantity">> = [];
  for (let i = 0; i < pullCount; i++) {
    const picked = pickWeighted(items, rnd);
    out.push({ pullIndex: i, itemId: picked.itemId, quantity: picked.quantity });
  }
  return out;
}

/**
 * Deterministic draw with pity.
 * - hard: when counter (after increment) >= threshold, force pity item and reset counter to 0.
 *         natural hit before threshold does NOT reset.
 * - rate_up: when counter (after increment) >= threshold, multiply target weight by rateMultiplier.
 *            if target item is drawn (natural or boosted), reset counter to 0; otherwise keep incremented counter.
 */
export function computeDrawSelectionsWithPity(args: {
  seedHex: string;
  pullCount: number;
  items: BundleItem[];
  pity: PityConfig | null;
  counterBefore: number;
}): { pulls: PityPull[]; counterAfter: number; triggeredPullIndexes: number[] } {
  const { seedHex, pullCount, items, pity } = args;
  if (!Number.isInteger(pullCount) || pullCount < 1) throw new Error("invalid pullCount");
  if (!Number.isInteger(args.counterBefore) || args.counterBefore < 0) throw new Error("invalid pity counter");
  const rnd = mulberry32(seedNumFromHex(seedHex));
  let counter = args.counterBefore;
  const pulls: PityPull[] = [];
  const triggeredPullIndexes: number[] = [];

  const pityBundleItem = pity ? items.find((it) => it.itemId === pity.itemId) ?? null : null;
  if (pity && !pityBundleItem) throw new Error(`pity item not found in bundle: ${pity.itemId}`);

  for (let i = 0; i < pullCount; i++) {
    counter += 1;
    const counterAfterIncrement = counter;
    let picked: BundleItem;
    let pityForced = false;
    let pityRateUpApplied = false;

    if (pity && pity.type === "hard" && counter >= pity.threshold) {
      picked = pityBundleItem!;
      pityForced = true;
      triggeredPullIndexes.push(i);
      counter = 0;
    } else if (pity && pity.type === "rate_up") {
      const boosted = counter >= pity.threshold;
      if (boosted) {
        pityRateUpApplied = true;
        triggeredPullIndexes.push(i);
      }
      const pool = boosted ? applyRateUp(items, pity.itemId, pity.rateMultiplier ?? 2) : items;
      picked = pickWeighted(pool, rnd);
      if (picked.itemId === pity.itemId) {
        counter = 0;
      }
    } else {
      picked = pickWeighted(items, rnd);
      // hard pity: natural hit before threshold does NOT reset
    }

    pulls.push({
      pullIndex: i,
      itemId: picked.itemId,
      quantity: picked.quantity,
      pityForced,
      pityRateUpApplied,
      pityCounter: counterAfterIncrement,
    });
  }

  return { pulls, counterAfter: counter, triggeredPullIndexes };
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

function emptyPityResult(config: PityConfig | null, counterBefore: number, counterAfter: number, triggeredPullIndexes: number[] = []) {
  if (!config) return null;
  return {
    type: config.type,
    threshold: config.threshold,
    itemId: config.itemId,
    rateMultiplier: config.rateMultiplier,
    counterBefore,
    counterAfter,
    triggeredPullIndexes,
  };
}

function normalizeStoredPity(snapshot: any): DrawLotteryResult["pity"] {
  const p = snapshot?.pity;
  if (!p || typeof p !== "object") return null;
  if (p.type !== "hard" && p.type !== "rate_up") return null;
  return {
    type: p.type,
    threshold: Number(p.threshold),
    itemId: String(p.itemId ?? ""),
    rateMultiplier: p.rateMultiplier == null ? null : Number(p.rateMultiplier),
    counterBefore: Number(p.counterBefore ?? 0),
    counterAfter: Number(p.counterAfter ?? 0),
    triggeredPullIndexes: Array.isArray(p.triggeredPullIndexes) ? p.triggeredPullIndexes.map((n: any) => Number(n)) : [],
  };
}

export async function replayLotteryDraw(db: DB, drawId: string): Promise<ReplayLotteryResult> {
  const row = await db.select().from(gachaDrawLogs).where(eq(gachaDrawLogs.id, drawId)).get();
  if (!row) throw new Error("gacha draw log not found");

  const snapshot = parseJson<Record<string, unknown>>(row.resultJson, {});
  const expectedHash = await sha256Hex(row.resultJson);
  const hashValid = expectedHash === row.resultHash;

  const prizes = Array.isArray((snapshot as any).prizes) ? ((snapshot as any).prizes as DrawnPrize[]) : [];
  const bundleItems = Array.isArray((snapshot as any).bundleItems)
    ? ((snapshot as any).bundleItems as BundleItem[]).map((it) => ({
        itemId: String((it as any).itemId),
        quantity: Number((it as any).quantity),
        weight: Number((it as any).weight),
      }))
    : null;

  let recomputed: Array<Pick<DrawnPrize, "pullIndex" | "itemId" | "quantity" | "pityForced" | "pityRateUpApplied" | "pityCounter">> | null = null;
  let matchesSnapshot: boolean | null = null;

  if (bundleItems && bundleItems.length > 0) {
    const pitySnap = (snapshot as any).pity;
    const pityConfig: PityConfig | null = pitySnap && (pitySnap.type === "hard" || pitySnap.type === "rate_up")
      ? {
          type: pitySnap.type,
          threshold: Number(pitySnap.threshold),
          itemId: String(pitySnap.itemId),
          rateMultiplier: pitySnap.rateMultiplier == null ? null : Number(pitySnap.rateMultiplier),
        }
      : null;
    const counterBefore = Number(pitySnap?.counterBefore ?? 0);

    const sim = computeDrawSelectionsWithPity({
      seedHex: row.rngSeed,
      pullCount: row.pullCount,
      items: bundleItems,
      pity: pityConfig,
      counterBefore,
    });
    recomputed = sim.pulls;
    const normalize = (xs: Array<any>) => xs.map((p) => ({
      pullIndex: p.pullIndex,
      itemId: p.itemId,
      quantity: p.quantity,
      pityForced: !!p.pityForced,
      pityRateUpApplied: !!p.pityRateUpApplied,
      pityCounter: Number(p.pityCounter ?? 0),
    }));
    // For legacy snapshots without pity fields, compare only core fields.
    const hasPityInSnapshot = prizes.some((p: any) => p.pityForced !== undefined || p.pityCounter !== undefined) || !!pitySnap;
    if (hasPityInSnapshot) {
      matchesSnapshot = JSON.stringify(normalize(recomputed)) === JSON.stringify(normalize(prizes));
      // also verify counterAfter if present
      if (matchesSnapshot && pitySnap && typeof pitySnap.counterAfter === "number") {
        matchesSnapshot = matchesSnapshot && (sim.counterAfter === Number(pitySnap.counterAfter));
      }
    } else {
      const normalizeCore = (xs: Array<any>) => xs.map((p) => ({ pullIndex: p.pullIndex, itemId: p.itemId, quantity: p.quantity }));
      matchesSnapshot = JSON.stringify(normalizeCore(recomputed)) === JSON.stringify(normalizeCore(prizes));
    }
  }

  return {
    drawId: row.id,
    gachaKey: row.gachaKeySnapshot,
    pullCount: row.pullCount,
    currencyCode: row.currencyCode,
    costAmount: row.costAmount,
    rngSeed: row.rngSeed,
    resultHash: row.resultHash,
    hashValid,
    recomputed: recomputed !== null,
    matchesSnapshot,
    prizes,
    recomputedPrizes: recomputed,
    snapshot,
  };
}

export async function drawLottery(db: DB, input: DrawLotteryInput, kv?: KVNamespace): Promise<DrawLotteryResult> {
  if (!input.idempotencyKey || input.idempotencyKey.trim().length < 8) {
    throw new Error("idempotencyKey is required (min 8 chars)");
  }
  const idempotencyKey = input.idempotencyKey.trim();

  // Fast path: idempotent replay
  const existing = await getExistingDraw(db, input.userId, input.titleId, idempotencyKey);
  if (existing) {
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
      pity: normalizeStoredPity(snap),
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
  const pityConfig = normalizePityConfig(gacha);

  const bundle = await db.select().from(bundles).where(eq(bundles.id, gacha.bundleId)).get();
  if (!bundle || bundle.titleId !== input.titleId) throw new Error("bundle not found");
  const bundleItems = parseJson<BundleItem[]>(bundle.items, []).filter((it) => it && typeof it.itemId === "string");
  if (bundleItems.length === 0) throw new Error("bundle has no items");

  // Preload item definitions for prize items (KV cache-aside per title; falls back to D1)
  const defs = await getItemDefinitionsByTitle(db, kv, input.titleId);
  const defByItemId = new Map(defs.map((d) => [d.itemId, d]));

  // Validate all bundle items exist
  for (const bi of bundleItems) {
    if (!defByItemId.has(bi.itemId)) throw new Error(`bundle item definition not found: ${bi.itemId}`);
    if (!Number.isInteger(bi.quantity) || bi.quantity < 1) throw new Error(`invalid bundle quantity for ${bi.itemId}`);
    if (!Number.isInteger(bi.weight) || bi.weight < 1) throw new Error(`invalid bundle weight for ${bi.itemId}`);
  }
  if (pityConfig) {
    const target = bundleItems.find((it) => it.itemId === pityConfig.itemId);
    if (!target) throw new Error(`pity item not found in bundle: ${pityConfig.itemId}`);
    if (!defByItemId.has(pityConfig.itemId)) throw new Error(`pity item definition not found: ${pityConfig.itemId}`);
  }

  // Server-authoritative draw (deterministic given seed + snapshot state)
  const { seedHex, seedNum } = seedFromCrypto();
  void seedNum; // kept for clarity; selections use seedHex
  // We compute selections later inside tx once we know counterBefore (for pity).
  // But RNG seed must be captured now (before tx) for snapshot determinism.
  const rngSeed = seedHex;

  try {
    const result = await runTransaction(db, async (tx) => {
      // Re-check idempotency inside transaction
      const existingInTx = await tx.select().from(gachaDrawLogs)
        .where(and(eq(gachaDrawLogs.userId, input.userId), eq(gachaDrawLogs.titleId, input.titleId), eq(gachaDrawLogs.idempotencyKey, idempotencyKey)))
        .get();
      if (existingInTx) {
        const snap = parseJson<any>(existingInTx.resultJson, null);
        return { replay: true as const, row: existingInTx, prizes: (snap?.prizes as DrawnPrize[]) ?? [], pity: normalizeStoredPity(snap) };
      }

      // Lock/read pity counter (player x gacha). Create lazily.
      let counterBefore = 0;
      if (pityConfig) {
        const counterRow = await tx.select().from(gachaPityCounters)
          .where(and(eq(gachaPityCounters.playerId, input.playerId), eq(gachaPityCounters.gachaId, gacha.id)))
          .get();
        counterBefore = counterRow?.pullCount ?? 0;
      }

      const sim = computeDrawSelectionsWithPity({
        seedHex: rngSeed,
        pullCount,
        items: bundleItems,
        pity: pityConfig,
        counterBefore,
      });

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
      const prizes: DrawnPrize[] = [];
      for (const pull of sim.pulls) {
        const def = defByItemId.get(pull.itemId)!;
        const isStackable = (def.maxStack ?? 99) !== 1; // heuristic; stackable when maxStack != 1
        const itemInstanceId = isStackable ? `${input.playerId}:${pull.itemId}` : newId("ii");
        const prize: DrawnPrize = {
          pullIndex: pull.pullIndex,
          itemId: pull.itemId,
          quantity: pull.quantity,
          itemInstanceId,
          pityForced: !!pull.pityForced,
          pityRateUpApplied: !!pull.pityRateUpApplied,
          pityCounter: pull.pityCounter,
        };
        prizes.push(prize);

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

      // Persist pity counter after successful draw.
      if (pityConfig) {
        const now = nowMs();
        await tx.insert(gachaPityCounters).values({
          id: newId("gpity"),
          playerId: input.playerId,
          gachaId: gacha.id,
          pullCount: sim.counterAfter,
          updatedAt: now,
        }).onConflictDoUpdate({
          target: [gachaPityCounters.playerId, gachaPityCounters.gachaId],
          set: { pullCount: sim.counterAfter, updatedAt: now },
        } as any);
      }

      const drawId = newId("gdraw");
      const pityResult = emptyPityResult(pityConfig, counterBefore, sim.counterAfter, sim.triggeredPullIndexes);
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
        rngSeed,
        algorithm: "mulberry32",
        // Snapshot of bundle items used for this draw so auditors can recompute from seed.
        bundleItems: bundleItems.map((it) => ({ itemId: it.itemId, quantity: it.quantity, weight: it.weight })),
        prizes,
        pity: pityResult,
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
        rngSeed,
        resultJson,
        resultHash,
        createdAt: snapshot.createdAt,
      });

      return {
        replay: false as const,
        row: { ...snapshot, resultHash },
        prizes,
        balance: consume.balance,
        pity: pityResult,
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
        pity: result.pity,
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
      pity: result.pity,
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
          pity: normalizeStoredPity(snap),
        };
      }
    }
    throw e;
  }
}

