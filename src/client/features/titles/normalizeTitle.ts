// サーバー応答（設定 + stats。stats は未計測なら null）を、画面用の GameTitle にそろえる。
// fetch の結果は型キャストにすぎず、項目が欠けていても TypeScript は検出できないため、
// 境界（API応答を受け取る箇所）で必ずこの関数を通す。
import type { GameTitle } from "../../types";
import type { ApiKeyItem } from "./ApiKeyManager";

// サーバーの GameTitleStatsDTO に対応（measuredAt は画面で使わないため省略）
interface RawStats {
  activePlayersToday?: number;
  totalRegisteredPlayers?: number;
  serverStatus?: string;
  dbUsage?: string;
  activeEndpoints?: number;
}

// サーバーの GameTitleDTO + stats に対応。stats が null のときは「未計測」
export interface RawTitle {
  id?: string;
  name?: string;
  environment?: string;
  masterVersion?: string;
  apiKeys?: unknown;
  dateResetHourUtc?: unknown;
  maxPlayers?: unknown;
  maxInventorySlotsPerPlayer?: unknown;
  titleData?: unknown;
  stats?: RawStats | null;
}

// 数値項目: 数値以外は 0 にする
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
// 文字列項目: 文字列以外は既定値にする
const str = (v: unknown, fallback: string) => (typeof v === "string" ? v : fallback);

export function normalizeTitle(raw: RawTitle): GameTitle {
  // stats が undefined（null ではない）なら、API の形式が想定と違うので開発者に知らせる
  if (raw.stats === undefined) {
    console.warn(`title "${raw.id}" の応答に stats がありません（API の形式を確認してください）`);
  }
  const s = raw.stats ?? {};

  let apiKeys: ApiKeyItem[] = [];
  try {
    if (typeof raw.apiKeys === "string") {
      apiKeys = JSON.parse(raw.apiKeys);
    } else if (Array.isArray(raw.apiKeys)) {
      apiKeys = raw.apiKeys as ApiKeyItem[];
    }
  } catch {}

  const titleDataRaw = Array.isArray(raw.titleData) ? raw.titleData : [];
  const titleData = titleDataRaw.map((item: any, idx: number) => ({
    id: str(item.id, `td-${idx}`),
    key: str(item.key, ""),
    value: str(item.value, "{}"),
    readPermission: str(item.readPermission, "Public"),
  }));

  return {
    id: str(raw.id, ""),
    name: str(raw.name, ""),
    environment: str(raw.environment, "Development"),
    masterVersion: str(raw.masterVersion, "-"),
    apiKeys,
    dateResetHourUtc: typeof raw.dateResetHourUtc === "number" && Number.isFinite(raw.dateResetHourUtc) ? raw.dateResetHourUtc : 0,
    maxPlayers: typeof raw.maxPlayers === "number" && Number.isFinite(raw.maxPlayers) && raw.maxPlayers >= 1 ? Math.floor(raw.maxPlayers) : 1,
    maxInventorySlotsPerPlayer:
      typeof raw.maxInventorySlotsPerPlayer === "number" && Number.isFinite(raw.maxInventorySlotsPerPlayer) && raw.maxInventorySlotsPerPlayer >= 1
        ? Math.floor(raw.maxInventorySlotsPerPlayer)
        : 1000,
    titleData,
    // 未計測（stats が null）のときは、正常と誤認させないよう "-" を表示する
    activePlayersToday: num(s.activePlayersToday),
    totalRegisteredPlayers: num(s.totalRegisteredPlayers),
    activeEndpoints: num(s.activeEndpoints),
    serverStatus: str(s.serverStatus, "-"),
    dbUsage: str(s.dbUsage, "-"),
  };
}