import { and, eq } from "drizzle-orm";
import { createDb } from "../db";
import {
  accountCurrencyBalances,
  accountCurrencyTransactions,
  currencyDefinitions,
} from "../db/game-schema";
import type {
  AccountCurrencyBalanceDTO,
  AccountCurrencyTransactionDTO,
  BalancePolicy,
  VirtualCurrencyTransactionType,
} from "../DTO/game-dto";

type DB = ReturnType<typeof createDb>;

export type CurrencyPool = "paid" | "free";

export type ApplyCurrencyTransactionInput = {
  userId: string;
  titleId: string;
  currencyCode: string;
  transactionType: VirtualCurrencyTransactionType;
  /** Positive amount to grant/consume/refund before pool split. */
  amount: number;
  /** Required for Grant. Ignored for Consume (fixed free->paid). */
  grantPool?: CurrencyPool;
  idempotencyKey?: string | null;
  reason: string;
  // Money-related (BETA): Purchase/Refund etc.
  provider?: string | null;
  providerTransactionId?: string | null;
  providerEventId?: string | null;
  realMoneyAmount?: number | null;
  realMoneyCurrency?: string | null;
  metadata?: unknown;
  /** Optional player context for audit snapshot (account-scoped balance still uses userId). */
  playerIdSnapshot?: string | null;
};

export type ApplyCurrencyTransactionResult = {
  balance: AccountCurrencyBalanceDTO;
  transaction: AccountCurrencyTransactionDTO;
  idempotentReplay: boolean;
};

function nowMs() {
  return Date.now();
}

function newId(prefix: string) {
  return `${prefix}_${crypto.randomUUID()}`;
}

function normalizeAmount(amount: number): number {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new Error("amount must be a positive integer");
  }
  return amount;
}

function parseMetadata(value: unknown): unknown | null {
  if (value == null) return null;
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function toBalanceDTO(row: typeof accountCurrencyBalances.$inferSelect): AccountCurrencyBalanceDTO {
  return {
    id: row.id,
    userId: row.userId,
    titleId: row.titleId,
    currencyCode: row.currencyCode,
    paidBalance: row.paidBalance,
    freeBalance: row.freeBalance,
    version: row.version,
    updatedAt: row.updatedAt,
  };
}

function toTxDTO(row: typeof accountCurrencyTransactions.$inferSelect): AccountCurrencyTransactionDTO {
  return {
    id: row.id,
    userId: row.userId,
    titleId: row.titleId,
    currencyCode: row.currencyCode,
    transactionType: row.transactionType as VirtualCurrencyTransactionType,
    paidAmountChange: row.paidAmountChange,
    freeAmountChange: row.freeAmountChange,
    paidBalanceAfter: row.paidBalanceAfter,
    freeBalanceAfter: row.freeBalanceAfter,
    idempotencyKey: row.idempotencyKey,
    reason: row.reason,
    provider: row.provider,
    providerTransactionId: row.providerTransactionId,
    providerEventId: row.providerEventId,
    realMoneyAmount: row.realMoneyAmount,
    realMoneyCurrency: row.realMoneyCurrency,
    metadata: parseMetadata(row.metadata),
    accountIdSnapshot: row.accountIdSnapshot,
    playerIdSnapshot: row.playerIdSnapshot,
    snapshotJson: row.snapshotJson,
    snapshotHash: row.snapshotHash,
    createdAt: row.createdAt,
  };
}

async function getBalanceRow(db: DB, userId: string, titleId: string, currencyCode: string) {
  return db
    .select()
    .from(accountCurrencyBalances)
    .where(
      and(
        eq(accountCurrencyBalances.userId, userId),
        eq(accountCurrencyBalances.titleId, titleId),
        eq(accountCurrencyBalances.currencyCode, currencyCode),
      ),
    )
    .get();
}

async function getOrCreateBalanceRow(db: DB, userId: string, titleId: string, currencyCode: string) {
  const existing = await getBalanceRow(db, userId, titleId, currencyCode);
  if (existing) return existing;

  const row = {
    id: newId("acb"),
    userId,
    titleId,
    currencyCode,
    paidBalance: 0,
    freeBalance: 0,
    version: 1,
    updatedAt: nowMs(),
  };
  await db.insert(accountCurrencyBalances).values(row).onConflictDoNothing();
  return (await getBalanceRow(db, userId, titleId, currencyCode))!;
}

async function getPolicy(db: DB, titleId: string, currencyCode: string): Promise<BalancePolicy> {
  const def = await db
    .select({ balancePolicy: currencyDefinitions.balancePolicy, isActive: currencyDefinitions.isActive })
    .from(currencyDefinitions)
    .where(and(eq(currencyDefinitions.titleId, titleId), eq(currencyDefinitions.currencyCode, currencyCode)))
    .get();
  if (!def) return "free_first"; // fallback for bootstrap/beta
  if (!def.isActive) throw new Error("currency definition is inactive");
  const p = def.balancePolicy;
  if (p === "free_first" || p === "paid_only" || p === "free_only") return p;
  return "free_first";
}

function splitConsume(policy: BalancePolicy, amount: number, paidBalance: number, freeBalance: number) {
  if (policy === "paid_only") {
    if (paidBalance < amount) throw new Error("insufficient paid balance");
    return { paidAmountChange: -amount, freeAmountChange: 0 };
  }
  if (policy === "free_only") {
    if (freeBalance < amount) throw new Error("insufficient free balance");
    return { paidAmountChange: 0, freeAmountChange: -amount };
  }
  // free_first (fixed)
  const freeUse = Math.min(freeBalance, amount);
  const paidUse = amount - freeUse;
  if (paidBalance < paidUse) throw new Error("insufficient balance");
  return { paidAmountChange: -paidUse, freeAmountChange: -freeUse };
}

function splitGrant(policy: BalancePolicy, amount: number, grantPool: CurrencyPool | undefined) {
  const pool = grantPool ?? (policy === "paid_only" ? "paid" : "free");
  if (policy === "paid_only" && pool !== "paid") throw new Error("paid_only currency requires paid pool");
  if (policy === "free_only" && pool !== "free") throw new Error("free_only currency requires free pool");
  return pool === "paid"
    ? { paidAmountChange: amount, freeAmountChange: 0 }
    : { paidAmountChange: 0, freeAmountChange: amount };
}

/**
 * Core mechanism (BETA).
 * - Account-scoped balance (user_id, title_id, currency_code)
 * - paid/free pools separated
 * - Consume order fixed: free -> paid
 * - Idempotent when idempotencyKey is provided
 * - Money-related records (Purchase/Refund) carry provider receipt refs + metadata JSON
 * - AUDIT: append-only ledger record + immutable snapshot/hash. No update/delete API.
 */
export async function applyCurrencyTransaction(
  db: DB,
  input: ApplyCurrencyTransactionInput,
): Promise<ApplyCurrencyTransactionResult> {
  const amount = normalizeAmount(input.amount);
  const idempotencyKey = input.idempotencyKey ?? null;

  if (idempotencyKey) {
    const existingTx = await db
      .select()
      .from(accountCurrencyTransactions)
      .where(
        and(
          eq(accountCurrencyTransactions.userId, input.userId),
          eq(accountCurrencyTransactions.titleId, input.titleId),
          eq(accountCurrencyTransactions.currencyCode, input.currencyCode),
          eq(accountCurrencyTransactions.idempotencyKey, idempotencyKey),
        ),
      )
      .get();
    if (existingTx) {
      const balance = await getOrCreateBalanceRow(db, input.userId, input.titleId, input.currencyCode);
      return { balance: toBalanceDTO(balance), transaction: toTxDTO(existingTx), idempotentReplay: true };
    }
  }

  const policy = await getPolicy(db, input.titleId, input.currencyCode);

  // Simple optimistic retry for contention.
  for (let attempt = 0; attempt < 3; attempt++) {
    const balance = await getOrCreateBalanceRow(db, input.userId, input.titleId, input.currencyCode);

    let paidAmountChange = 0;
    let freeAmountChange = 0;

    switch (input.transactionType) {
      case "Grant":
        ({ paidAmountChange, freeAmountChange } = splitGrant(policy, amount, input.grantPool));
        break;
      case "Purchase":
        // BETA: purchase grants paid pool by default (store/stripe/paypal confirmed purchase).
        ({ paidAmountChange, freeAmountChange } = splitGrant(policy, amount, input.grantPool ?? "paid"));
        break;
      case "Consume":
        ({ paidAmountChange, freeAmountChange } = splitConsume(policy, amount, balance.paidBalance, balance.freeBalance));
        break;
      case "Refund":
        // BETA: refund modeled as money-related reversal/compensation record.
        // Default: grant back to paid pool. For clawback, use Consume with reason/metadata.
        ({ paidAmountChange, freeAmountChange } = splitGrant(policy, amount, input.grantPool ?? "paid"));
        break;
      default:
        throw new Error(`unsupported transaction type: ${String(input.transactionType)}`);
    }

    const nextPaid = balance.paidBalance + paidAmountChange;
    const nextFree = balance.freeBalance + freeAmountChange;
    if (nextPaid < 0 || nextFree < 0) throw new Error("insufficient balance");

    const updatedAt = nowMs();
    const nextVersion = balance.version + 1;

    const updated = await db
      .update(accountCurrencyBalances)
      .set({
        paidBalance: nextPaid,
        freeBalance: nextFree,
        version: nextVersion,
        updatedAt,
      })
      .where(
        and(
          eq(accountCurrencyBalances.id, balance.id),
          eq(accountCurrencyBalances.version, balance.version),
        ),
      )
      .returning()
      .get();

    if (!updated) continue; // optimistic lock conflict

    const txId = newId("act");
    const snapshotBase = {
      id: txId,
      userId: input.userId,
      titleId: input.titleId,
      currencyCode: input.currencyCode,
      transactionType: input.transactionType,
      paidAmountChange,
      freeAmountChange,
      paidBalanceAfter: nextPaid,
      freeBalanceAfter: nextFree,
      idempotencyKey,
      reason: input.reason,
      provider: input.provider ?? null,
      providerTransactionId: input.providerTransactionId ?? null,
      providerEventId: input.providerEventId ?? null,
      realMoneyAmount: input.realMoneyAmount ?? null,
      realMoneyCurrency: input.realMoneyCurrency ?? null,
      metadata: input.metadata ?? null,
      accountIdSnapshot: input.userId,
      playerIdSnapshot: input.playerIdSnapshot ?? null,
      createdAt: updatedAt,
    };
    const snapshotJson = JSON.stringify(snapshotBase);
    const snapshotHash = await sha256Hex(snapshotJson);

    const txRow = {
      ...snapshotBase,
      metadata: input.metadata == null ? null : JSON.stringify(input.metadata),
      snapshotJson,
      snapshotHash,
    };

    await db.insert(accountCurrencyTransactions).values(txRow);

    return { balance: toBalanceDTO(updated), transaction: toTxDTO({ ...txRow, metadata: txRow.metadata } as any), idempotentReplay: false };
  }

  throw new Error("currency balance update conflict (retry exhausted)");
}
