import { and, eq } from "drizzle-orm";
import { createDb } from "../db";
import { bundles, currencyDefinitions, dagGraphs, gachaDefinitions, itemDefinitions, levelTables, skills } from "../db/game-schema";

type DB = ReturnType<typeof createDb>;

export type ItemDefinitionRow = typeof itemDefinitions.$inferSelect;
export type BundleRow = typeof bundles.$inferSelect;
export type SkillRow = typeof skills.$inferSelect;
export type DagGraphRow = typeof dagGraphs.$inferSelect;
export type LevelTableRow = typeof levelTables.$inferSelect;
export type GachaDefinitionRow = typeof gachaDefinitions.$inferSelect;
export type CurrencyDefinitionRow = typeof currencyDefinitions.$inferSelect;

const CACHE_PREFIX = "master:v1:";
// TTL-based expiry (no complex eviction rules). If an entry expires or is evicted early,
// the next read simply falls back to D1 and repopulates the cache.
export const MASTER_DATA_TTL_SECONDS = 3600; // 1 hour

function k(parts: string[]): string {
  return CACHE_PREFIX + parts.join(":");
}

export const masterCacheKeys = {
  itemDefsByTitle: (titleId: string) => k(["item-defs", "title", titleId]),
  bundlesByTitle: (titleId: string) => k(["bundles", "title", titleId]),
  bundleById: (bundleId: string) => k(["bundle", "id", bundleId]),
  skillsByTitle: (titleId: string) => k(["skills", "title", titleId]),
  dagGraphsByTitle: (titleId: string) => k(["dag-graphs", "title", titleId]),
  dagTreesByTitle: (titleId: string) => k(["dag-trees", "title", titleId]),
  levelTablesByTitle: (titleId: string) => k(["level-tables", "title", titleId]),
  gachaDefByKey: (titleId: string, gachaKey: string) => k(["gacha-def", "title", titleId, "key", gachaKey]),
  gachaDefsByTitle: (titleId: string) => k(["gacha-defs", "title", titleId]),
  currencyDefByCode: (titleId: string, currencyCode: string) => k(["currency-def", "title", titleId, "code", currencyCode]),
};

async function cacheGetJson<T>(kv: KVNamespace | undefined, key: string): Promise<T | undefined> {
  if (!kv) return undefined;
  try {
    const cached = await kv.get<T>(key, "json");
    if (cached !== null && cached !== undefined) return cached;
  } catch (e) {
    console.error("master-data cache read failed:", key, e);
  }
  return undefined;
}

async function cachePutJson(kv: KVNamespace | undefined, key: string, value: unknown): Promise<void> {
  if (!kv) return;
  try {
    await kv.put(key, JSON.stringify(value), { expirationTtl: MASTER_DATA_TTL_SECONDS });
  } catch (e) {
    console.error("master-data cache write failed:", key, e);
  }
}

export async function invalidateMasterCache(kv: KVNamespace | undefined, key: string): Promise<void> {
  if (!kv) return;
  try {
    await kv.delete(key);
  } catch (e) {
    console.error("master-data cache invalidate failed:", key, e);
  }
}

export async function invalidateMasterCaches(kv: KVNamespace | undefined, keys: string[]): Promise<void> {
  await Promise.all(keys.map((key) => invalidateMasterCache(kv, key)));
}

async function getOrSetList<T>(
  kv: KVNamespace | undefined,
  key: string,
  fetcher: () => Promise<T[]>,
  opts?: { cacheEmpty?: boolean },
): Promise<T[]> {
  const cached = await cacheGetJson<T[]>(kv, key);
  if (cached) return cached;

  const rows = await fetcher();
  const shouldCache = rows.length > 0 || opts?.cacheEmpty === true;
  if (shouldCache) await cachePutJson(kv, key, rows);
  return rows;
}

async function getOrSetValue<T>(
  kv: KVNamespace | undefined,
  key: string,
  fetcher: () => Promise<T | null | undefined>,
): Promise<T | null | undefined> {
  const cached = await cacheGetJson<T>(kv, key);
  if (cached !== undefined) return cached;

  const value = await fetcher();
  if (value !== null && value !== undefined) {
    await cachePutJson(kv, key, value);
  }
  return value;
}

/** Generic cache-aside for arbitrary JSON-serializable values (e.g. assembled trees). */
export async function getOrSetMasterCache<T>(
  kv: KVNamespace | undefined,
  key: string,
  fetcher: () => Promise<T>,
  opts?: { cacheEmpty?: boolean },
): Promise<T> {
  const cached = await cacheGetJson<T>(kv, key);
  if (cached !== undefined) return cached;

  const value = await fetcher();
  const isEmptyArray = Array.isArray(value) && value.length === 0;
  if (!isEmptyArray || opts?.cacheEmpty === true) {
    await cachePutJson(kv, key, value);
  }
  return value;
}

/** Item definitions (per title). Empty is NOT cached because admin GET auto-seeds defaults when empty. */
export async function getItemDefinitionsByTitle(
  db: DB,
  kv: KVNamespace | undefined,
  titleId: string,
): Promise<ItemDefinitionRow[]> {
  return getOrSetList(kv, masterCacheKeys.itemDefsByTitle(titleId), () =>
    db.select().from(itemDefinitions).where(eq(itemDefinitions.titleId, titleId)).all(),
  );
}

export async function invalidateItemDefinitionsCache(
  kv: KVNamespace | undefined,
  titleId: string,
): Promise<void> {
  await invalidateMasterCache(kv, masterCacheKeys.itemDefsByTitle(titleId));
}

/** Bundles (per title list). */
export async function getBundlesByTitle(
  db: DB,
  kv: KVNamespace | undefined,
  titleId: string,
): Promise<BundleRow[]> {
  return getOrSetList(kv, masterCacheKeys.bundlesByTitle(titleId), () =>
    db.select().from(bundles).where(eq(bundles.titleId, titleId)).all(),
  );
}

/** Bundle by id (hot path: gacha draw). */
export async function getBundleById(
  db: DB,
  kv: KVNamespace | undefined,
  bundleId: string,
): Promise<BundleRow | null | undefined> {
  return getOrSetValue(kv, masterCacheKeys.bundleById(bundleId), () =>
    db.select().from(bundles).where(eq(bundles.id, bundleId)).get(),
  );
}

export async function invalidateBundleCache(
  kv: KVNamespace | undefined,
  args: { titleId: string; bundleId?: string },
): Promise<void> {
  const keys = [masterCacheKeys.bundlesByTitle(args.titleId)];
  if (args.bundleId) keys.push(masterCacheKeys.bundleById(args.bundleId));
  await invalidateMasterCaches(kv, keys);
}

/** Skills (per title list). */
export async function getSkillsByTitle(
  db: DB,
  kv: KVNamespace | undefined,
  titleId: string,
): Promise<SkillRow[]> {
  return getOrSetList(kv, masterCacheKeys.skillsByTitle(titleId), () =>
    db.select().from(skills).where(eq(skills.titleId, titleId)).all(),
  );
}

export async function invalidateSkillsCache(
  kv: KVNamespace | undefined,
  titleId: string,
): Promise<void> {
  await invalidateMasterCache(kv, masterCacheKeys.skillsByTitle(titleId));
}

/** DAG graphs (per title list) - used by master admin item modal. */
export async function getDagGraphsByTitle(
  db: DB,
  kv: KVNamespace | undefined,
  titleId: string,
): Promise<DagGraphRow[]> {
  return getOrSetList(kv, masterCacheKeys.dagGraphsByTitle(titleId), () =>
    db.select().from(dagGraphs).where(eq(dagGraphs.titleId, titleId)).all(),
  );
}

/** Level tables (per title list) - used by master admin item modal. */
export async function getLevelTablesByTitle(
  db: DB,
  kv: KVNamespace | undefined,
  titleId: string,
): Promise<LevelTableRow[]> {
  return getOrSetList(kv, masterCacheKeys.levelTablesByTitle(titleId), () =>
    db.select().from(levelTables).where(eq(levelTables.titleId, titleId)).all(),
  );
}

export async function invalidateLevelTablesCache(
  kv: KVNamespace | undefined,
  titleId: string,
): Promise<void> {
  await invalidateMasterCache(kv, masterCacheKeys.levelTablesByTitle(titleId));
}

export async function invalidateDagGraphsCache(
  kv: KVNamespace | undefined,
  titleId: string,
): Promise<void> {
  await invalidateMasterCaches(kv, [
    masterCacheKeys.dagGraphsByTitle(titleId),
    masterCacheKeys.dagTreesByTitle(titleId),
  ]);
}

/** Gacha definition by (titleId, gachaKey) - hot path on draw. */
export async function getGachaDefinitionByKey(
  db: DB,
  kv: KVNamespace | undefined,
  titleId: string,
  gachaKey: string,
): Promise<GachaDefinitionRow | null | undefined> {
  return getOrSetValue(kv, masterCacheKeys.gachaDefByKey(titleId, gachaKey), () =>
    db.select().from(gachaDefinitions)
      .where(and(eq(gachaDefinitions.titleId, titleId), eq(gachaDefinitions.gachaKey, gachaKey)))
      .get(),
  );
}

export async function invalidateGachaDefinitionCache(
  kv: KVNamespace | undefined,
  args: { titleId: string; gachaKey?: string },
): Promise<void> {
  const keys = [masterCacheKeys.gachaDefsByTitle(args.titleId)];
  if (args.gachaKey) keys.push(masterCacheKeys.gachaDefByKey(args.titleId, args.gachaKey));
  await invalidateMasterCaches(kv, keys);
}

/** Currency definition by (titleId, currencyCode) - read on draw. */
export async function getCurrencyDefinitionByCode(
  db: DB,
  kv: KVNamespace | undefined,
  titleId: string,
  currencyCode: string,
): Promise<CurrencyDefinitionRow | null | undefined> {
  return getOrSetValue(kv, masterCacheKeys.currencyDefByCode(titleId, currencyCode), () =>
    db.select().from(currencyDefinitions)
      .where(and(eq(currencyDefinitions.titleId, titleId), eq(currencyDefinitions.currencyCode, currencyCode)))
      .get(),
  );
}

export async function invalidateCurrencyDefinitionCache(
  kv: KVNamespace | undefined,
  args: { titleId: string; currencyCode?: string },
): Promise<void> {
  const keys: string[] = [];
  if (args.currencyCode) keys.push(masterCacheKeys.currencyDefByCode(args.titleId, args.currencyCode));
  await invalidateMasterCaches(kv, keys);
}
