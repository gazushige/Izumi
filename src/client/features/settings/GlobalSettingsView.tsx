// グローバル設定画面（表示言語の切り替え）
import type { Dict, Language } from "../../types";

const LANGUAGES: [Language, string][] = [["en", "English (Default)"], ["ja", "日本語 (Japanese)"]];

export function GlobalSettingsView({ dict, lang, onChange }: {
  dict: Dict;
  lang: Language;
  onChange: (lang: Language) => void;
}) {
  return (
    <div className="bg-white p-8 rounded-xl shadow-xs border border-slate-200 space-y-6 max-w-2xl">
      <h2 className="text-2xl font-bold text-slate-800">{dict.settingsTitle}</h2>
      <div className="border-t border-slate-200 pt-6">
        <label className="block text-sm font-bold text-slate-700 mb-1">{dict.languageLabel}</label>
        <p className="text-xs text-slate-500 mb-3">{dict.languageDesc}</p>
        <div className="flex space-x-4">
          {LANGUAGES.map(([code, label]) => (
            <button key={code} onClick={() => onChange(code)}
              className={`px-4 py-2 rounded-lg font-semibold text-sm border transition ${
                lang === code
                  ? "bg-blue-600 text-white border-blue-600 shadow"
                  : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
              }`}>
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}