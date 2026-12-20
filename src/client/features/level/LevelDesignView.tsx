// レベルデザイン（Level Design / Level Tables）管理画面 (DB連携・リアルタイム非同期反映版)
import { useState, useEffect } from "react";
import type { Dict } from "../../types";

export interface EffectDefinitionDTO {
  id: string;
  titleId: string;
  effectKey: string;
  name: string;
  description: string;
  tags: string[];
  effectType: string;
  parameters: string;
}

export interface LevelTableRowWithEffects {
  level: number;
  cumulativeExp: number;
  params: Record<string, number>;
  effectIds: string[];
}

export interface LevelTableDefinition {
  id: string;
  titleId: string;
  tableKey: string;
  name: string;
  description: string;
  maxLevel: number;
  version: number;
  createdAt: number;
  updatedAt: number;
  tags: string[];
  paramDefs: { key: string; label: string; default: number; min: number; max: number }[];
  rows: LevelTableRowWithEffects[];
}

export function LevelDesignView({ dict, titleId, titleName, myRole }: { dict: Dict; titleId: string; titleName: string; myRole: string }) {
  const [activeTab, setActiveTab] = useState<"tables" | "effects">("tables");
  const [tables, setTables] = useState<LevelTableDefinition[]>([]);
  const [effects, setEffects] = useState<EffectDefinitionDTO[]>([]);
  const [loading, setLoading] = useState(true);
  
  const [searchQuery, setSearchQuery] = useState("");
  const [tagFilter, setTagFilter] = useState<string>("all");
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);

  // Effect Master用 検索・フィルター
  const [effectSearchQuery, setEffectSearchQuery] = useState("");
  const [effectTypeFilter, setEffectTypeFilter] = useState<string>("all");
  const [effectTagFilter, setEffectTagFilter] = useState<string>("all");

  // モーダル管理
  const [isAddingTable, setIsAddingTable] = useState(false);
  const [editingTable, setEditingTable] = useState<LevelTableDefinition | null>(null);
  const [deletingTableId, setDeletingTableId] = useState<string | null>(null);

  // Effect管理用モーダル（Add / Edit）
  const [isAddingEffect, setIsAddingEffect] = useState(false);
  const [editingEffect, setEditingEffect] = useState<EffectDefinitionDTO | null>(null);

  // 新規テーブル追加フォーム
  const [newTableName, setNewTableName] = useState("");
  const [newTableKey, setNewTableKey] = useState("");
  const [newTableDesc, setNewTableDesc] = useState("");
  const [newMaxLevel, setNewMaxLevel] = useState(3);
  const [newVersion, setNewVersion] = useState(1);
  const [newTagsStr, setNewTagsStr] = useState("core, growth");
  const [newParamKeysStr, setNewParamKeysStr] = useState("hp, atk");

  const [notification, setNotification] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3000);
  };

  // DBからデータ取得
  const fetchData = async () => {
    setLoading(true);
    try {
      const [tblRes, effRes] = await Promise.all([
        fetch(`/api/admin/level/level-tables/${titleId}`),
        fetch(`/api/admin/level/effect-data/${titleId}`),
      ]);

      const tblData = await tblRes.json() as { success?: boolean; tables?: LevelTableDefinition[] };
      const effData = await effRes.json() as { success?: boolean; effects?: EffectDefinitionDTO[] };

      setTables(tblData.tables || []);
      setEffects(effData.effects || []);
    } catch {
      setTables([]);
      setEffects([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [titleId]);

  const allTags = Array.from(new Set(tables.flatMap((t) => t.tags)));
  const allEffectTags = Array.from(new Set(effects.flatMap((e) => e.tags)));
  const allEffectTypes = Array.from(new Set(effects.map((e) => e.effectType)));

  const filteredTables = tables.filter((tbl) => {
    const matchesSearch =
      tbl.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      tbl.tableKey.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesTag = tagFilter === "all" || tbl.tags.includes(tagFilter);
    return matchesSearch && matchesTag;
  });

  const filteredEffects = effects.filter((eff) => {
    const matchesSearch =
      eff.name.toLowerCase().includes(effectSearchQuery.toLowerCase()) ||
      eff.effectKey.toLowerCase().includes(effectSearchQuery.toLowerCase()) ||
      eff.description.toLowerCase().includes(effectSearchQuery.toLowerCase());
    const matchesType = effectTypeFilter === "all" || eff.effectType === effectTypeFilter;
    const matchesTag = effectTagFilter === "all" || eff.tags.includes(effectTagFilter);
    return matchesSearch && matchesType && matchesTag;
  });

  const activeTable = tables.find((t) => t.id === selectedTableId);

  // サーバーへ Effect 保存
  const handleSaveEffect = async (eff: EffectDefinitionDTO) => {
    try {
      const res = await fetch(`/api/admin/level/effect-data/${titleId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(eff),
      });
      const data = await res.json() as any;
      if (!res.ok || data.error) {
        alert(data.error || "Failed to save effect");
        return;
      }
      showToast(`Effect "${eff.name}" saved successfully!`);
      fetchData();
    } catch (e: any) {
      alert(e?.message || "Failed to save effect");
    }
  };

  const handleDeleteEffect = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/level/effect-data/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete effect");
      showToast("Effect deleted successfully.");
      fetchData();
    } catch (e: any) {
      alert(e?.message || "Failed to delete effect");
    }
  };

  // サーバーへ Table 保存
  const handleCreateTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTableName || !newTableKey) return;

    const paramKeys = newParamKeysStr.split(",").map((s) => s.trim()).filter(Boolean);
    const tags = newTagsStr.split(",").map((s) => s.trim()).filter(Boolean);
    const paramDefs = paramKeys.map((pk) => ({
      key: pk,
      label: pk.toUpperCase(),
      default: 10,
      min: 0,
      max: 9999,
    }));

    const rows: LevelTableRowWithEffects[] = [];
    for (let lv = 1; lv <= newMaxLevel; lv++) {
      rows.push({
        level: lv,
        cumulativeExp: (lv - 1) * 250,
        params: Object.fromEntries(paramKeys.map((pk) => [pk, lv * 15])),
        effectIds: [],
      });
    }

    const newDef: LevelTableDefinition = {
      id: `lt_${Date.now()}`,
      titleId,
      tableKey: newTableKey,
      name: newTableName,
      description: newTableDesc || "No description.",
      maxLevel: newMaxLevel,
      version: newVersion,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      tags: tags.length > 0 ? tags : ["general"],
      paramDefs,
      rows,
    };

    try {
      const res = await fetch(`/api/admin/level/level-tables/${titleId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newDef),
      });
      const data = await res.json() as any;
      if (!res.ok || data.error) {
        alert(data.error || "Failed to create level table");
        return;
      }
      setIsAddingTable(false);
      setNewTableName("");
      setNewTableKey("");
      setNewTableDesc("");
      showToast(`Level Table "${newTableName}" created successfully!`);
      fetchData();
    } catch (e: any) {
      alert(e?.message || "Failed to create level table");
    }
  };

  const handleDeleteTable = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/level/level-tables/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete level table");
      if (selectedTableId === id) setSelectedTableId(null);
      setDeletingTableId(null);
      showToast("Level Table deleted successfully.");
      fetchData();
    } catch (e: any) {
      alert(e?.message || "Failed to delete table");
    }
  };

  const handleSaveTableRows = async (updated: LevelTableDefinition) => {
    try {
      const res = await fetch(`/api/admin/level/level-tables/${titleId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updated),
      });
      const data = await res.json() as any;
      if (!res.ok || data.error) {
        alert(data.error || "Failed to update level table");
        return;
      }
      setEditingTable(null);
      showToast(`Level Table "${updated.name}" updated successfully!`);
      fetchData();
    } catch (e: any) {
      alert(e?.message || "Failed to update level table");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400">
        <p className="animate-pulse">Loading level design data from database...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {notification && (
        <div className="fixed top-5 right-5 z-50 bg-emerald-600 text-white px-5 py-3 rounded-xl shadow-2xl flex items-center space-x-2 animate-bounce">
          <span>✨</span>
          <span className="font-semibold">{notification}</span>
        </div>
      )}

      {/* ヘッダー＆タブ */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
        <div>
          <div className="flex items-center space-x-2 text-indigo-600 font-medium text-sm mb-1">
            <span>🎨 Level Design & Effect Master (Database Synchronized)</span>
            <span>/</span>
            <span className="text-slate-500">{titleName}</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Level Tables & Effect Manager</h1>
          <p className="text-slate-500 text-sm mt-1">
            Manage real database level growth curves and Effect Definitions with full persistence.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <div className="bg-slate-100 p-1 rounded-xl flex space-x-1">
            <button
              onClick={() => setActiveTab("tables")}
              className={`px-4 py-2 text-xs font-bold rounded-lg transition ${
                activeTab === "tables" ? "bg-white text-indigo-600 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              📊 Level Tables ({tables.length})
            </button>
            <button
              onClick={() => setActiveTab("effects")}
              className={`px-4 py-2 text-xs font-bold rounded-lg transition ${
                activeTab === "effects" ? "bg-white text-indigo-600 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              ⚡ Effect Master ({effects.length})
            </button>
          </div>

          {activeTab === "tables" ? (
            <button
              onClick={() => setIsAddingTable(true)}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-4 py-2 rounded-xl text-sm shadow-sm transition"
            >
              + Add Table
            </button>
          ) : (
            <button
              onClick={() => setIsAddingEffect(true)}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-4 py-2 rounded-xl text-sm shadow-sm transition"
            >
              + Add Effect Definition
            </button>
          )}
        </div>
      </div>

      {/* タブ1: Level Tables */}
      {activeTab === "tables" && (
        <div className="space-y-6">
          <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center space-x-3 w-full md:w-auto flex-1">
              <div className="relative w-full md:w-80">
                <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">🔍</span>
                <input
                  type="text"
                  placeholder="Search table by name or key..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50/50"
                />
              </div>

              <div className="flex items-center space-x-2">
                <span className="text-xs font-medium text-slate-500">Tag:</span>
                <select
                  value={tagFilter}
                  onChange={(e) => setTagFilter(e.target.value)}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-slate-50/50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="all">All Tags</option>
                  {allTags.map((t) => (
                    <option key={t} value={t}>#{t}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="text-sm text-slate-600 font-medium">
              Showing {filteredTables.length} tables
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredTables.map((tbl) => (
              <div
                key={tbl.id}
                className="bg-white rounded-2xl shadow-sm border border-slate-200 hover:border-indigo-300 transition-all flex flex-col justify-between overflow-hidden group"
              >
                <div className="p-6">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center space-x-2 mb-2">
                        <span className="bg-slate-100 text-slate-700 text-xs font-mono px-2.5 py-1 rounded-md border border-slate-200">
                          key: {tbl.tableKey}
                        </span>
                        <span className="bg-amber-50 text-amber-700 text-xs font-semibold px-2 py-0.5 rounded border border-amber-200">
                          v{tbl.version}
                        </span>
                      </div>
                      <h3 className="text-lg font-bold text-slate-900 group-hover:text-indigo-600 transition-colors">
                        {tbl.tableKey}
                      </h3>
                    </div>
                    <span className="bg-emerald-50 text-emerald-700 text-xs font-semibold px-2.5 py-1 rounded-full border border-emerald-100">
                      Max Lv.{tbl.maxLevel}
                    </span>
                  </div>
                  <p className="text-slate-600 text-sm mt-3 line-clamp-2 leading-relaxed">
                    {tbl.description || "No description provided."}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-1">
                    {tbl.tags.map((t) => (
                      <span key={t} className="bg-slate-100 text-slate-600 text-xs px-2 py-0.5 rounded-md">
                        #{t}
                      </span>
                    ))}
                  </div>

                  <div className="mt-4 pt-4 border-t border-slate-100 text-xs text-slate-400">
                    Rows: {tbl.rows.length} levels configured
                  </div>
                </div>

                <div className="bg-slate-50 px-6 py-3 border-t border-slate-100 flex items-center justify-between">
                  <button
                    onClick={() => setSelectedTableId(tbl.id)}
                    className="text-indigo-600 hover:text-indigo-800 text-sm font-semibold flex items-center space-x-1"
                  >
                    <span>👁️ View Details</span>
                  </button>
                  <div className="flex items-center space-x-2">
                    <button
                      onClick={() => setEditingTable(tbl)}
                      className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-medium rounded-lg shadow-sm transition"
                    >
                      ✏️ Edit
                    </button>
                    <button
                      onClick={() => setDeletingTableId(tbl.id)}
                      className="px-3 py-1.5 bg-white border border-red-200 hover:bg-red-50 text-red-600 text-xs font-medium rounded-lg shadow-sm transition"
                    >
                      🗑️ Delete
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {filteredTables.length === 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">
              <span className="text-4xl block mb-2">📭</span>
              <p className="text-base font-medium">No level tables registered in database for this title.</p>
              <p className="text-xs text-slate-400 mt-1">Click "+ Add Table" above to create one.</p>
            </div>
          )}
        </div>
      )}

      {/* タブ2: Effect Master */}
      {activeTab === "effects" && (
        <div className="space-y-6">
          <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3 w-full md:w-auto flex-1">
              <div className="relative w-full md:w-72">
                <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">🔍</span>
                <input
                  type="text"
                  placeholder="Search by key, name or description..."
                  value={effectSearchQuery}
                  onChange={(e) => setEffectSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50/50"
                />
              </div>

              {/* Type フィルター */}
              <div className="flex items-center space-x-2">
                <span className="text-xs font-medium text-slate-500">Type:</span>
                <select
                  value={effectTypeFilter}
                  onChange={(e) => setEffectTypeFilter(e.target.value)}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-slate-50/50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="all">All Types</option>
                  {allEffectTypes.map((et) => (
                    <option key={et} value={et}>{et}</option>
                  ))}
                </select>
              </div>

              {/* Tag フィルター */}
              <div className="flex items-center space-x-2">
                <span className="text-xs font-medium text-slate-500">Tag:</span>
                <select
                  value={effectTagFilter}
                  onChange={(e) => setEffectTagFilter(e.target.value)}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-slate-50/50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="all">All Tags</option>
                  {allEffectTags.map((etg) => (
                    <option key={etg} value={etg}>#{etg}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="text-sm text-slate-600 font-medium">
              Showing {filteredEffects.length} effects
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredEffects.map((eff) => (
              <div key={eff.id} className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between shadow-sm hover:border-indigo-300 transition">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="bg-indigo-100 text-indigo-800 font-mono text-xs px-2.5 py-1 rounded">
                      key: {eff.effectKey}
                    </span>
                    <span className="bg-purple-50 text-purple-700 text-xs font-semibold px-2 py-0.5 rounded border border-purple-200">
                      {eff.effectType}
                    </span>
                  </div>
                  <h4 className="font-bold text-slate-900 text-lg">{eff.name}</h4>
                  <p className="text-xs text-slate-600 mt-2 leading-relaxed">{eff.description}</p>
                  
                  <div className="mt-3 flex flex-wrap gap-1">
                    {eff.tags.map((tg) => (
                      <span key={tg} className="bg-slate-100 text-slate-600 text-xs px-2 py-0.5 rounded-md">
                        #{tg}
                      </span>
                    ))}
                  </div>

                  <div className="mt-3 bg-slate-900 text-slate-200 p-2.5 rounded-lg font-mono text-xs overflow-x-auto">
                    {eff.parameters}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-end space-x-2">
                  <button
                    onClick={() => setEditingEffect(eff)}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg transition"
                  >
                    ✏️ Edit Effect
                  </button>
                  <button
                    onClick={() => handleDeleteEffect(eff.id)}
                    className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 text-xs font-medium rounded-lg transition"
                  >
                    🗑️ Delete
                  </button>
                </div>
              </div>
            ))}
          </div>

          {filteredEffects.length === 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">
              <span className="text-4xl block mb-2">📭</span>
              <p className="text-base font-medium">No effect definitions registered in database for this title.</p>
              <p className="text-xs text-slate-400 mt-1">Click "+ Add Effect Definition" above to create one.</p>
            </div>
          )}
        </div>
      )}

      {/* 詳細表示モーダル */}
      {activeTable && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <span className="text-xs font-mono text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100">
                  {activeTable.tableKey}
                </span>
                <h2 className="text-xl font-bold text-slate-900 mt-1">{activeTable.name}</h2>
              </div>
              <button onClick={() => setSelectedTableId(null)} className="text-slate-400 hover:text-slate-600 text-2xl font-bold">✕</button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6 flex-1">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-sm text-slate-600">
                <p>{activeTable.description}</p>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl shadow-sm">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-100 text-slate-700 font-semibold">
                    <tr>
                      <th className="px-4 py-3">Level</th>
                      <th className="px-4 py-3">EXP</th>
                      {activeTable.paramDefs.map((pd) => (
                        <th key={pd.key} className="px-4 py-3 font-mono text-indigo-700">{pd.label}</th>
                      ))}
                      <th className="px-4 py-3">Assigned Effects</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {activeTable.rows.map((row) => (
                      <tr key={row.level} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-bold text-indigo-600">Lv.{row.level}</td>
                        <td className="px-4 py-3 font-mono text-slate-600">{row.cumulativeExp.toLocaleString()}</td>
                        {activeTable.paramDefs.map((pd) => (
                          <td key={pd.key} className="px-4 py-3 font-mono text-slate-800">
                            {row.params[pd.key] ?? 0}
                          </td>
                        ))}
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1.5">
                            {row.effectIds.length > 0 ? (
                              row.effectIds.map((effId) => {
                                const effObj = effects.find((e) => e.id === effId);
                                return (
                                  <span key={effId} className="bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs px-2.5 py-1 rounded-lg font-medium">
                                    ⚡ {effObj ? effObj.name : effId}
                                  </span>
                                );
                              })
                            ) : (
                              <span className="text-slate-400 text-xs">No effects</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button onClick={() => setSelectedTableId(null)} className="px-5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-medium rounded-xl">Close</button>
            </div>
          </div>
        </div>
      )}

      {/* 新規 Effect 作成モーダル */}
      {isAddingEffect && (
        <EffectFormModal
          title="Create Effect Definition"
          initialData={{
            id: `eff_${Date.now()}`,
            titleId,
            effectKey: "",
            name: "",
            description: "",
            tags: ["general"],
            effectType: "Unlock",
            parameters: "{\n  \"param\": 10\n}",
          }}
          onClose={() => setIsAddingEffect(false)}
          onSave={async (newEff) => {
            await handleSaveEffect(newEff);
            setIsAddingEffect(false);
          }}
        />
      )}

      {/* 既存 Effect 編集モーダル */}
      {editingEffect && (
        <EffectFormModal
          title="Edit Effect Definition"
          initialData={editingEffect}
          onClose={() => setEditingEffect(null)}
          onSave={async (updated) => {
            await handleSaveEffect(updated);
            setEditingEffect(null);
          }}
        />
      )}

      {/* 新規 Table 追加モーダル */}
      {isAddingTable && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h2 className="text-xl font-bold text-slate-900">Create Level Table</h2>
              <button onClick={() => setIsAddingTable(false)} className="text-slate-400 hover:text-slate-600 text-xl font-bold">✕</button>
            </div>

            <form onSubmit={handleCreateTable} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Table Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Weapon Growth Table"
                  value={newTableName}
                  onChange={(e) => setNewTableName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Table Key</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. weapon_sword"
                    value={newTableKey}
                    onChange={(e) => setNewTableKey(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Max Level</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={newMaxLevel}
                    onChange={(e) => setNewMaxLevel(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Parameter Keys (comma sep)</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. hp, atk"
                  value={newParamKeysStr}
                  onChange={(e) => setNewParamKeysStr(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono"
                />
              </div>

              <div className="flex justify-end space-x-3 pt-4 border-t border-slate-100">
                <button type="button" onClick={() => setIsAddingTable(false)} className="px-4 py-2 border rounded-xl text-sm">Cancel</button>
                <button type="submit" className="px-5 py-2 bg-indigo-600 text-white rounded-xl text-sm">Create</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 編集モーダル */}
      {editingTable && (
        <EditTableModal
          table={editingTable}
          allEffects={effects}
          onClose={() => setEditingTable(null)}
          onSave={handleSaveTableRows}
        />
      )}

      {/* 削除確認モーダル */}
      {deletingTableId && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900 mb-2">Delete Level Table?</h3>
            <p className="text-sm text-slate-600 mb-6">Are you sure you want to delete this level table?</p>
            <div className="flex justify-end space-x-3">
              <button onClick={() => setDeletingTableId(null)} className="px-4 py-2 border rounded-xl text-sm">Cancel</button>
              <button onClick={() => handleDeleteTable(deletingTableId)} className="px-5 py-2 bg-red-600 text-white rounded-xl text-sm">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function EffectFormModal({
  title,
  initialData,
  onClose,
  onSave,
}: {
  title: string;
  initialData: EffectDefinitionDTO;
  onClose: () => void;
  onSave: (eff: EffectDefinitionDTO) => void;
}) {
  const [name, setName] = useState(initialData.name);
  const [effectKey, setEffectKey] = useState(initialData.effectKey);
  const [effectType, setEffectType] = useState(initialData.effectType);
  const [description, setDescription] = useState(initialData.description);
  const [tagsStr, setTagsStr] = useState(initialData.tags.join(", "));
  const [parameters, setParameters] = useState(initialData.parameters);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const tags = tagsStr.split(",").map((s) => s.trim()).filter(Boolean);
    onSave({
      ...initialData,
      name,
      effectKey,
      effectType,
      description,
      tags: tags.length > 0 ? tags : ["general"],
      parameters,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <h2 className="text-xl font-bold text-slate-900">{title}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-xl font-bold">✕</button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Effect Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Effect Key (effect_key)</label>
              <input
                type="text"
                required
                value={effectKey}
                onChange={(e) => setEffectKey(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Type (effect_type)</label>
              <select
                value={effectType}
                onChange={(e) => setEffectType(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm bg-white"
              >
                <option value="Unlock">Unlock</option>
                <option value="Passive">Passive</option>
                <option value="Reward">Reward</option>
                <option value="Status">Status</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Tags (comma sep)</label>
              <input
                type="text"
                value={tagsStr}
                onChange={(e) => setTagsStr(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Parameters (JSON)</label>
            <textarea
              rows={4}
              value={parameters}
              onChange={(e) => setParameters(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono"
            />
          </div>

          <div className="flex justify-end space-x-3 pt-4 border-t border-slate-100">
            <button type="button" onClick={onClose} className="px-4 py-2 border rounded-xl text-sm">Cancel</button>
            <button type="submit" className="px-5 py-2 bg-indigo-600 text-white rounded-xl text-sm">Save Effect</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function EditTableModal({
  table,
  allEffects,
  onClose,
  onSave,
}: {
  table: LevelTableDefinition;
  allEffects: EffectDefinitionDTO[];
  onClose: () => void;
  onSave: (updated: LevelTableDefinition) => void;
}) {
  const [name, setName] = useState(table.name);
  const [description, setDescription] = useState(table.description);
  const [version, setVersion] = useState(table.version);
  const [maxLevelInput, setMaxLevelInput] = useState(table.maxLevel);
  const [tagsStr, setTagsStr] = useState(table.tags.join(", "));
  const [rows, setRows] = useState<LevelTableRowWithEffects[]>(JSON.parse(JSON.stringify(table.rows)));

  const [effectEditingLevel, setEffectEditingLevel] = useState<number | null>(null);

  const paramKeys = table.paramDefs.map((pd) => pd.key);

  const handleAddRow = () => {
    const existingLevels = new Set(rows.map((r) => r.level));
    let targetLevel = 1;
    while (existingLevels.has(targetLevel)) {
      targetLevel++;
    }

    const lastRow = rows[rows.length - 1];
    const defaultParams = lastRow ? { ...lastRow.params } : Object.fromEntries(paramKeys.map((k) => [k, 10]));
    const newRow: LevelTableRowWithEffects = {
      level: targetLevel,
      cumulativeExp: (targetLevel - 1) * 250,
      params: defaultParams,
      effectIds: [],
    };
    const updated = [...rows, newRow].sort((a, b) => a.level - b.level);
    setRows(updated);
    setMaxLevelInput(Math.max(...updated.map((r) => r.level)));
  };

  const handleRemoveRow = (level: number) => {
    if (rows.length <= 1) return;
    const updated = rows.filter((r) => r.level !== level);
    setRows(updated);
    setMaxLevelInput(Math.max(...updated.map((r) => r.level)));
  };

  const handleMaxLevelChange = (targetMax: number) => {
    if (targetMax < 1 || targetMax > 100) return;
    setMaxLevelInput(targetMax);

    if (targetMax > rows.length) {
      const newRows = [...rows];
      const lastRow = newRows[newRows.length - 1];
      for (let lv = newRows.length + 1; lv <= targetMax; lv++) {
        newRows.push({
          level: lv,
          cumulativeExp: lastRow ? lastRow.cumulativeExp + 250 : (lv - 1) * 250,
          params: lastRow ? { ...lastRow.params } : Object.fromEntries(paramKeys.map((k) => [k, 10])),
          effectIds: [],
        });
      }
      setRows(newRows);
    } else if (targetMax < rows.length) {
      setRows(rows.slice(0, targetMax));
    }
  };

  const handleParamChange = (level: number, paramKey: string, val: number) => {
    setRows(rows.map((r) => (r.level === level ? { ...r, params: { ...r.params, [paramKey]: val } } : r)));
  };

  const handleExpChange = (level: number, val: number) => {
    const sortedRows = [...rows].sort((a, b) => a.level - b.level);
    const targetIdx = sortedRows.findIndex((r) => r.level === level);
    if (targetIdx === -1) return;

    if (targetIdx > 0 && val <= sortedRows[targetIdx - 1].cumulativeExp) {
      alert(`Validation Error: Level ${level} cumulative EXP (${val}) must be greater than Level ${sortedRows[targetIdx - 1].level} EXP (${sortedRows[targetIdx - 1].cumulativeExp}).`);
      return;
    }

    if (targetIdx < sortedRows.length - 1 && val >= sortedRows[targetIdx + 1].cumulativeExp) {
      alert(`Validation Error: Level ${level} cumulative EXP (${val}) must be less than Level ${sortedRows[targetIdx + 1].level} EXP (${sortedRows[targetIdx + 1].cumulativeExp}).`);
      return;
    }

    setRows(rows.map((r) => (r.level === level ? { ...r, cumulativeExp: val } : r)));
  };

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sortedRows = [...rows].sort((a, b) => a.level - b.level);
    for (let i = 1; i < sortedRows.length; i++) {
      if (sortedRows[i].cumulativeExp <= sortedRows[i - 1].cumulativeExp) {
        alert(`Validation Error: Level ${sortedRows[i].level} EXP must be greater than Level ${sortedRows[i - 1].level} EXP.`);
        return;
      }
    }

    const maxLevel = sortedRows.length > 0 ? Math.max(...sortedRows.map((r) => r.level)) : maxLevelInput;
    const tags = tagsStr.split(",").map((s) => s.trim()).filter(Boolean);

    onSave({
      ...table,
      name,
      description,
      version,
      maxLevel,
      tags: tags.length > 0 ? tags : ["general"],
      rows: sortedRows,
    });
  };

  const targetRowForEffects = rows.find((r) => r.level === effectEditingLevel);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-6xl w-full max-h-[95vh] flex flex-col overflow-hidden border border-slate-200">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div>
            <span className="text-xs font-mono text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100">
              Editing Table: {table.tableKey}
            </span>
            <h2 className="text-xl font-bold text-slate-900 mt-1">Edit Level Table & Row Effects</h2>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-2xl font-bold">✕</button>
        </div>

        <form onSubmit={handleSaveSubmit} className="p-6 overflow-y-auto space-y-6 flex-1 flex flex-col">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Table Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Max Level</label>
              <input
                type="number"
                min={1}
                max={100}
                required
                value={maxLevelInput}
                onChange={(e) => handleMaxLevelChange(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono bg-white"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Version</label>
              <input
                type="number"
                min={1}
                required
                value={version}
                onChange={(e) => setVersion(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Tags (comma sep)</label>
              <input
                type="text"
                value={tagsStr}
                onChange={(e) => setTagsStr(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
              />
            </div>
          </div>

          <div className="flex-1 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-md font-bold text-slate-800">
                Level Rows & Effect Management
              </h3>
              <button
                type="button"
                onClick={handleAddRow}
                className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold rounded-lg border border-indigo-200 transition"
              >
                + Add Level Row
              </button>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-x-auto shadow-sm">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-100 text-slate-700 font-semibold">
                  <tr>
                    <th className="px-3 py-2.5">Level</th>
                    <th className="px-3 py-2.5">EXP</th>
                    {table.paramDefs.map((pd) => (
                      <th key={pd.key} className="px-3 py-2.5 font-mono text-indigo-700">{pd.key}</th>
                    ))}
                    <th className="px-3 py-2.5">Assigned Effects Summary</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {rows.map((row) => (
                    <tr key={row.level} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-bold text-indigo-600">Lv.{row.level}</td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          value={row.cumulativeExp}
                          onChange={(e) => handleExpChange(row.level, Number(e.target.value))}
                          className="w-24 px-2 py-1 border border-slate-300 rounded text-sm font-mono"
                        />
                      </td>
                      {table.paramDefs.map((pd) => (
                        <td key={pd.key} className="px-3 py-2">
                          <input
                            type="number"
                            value={row.params[pd.key] ?? 0}
                            onChange={(e) => handleParamChange(row.level, pd.key, Number(e.target.value))}
                            className="w-20 px-2 py-1 border border-slate-300 rounded text-sm font-mono"
                          />
                        </td>
                      ))}
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-1 max-w-xs">
                          {row.effectIds.length > 0 ? (
                            row.effectIds.map((effId) => {
                              const eff = allEffects.find((e) => e.id === effId);
                              return (
                                <span key={effId} className="bg-indigo-50 text-indigo-700 text-xs px-2 py-0.5 rounded border border-indigo-200 font-medium">
                                  ⚡ {eff ? eff.name : effId}
                                </span>
                              );
                            })
                          ) : (
                            <span className="text-slate-400 text-xs">No effects assigned</span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="flex items-center justify-end space-x-2">
                          <button
                            type="button"
                            onClick={() => setEffectEditingLevel(row.level)}
                            className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg shadow-sm whitespace-nowrap transition"
                          >
                            ✏️ Edit Effects ({row.effectIds.length})
                          </button>
                          <div className="h-4 w-px bg-slate-200 mx-1" />
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(row.level)}
                            disabled={rows.length <= 1}
                            className="text-red-500 hover:text-red-700 text-xs font-medium disabled:opacity-30 p-1 rounded hover:bg-red-50 transition"
                            title="Delete Row"
                          >
                            🗑️
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex justify-end space-x-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 border border-slate-300 hover:bg-slate-100 text-slate-700 font-medium rounded-xl text-sm transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-xl text-sm shadow-sm transition"
            >
              Save All Changes
            </button>
          </div>
        </form>
      </div>

      {targetRowForEffects && (
        <EditRowEffectsModal
          level={targetRowForEffects.level}
          currentEffectIds={targetRowForEffects.effectIds}
          allEffects={allEffects}
          onClose={() => setEffectEditingLevel(null)}
          onSave={(newEffectIds) => {
            setRows(rows.map((r) => (r.level === targetRowForEffects.level ? { ...r, effectIds: newEffectIds } : r)));
            setEffectEditingLevel(null);
          }}
        />
      )}
    </div>
  );
}

function EditRowEffectsModal({
  level,
  currentEffectIds,
  allEffects,
  onClose,
  onSave,
}: {
  level: number;
  currentEffectIds: string[];
  allEffects: EffectDefinitionDTO[];
  onClose: () => void;
  onSave: (newEffectIds: string[]) => void;
}) {
  const [assignedIds, setAssignedIds] = useState<string[]>([...currentEffectIds]);
  const [availableSearch, setAvailableSearch] = useState("");

  const availableEffects = allEffects.filter(
    (eff) =>
      !assignedIds.includes(eff.id) &&
      (eff.name.toLowerCase().includes(availableSearch.toLowerCase()) ||
       eff.effectKey.toLowerCase().includes(availableSearch.toLowerCase()))
  );

  const assignedEffects = assignedIds
    .map((id) => allEffects.find((e) => e.id === id))
    .filter(Boolean) as EffectDefinitionDTO[];

  const handleAdd = (id: string) => {
    if (!assignedIds.includes(id)) {
      setAssignedIds([...assignedIds, id]);
    }
  };

  const handleRemove = (id: string) => {
    setAssignedIds(assignedIds.filter((item) => item !== id));
  };

  const handleAddAllFiltered = () => {
    const newIds = Array.from(new Set([...assignedIds, ...availableEffects.map((e) => e.id)]));
    setAssignedIds(newIds);
  };

  const handleRemoveAll = () => {
    setAssignedIds([]);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full flex flex-col overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              Edit Effects for Level <span className="text-indigo-600">Lv.{level}</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Select and assign effects from the master catalog to this level row.
            </p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-xl font-bold">✕</button>
        </div>

        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6 bg-slate-50/50 flex-1 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-bold text-slate-800">Available Effects Catalog</span>
              <button
                type="button"
                onClick={handleAddAllFiltered}
                className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold"
              >
                Add All Filtered →
              </button>
            </div>
            
            <div className="mb-3">
              <input
                type="text"
                placeholder="Search master effects..."
                value={availableSearch}
                onChange={(e) => setAvailableSearch(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div className="flex-1 overflow-y-auto max-h-72 space-y-2 border border-slate-100 rounded-xl p-2 bg-slate-50">
              {availableEffects.map((eff) => (
                <div
                  key={eff.id}
                  onClick={() => handleAdd(eff.id)}
                  className="bg-white border border-slate-200 p-3 rounded-xl hover:border-indigo-400 hover:shadow-sm cursor-pointer transition flex items-center justify-between group"
                >
                  <div>
                    <div className="flex items-center space-x-2">
                      <span className="text-xs font-mono bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded">{eff.effectKey}</span>
                      <span className="text-sm font-bold text-slate-900 group-hover:text-indigo-600">{eff.name}</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">{eff.description}</p>
                  </div>
                  <span className="text-indigo-600 font-bold text-lg px-2 group-hover:translate-x-0.5 transition-transform">+</span>
                </div>
              ))}
              {availableEffects.length === 0 && (
                <div className="text-center py-8 text-slate-400 text-xs">
                  No available effects found.
                </div>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-bold text-slate-800">
                Assigned Effects (<span className="text-indigo-600">{assignedEffects.length}</span>)
              </span>
              <button
                type="button"
                onClick={handleRemoveAll}
                className="text-xs text-red-600 hover:text-red-800 font-semibold"
              >
                Clear All ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto max-h-80 space-y-2 border border-slate-100 rounded-xl p-2 bg-slate-50">
              {assignedEffects.map((eff) => (
                <div
                  key={eff.id}
                  onClick={() => handleRemove(eff.id)}
                  className="bg-indigo-50/60 border border-indigo-200 p-3 rounded-xl hover:border-red-300 hover:bg-red-50/50 cursor-pointer transition flex items-center justify-between group"
                >
                  <div>
                    <div className="flex items-center space-x-2">
                      <span className="text-xs font-mono bg-indigo-200 text-indigo-900 px-1.5 py-0.5 rounded">{eff.effectKey}</span>
                      <span className="text-sm font-bold text-slate-900 group-hover:text-red-700">{eff.name}</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">{eff.description}</p>
                  </div>
                  <span className="text-red-500 font-bold text-sm px-2 group-hover:scale-110 transition-transform">✕</span>
                </div>
              ))}
              {assignedEffects.length === 0 && (
                <div className="text-center py-12 text-slate-400 text-xs">
                  No effects assigned to this level yet.<br />Click items on the left to add them.
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-white flex justify-end space-x-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-slate-300 hover:bg-slate-100 text-slate-700 font-medium rounded-xl text-sm transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSave(assignedIds)}
            className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-xl text-sm shadow-sm transition"
          >
            Apply Effects
          </button>
        </div>
      </div>
    </div>
  );
}
