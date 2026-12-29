import { useState, useEffect, useRef } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { Dict } from "../../types";
import { generateKey, KEY_PREFIX } from "../../lib/keys";

interface SkillItem {
  id: string;
  skillKey: string;
  name: string;
  skillType: "Active" | "Passive" | "Buff" | "Ultimate";
  element: string;
  mpCost: number;
  cooldownSeconds: number;
  description: string;
  effectKey: string;
  levelTableKey: string;
  icon: string;
}

interface EffectItem {
  id: string;
  effectKey: string;
  name: string;
  effectType: "Damage" | "Heal" | "Buff" | "Debuff" | "Utility";
  description: string;
  parameters: string;
  tags: string[];
}

interface TreeMockNode {
  nodeKey: string;
  name: string;
  skillKey: string | null;
  icon: string;
  x: number;
  y: number;
  unlockCostPoints: number;
  parentKeys: string[];
}

interface TreeItem {
  id: string;
  graphKey: string;
  name: string;
  description: string;
  tags: string[];
  version: number;
  nodes: TreeMockNode[];
}

interface ApiResponse<T = any> {
  success: boolean;
  skills?: T;
  effects?: T;
  trees?: T;
  error?: string;
  id?: string;
}

export function SkillsView({ dict, titleId, titleName, myRole }: { dict: Dict; titleId: string; titleName: string; myRole: string }) {
  const [activeTab, setActiveTab] = useState<"skills" | "effects" | "trees">("trees");

  const [skillsList, setSkillsList] = useState<SkillItem[]>([]);
  const [effectsList, setEffectsList] = useState<EffectItem[]>([]);
  const [treesList, setTreesList] = useState<TreeItem[]>([]);
  const [loading, setLoading] = useState(false);

  // タグフィルター用状態
  const [selectedTagFilter, setSelectedTagFilter] = useState<string>("all");

  const [selectedSkill, setSelectedSkill] = useState<SkillItem | null>(null);
  const [isAddingSkill, setIsAddingSkill] = useState(false);

  const [selectedEffect, setSelectedEffect] = useState<EffectItem | null>(null);
  const [isAddingEffect, setIsAddingEffect] = useState(false);

  const [editingTree, setEditingTree] = useState<TreeItem | null>(null);
  const [isAddingTree, setIsAddingTree] = useState(false);

  const [notification, setNotification] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3000);
  };

  // サーバーからのデータフェッチ
  const fetchData = async () => {
    setLoading(true);
    try {
      const [skRes, efRes, trRes] = await Promise.all([
        fetch(`/api/admin/skills/skills/${titleId}`).then((r) => r.json()) as Promise<ApiResponse<SkillItem[]>>,
        fetch(`/api/admin/skills/effects/${titleId}`).then((r) => r.json()) as Promise<ApiResponse<EffectItem[]>>,
        fetch(`/api/admin/skills/trees/${titleId}`).then((r) => r.json()) as Promise<ApiResponse<TreeItem[]>>,
      ]);

      if (skRes.success && skRes.skills) setSkillsList(skRes.skills);
      if (efRes.success && efRes.effects) setEffectsList(efRes.effects);
      if (trRes.success && trRes.trees) setTreesList(trRes.trees);
    } catch (e) {
      console.error("Failed to load skills domain data:", e);
      showToast("データの取得に失敗しました。");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (titleId) {
      fetchData();
    }
  }, [titleId]);

  // すべてのツリーから一意のタグ一覧を抽出
  const allAvailableTags = Array.from(
    new Set(treesList.flatMap((t) => t.tags || []))
  );

  const filteredTreesList = treesList.filter((t) => {
    if (selectedTagFilter === "all") return true;
    return t.tags && t.tags.includes(selectedTagFilter);
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {notification && (
        <div className="fixed top-5 right-5 z-50 bg-emerald-600 text-white px-5 py-3 rounded-xl shadow-2xl flex items-center space-x-2 animate-bounce">
          <span>✨</span>
          <span className="font-semibold">{notification}</span>
        </div>
      )}

      {/* ヘッダー & タブ切り替え */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
        <div>
          <div className="flex items-center space-x-2 text-indigo-600 font-medium text-sm mb-1">
            <span>🌌 Real DB Backend (game-schema.ts)</span>
            <span>/</span>
            <span className="text-slate-500">{titleName}</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">スキルツリー (DAG) & スキル管理</h1>
          <p className="text-slate-500 text-sm mt-1">
            DB連携型スキルツリー・エフェクト・スキルマスターの管理。
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <div className="bg-slate-100 p-1 rounded-xl flex space-x-1">
            <button
              onClick={() => setActiveTab("trees")}
              className={`px-4 py-2 text-xs font-bold rounded-lg transition ${
                activeTab === "trees" ? "bg-white text-indigo-600 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              🌌 Trees (DAG) ({treesList.length})
            </button>
            <button
              onClick={() => setActiveTab("skills")}
              className={`px-4 py-2 text-xs font-bold rounded-lg transition ${
                activeTab === "skills" ? "bg-white text-indigo-600 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              🔥 Skill Master ({skillsList.length})
            </button>
            <button
              onClick={() => setActiveTab("effects")}
              className={`px-4 py-2 text-xs font-bold rounded-lg transition ${
                activeTab === "effects" ? "bg-white text-indigo-600 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              💫 Effect Master ({effectsList.length})
            </button>
          </div>

          {activeTab === "trees" && (
            <button
              onClick={() => setIsAddingTree(true)}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-4 py-2 rounded-xl text-sm shadow-sm transition"
            >
              + ツリー追加
            </button>
          )}
          {activeTab === "skills" && (
            <button
              onClick={() => setIsAddingSkill(true)}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-4 py-2 rounded-xl text-sm shadow-sm transition"
            >
              + スキル追加
            </button>
          )}
          {activeTab === "effects" && (
            <button
              onClick={() => setIsAddingEffect(true)}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-4 py-2 rounded-xl text-sm shadow-sm transition"
            >
              + 効果追加
            </button>
          )}
        </div>
      </div>

      {loading && (
        <div className="text-center py-4 text-xs text-indigo-600 animate-pulse font-medium">
          Loading from Cloudflare D1 Database...
        </div>
      )}

      {/* タブ1: trees (DAG一覧 + タグフィルター) */}
      {activeTab === "trees" && (
        <div className="space-y-6">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center space-x-2 text-xs font-bold text-slate-700">
              <span>🏷️ タグフィルター:</span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                onClick={() => setSelectedTagFilter("all")}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                  selectedTagFilter === "all"
                    ? "bg-indigo-600 text-white border-indigo-600"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                すべて ({treesList.length})
              </button>
              {allAvailableTags.map((tag) => (
                <button
                  key={tag}
                  onClick={() => setSelectedTagFilter(tag)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition font-mono ${
                    selectedTagFilter === tag
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  #{tag}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredTreesList.map((tree) => (
              <div
                key={tree.id}
                className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm hover:border-indigo-300 transition flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="bg-indigo-50 text-indigo-700 font-mono text-xs px-2.5 py-1 rounded border border-indigo-100">
                      {tree.graphKey}
                    </span>
                    <span className="bg-slate-100 text-slate-700 text-xs font-semibold px-2.5 py-1 rounded-full">
                      v{tree.version}
                    </span>
                  </div>

                  <h3 className="text-lg font-bold text-slate-900 mb-1">{tree.name}</h3>
                  <p className="text-slate-600 text-xs leading-relaxed line-clamp-3 mb-4">{tree.description}</p>

                  <div className="mb-4">
                    <span className="text-[10px] font-semibold text-slate-400 block mb-1 uppercase tracking-wider">Tags:</span>
                    <div className="flex flex-wrap gap-1.5">
                      {tree.tags && tree.tags.length > 0 ? (
                        tree.tags.map((tag, idx) => (
                          <span key={idx} className="bg-slate-100 text-slate-600 text-[10px] px-2 py-0.5 rounded-md font-mono">
                            #{tag}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-slate-400 italic">No tags</span>
                      )}
                    </div>
                  </div>

                  <div className="text-xs text-slate-500 bg-slate-50 p-2.5 rounded-xl border border-slate-100 flex items-center justify-between">
                    <span>ノード数:</span>
                    <span className="font-bold text-slate-800">{tree.nodes.length} slots</span>
                  </div>
                </div>

                <div className="mt-6 pt-3 border-t border-slate-100 flex items-center justify-end space-x-2">
                  <button
                    onClick={() => setEditingTree(tree)}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm transition flex items-center space-x-1.5"
                  >
                    <span>✏️ Edit DAG</span>
                  </button>
                  <button
                    onClick={async () => {
                      if (!confirm(`ツリー "${tree.name}" を削除しますか？`)) return;
                      try {
                        const res = (await fetch(`/api/admin/skills/trees/${titleId}/${tree.id}`, { method: "DELETE" }).then((r) => r.json())) as ApiResponse;
                        if (res.success) {
                          showToast(`ツリー "${tree.name}" を削除しました。`);
                          fetchData();
                        } else {
                          alert(res.error || "削除に失敗しました");
                        }
                      } catch {
                        alert("通信エラーが発生しました");
                      }
                    }}
                    className="px-3 py-2 bg-white border border-red-200 text-red-600 hover:bg-red-50 text-xs font-medium rounded-xl transition"
                  >
                    🗑️ 削除
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* タブ2: skills */}
      {activeTab === "skills" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {skillsList.map((skill) => (
              <div
                key={skill.id}
                className="bg-white rounded-2xl shadow-sm border border-slate-200 hover:border-indigo-300 transition-all flex flex-col justify-between overflow-hidden group"
              >
                <div className="p-6">
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center space-x-3">
                      <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-2xl shadow-sm">
                        {skill.icon}
                      </div>
                      <div>
                        <span className="bg-slate-100 text-slate-700 text-xs font-mono px-2 py-0.5 rounded border border-slate-200">
                          {skill.skillKey}
                        </span>
                        <h3 className="text-lg font-bold text-slate-900 mt-1 group-hover:text-indigo-600 transition-colors">
                          {skill.name}
                        </h3>
                      </div>
                    </div>
                    <span className="bg-indigo-50 text-indigo-700 text-xs font-semibold px-2.5 py-1 rounded-full border border-indigo-100">
                      {skill.skillType}
                    </span>
                  </div>

                  <p className="text-slate-600 text-sm mb-4 leading-relaxed line-clamp-2">
                    {skill.description}
                  </p>

                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-500 bg-slate-50 p-3 rounded-xl border border-slate-100 mb-3">
                    <div>属性: <span className="font-semibold text-slate-700">{skill.element || "None"}</span></div>
                    <div>MP消費: <span className="font-semibold text-slate-700">{skill.mpCost}</span></div>
                    <div>CD: <span className="font-semibold text-slate-700">{skill.cooldownSeconds}秒</span></div>
                    <div>テーブル: <span className="font-mono text-indigo-600">{skill.levelTableKey || "None"}</span></div>
                  </div>

                  <div className="text-xs text-slate-400">
                    効果キー: <span className="font-mono text-slate-600">{skill.effectKey}</span>
                  </div>
                </div>

                <div className="bg-slate-50 px-6 py-3 border-t border-slate-100 flex items-center justify-end space-x-2">
                  <button
                    onClick={() => setSelectedSkill(skill)}
                    className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-medium rounded-lg shadow-sm transition"
                  >
                    ✏️ 編集
                  </button>
                  <button
                    onClick={async () => {
                      if (!confirm(`スキル "${skill.name}" を削除しますか？`)) return;
                      try {
                        const res = (await fetch(`/api/admin/skills/skills/${titleId}/${skill.id}`, { method: "DELETE" }).then((r) => r.json())) as ApiResponse;
                        if (res.success) {
                          showToast(`スキル "${skill.name}" を削除しました。`);
                          fetchData();
                        } else {
                          alert(res.error || "削除に失敗しました");
                        }
                      } catch {
                        alert("通信エラー");
                      }
                    }}
                    className="px-3 py-1.5 bg-white border border-red-200 hover:bg-red-50 text-red-600 text-xs font-medium rounded-lg shadow-sm transition"
                  >
                    🗑️ 削除
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* タブ3: effects */}
      {activeTab === "effects" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {effectsList.map((eff) => (
              <div key={eff.id} className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between shadow-sm hover:border-indigo-300 transition">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="bg-purple-100 text-purple-800 font-mono text-xs px-2.5 py-1 rounded">
                      {eff.effectKey}
                    </span>
                    <span className="bg-amber-50 text-amber-700 text-xs font-semibold px-2 py-0.5 rounded border border-amber-200">
                      {eff.effectType}
                    </span>
                  </div>
                  <h4 className="font-bold text-slate-900 text-lg">{eff.name}</h4>
                  <p className="text-xs text-slate-600 mt-2 leading-relaxed">{eff.description}</p>

                  <div className="mt-4">
                    <span className="text-xs font-semibold text-slate-500 block mb-1">parameters (JSON):</span>
                    <pre className="bg-slate-900 text-slate-200 p-3 rounded-xl font-mono text-xs overflow-x-auto">
                      {eff.parameters}
                    </pre>
                  </div>
                </div>

                <div className="mt-6 pt-3 border-t border-slate-100 flex items-center justify-end space-x-2">
                  <button
                    onClick={() => setSelectedEffect(eff)}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg transition"
                  >
                    ✏️ 編集
                  </button>
                  <button
                    onClick={async () => {
                      if (!confirm(`効果 "${eff.name}" を削除しますか？`)) return;
                      try {
                        const res = (await fetch(`/api/admin/skills/effects/${titleId}/${eff.id}`, { method: "DELETE" }).then((r) => r.json())) as ApiResponse;
                        if (res.success) {
                          showToast(`効果 "${eff.name}" を削除しました。`);
                          fetchData();
                        } else {
                          alert(res.error || "削除失敗");
                        }
                      } catch {
                        alert("通信エラー");
                      }
                    }}
                    className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 text-xs font-medium rounded-lg transition"
                  >
                    🗑️ 削除
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* スキル追加/編集モーダル */}
      {isAddingSkill && (
        <SkillModal
          title="新規スキル登録"
          initialData={{
            id: "",
            skillKey: generateKey(KEY_PREFIX.skill),
            name: "新しいスキル",
            skillType: "Active",
            element: "Fire",
            mpCost: 10,
            cooldownSeconds: 2,
            description: "スキルの説明",
            effectKey: effectsList[0]?.effectKey || "eff_burn_damage",
            levelTableKey: "",
            icon: "✨",
          }}
          onClose={() => setIsAddingSkill(false)}
          onSave={async (item) => {
            const res = (await fetch(`/api/admin/skills/skills/${titleId}`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(item),
            }).then((r) => r.json())) as ApiResponse;

            if (res.success) {
              setIsAddingSkill(false);
              showToast(`スキル "${item.name}" を追加しました。`);
              fetchData();
            } else {
              alert(res.error || "保存に失敗しました");
            }
          }}
        />
      )}

      {selectedSkill && (
        <SkillModal
          title="スキル編集"
          initialData={selectedSkill}
          onClose={() => setSelectedSkill(null)}
          onSave={async (updated) => {
            const res = (await fetch(`/api/admin/skills/skills/${titleId}/${updated.id}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(updated),
            }).then((r) => r.json())) as ApiResponse;

            if (res.success) {
              setSelectedSkill(null);
              showToast(`スキル "${updated.name}" を更新しました。`);
              fetchData();
            } else {
              alert(res.error || "更新に失敗しました");
            }
          }}
        />
      )}

      {/* 効果追加/編集モーダル */}
      {isAddingEffect && (
        <EffectModal
          title="新規エフェクトデータ登録"
          initialData={{
            id: "",
            effectKey: generateKey(KEY_PREFIX.effect),
            name: "カスタム効果",
            effectType: "Damage",
            description: "効果の説明",
            tags: ["damage"],
            parameters: '{\n  "value": 10\n}',
          }}
          onClose={() => setIsAddingEffect(false)}
          onSave={async (item) => {
            const res = (await fetch(`/api/admin/skills/effects/${titleId}`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(item),
            }).then((r) => r.json())) as ApiResponse;

            if (res.success) {
              setIsAddingEffect(false);
              showToast(`効果 "${item.name}" を追加しました。`);
              fetchData();
            } else {
              alert(res.error || "保存失敗");
            }
          }}
        />
      )}

      {selectedEffect && (
        <EffectModal
          title="エフェクトデータ編集"
          initialData={selectedEffect}
          onClose={() => setSelectedEffect(null)}
          onSave={async (updated) => {
            const res = (await fetch(`/api/admin/skills/effects/${titleId}/${updated.id}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(updated),
            }).then((r) => r.json())) as ApiResponse;

            if (res.success) {
              setSelectedEffect(null);
              showToast(`効果 "${updated.name}" を更新しました。`);
              fetchData();
            } else {
              alert(res.error || "更新失敗");
            }
          }}
        />
      )}

      {/* ツリー追加モーダル */}
      {isAddingTree && (
        <TreeEditModal
          title="新規スキルツリー (DAG) 登録"
          skillsList={skillsList}
          initialData={{
            id: `tree_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            graphKey: generateKey(KEY_PREFIX.skillTree),
            name: "新しいDAGツリー",
            description: "ツリーの説明",
            tags: ["new"],
            version: 1,
            nodes: [
              { nodeKey: "n_root", name: "Root スロット", skillKey: null, icon: "🌌", x: 420, y: 90, unlockCostPoints: 1, parentKeys: [] },
            ],
          }}
          onClose={() => setIsAddingTree(false)}
          onSave={async (item) => {
            const res = (await fetch(`/api/admin/skills/trees/${titleId}`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(item),
            }).then((r) => r.json())) as ApiResponse;

            if (res.success) {
              setIsAddingTree(false);
              showToast(`ツリー "${item.name}" を保存しました。`);
              fetchData();
            } else {
              alert(res.error || "ツリーの保存に失敗しました");
            }
          }}
          onNotify={showToast}
        />
      )}

      {/* ツリー編集モーダル */}
      {editingTree && (
        <TreeEditModal
          title="DAG編成エディタ (Database Persistence)"
          skillsList={skillsList}
          initialData={editingTree}
          onClose={() => setEditingTree(null)}
          onSave={async (updated) => {
            const res = (await fetch(`/api/admin/skills/trees/${titleId}`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(updated),
            }).then((r) => r.json())) as ApiResponse;

            if (res.success) {
              setEditingTree(null);
              showToast(`ツリー "${updated.name}" を保存しました。`);
              fetchData();
            } else {
              alert(res.error || "ツリーの保存に失敗しました");
            }
          }}
          onNotify={showToast}
        />
      )}
    </div>
  );
}

// スキル編集モーダル
function SkillModal({ title, initialData, onClose, onSave }: { title: string; initialData: SkillItem; onClose: () => void; onSave: (item: SkillItem) => void }) {
  const [form, setForm] = useState<SkillItem>(initialData);
  const availableIcons = ["🌌", "🔥", "💥", "🛡️", "🌊", "✨", "⚡", "❄️", "🌪️", "💫", "🏹", "🔮"];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <h2 className="text-xl font-bold text-slate-900">{title}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 font-bold">✕</button>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); onSave(form); }} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">スキルアイコン</label>
            <div className="flex flex-wrap gap-2 mb-2">
              {availableIcons.map((ic) => (
                <button
                  type="button"
                  key={ic}
                  onClick={() => setForm({ ...form, icon: ic })}
                  className={`w-10 h-10 rounded-xl text-xl flex items-center justify-center border transition ${
                    form.icon === ic ? "bg-indigo-50 border-indigo-600 shadow-sm" : "bg-slate-50 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {ic}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">スキル名</label>
              <input type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">スキルキー (skill_key)</label>
              <input type="text" required value={form.skillKey} onChange={(e) => setForm({ ...form, skillKey: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm font-mono" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">タイプ</label>
              <select value={form.skillType} onChange={(e) => setForm({ ...form, skillType: e.target.value as any })} className="w-full px-3 py-2 border rounded-xl text-sm bg-white">
                <option value="Active">Active</option>
                <option value="Passive">Passive</option>
                <option value="Buff">Buff</option>
                <option value="Ultimate">Ultimate</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">属性</label>
              <input type="text" value={form.element} onChange={(e) => setForm({ ...form, element: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">MP消費</label>
              <input type="number" value={form.mpCost} onChange={(e) => setForm({ ...form, mpCost: Number(e.target.value) })} className="w-full px-3 py-2 border rounded-xl text-sm font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">CD (秒)</label>
              <input type="number" value={form.cooldownSeconds} onChange={(e) => setForm({ ...form, cooldownSeconds: Number(e.target.value) })} className="w-full px-3 py-2 border rounded-xl text-sm font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">効果キー (effectKey)</label>
              <input type="text" value={form.effectKey} onChange={(e) => setForm({ ...form, effectKey: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm font-mono" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">説明</label>
            <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
          </div>

          <div className="flex justify-end space-x-3 pt-3 border-t">
            <button type="button" onClick={onClose} className="px-4 py-2 border rounded-xl text-sm">キャンセル</button>
            <button type="submit" className="px-5 py-2 bg-indigo-600 text-white rounded-xl text-sm font-medium">保存</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// 効果編集モーダル
function EffectModal({ title, initialData, onClose, onSave }: { title: string; initialData: EffectItem; onClose: () => void; onSave: (item: EffectItem) => void }) {
  const [form, setForm] = useState<EffectItem>(initialData);
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <h2 className="text-xl font-bold text-slate-900">{title}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 font-bold">✕</button>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); onSave(form); }} className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">効果名</label>
              <input type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">効果キー (effect_key)</label>
              <input type="text" required value={form.effectKey} onChange={(e) => setForm({ ...form, effectKey: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm font-mono" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">種別</label>
              <select value={form.effectType} onChange={(e) => setForm({ ...form, effectType: e.target.value as any })} className="w-full px-3 py-2 border rounded-xl text-sm bg-white">
                <option value="Damage">Damage</option>
                <option value="Heal">Heal</option>
                <option value="Buff">Buff</option>
                <option value="Debuff">Debuff</option>
                <option value="Utility">Utility</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">タグ (カンマ区切り)</label>
              <input
                type="text"
                value={form.tags.join(", ")}
                onChange={(e) => setForm({ ...form, tags: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })}
                className="w-full px-3 py-2 border rounded-xl text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">説明</label>
            <input type="text" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Parameters (JSON)</label>
            <textarea rows={4} value={form.parameters} onChange={(e) => setForm({ ...form, parameters: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm font-mono" />
          </div>

          <div className="flex justify-end space-x-3 pt-3 border-t">
            <button type="button" onClick={onClose} className="px-4 py-2 border rounded-xl text-sm">キャンセル</button>
            <button type="submit" className="px-5 py-2 bg-indigo-600 text-white rounded-xl text-sm font-medium">保存</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// DAG編成エディタモーダル
function TreeEditModal({
  title,
  skillsList,
  initialData,
  onClose,
  onSave,
  onNotify,
}: {
  title: string;
  skillsList: SkillItem[];
  initialData: TreeItem;
  onClose: () => void;
  onSave: (item: TreeItem) => void;
  onNotify: (msg: string) => void;
}) {
  const [draft, setDraft] = useState<TreeItem>(initialData);
  const [selectedNodeKey, setSelectedNodeKey] = useState<string | null>(initialData.nodes[0]?.nodeKey ?? null);
  const [draggedSkillKey, setDraggedSkillKey] = useState<string | null>(null);
  const [dragNodeKey, setDragNodeKey] = useState<string | null>(null);
  const dragOffset = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const canvasRef = useRef<HTMLDivElement | null>(null);

  const selectedNode = draft.nodes.find((n) => n.nodeKey === selectedNodeKey) ?? null;
  const isRootSelected = selectedNode?.nodeKey === draft.nodes[0]?.nodeKey || selectedNode?.nodeKey === "n_root";

  const updateNodes = (nodes: TreeMockNode[]) => setDraft((d) => ({ ...d, nodes }));
  const updateNode = (nodeKey: string, patch: Partial<TreeMockNode>) => {
    setDraft((d) => ({ ...d, nodes: d.nodes.map((n) => (n.nodeKey === nodeKey ? { ...n, ...patch } : n)) }));
  };

  const handleAddNode = () => {
    const key = `node_${Date.now().toString(36)}`;
    const n = draft.nodes.length;
    const node: TreeMockNode = {
      nodeKey: key,
      name: `スロット ${n + 1}`,
      skillKey: null,
      icon: "⭐",
      x: 100 + (n % 4) * 160,
      y: 100 + Math.floor(n / 4) * 130,
      unlockCostPoints: 1,
      parentKeys: [draft.nodes[0]?.nodeKey ?? "n_root"],
    };
    setDraft((d) => ({ ...d, nodes: [...d.nodes, node] }));
    setSelectedNodeKey(key);
  };

  const handleDeleteNode = (nodeKey: string) => {
    if (draft.nodes.length <= 1) return;
    if (nodeKey === "n_root" || nodeKey === draft.nodes[0]?.nodeKey) {
      onNotify("Rootスロットは削除できません。");
      return;
    }
    const nodes = draft.nodes
      .filter((n) => n.nodeKey !== nodeKey)
      .map((n) => ({ ...n, parentKeys: n.parentKeys.filter((p) => p !== nodeKey) }));
    setDraft((d) => ({ ...d, nodes }));
    if (selectedNodeKey === nodeKey) setSelectedNodeKey(nodes[0]?.nodeKey ?? null);
  };

  const handleDropSkill = (nodeKey: string) => {
    if (!draggedSkillKey) return;
    const skill = skillsList.find((s) => s.skillKey === draggedSkillKey);
    if (!skill) return;
    updateNode(nodeKey, { skillKey: skill.skillKey, icon: skill.icon });
    setDraggedSkillKey(null);
  };

  const handleCanvasPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragNodeKey || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = Math.min(Math.max(40, e.clientX - rect.left - dragOffset.current.x), Math.max(40, rect.width - 40));
    const y = Math.min(Math.max(40, e.clientY - rect.top - dragOffset.current.y), Math.max(40, rect.height - 40));
    updateNode(dragNodeKey, { x, y });
  };

  const handleNodePointerDown = (e: ReactPointerEvent<HTMLDivElement>, node: TreeMockNode) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    dragOffset.current = { x: e.clientX - rect.left - node.x, y: e.clientY - rect.top - node.y };
    setDragNodeKey(node.nodeKey);
    setSelectedNodeKey(node.nodeKey);
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
  };

  const nodeByKey = new Map(draft.nodes.map((n) => [n.nodeKey, n]));

  const wouldCauseCycle = (targetNodeKey: string, candidateParentKey: string): boolean => {
    if (targetNodeKey === candidateParentKey) return true;
    const visited = new Set<string>();
    const stack = [candidateParentKey];
    while (stack.length > 0) {
      const curr = stack.pop()!;
      if (curr === targetNodeKey) return true;
      if (visited.has(curr)) continue;
      visited.add(curr);
      const node = nodeByKey.get(curr);
      if (node && node.parentKeys) {
        for (const p of node.parentKeys) {
          stack.push(p);
        }
      }
    }
    return false;
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-375 w-full max-h-[96vh] flex flex-col overflow-hidden border border-slate-200">
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">{title}</h2>
            <p className="text-xs text-slate-500">Cloudflare D1 DB永続化に対応したDAGツリーエディタ。</p>
          </div>

          <div className="flex items-center gap-3">
            <button type="button" onClick={onClose} className="px-4 py-2 border rounded-xl text-sm font-medium bg-white hover:bg-slate-100">
              キャンセル
            </button>
            <button type="button" onClick={() => onSave(draft)} className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-sm">
              ツリーをDBに保存
            </button>
          </div>
        </div>

        <div className="bg-white px-6 py-3 border-b border-slate-200 grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">ツリー名 (name)</label>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              className="w-full px-3 py-1.5 border rounded-xl text-xs font-semibold"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">グラフキー (graph_key)</label>
            <input
              type="text"
              value={draft.graphKey}
              onChange={(e) => setDraft({ ...draft, graphKey: e.target.value })}
              className="w-full px-3 py-1.5 border rounded-xl text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">タグ (tags)</label>
            <input
              type="text"
              value={draft.tags.join(", ")}
              onChange={(e) => setDraft({ ...draft, tags: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })}
              className="w-full px-3 py-1.5 border rounded-xl text-xs font-mono"
            />
          </div>
          <div className="flex items-end gap-3">
            <div className="flex-1">
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">バージョン (version)</label>
              <input
                type="number"
                value={draft.version}
                onChange={(e) => setDraft({ ...draft, version: Number(e.target.value) })}
                className="w-full px-3 py-1.5 border rounded-xl text-xs font-mono"
              />
            </div>
            <button
              type="button"
              onClick={handleAddNode}
              className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition shrink-0"
            >
              + ノード追加
            </button>
          </div>
        </div>
        <div className="px-6 py-2 bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
          <span className="font-bold text-slate-700 mr-2">description:</span>
          <input
            type="text"
            value={draft.description}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            className="w-3/4 px-3 py-1 border rounded-lg text-xs bg-white inline-block ml-1"
          />
        </div>

        <div className="flex-1 flex overflow-hidden">
          <div className="w-72 border-r border-slate-200 bg-slate-50 p-4 flex flex-col">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">スキルパレット</h3>
            <p className="text-[11px] text-slate-500 mb-3">スキルをドラッグして中央のDAGノードへドロップ。</p>
            <div className="space-y-2 overflow-y-auto flex-1 pr-1">
              {skillsList.map((skill) => (
                <div
                  key={skill.id}
                  draggable
                  onDragStart={() => setDraggedSkillKey(skill.skillKey)}
                  onDragEnd={() => setDraggedSkillKey(null)}
                  className="bg-white border border-slate-200 hover:border-indigo-400 hover:shadow-sm p-2.5 rounded-xl cursor-grab active:cursor-grabbing flex items-center gap-3 transition"
                >
                  <div className="w-10 h-10 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center justify-center text-xl shrink-0">
                    {skill.icon}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-slate-900 truncate">{skill.name}</div>
                    <div className="text-[10px] font-mono text-slate-400 truncate">{skill.skillKey}</div>
                  </div>
                  <span className="text-indigo-400 text-sm">⠿</span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex-1 min-w-0 p-4 bg-slate-100/60 flex flex-col">
            <div
              ref={canvasRef}
              className="relative flex-1 w-full rounded-2xl overflow-hidden border border-slate-300 shadow-inner bg-[#fbfbfd] min-h-130"
              style={{
                backgroundImage: "radial-gradient(circle at 1px 1px, #d7dbe7 1px, transparent 0)",
                backgroundSize: "28px 28px",
              }}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={() => setDragNodeKey(null)}
              onPointerLeave={() => setDragNodeKey(null)}
            >
              <div className="absolute top-3 left-3 z-20 text-[11px] font-semibold text-slate-500 bg-white/80 backdrop-blur px-2.5 py-1.5 rounded-lg border border-slate-200">
                DAG canvas: ドラッグで移動 / ドロップでスキルリンク
              </div>

              <svg className="absolute inset-0 w-full h-full pointer-events-none z-0">
                <defs>
                  <marker id="dag-db-arrow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto" markerUnits="strokeWidth">
                    <path d="M0,0 L0,6 L9,3 z" fill="#64748b" />
                  </marker>
                  <marker id="dag-db-arrow-and" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto" markerUnits="strokeWidth">
                    <path d="M0,0 L0,6 L9,3 z" fill="#d97706" />
                  </marker>
                </defs>
                {draft.nodes.flatMap((node) => {
                  const isAnd = node.parentKeys.length > 1;
                  return node.parentKeys.map((parentKey) => {
                    const parent = nodeByKey.get(parentKey);
                    if (!parent) return null;
                    const dx = node.x - parent.x;
                    const dy = node.y - parent.y;
                    const len = Math.hypot(dx, dy) || 1;
                    const ux = dx / len;
                    const uy = dy / len;
                    const pad = 36;
                    const x1 = parent.x + ux * pad;
                    const y1 = parent.y + uy * pad;
                    const x2 = node.x - ux * pad;
                    const y2 = node.y - uy * pad;
                    return (
                      <line
                        key={`${parentKey}->${node.nodeKey}`}
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={isAnd ? "#d97706" : "#64748b"}
                        strokeWidth={isAnd ? 2.5 : 2}
                        markerEnd={isAnd ? "url(#dag-db-arrow-and)" : "url(#dag-db-arrow)"}
                        opacity={0.9}
                      />
                    );
                  });
                })}
              </svg>

              {draft.nodes.map((node) => {
                const linkedSkill = skillsList.find((s) => s.skillKey === node.skillKey);
                const isAndMerge = node.parentKeys.length > 1;
                const isRoot = node.nodeKey === draft.nodes[0]?.nodeKey || node.nodeKey === "n_root";
                const selected = selectedNodeKey === node.nodeKey;
                return (
                  <div
                    key={node.nodeKey}
                    style={{ left: node.x, top: node.y }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 z-10"
                    onPointerDown={(e) => handleNodePointerDown(e, node)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDropSkill(node.nodeKey);
                    }}
                    onClick={() => setSelectedNodeKey(node.nodeKey)}
                  >
                    <div
                      className={`w-17 h-17 rounded-xl border-2 flex items-center justify-center text-3xl shadow-md cursor-grab active:cursor-grabbing select-none transition relative ${
                        selected
                          ? "ring-4 ring-indigo-300 border-indigo-600 bg-white"
                          : isRoot
                            ? "border-emerald-500 bg-emerald-50"
                            : isAndMerge
                              ? "border-amber-500 bg-amber-50"
                              : "border-slate-400 bg-white hover:border-indigo-400"
                      }`}
                    >
                      {linkedSkill ? linkedSkill.icon : <span className="text-slate-300 text-2xl">＋</span>}
                      {isRoot && (
                        <span className="absolute -top-2 -right-2 bg-emerald-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full shadow">
                          ROOT
                        </span>
                      )}
                      {!isRoot && isAndMerge && (
                        <span className="absolute -top-2 -right-2 bg-amber-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full shadow">
                          AND
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-center">
                      <div className={`text-[10px] font-semibold max-w-24 truncate ${selected ? "text-indigo-700" : "text-slate-700"}`}>
                        {node.name}
                      </div>
                      <div className="text-[9px] text-slate-400 font-mono max-w-24 truncate">
                        {linkedSkill ? linkedSkill.skillKey : "unlinked"}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="w-80 border-l border-slate-200 bg-white p-4 overflow-y-auto">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">ノード詳細</h3>
            {selectedNode ? (
              <div className="space-y-4">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <div className="flex items-center justify-between mb-1">
                    <div className="text-[10px] text-slate-500 font-mono">{selectedNode.nodeKey}</div>
                    {isRootSelected && (
                      <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded">Rootスロット</span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-2xl">
                      {(skillsList.find((s) => s.skillKey === selectedNode.skillKey)?.icon) ?? selectedNode.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">{selectedNode.name}</div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {selectedNode.skillKey ? `linked: ${selectedNode.skillKey}` : "スキル未リンク"}
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">スロット名</label>
                  <input
                    type="text"
                    value={selectedNode.name}
                    onChange={(e) => updateNode(selectedNode.nodeKey, { name: e.target.value })}
                    className="w-full px-3 py-2 border rounded-xl text-sm"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">解放コスト (pt)</label>
                  <input
                    type="number"
                    value={selectedNode.unlockCostPoints}
                    onChange={(e) => updateNode(selectedNode.nodeKey, { unlockCostPoints: Number(e.target.value) })}
                    className="w-full px-3 py-2 border rounded-xl text-sm font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">リンク中スキル</label>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 px-3 py-2 border rounded-xl text-sm bg-slate-50 text-slate-700 truncate">
                      {selectedNode.skillKey
                        ? (() => {
                            const s = skillsList.find((x) => x.skillKey === selectedNode.skillKey);
                            return s ? `${s.icon} ${s.name}` : selectedNode.skillKey;
                          })()
                        : "（未リンク）"}
                    </div>
                    {selectedNode.skillKey && (
                      <button
                        type="button"
                        onClick={() => updateNode(selectedNode.nodeKey, { skillKey: null, icon: "⭐" })}
                        className="px-3 py-2 text-xs border border-slate-300 rounded-xl hover:bg-slate-50"
                      >
                        外す
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">前提ノード（AND）</label>
                  {isRootSelected ? (
                    <div className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-3">
                      Rootスロットには前提ノードを設定できません。
                    </div>
                  ) : (
                    <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-xl p-2 space-y-1 bg-slate-50">
                      {draft.nodes.filter((n) => n.nodeKey !== selectedNode.nodeKey).map((n) => {
                        const checked = selectedNode.parentKeys.includes(n.nodeKey);
                        const causesCycle = wouldCauseCycle(selectedNode.nodeKey, n.nodeKey);
                        return (
                          <label
                            key={n.nodeKey}
                            className={`flex items-center gap-2 text-xs px-1.5 py-1 rounded cursor-pointer ${
                              causesCycle ? "opacity-40 cursor-not-allowed bg-slate-100" : "text-slate-700 hover:bg-white"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={causesCycle}
                              onChange={(e) => {
                                if (causesCycle) return;
                                const next = e.target.checked
                                  ? [...selectedNode.parentKeys, n.nodeKey]
                                  : selectedNode.parentKeys.filter((k) => k !== n.nodeKey);
                                updateNode(selectedNode.nodeKey, { parentKeys: next });
                              }}
                            />
                            <span className="font-mono text-[10px] text-slate-500">{n.nodeKey}</span>
                            <span className="truncate flex-1">{n.name}</span>
                            {causesCycle && <span className="text-[9px] text-red-500 font-bold">循環不可</span>}
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                  <span className="text-[10px] text-slate-400">x:{Math.round(selectedNode.x)} y:{Math.round(selectedNode.y)}</span>
                  {!isRootSelected ? (
                    <button
                      type="button"
                      onClick={() => handleDeleteNode(selectedNode.nodeKey)}
                      className="px-3 py-2 text-xs border border-red-200 text-red-600 rounded-xl hover:bg-red-50"
                    >
                      ノード削除
                    </button>
                  ) : (
                    <span className="text-[10px] text-slate-400 italic">Rootは削除不可</span>
                  )}
                </div>
              </div>
            ) : (
              <div className="text-sm text-slate-500">キャンバス上のノードを選択してください。</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
