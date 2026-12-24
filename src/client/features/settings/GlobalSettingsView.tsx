// グローバル設定画面（言語設定のみ。アセット/R2設定は wrangler.jsonc で管理）
import type { Dict, Language } from "../../types";

const LANGUAGES: [Language, string][] = [
  ["en", "English (Default)"],
  ["ja", "日本語 (Japanese)"],
];

export function GlobalSettingsView({
  dict,
  lang,
  onLanguageChange,
  assetsEnabled,
  r2PublicBucket,
}: {
  dict: Dict;
  lang: Language;
  onLanguageChange: (lang: Language) => void;
  assetsEnabled: boolean;
  r2PublicBucket: string;
}) {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="bg-white p-8 rounded-2xl shadow-xs border border-slate-200 space-y-6">
        <div>
          <h2 className="text-2xl font-bold text-slate-800">{dict.settingsTitle}</h2>
          <p className="text-sm text-slate-500 mt-1">
            Manage global platform preferences. Asset storage is configured in <code className="bg-slate-100 px-1.5 py-0.5 rounded text-xs font-mono">wrangler.jsonc</code>.
          </p>
        </div>

        {/* 表示言語設定 (Local Storage) */}
        <div className="border-t border-slate-200 pt-6">
          <label className="block text-sm font-bold text-slate-700 mb-1">{dict.languageLabel}</label>
          <p className="text-xs text-slate-500 mb-3">{dict.languageDesc}</p>
          <div className="flex space-x-4">
            {LANGUAGES.map(([code, label]) => (
              <button
                key={code}
                type="button"
                onClick={() => onLanguageChange(code)}
                className={`px-4 py-2 rounded-lg font-semibold text-sm border transition ${
                  lang === code
                    ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                    : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* アセット設定（読み取り専用 / 設定ファイル管理） */}
        <div className="border-t border-slate-200 pt-6 space-y-4">
          <div>
            <label className="block text-sm font-bold text-slate-800">Asset Storage (R2)</label>
            <p className="text-xs text-slate-500 mt-0.5">
              R2 asset storage is configured via <code className="bg-slate-100 px-1 py-0.5 rounded font-mono">wrangler.jsonc</code> (vars/bindings). This panel is read-only.
            </p>
          </div>

          <div className="bg-slate-50 p-5 rounded-xl border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 uppercase">Assets Enabled</span>
              <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${
                assetsEnabled ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"
              }`}>
                {assetsEnabled ? "● Enabled" : "○ Disabled"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 uppercase">Public Bucket</span>
              <span className="text-xs font-mono text-slate-700 bg-white border border-slate-200 px-2 py-1 rounded">
                {r2PublicBucket || "(not configured)"}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 pt-1">
              Private bucket is not used. Configure <code className="font-mono">ASSETS_ENABLED</code> and <code className="font-mono">R2_PUBLIC_BUCKET</code> in <code className="font-mono">wrangler.jsonc</code>.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
