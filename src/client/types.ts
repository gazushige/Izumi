export interface GlobalSettings {
  isUseR2: boolean;
  privateBucket: string | null;
  publicBucket: string | null;
}
import type { t } from "./lib/t";

/** 表示言語に対応した翻訳辞書の型 */
export type Dict = (typeof t)[keyof typeof t];

/** ゲームタイトル1件分の情報 */
import type { ApiKeyItem } from "./features/titles/ApiKeyManager";

export interface GameTitle {
  id: string;
  name: string;
  environment: string;
  activePlayersToday: number;
  totalRegisteredPlayers: number;
  serverStatus: string;
  dbUsage: string;
  activeEndpoints: number;
  masterVersion: string;
  apiKeys: ApiKeyItem[];
  dateResetHourUtc: number;
  titleData: Array<{ id: string; key: string; value: string; readPermission: string }>;
}

/** アカウントのロール（root が最上位） */
export type AccountRole = "root" | "senior_staff" | "staff" | "user";

/** アカウント一覧の1行分 */
export interface Account {
  id: string;
  name: string;
  role: AccountRole;
}

/** 表示言語 */
export type Language = "en" | "ja";