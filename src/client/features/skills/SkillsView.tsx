// サイドメニュー「スキル登録」画面 (Mockを使ったUIの見た目だけの実装)
// 3つのタブ: skills (スキル本体), effects (スキルの効果), trees (スキルツリーの構造マスター)
// 主役を「DAGとノード（ツリー構造）」に据え、キャンバス上のスロット（ノード）に対してスキルパレットから
// アイコンをドラッグ＆ドロップでリンクさせる。DAGエディタの操作感は dagitty (https://dagitty.net) の
// 「キャンバス上にノードを配置し、ドラッグで動かし、矢印で関係を結ぶ」発想を参考にした独自実装（コード流用なし）。
import { useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { Dict } from "../../types";

interface SkillMockItem {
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

interface EffectMockItem {
  id: string;
  effectKey: string;
  name: string;
  effectType: "Damage" | "Heal" | "Buff" | "Debuff" | "Utility";
  description: string;
  parameters: string;
}

interface TreeMockNode {
  nodeKey: string;
  name: string;
  skillKey: string | null; // リンクされたスキル（未割り当てなら null）
  icon: string; // ノード自身のアイコン（未割り当て時はプレースホルダー）
  x: number; // キャンバス上のX座標（px, ノード中心）
  y: number; // キャンバス上のY座標（px, ノード中心）
  unlockCostPoints: number;
  parentKeys: string[]; // AND条件の親ノードキー一覧（すべての親が前提）
}

interface TreeMockItem {
  id: string;
  graphKey: string;
  name: string;
  description: string;
  nodes: TreeMockNode[];
}

export function SkillsView({ dict, titleName }: { dict: Dict; titleId: string; titleName: string; myRole: string }) {
  const [activeTab, setActiveTab] = useState<"skills" | "effects" | "trees">("trees"); // ツリーをデフォルトの最優先タブに

  // モックデータ: skills (リンクされる側のマスタ)
  const [skillsList, setSkillsList] = useState<SkillMockItem[]>([
    { id: "sk_1", skillKey: "root_magus", name: "魔術師の源流", skillType: "Ultimate", element: "Light", mpCost: 0, cooldownSeconds: 0, description: "起源の魔法。", effectKey: "eff_atk_buff", levelTableKey: "skill.root", icon: "🌌" },
    { id: "sk_2", skillKey: "fire_1", name: "ファイアボルト I", skillType: "Active", element: "Fire", mpCost: 10, cooldownSeconds: 2, description: "初級炎魔法。", effectKey: "eff_burn_damage", levelTableKey: "skill.fire1", icon: "🔥" },
    { id: "sk_3", skillKey: "fire_2", name: "ファイアボルト II", skillType: "Active", element: "Fire", mpCost: 18, cooldownSeconds: 3, description: "中級炎魔法。", effectKey: "eff_burn_damage", levelTableKey: "skill.fire2", icon: "🔥" },
    { id: "sk_4", skillKey: "flame_strike", name: "フレイムストライク", skillType: "Active", element: "Fire", mpCost: 35, cooldownSeconds: 6, description: "爆発魔法。", effectKey: "eff_burn_damage", levelTableKey: "skill.strike", icon: "💥" },
    { id: "sk_5", skillKey: "magic_shield", name: "マジックシールド", skillType: "Buff", element: "Water", mpCost: 15, cooldownSeconds: 10, description: "物理・魔法障壁。", effectKey: "eff_hp_heal", levelTableKey: "skill.shield", icon: "🛡️" },
    { id: "sk_6", skillKey: "mana_flow", name: "マナフロー", skillType: "Passive", element: "Light", mpCost: 0, cooldownSeconds: 0, description: "MP回復バフ。", effectKey: "eff_atk_buff", levelTableKey: "skill.flow", icon: "🌊" },
    { id: "sk_7", skillKey: "ultimate_fusion", name: "アルカナ・フュージョン", skillType: "Ultimate", element: "Lightning", mpCost: 60, cooldownSeconds: 20, description: "全AND合流究極魔法。", effectKey: "eff_hp_heal", levelTableKey: "skill.fusion", icon: "✨" },
  ]);

  // モックデータ: effects
  const [effectsList, setEffectsList] = useState<EffectMockItem[]>([
    { id: "eff_1", effectKey: "eff_burn_damage", name: "火傷効果", effectType: "Damage", description: "炎ダメージ。", parameters: '{"dmg": 50}' },
    { id: "eff_2", effectKey: "eff_hp_heal", name: "HP回復", effectType: "Heal", description: "回復。", parameters: '{"heal": 100}' },
    { id: "eff_3", effectKey: "eff_atk_buff", name: "バフ", effectType: "Buff", description: "強化。", parameters: '{"rate": 1.2}' },
  ]);

  // モックデータ: trees (DAGノードが主役の星盤構造)
  const [treesList, setTreesList] = useState<TreeMockItem[]>([
    {
      id: "tree_1",
      graphKey: "magus_constellation_v1",
      name: "魔術師の星盤ツリー (DAG構造メイン)",
      description: "スロットノードをキャンバス上に自由に配置・結線し、スキルをD&Dでリンクさせるツリー構造マスター。",
      nodes: [
        { nodeKey: "n_root", name: "Root スロット", skillKey: "root_magus", icon: "🌌", x: 400, y: 50, unlockCostPoints: 1, parentKeys: [] },
        { nodeKey: "n_f1", name: "左翼スロット A", skillKey: "fire_1", icon: "🔥", x: 200, y: 160, unlockCostPoints: 2, parentKeys: ["n_root"] },
        { nodeKey: "n_shield", name: "中央スロット B", skillKey: "magic_shield", icon: "🛡️", x: 400, y: 160, unlockCostPoints: 2, parentKeys: ["n_root"] },
        { nodeKey: "n_flow", name: "右翼スロット C", skillKey: "mana_flow", icon: "🌊", x: 600, y: 160, unlockCostPoints: 2, parentKeys: ["n_root"] },
        { nodeKey: "n_f2", name: "発展スロット A-2", skillKey: "fire_2", icon: "🔥", x: 200, y: 280, unlockCostPoints: 3, parentKeys: ["n_f1"] },
        { nodeKey: "n_strike", name: "奥地スロット A-3", skillKey: "flame_strike", icon: "💥", x: 200, y: 400, unlockCostPoints: 4, parentKeys: ["n_f2"] },
        // AND合流ノード: n_strike と n_shield の両方を前提(AND)とする
        { nodeKey: "n_fusion", name: "究極合流スロット (AND)", skillKey: "ultimate_fusion", icon: "✨", x: 400, y: 400, unlockCostPoints: 5, parentKeys: ["n_strike", "n_shield"] },
      ],
    },
  ]);

  // モーダル管理
  const [selectedSkill, setSelectedSkill] = useState<SkillMockItem | null>(null);
  const [isAddingSkill, setIsAddingSkill] = useState(false);

  const [selectedEffect, setSelectedEffect] = useState<EffectMockItem | null>(null);
  const [isAddingEffect, setIsAddingEffect] = useState(false);

  const [editingTreeId, setEditingTreeId] = useState<string | null>("tree_1");
  const [isAddingTree, setIsAddingTree] = useState(false);

  const [notification, setNotification] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3000);
  };

  const editingTree = treesList.find((t) => t.id === editingTreeId) ?? treesList[0] ?? null;

  return (
    <div className="space-y-6 max-w-[1600px] mx-auto pb-12">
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
            <span>🌌 DAG & Slot Canvas Designer (dagitty-inspired)</span>
            <span>/</span>
            <span className="text-slate-500">{titleName}</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">スキルツリー (DAG) & スキル管理</h1>
          <p className="text-slate-500 text-sm mt-1">
            主役はDAG構造（ノードスロット）。左パレットからスキルをキャンバス上のノードへドラッグ＆ドロップしてリンクします。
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

      {/* タブ1: trees (DAGキャンバス編集画面: dagitty発想のノード配置 + D&Dリンク) */}
      {activeTab === "trees" && (
        <div className="space-y-4">
          <div className="bg-indigo-50 border border-indigo-200 p-4 rounded-xl text-indigo-900 text-xs flex items-center justify-between">
            <span>✨ 左のスキルパレットからスキルをドラッグし、キャンバス上のノード（スロット）へドロップしてリンクします。ノードはドラッグで移動でき、線は親(AND)関係から自動描画されます。</span>
            <span className="font-bold shrink-0 ml-4">DAG Structure Priority</span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {treesList.map((tree) => (
              <button
                key={tree.id}
                onClick={() => setEditingTreeId(tree.id)}
                className={`px-3 py-2 rounded-xl text-xs font-bold border transition ${
                  editingTree?.id === tree.id
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                    : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300"
                }`}
              >
                {tree.name}
              </button>
            ))}
          </div>

          {editingTree ? (
            <TreeDagEditor
              key={editingTree.id}
              tree={editingTree}
              skillsList={skillsList}
              onChange={(updated) => {
                setTreesList((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
              }}
              onNotify={showToast}
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500">
              ツリーがありません。「+ ツリー追加」から作成してください。
            </div>
          )}
        </div>
      )}

      {/* タブ2: skills (スキルマスタ) */}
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
                    <div>テーブル: <span className="font-mono text-indigo-600">{skill.levelTableKey}</span></div>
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
                    onClick={() => {
                      setSkillsList(skillsList.filter((s) => s.id !== skill.id));
                      showToast(`スキル "${skill.name}" を削除しました。`);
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
                    onClick={() => {
                      setEffectsList(effectsList.filter((e) => e.id !== eff.id));
                      showToast(`効果 "${eff.name}" を削除しました。`);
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
            id: `sk_${Date.now()}`,
            skillKey: "new_skill",
            name: "新しいスキル",
            skillType: "Active",
            element: "Fire",
            mpCost: 10,
            cooldownSeconds: 2,
            description: "スキルの説明",
            effectKey: "eff_burn_damage",
            levelTableKey: "skill.new",
            icon: "✨",
          }}
          onClose={() => setIsAddingSkill(false)}
          onSave={(item) => {
            setSkillsList([...skillsList, item]);
            setIsAddingSkill(false);
            showToast(`スキル "${item.name}" を追加しました。`);
          }}
        />
      )}

      {selectedSkill && (
        <SkillModal
          title="スキル編集"
          initialData={selectedSkill}
          onClose={() => setSelectedSkill(null)}
          onSave={(updated) => {
            setSkillsList(skillsList.map((s) => (s.id === updated.id ? updated : s)));
            setSelectedSkill(null);
            showToast(`スキル "${updated.name}" を更新しました。`);
          }}
        />
      )}

      {/* 効果追加/編集モーダル */}
      {isAddingEffect && (
        <EffectModal
          title="新規エフェクトデータ登録"
          initialData={{
            id: `eff_${Date.now()}`,
            effectKey: "eff_custom",
            name: "カスタム効果",
            effectType: "Damage",
            description: "効果の説明",
            parameters: '{\n  "value": 10\n}',
          }}
          onClose={() => setIsAddingEffect(false)}
          onSave={(item) => {
            setEffectsList([...effectsList, item]);
            setIsAddingEffect(false);
            showToast(`効果 "${item.name}" を追加しました。`);
          }}
        />
      )}

      {selectedEffect && (
        <EffectModal
          title="エフェクトデータ編集"
          initialData={selectedEffect}
          onClose={() => setSelectedEffect(null)}
          onSave={(updated) => {
            setEffectsList(effectsList.map((e) => (e.id === updated.id ? updated : e)));
            setSelectedEffect(null);
            showToast(`効果 "${updated.name}" を更新しました。`);
          }}
        />
      )}

      {/* ツリー追加モーダル（メタ情報のみ。構造編集はキャンバスで行う） */}
      {isAddingTree && (
        <AddTreeModal
          onClose={() => setIsAddingTree(false)}
          onSave={(item) => {
            setTreesList((prev) => [...prev, item]);
            setEditingTreeId(item.id);
            setIsAddingTree(false);
            showToast(`ツリー "${item.name}" を追加しました。`);
          }}
        />
      )}
    </div>
  );
}

// スキル編集モーダル
function SkillModal({ title, initialData, onClose, onSave }: { title: string; initialData: SkillMockItem; onClose: () => void; onSave: (item: SkillMockItem) => void }) {
  const [form, setForm] = useState<SkillMockItem>(initialData);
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
              <label className="block text-xs font-medium text-slate-700 mb-1">効果キー</label>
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
function EffectModal({ title, initialData, onClose, onSave }: { title: string; initialData: EffectMockItem; onClose: () => void; onSave: (item: EffectMockItem) => void }) {
  const [form, setForm] = useState<EffectMockItem>(initialData);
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

// DAG編成エディタモーダル (スロットノード主役 ＆ D&Dでスキルをリンク)

function AddTreeModal({
  onClose,
  onSave,
}: {
  onClose: () => void;
  onSave: (item: TreeMockItem) => void;
}) {
  const [name, setName] = useState("新しいDAGツリー");
  const [graphKey, setGraphKey] = useState("new_dag_tree");
  const [description, setDescription] = useState("スキルツリーのDAG構造");

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <h2 className="text-xl font-bold text-slate-900">新規スキルツリー(DAG)作成</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 font-bold">✕</button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const id = `tree_${Date.now()}`;
            onSave({
              id,
              graphKey,
              name,
              description,
              nodes: [
                { nodeKey: "n_root", name: "Root スロット", skillKey: null, icon: "⭐", x: 420, y: 90, unlockCostPoints: 1, parentKeys: [] },
              ],
            });
          }}
          className="p-6 space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">ツリー名</label>
            <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">graph_key</label>
            <input type="text" required value={graphKey} onChange={(e) => setGraphKey(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm font-mono" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">説明</label>
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
          </div>
          <div className="flex justify-end space-x-3 pt-3 border-t">
            <button type="button" onClick={onClose} className="px-4 py-2 border rounded-xl text-sm">キャンセル</button>
            <button type="submit" className="px-5 py-2 bg-indigo-600 text-white rounded-xl text-sm font-medium">作成</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// DAG編成エディタ (dagitty発想): キャンバス上にノードを配置・ドラッグし、矢印で親子(AND)を表現。
// 左パレットからスキルをノードへD&Dしてリンクする。スキルマスタ/エフェクトマスタ自体は触らない。
function TreeDagEditor({
  tree,
  skillsList,
  onChange,
  onNotify,
}: {
  tree: TreeMockItem;
  skillsList: SkillMockItem[];
  onChange: (tree: TreeMockItem) => void;
  onNotify: (msg: string) => void;
}) {
  const [draft, setDraft] = useState<TreeMockItem>(tree);
  const [selectedNodeKey, setSelectedNodeKey] = useState<string | null>(tree.nodes[0]?.nodeKey ?? null);
  const [draggedSkillKey, setDraggedSkillKey] = useState<string | null>(null);
  const [dragNodeKey, setDragNodeKey] = useState<string | null>(null);
  const dragOffset = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const canvasRef = useRef<HTMLDivElement | null>(null);

  const selectedNode = draft.nodes.find((n) => n.nodeKey === selectedNodeKey) ?? null;

  const updateNodes = (nodes: TreeMockNode[]) => setDraft((d) => ({ ...d, nodes }));
  const updateNode = (nodeKey: string, patch: Partial<TreeMockNode>) => {
    setDraft((d) => ({ ...d, nodes: d.nodes.map((n) => (n.nodeKey === nodeKey ? { ...n, ...patch } : n)) }));
  };

  const commit = () => {
    onChange(draft);
    onNotify(`ツリー "${draft.name}" を保存しました。`);
  };

  const handleAddNode = () => {
    const key = `node_${Date.now().toString(36)}`;
    const n = draft.nodes.length;
    const node: TreeMockNode = {
      nodeKey: key,
      name: `スロット ${n + 1}`,
      skillKey: null,
      icon: "⭐",
      x: 120 + (n % 4) * 180,
      y: 120 + Math.floor(n / 4) * 140,
      unlockCostPoints: 1,
      parentKeys: [],
    };
    setDraft((d) => ({ ...d, nodes: [...d.nodes, node] }));
    setSelectedNodeKey(key);
  };

  const handleDeleteNode = (nodeKey: string) => {
    if (draft.nodes.length <= 1) return;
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
    // スキルはノードにリンクするだけ（DAG構造が主役）。ノード名は維持し、表示アイコンとskillKeyを紐づける。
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

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 flex-1">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">ツリー名</label>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              className="w-full px-3 py-2 border rounded-xl text-sm bg-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">graph_key</label>
            <input
              type="text"
              value={draft.graphKey}
              onChange={(e) => setDraft({ ...draft, graphKey: e.target.value })}
              className="w-full px-3 py-2 border rounded-xl text-sm font-mono bg-white"
            />
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button type="button" onClick={handleAddNode} className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition">
            + ノード追加
          </button>
          <button type="button" onClick={commit} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition shadow-sm">
            保存
          </button>
        </div>
      </div>

      <div className="flex flex-col xl:flex-row min-h-[680px]">
        {/* 左: スキルパレット（D&Dソース） */}
        <div className="xl:w-72 border-r border-slate-200 bg-slate-50 p-4 flex flex-col">
          <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">スキルパレット</h3>
          <p className="text-[11px] text-slate-500 mb-3">スキルをドラッグして、右のDAGノードにドロップするとリンクされます。</p>
          <div className="space-y-2 overflow-y-auto flex-1 pr-1">
            {skillsList.map((skill) => (
              <div
                key={skill.id}
                draggable
                onDragStart={() => setDraggedSkillKey(skill.skillKey)}
                onDragEnd={() => setDraggedSkillKey(null)}
                className="bg-white border border-slate-200 hover:border-indigo-400 hover:shadow-sm p-2.5 rounded-xl cursor-grab active:cursor-grabbing flex items-center gap-3 transition"
                title={`${skill.name} (${skill.skillKey}) をノードへドロップ`}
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
          <div className="mt-3 pt-3 border-t border-slate-200 text-[10px] text-slate-500 space-y-1">
            <div><span className="inline-block w-2 h-2 rounded-full bg-indigo-500 mr-1" />通常ノード</div>
            <div><span className="inline-block w-2 h-2 rounded-full bg-amber-500 mr-1" />AND合流ノード（親が2つ以上）</div>
          </div>
        </div>

        {/* 中央: DAGキャンバス */}
        <div className="flex-1 min-w-0 p-4 bg-slate-100/60">
          <div
            ref={canvasRef}
            className="relative w-full h-[640px] rounded-2xl overflow-hidden border border-slate-300 shadow-inner bg-[#fbfbfd]"
            style={{
              backgroundImage: "radial-gradient(circle at 1px 1px, #d7dbe7 1px, transparent 0)",
              backgroundSize: "28px 28px",
            }}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={() => setDragNodeKey(null)}
            onPointerLeave={() => setDragNodeKey(null)}
          >
            <div className="absolute top-3 left-3 z-20 text-[11px] font-semibold text-slate-500 bg-white/80 backdrop-blur px-2.5 py-1.5 rounded-lg border border-slate-200">
              DAG canvas: ノードをドラッグで移動 / スキルをドロップでリンク
            </div>

            {/* エッジ（親 -> 子）。AND前提なので親は複数可。 */}
            <svg className="absolute inset-0 w-full h-full pointer-events-none z-0">
              <defs>
                <marker id="dag-arrow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto" markerUnits="strokeWidth">
                  <path d="M0,0 L0,6 L9,3 z" fill="#64748b" />
                </marker>
                <marker id="dag-arrow-and" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto" markerUnits="strokeWidth">
                  <path d="M0,0 L0,6 L9,3 z" fill="#d97706" />
                </marker>
              </defs>
              {draft.nodes.flatMap((node) => {
                const isAnd = node.parentKeys.length > 1;
                return node.parentKeys.map((parentKey) => {
                  const parent = nodeByKey.get(parentKey);
                  if (!parent) return null;
                  // ノード中心から中心へ線を引き、ノード矩形の手前で止める
                  const dx = node.x - parent.x;
                  const dy = node.y - parent.y;
                  const len = Math.hypot(dx, dy) || 1;
                  const ux = dx / len;
                  const uy = dy / len;
                  const pad = 36; // ノード半径+余白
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
                      markerEnd={isAnd ? "url(#dag-arrow-and)" : "url(#dag-arrow)"}
                      opacity={0.9}
                    />
                  );
                });
              })}
            </svg>

            {/* ノード */}
            {draft.nodes.map((node) => {
              const linkedSkill = skillsList.find((s) => s.skillKey === node.skillKey);
              const isAndMerge = node.parentKeys.length > 1;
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
                    className={`w-[68px] h-[68px] rounded-xl border-2 flex items-center justify-center text-3xl shadow-md cursor-grab active:cursor-grabbing select-none transition relative ${
                      selected
                        ? "ring-4 ring-indigo-300 border-indigo-600 bg-white"
                        : isAndMerge
                          ? "border-amber-500 bg-amber-50"
                          : "border-slate-400 bg-white hover:border-indigo-400"
                    }`}
                    title={linkedSkill ? `${linkedSkill.name} (${linkedSkill.skillKey})` : "未リンクスロット（ここにスキルをD&D）"}
                  >
                    {linkedSkill ? linkedSkill.icon : <span className="text-slate-300 text-2xl">＋</span>}
                    {isAndMerge && (
                      <span className="absolute -top-2 -right-2 bg-amber-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full shadow">
                        AND
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-center">
                    <div className={`text-[10px] font-semibold max-w-[96px] truncate ${selected ? "text-indigo-700" : "text-slate-700"}`}>
                      {node.name}
                    </div>
                    <div className="text-[9px] text-slate-400 font-mono max-w-[96px] truncate">
                      {linkedSkill ? linkedSkill.skillKey : "unlinked"}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-500 mt-2">
            ※ dagittyの「ノードをキャンバスに配置して矢印で結ぶ」操作感を参考にしたUIです（実装・コードは本プロジェクト独自）。
          </p>
        </div>

        {/* 右: ノード詳細 */}
        <div className="xl:w-80 border-l border-slate-200 bg-white p-4">
          <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">ノード詳細</h3>
          {selectedNode ? (
            <div className="space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                <div className="text-[10px] text-slate-500 font-mono mb-1">{selectedNode.nodeKey}</div>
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
                <p className="text-[10px] text-slate-500 mt-1">左パレットからこのノードへD&Dすると置き換えリンクできます。</p>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-700 mb-1">前提ノード（AND）</label>
                <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-xl p-2 space-y-1 bg-slate-50">
                  {draft.nodes.filter((n) => n.nodeKey !== selectedNode.nodeKey).map((n) => {
                    const checked = selectedNode.parentKeys.includes(n.nodeKey);
                    return (
                      <label key={n.nodeKey} className="flex items-center gap-2 text-xs text-slate-700 px-1 py-1 rounded hover:bg-white cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...selectedNode.parentKeys, n.nodeKey]
                              : selectedNode.parentKeys.filter((k) => k !== n.nodeKey);
                            updateNode(selectedNode.nodeKey, { parentKeys: next });
                          }}
                        />
                        <span className="font-mono text-[10px] text-slate-500">{n.nodeKey}</span>
                        <span className="truncate">{n.name}</span>
                      </label>
                    );
                  })}
                  {draft.nodes.length <= 1 && <div className="text-[11px] text-slate-400 px-1 py-1">他ノードがありません</div>}
                </div>
                <p className="text-[10px] text-slate-500 mt-1">チェックしたノードをすべて満たす必要があります（AND）。複数選択で合流ノードになります。</p>
              </div>

              <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                <span className="text-[10px] text-slate-400">x:{Math.round(selectedNode.x)} y:{Math.round(selectedNode.y)}</span>
                <button
                  type="button"
                  onClick={() => handleDeleteNode(selectedNode.nodeKey)}
                  className="px-3 py-2 text-xs border border-red-200 text-red-600 rounded-xl hover:bg-red-50"
                >
                  ノード削除
                </button>
              </div>
            </div>
          ) : (
            <div className="text-sm text-slate-500">キャンバス上のノードを選択してください。</div>
          )}
        </div>
      </div>
    </div>
  );
}

