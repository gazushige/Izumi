// グローバル設定画面（言語設定・R2/アセットストレージ設定）
import { useState } from "react";
import type { Dict, Language, GlobalSettings } from "../../types";

const LANGUAGES: [Language, string][] = [["en", "English (Default)"], ["ja", "日本語 (Japanese)"]];

export function GlobalSettingsView({
  dict,
  lang,
  onLanguageChange,
  settings,
  onSettingsChange,
}: {
  dict: Dict;
  lang: Language;
  onLanguageChange: (lang: Language) => void;
  settings: GlobalSettings;
  onSettingsChange: (settings: GlobalSettings) => void;
}) {
  const [isUseR2, setIsUseR2] = useState<boolean>(settings.isUseR2);
  const [privateBucket, setPrivateBucket] = useState<string>(settings.privateBucket || "");
  const [publicBucket, setPublicBucket] = useState<string>(settings.publicBucket || "");
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();

    if (isUseR2) {
      if (!privateBucket.trim() || !publicBucket.trim()) {
        showToast("Error: Private Bucket and Public Bucket cannot be blank when R2 is enabled.");
        return;
      }
    }

    const updated: GlobalSettings = {
      isUseR2,
      privateBucket: isUseR2 ? privateBucket.trim() : null,
      publicBucket: isUseR2 ? publicBucket.trim() : null,
    };

    onSettingsChange(updated);
    showToast("Global settings saved successfully!");
  };

  return (
    <div className="max-w-3xl space-y-6">
      {/* トースト通知 */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-700 flex items-center space-x-2 animate-bounce">
          <span className="text-emerald-400">✓</span>
          <span className="text-sm font-medium">{toast}</span>
        </div>
      )}

      <div className="bg-white p-8 rounded-2xl shadow-xs border border-slate-200 space-y-6">
        <div>
          <h2 className="text-2xl font-bold text-slate-800">{dict.settingsTitle}</h2>
          <p className="text-sm text-slate-500 mt-1">Manage global platform preferences, language, and Cloudflare R2 object storage integration.</p>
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

        {/* R2 / アセット管理設定 */}
        <form onSubmit={handleSave} className="border-t border-slate-200 pt-6 space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <label className="block text-sm font-bold text-slate-800">Enable Cloudflare R2 / Asset Management</label>
              <p className="text-xs text-slate-500 mt-0.5">
                When enabled, activates the Assets Management module in the sidebar and configures R2 buckets.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={isUseR2}
                onChange={(e) => setIsUseR2(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
            </label>
          </div>

          {isUseR2 && (
            <div className="bg-slate-50 p-5 rounded-xl border border-slate-200 space-y-4 animate-fadeIn">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                    Private Bucket Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required={isUseR2}
                    value={privateBucket}
                    onChange={(e) => setPrivateBucket(e.target.value)}
                    placeholder="e.g. game-internal"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-mono text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">Used for sequestered internal assets (presigned URLs only).</p>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                    Public Bucket Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required={isUseR2}
                    value={publicBucket}
                    onChange={(e) => setPublicBucket(e.target.value)}
                    placeholder="e.g. game-public"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-mono text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">Used for CDN cached public assets & game icons.</p>
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-end pt-4 border-t border-slate-100">
            <button
              type="submit"
              className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition shadow-sm"
            >
              Save Global Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
