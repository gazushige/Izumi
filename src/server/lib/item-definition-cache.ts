import { eq } from "drizzle-orm";
import { createDb } from "../db";
import { itemDefinitions } from "../db/game-schema";

type DB = ReturnType<typeof createDb>;
export type ItemDefinitionRow = typeof itemDefinitions.$inferSelect;

const CACHE_PREFIX = "item-defs:v1:";
// TTL-based expiry (no complex eviction rules). If an entry expires or is evicted early,
// the next read simply falls back to D1 and repopulates the cache.
const TTL_SECONDS = 3600; // 1 hour

function cacheKey(titleId: string): string {
  return `${CACHE_PREFIX}${titleId}`;
}

/**
 * Read item definitions for a title with KV cache-aside.
 * - Cache hit: return KV value (no D1 read).
 * - Cache miss: read D1, store in KV with TTL, return.
 * - If KV is not bound or KV fails, fall back to D1 (graceful degradation).
 */
export async function getItemDefinitionsByTitle(
  db: DB,
  kv: KVNamespace | undefined,
  titleId: string,
): Promise<ItemDefinitionRow[]> {
  const key = cacheKey(titleId);

  if (kv) {
    try {
      const cached = await kv.get<ItemDefinitionRow[]>(key, "json");
      if (cached) return cached;
    } catch (e) {
      // Cache read failure should not break the request; fall back to DB.
      console.error("item-definition cache read failed:", e);
    }
  }

  const rows = await db
    .select()
    .from(itemDefinitions)
    .where(eq(itemDefinitions.titleId, titleId))
    .all();

  // Avoid caching empty results: this endpoint family auto-seeds defaults when empty,
  // and caching an empty list could mask newly seeded/created data in edge cases.
  if (kv && rows.length > 0) {
    try {
      await kv.put(key, JSON.stringify(rows), { expirationTtl: TTL_SECONDS });
    } catch (e) {
      // Best-effort cache fill; the DB result is still returned.
      console.error("item-definition cache write failed:", e);
    }
  }

  return rows;
}

/** Invalidate the per-title item definition cache (call after create/update/delete). */
export async function invalidateItemDefinitionsCache(
  kv: KVNamespace | undefined,
  titleId: string,
): Promise<void> {
  if (!kv) return;
  try {
    await kv.delete(cacheKey(titleId));
  } catch (e) {
    console.error("item-definition cache invalidate failed:", e);
  }
}
