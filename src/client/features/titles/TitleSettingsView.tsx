// タイトル設定画面（名称・環境の変更とAPIキー管理、削除ボタンの入口）。
// 呼び出し側で key={title.id} を付けると、タイトル切替時に入力値が初期化される。
import { useState } from "react";
import type { AccountRole, Dict, GameTitle } from "../../types";
import { useApiKeys, type ApiKeyItem } from "./ApiKeyManager";
import { ApiKeyModal } from "./ApiKeyModal";
import { TitleDataTab } from "./TitleDataTab";

interface Props {
  dict: Dict;
  title: GameTitle;
  myRole: AccountRole;
  /** 保存。成功なら null、失敗ならエラーメッセージを返す */
  onSave: (name: string, environment: string, apiKeys: ApiKeyItem[], dateResetHourUtc: number, maxPlayers: number, maxInventorySlotsPerPlayer: number, titleData: Array<{ id: string; key: string; value: string; readPermission: string }>) => Promise<string | null>;
  onDeleteClick: () => void;
}

const INPUT =
  "w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800";
const LABEL = "block text-sm font-bold text-slate-700 mb-1";
const CARD = "p-8 rounded-xl shadow-xs border";
const ENVIRONMENTS = [["Development", "開発"], ["Staging", "検証"], ["Production", "本番"]];

export function TitleSettingsView({ dict, title, myRole, onSave, onDeleteClick }: Props) {
  const [name, setName] = useState(title.name);
  const [env, setEnv] = useState(title.environment);
  const [dateResetHour, setDateResetHour] = useState<number>(title.dateResetHourUtc ?? 0);
  const [maxPlayers, setMaxPlayers] = useState<number>(title.maxPlayers ?? 1);
  const [maxInventorySlotsPerPlayer, setMaxInventorySlotsPerPlayer] = useState<number>(title.maxInventorySlotsPerPlayer ?? 1000);
  const [titleDataEntries, setTitleDataEntries] = useState(title.titleData ?? []);

  // 現在時刻を基準に、選択中の切り替え時刻で計算した「ゲーム内日付」
  const adjustedGameDate = (() => {
    const adjusted = new Date(Date.now() - dateResetHour * 60 * 60 * 1000);
    return adjusted.toISOString().slice(0, 10);
  })();

  const { keys, canManage, addKey, updateKey, deleteKey } = useApiKeys(title.apiKeys, myRole);
  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [editingKey, setEditingKey] = useState<ApiKeyItem | null>(null);

  const handleSave = async () => {
    const safeMaxPlayers = Number.isFinite(maxPlayers) && maxPlayers >= 1 ? Math.floor(maxPlayers) : 1;
    const safeMaxInventorySlots = Number.isFinite(maxInventorySlotsPerPlayer) && maxInventorySlotsPerPlayer >= 1 ? Math.floor(maxInventorySlotsPerPlayer) : 1000;
    const error = await onSave(name, env, keys, dateResetHour, safeMaxPlayers, safeMaxInventorySlots, titleDataEntries);
    alert(error ?? "Title settings updated successfully!");
  };

  const handleOpenCreate = () => {
    if (!canManage) {
      alert(dict.apiKeyPermissionDenied);
      return;
    }
    setEditingKey(null);
    setModalMode("create");
  };

  const handleOpenEdit = (key: ApiKeyItem) => {
    if (!canManage) {
      alert(dict.apiKeyPermissionDenied);
      return;
    }
    setEditingKey(key);
    setModalMode("edit");
  };

  const handleDeleteKey = (id: string) => {
    if (!canManage) {
      alert(dict.apiKeyPermissionDenied);
      return;
    }
    if (confirm("Are you sure you want to delete this API key?")) {
      const err = deleteKey(id);
      if (err) alert(err);
    }
  };

  return (
    <div className="space-y-6 max-w-none w-full">
      {/* 名称・環境の変更 */}
      <div className={`bg-white ${CARD} border-slate-200 space-y-6`}>
        <h2 className="text-2xl font-bold text-slate-800">{dict.titleSettingsTitle}</h2>
        <div className="border-t border-slate-200 pt-6 space-y-6">
          <div>
            <label className={LABEL}>{dict.titleNameUpdateLabel}</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} className={INPUT} />
          </div>

          {/* APIキーの登録管理 */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-800">{dict.apiKeyTitle}</h3>
                <p className="text-xs text-slate-500">Multiple API keys can be managed for this title (Senior+ role required).</p>
              </div>
              <button
                type="button"
                onClick={handleOpenCreate}
                className={`px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg text-xs transition shadow ${
                  !canManage ? "opacity-65 cursor-not-allowed" : ""
                }`}
                title={!canManage ? dict.apiKeyPermissionDenied : ""}
              >
                {dict.apiKeyAddBtn}
              </button>
            </div>

            {!canManage && (
              <div className="p-3 bg-amber-50 text-amber-800 text-xs rounded-lg border border-amber-200 font-medium">
                🔒 {dict.apiKeyPermissionDenied}
              </div>
            )}

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs uppercase tracking-wider">
                    <th className="p-3">{dict.apiKeyName}</th>
                    <th className="p-3">{dict.apiKeyRole}</th>
                    <th className="p-3">{dict.apiKeyExpiry}</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {keys.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-4 text-center text-slate-500 text-xs">
                        {dict.apiKeyNoKeys}
                      </td>
                    </tr>
                  ) : (
                    keys.map((k) => (
                      <tr key={k.id} className="hover:bg-slate-50">
                        <td className="p-3 font-medium text-slate-800">
                          <div>{k.name}</div>
                          <div className="flex items-center space-x-2 mt-0.5">
                            <span className="text-xs text-slate-400 font-mono truncate max-w-55">{k.secretKey}</span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(k.secretKey);
                                alert(dict.apiKeyCopied);
                              }}
                              className="px-1.5 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded text-[10px] font-semibold transition"
                              title={dict.apiKeyCopy}
                            >
                              📋 {dict.apiKeyCopy}
                            </button>
                          </div>
                        </td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-semibold uppercase ${
                              k.role === "senior"
                                ? "bg-purple-100 text-purple-700"
                                : k.role === "staff"
                                ? "bg-blue-100 text-blue-700"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {k.role}
                          </span>
                        </td>
                        <td className="p-3 text-slate-600 text-xs">
                          {k.expiry ? k.expiry : <span className="text-slate-400 italic">無期限 (永続)</span>}
                        </td>
                        <td className="p-3 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(k)}
                            className="text-blue-600 hover:text-blue-800 font-semibold text-xs"
                            disabled={!canManage}
                          >
                            {dict.apiKeyEdit}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteKey(k.id)}
                            className="text-red-600 hover:text-red-800 font-semibold text-xs"
                            disabled={!canManage}
                          >
                            {dict.apiKeyDelete}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <label className={LABEL}>{dict.titleEnvUpdateLabel}</label>
            <select value={env} onChange={(e) => setEnv(e.target.value)} className={`${INPUT} bg-white`}>
              {ENVIRONMENTS.map(([value, label]) => (
                <option key={value} value={value}>{value} ({label})</option>
              ))}
            </select>
          </div>

          <div>
            <label className={LABEL}>日付切り替え時刻 (UTC Reset Hour)</label>
            <p className="text-xs text-slate-500 mb-1.5">ログインボーナスや期間限定イベントの切り替えに使用するUTCの基準時間 (-23:00〜+23:00)</p>
            <select
              value={dateResetHour}
              onChange={(e) => setDateResetHour(Number(e.target.value))}
              className={`${INPUT} bg-white`}
            >
              {Array.from({ length: 47 }).map((_, i) => {
                const h = i - 23;
                const sign = h > 0 ? "+" : "";
                return (
                  <option key={h} value={h}>
                    UTC {sign}{h}:00{h === 0 ? " (Default 0:00)" : ""}
                  </option>
                );
              })}
            </select>
            <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
              <span className="font-semibold text-slate-700">現在の切り替え調整後の日付: </span>
              <span className="font-mono font-bold text-blue-700">{adjustedGameDate}</span>
              <span className="ml-2 text-xs text-slate-500">(UTC基準 / 現在時刻から計算)</span>
            </div>
          </div>

          <div>
            <label className={LABEL}>同一アカウントの最大プレイヤー数 (Max Players / Account)</label>
            <p className="text-xs text-slate-500 mb-1.5">同一タイトル・同一アカウントで作成できるプレイヤー数の上限（デフォルト: 1）</p>
            <input
              type="number"
              min={1}
              max={1000}
              step={1}
              value={maxPlayers}
              onChange={(e) => setMaxPlayers(Number(e.target.value))}
              className={INPUT}
            />
          </div>

          <div>
            <label className={LABEL}>プレイヤーあたりのインベントリ最大スロット数 (システム上限)</label>
            <p className="text-xs text-slate-500 mb-1.5">インベントリのインスタンス化数（行/スロット数）のシステム上限。プレイヤー個別の上限はこの値を超えられません（個別上限は将来プレイヤーごとに設定可能）。</p>
            <input
              type="number"
              min={1}
              max={100000}
              step={1}
              value={maxInventorySlotsPerPlayer}
              onChange={(e) => setMaxInventorySlotsPerPlayer(Number(e.target.value))}
              className={INPUT}
            />
            <p className="mt-1 text-[11px] text-slate-500">※ プレイヤー個別の上限は User Data（ReadOnly / Internal）にキーを持たせて管理し、キー欠損時はこのタイトル上限を適用する方針です。</p>
          </div>

          <div className="border-t border-slate-200 pt-6">
            <TitleDataTab dict={dict} entries={titleDataEntries} onChange={setTitleDataEntries} />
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

      {/* APIキー登録・編集モーダル */}
      {modalMode && (
        <ApiKeyModal
          dict={dict}
          initialKey={editingKey}
          onClose={() => setModalMode(null)}
          onSave={(name, role, expiry) => {
            if (modalMode === "create") {
              return addKey(name, role, expiry);
            } else if (editingKey) {
              return updateKey(editingKey.id, name, role, expiry);
            }
            return null;
          }}
        />
      )}
    </div>
  );
}
