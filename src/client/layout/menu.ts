// サイドバーのメニュー定義（キー・翻訳キー・アイコン）
import type { t } from "../lib/t";

export type MenuKey =
  | "dashboard" | "players" | "master" | "inventory" | "economy" | "events" | "analytics"
  | "skills" | "group" | "settings" | "global-settings" | "accounts" | "schedule" 
  | "assets" | "versioning" | "level" | "support" | "bundle" | "lottery" | "leaderboard";

export const MENU_ITEMS: { key: MenuKey; labelKey: keyof (typeof t)["en"]; icon: string }[] = [
  { key: "dashboard", labelKey: "menu_dashboard", icon: "📊" },
  { key: "players", labelKey: "menu_players", icon: "👥" },
  { key: "master", labelKey: "menu_master", icon: "🗡️" },
  { key: "level", labelKey: "menu_level", icon: "🎨" },
  { key: "bundle",labelKey: "menu_bundle",icon:"📦" },
  { key: "lottery",labelKey: "menu_lottery",icon:"🎉" },
  { key: "leaderboard",labelKey: "menu_leaderboard",icon:"🏆" },
  { key: "economy", labelKey: "menu_economy", icon: "🪙" },
  { key: "events", labelKey: "menu_events", icon: "🎯" },
  { key: "analytics", labelKey: "menu_analytics", icon: "🧑‍💻" },
  { key: "skills", labelKey: "menu_skills", icon: "⚡" },
  { key: "group", labelKey: "menu_group", icon: "👥" },
  { key: "schedule", labelKey: "menu_schedule", icon: "⏰" },
  { key: "assets", labelKey: "menu_assets", icon: "🖼️" },
  { key: "versioning", labelKey: "menu_versioning", icon: "🔄" },
  { key: "support", labelKey: "menu_support", icon: "👩‍💼" },
  { key: "accounts", labelKey: "menu_accounts", icon: "🔐" },
  { key: "settings", labelKey: "menu_settings", icon: "⚙️" },
  { key: "global-settings", labelKey: "menu_globalSettings", icon: "🌐" },
];