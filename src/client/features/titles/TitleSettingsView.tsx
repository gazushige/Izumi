// タイトル設定画面（名称・環境の変更と、削除ボタンの入口）。
// 呼び出し側で key={title.id} を付けると、タイトル切替時に入力値が初期化される。
import { useState } from "react";
import type { Dict, GameTitle } from "../../types";

interface Props {
  dict: Dict;
  title: GameTitle;
  /** 保存。成功なら null、失敗ならエラーメッセージを返す */
  onSave: (name: string, environment: string) => Promise<string | null>;
  onDeleteClick: () => void;
}

const INPUT =
  "w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800";
const LABEL = "block text-sm font-bold text-slate-700 mb-1";
const CARD = "p-8 rounded-xl shadow-xs border";
const ENVIRONMENTS = [["Development", "開発"], ["Staging", "検証"], ["Production", "本番"]];

export function TitleSettingsView({ dict, title, onSave, onDeleteClick }: Props) {
  const [name, setName] = useState(title.name);
  const [env, setEnv] = useState(title.environment);

  const handleSave = async () => {
    const error = await onSave(name, env);
    alert(error ?? "Title settings updated successfully!");
  };

  return (
    <div className="space-y-6 max-w-2xl">
      {/* 名称・環境の変更 */}
      <div className={`bg-white ${CARD} border-slate-200 space-y-6`}>
        <h2 className="text-2xl font-bold text-slate-800">{dict.titleSettingsTitle}</h2>
        <div className="border-t border-slate-200 pt-6 space-y-4">
          <div>
            <label className={LABEL}>{dict.titleNameUpdateLabel}</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} className={INPUT} />
          </div>
          <div>
            <label className={LABEL}>{dict.titleEnvUpdateLabel}</label>
            <select value={env} onChange={(e) => setEnv(e.target.value)} className={`${INPUT} bg-white`}>
              {ENVIRONMENTS.map(([value, label]) => (
                <option key={value} value={value}>{value} ({label})</option>
              ))}
            </select>
          </div>
          <div className="pt-4">
            <button onClick={handleSave}
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg text-sm transition shadow">
              {dict.saveChanges}
            </button>
          </div>
        </div>
      </div>

      {/* 削除（確認モーダルは別コンポーネント） */}
      <div className={`bg-red-50 ${CARD} border-red-200 space-y-4`}>
        <h3 className="text-lg font-bold text-red-800">{dict.dangerZone}</h3>
        <p className="text-xs text-red-600 leading-relaxed">{dict.deleteTitleWarning}</p>
        <button onClick={onDeleteClick}
          className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg text-sm transition shadow">
          {dict.deleteTitleBtn}
        </button>
      </div>
    </div>
  );
}