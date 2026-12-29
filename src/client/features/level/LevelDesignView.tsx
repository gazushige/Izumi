// レベルデザイン（Level Design / Level Tables & Params Patterns）管理画面 (DB連携・リアルタイム非同期反映版)
import { useState, useEffect } from "react";
import type { Dict } from "../../types";
import { generateKey, KEY_PREFIX } from "../../lib/keys";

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

export interface ParamsPatternDTO {
  id: string;
  titleId: string;
  patternKey: string;
  name: string;
  description: string;
  paramDefs: { key: string; label: string }[];
  createdAt: number;
  updatedAt: number;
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
  paramsPatternId: string | null;
  createdAt: number;
  updatedAt: number;
  tags: string[];
  rows: LevelTableRowWithEffects[];
}

export function LevelDesignView({ dict, titleId, titleName, myRole }: { dict: Dict; titleId: string; titleName: string; myRole: string }) {
  const [activeTab, setActiveTab] = useState<"tables" | "patterns" | "effects">("tables");
  const [tables, setTables] = useState<LevelTableDefinition[]>([]);
  const [patterns, setPatterns] = useState<ParamsPatternDTO[]>([]);
  const [effects, setEffects] = useState<EffectDefinitionDTO[]>([]);
  const [loading, setLoading] = useState(true);
  
  const [searchQuery, setSearchQuery] = useState("");
  const [tagFilter, setTagFilter] = useState<string>("all");
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);

  // パラメータパターン管理用モーダル（Add / Edit）
  const [isAddingPattern, setIsAddingPattern] = useState(false);
  const [editingPattern, setEditingPattern] = useState<ParamsPatternDTO | null>(null);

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
  const [newParamsPatternId, setNewParamsPatternId] = useState("");

  const [notification, setNotification] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3000);
  };

  // DBからデータ取得
  const fetchData = async () => {
    setLoading(true);
    try {
      const [tblRes, patRes, effRes] = await Promise.all([
        fetch(`/api/admin/level/level-tables/${titleId}`),
        fetch(`/api/admin/level/params-patterns/${titleId}`),
        fetch(`/api/admin/level/effect-data/${titleId}`),
      ]);

      const tblData = await tblRes.json() as { success?: boolean; tables?: LevelTableDefinition[] };
      const patData = await patRes.json() as { success?: boolean; patterns?: ParamsPatternDTO[] };
      const effData = await effRes.json() as { success?: boolean; effects?: EffectDefinitionDTO[] };

      setTables(tblData.tables || []);
      setPatterns(patData.patterns || []);
      setEffects(effData.effects || []);
    } catch {
      setTables([]);
      setPatterns([]);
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

  const handleCreateTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTableKey || !newTableName) {
      alert("Table Key and Name are required");
      return;
    }

    const matchedPattern = patterns.find((p) => p.id === newParamsPatternId);
    const paramDefs = matchedPattern ? matchedPattern.paramDefs : [];

    // 初期行を作成
    const rows = [];
    for (let l = 1; l <= newMaxLevel; l++) {
      const initialParams: Record<string, number> = {};
      for (const pd of paramDefs) {
        initialParams[pd.key] = l * 10;
      }
      rows.push({
        level: l,
        cumulativeExp: (l - 1) * 1000,
        params: initialParams,
        effectIds: [],
      });
    }

    const newDef: LevelTableDefinition = {
      id: `lt_${Date.now()}`,
      titleId,
      tableKey: newTableKey,
      name: newTableName,
      description: newTableDesc,
      maxLevel: newMaxLevel,
      version: newVersion,
      paramsPatternId: newParamsPatternId || null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      tags: newTagsStr.split(",").map((s) => s.trim()).filter(Boolean),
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

  const handleDeletePattern = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/level/params-patterns/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete params pattern");
      showToast("Params pattern deleted successfully.");
      fetchData();
    } catch (e: any) {
      alert(e?.message || "Failed to delete pattern");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400">
        <p className="animate-pulse">Loading level design data from database...</p>
      </div>
    );
  }

  const activeTable = tables.find((t) => t.id === selectedTableId);
  const activeTablePattern = activeTable?.paramsPatternId ? patterns.find((p) => p.id === activeTable.paramsPatternId) : null;
  const activeTableParamDefs = activeTablePattern ? activeTablePattern.paramDefs : [];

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
          <h1 className="text-2xl font-bold text-slate-900">Level Tables & Params Patterns</h1>
          <p className="text-slate-500 text-sm mt-1">
            Manage reusable parameter patterns, level growth curves, and Effect Definitions with full database persistence.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <div className="bg-slate-100 p-1 rounded-xl flex space-x-1">
            <button
              onClick={() => setActiveTab("tables")}
              className={`px-3 py-2 text-xs font-bold rounded-lg transition ${
                activeTab === "tables" ? "bg-white text-indigo-600 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              📊 Level Tables ({tables.length})
            </button>
            <button
              onClick={() => setActiveTab("patterns")}
              className={`px-3 py-2 text-xs font-bold rounded-lg transition ${
                activeTab === "patterns" ? "bg-white text-indigo-600 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              📐 Params Patterns ({patterns.length})
            </button>
            <button
              onClick={() => setActiveTab("effects")}
              className={`px-3 py-2 text-xs font-bold rounded-lg transition ${
                activeTab === "effects" ? "bg-white text-indigo-600 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              ⚡ Effect Master ({effects.length})
            </button>
          </div>

          {activeTab === "tables" ? (
            <button
              onClick={() => {
                setNewTableKey(generateKey(KEY_PREFIX.levelTable));
                setIsAddingTable(true);
              }}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-4 py-2 rounded-xl text-sm shadow-sm transition whitespace-nowrap"
            >
              + Add Table
            </button>
          ) : activeTab === "patterns" ? (
            <button
              onClick={() => {
                setEditingPattern({
                  id: `pp_${Date.now()}`,
                  titleId,
                  patternKey: generateKey(KEY_PREFIX.paramsPattern),
                  name: "",
                  description: "",
                  paramDefs: [
                    { key: "hp", label: "HP" },
                    { key: "atk", label: "Attack" },
                  ],
                  createdAt: Date.now(),
                  updatedAt: Date.now(),
                });
                setIsAddingPattern(true);
              }}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-4 py-2 rounded-xl text-sm shadow-sm transition whitespace-nowrap"
            >
              + Add Pattern
            </button>
          ) : (
            <button
              onClick={() => setIsAddingEffect(true)}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-4 py-2 rounded-xl text-sm shadow-sm transition whitespace-nowrap"
            >
              + Add Effect
            </button>
          )}
        </div>
      </div>

      {/* タブ1: Level Tables */}
      {activeTab === "tables" && (
        <div className="space-y-6">
          <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3 w-full md:w-auto flex-1">
              <div className="relative w-full md:w-72">
                <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">🔍</span>
                <input
                  type="text"
                  placeholder="Search level tables..."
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
            {filteredTables.map((tbl) => {
              const pat = patterns.find((p) => p.id === tbl.paramsPatternId);
              return (
                <div key={tbl.id} className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between shadow-sm hover:border-indigo-300 transition">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="bg-indigo-100 text-indigo-800 font-mono text-xs px-2.5 py-1 rounded">
                        key: {tbl.tableKey}
                      </span>
                      <span className="bg-slate-100 text-slate-700 text-xs font-semibold px-2 py-0.5 rounded">
                        Max Lv.{tbl.maxLevel}
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-slate-900">{tbl.name}</h3>
                    <p className="text-slate-600 text-sm mt-2 line-clamp-2 leading-relaxed">
                      {tbl.description || "No description provided."}
                    </p>

                    <div className="mt-3 flex flex-wrap gap-1.5 items-center">
                      {pat ? (
                        <span className="bg-purple-50 text-purple-700 border border-purple-200 text-[11px] px-2 py-0.5 rounded font-mono">
                          📐 {pat.name}
                        </span>
                      ) : (
                        <span className="bg-amber-50 text-amber-700 border border-amber-200 text-[11px] px-2 py-0.5 rounded font-mono">
                          ⚠️ No Pattern Linked
                        </span>
                      )}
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

                  <div className="bg-slate-50 px-6 py-3 border-t border-slate-100 flex items-center justify-between -mx-6 -mb-6 mt-4 rounded-b-2xl">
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
              );
            })}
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

      {/* タブ2: Params Patterns */}
      {activeTab === "patterns" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {patterns.map((pat) => (
              <div key={pat.id} className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between shadow-sm hover:border-indigo-300 transition">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="bg-purple-100 text-purple-800 font-mono text-xs px-2.5 py-1 rounded">
                      key: {pat.patternKey}
                    </span>
                    <span className="text-xs text-slate-400 font-mono">
                      {pat.paramDefs.length} params
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900">{pat.name}</h3>
                  <p className="text-slate-600 text-sm mt-2 line-clamp-2 leading-relaxed">
                    {pat.description || "No description provided."}
                  </p>

                  <div className="mt-4 space-y-1.5">
                    <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">Defined Parameters:</div>
                    <div className="flex flex-wrap gap-1.5">
                      {pat.paramDefs.map((pd) => (
                        <span key={pd.key} className="bg-slate-100 text-slate-800 border border-slate-200 text-xs px-2.5 py-1 rounded-md font-mono">
                          {pd.label} (<span className="text-indigo-600">{pd.key}</span>)
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mt-6 pt-3 border-t border-slate-100 flex items-center justify-end space-x-2">
                  <button
                    onClick={() => {
                      setEditingPattern(pat);
                      setIsAddingPattern(true);
                    }}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg transition"
                  >
                    ✏️ Edit Pattern
                  </button>
                  <button
                    onClick={() => handleDeletePattern(pat.id)}
                    className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 text-xs font-medium rounded-lg transition"
                  >
                    🗑️ Delete
                  </button>
                </div>
              </div>
            ))}
          </div>

          {patterns.length === 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">
              <span className="text-4xl block mb-2">📐</span>
              <p className="text-base font-medium">No parameter patterns registered in database for this title.</p>
              <p className="text-xs text-slate-400 mt-1">Click "+ Add Pattern" above to create one.</p>
            </div>
          )}
        </div>
      )}

      {/* タブ3: Effect Master */}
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
                    onClick={async () => {
                      try {
                        const res = await fetch(`/api/admin/level/effect-data/${eff.id}`, { method: "DELETE" });
                        if (!res.ok) throw new Error("Failed");
                        showToast("Effect deleted successfully.");
                        fetchData();
                      } catch {
                        alert("Failed to delete effect");
                      }
                    }}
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
              <p className="text-xs text-slate-400 mt-1">Click "+ Add Effect" above to create one.</p>
            </div>
          )}
        </div>
      )}

      {/* 詳細表示モーダル */}
      {activeTable && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <div className="flex items-center space-x-2">
                  <span className="text-xs font-mono text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100">
                    {activeTable.tableKey}
                  </span>
                  {activeTablePattern && (
                    <span className="text-xs font-mono text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                      Pattern: {activeTablePattern.name}
                    </span>
                  )}
                </div>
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
                      {activeTableParamDefs.map((pd) => (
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
                        {activeTableParamDefs.map((pd) => (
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

      {/* 新規レベルテーブル作成モーダル */}
      {isAddingTable && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="font-bold text-slate-900 text-lg">Create Level Table</h3>
              <button onClick={() => setIsAddingTable(false)} className="text-slate-400 hover:text-slate-600 text-xl font-bold">✕</button>
            </div>
            <form onSubmit={handleCreateTable} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Table Key (Unique)</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. player_growth, weapon_sword"
                  value={newTableKey}
                  onChange={(e) => setNewTableKey(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Display Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Player Growth Curve"
                  value={newTableName}
                  onChange={(e) => setNewTableName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Description</label>
                <textarea
                  rows={2}
                  placeholder="Growth curve details..."
                  value={newTableDesc}
                  onChange={(e) => setNewTableDesc(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-slate-50"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Max Level</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={newMaxLevel}
                    onChange={(e) => setNewMaxLevel(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Params Pattern</label>
                  <select
                    value={newParamsPatternId}
                    onChange={(e) => setNewParamsPatternId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-slate-50 font-mono"
                  >
                    <option value="">-- Select Pattern --</option>
                    {patterns.map((p) => (
                      <option key={p.id} value={p.id}>{p.name} ({p.patternKey})</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Tags (Comma-separated)</label>
                <input
                  type="text"
                  placeholder="core, growth, character"
                  value={newTagsStr}
                  onChange={(e) => setNewTagsStr(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono bg-slate-50"
                />
              </div>

              <div className="pt-4 border-t border-slate-200 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setIsAddingTable(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-xl text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-sm shadow-sm"
                >
                  Create Table
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* パラメータパターン作成・編集モーダル */}
      {isAddingPattern && editingPattern && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="font-bold text-slate-900 text-lg">Edit Params Pattern</h3>
              <button onClick={() => setIsAddingPattern(false)} className="text-slate-400 hover:text-slate-600 text-xl font-bold">✕</button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await fetch(`/api/admin/level/params-patterns/${titleId}`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(editingPattern),
                  });
                  const data = await res.json() as any;
                  if (!res.ok || data.error) {
                    alert(data.error || "Failed to save params pattern");
                    return;
                  }
                  setIsAddingPattern(false);
                  showToast("Params pattern saved successfully!");
                  fetchData();
                } catch (err: any) {
                  alert(err?.message || "Failed to save pattern");
                }
              }}
              className="p-6 overflow-y-auto space-y-4 flex-1"
            >
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Pattern Key (Unique)</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. character_stats, item_growth"
                  value={editingPattern.patternKey}
                  onChange={(e) => setEditingPattern({ ...editingPattern, patternKey: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Pattern Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Standard Character Stats"
                  value={editingPattern.name}
                  onChange={(e) => setEditingPattern({ ...editingPattern, name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Description</label>
                <textarea
                  rows={2}
                  value={editingPattern.description}
                  onChange={(e) => setEditingPattern({ ...editingPattern, description: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-slate-50"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-slate-700 uppercase">Parameter Definitions (Key & Label)</label>
                  <button
                    type="button"
                    onClick={() => {
                      const newDefs = [...editingPattern.paramDefs, { key: `stat_${Date.now().toString().slice(-4)}`, label: "New Stat" }];
                      setEditingPattern({ ...editingPattern, paramDefs: newDefs });
                    }}
                    className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold rounded-lg transition"
                  >
                    + Add Parameter Definition
                  </button>
                </div>
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {editingPattern.paramDefs.map((pd, idx) => (
                    <div key={idx} className="flex items-center gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                      <input
                        type="text"
                        placeholder="Key (e.g. hp)"
                        value={pd.key}
                        onChange={(e) => {
                          const defs = [...editingPattern.paramDefs];
                          defs[idx].key = e.target.value;
                          setEditingPattern({ ...editingPattern, paramDefs: defs });
                        }}
                        className="w-36 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono"
                      />
                      <input
                        type="text"
                        placeholder="Label (e.g. HP)"
                        value={pd.label}
                        onChange={(e) => {
                          const defs = [...editingPattern.paramDefs];
                          defs[idx].label = e.target.value;
                          setEditingPattern({ ...editingPattern, paramDefs: defs });
                        }}
                        className="flex-1 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const defs = editingPattern.paramDefs.filter((_, i) => i !== idx);
                          setEditingPattern({ ...editingPattern, paramDefs: defs });
                        }}
                        className="text-red-500 hover:text-red-700 p-1 text-sm font-bold"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setIsAddingPattern(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-xl text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-sm shadow-sm"
                >
                  Save Pattern
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 既存レベルテーブル編集モーダル */}
      {editingTable && (
        <LevelTableEditModal
          table={editingTable}
          patterns={patterns}
          effects={effects}
          onClose={() => setEditingTable(null)}
          onSave={handleSaveTableRows}
        />
      )}

      {/* 削除確認モーダル */}
      {deletingTableId && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 text-center space-y-4">
            <span className="text-4xl">⚠️</span>
            <h3 className="text-lg font-bold text-slate-900">Delete Level Table?</h3>
            <p className="text-sm text-slate-600">Are you sure you want to delete this level table? This action cannot be undone.</p>
            <div className="flex justify-center space-x-3 pt-2">
              <button
                onClick={() => setDeletingTableId(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-xl text-sm"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDeleteTable(deletingTableId)}
                className="px-5 py-2 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-xl text-sm shadow-sm"
              >
                Confirm Delete
              </button>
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
            effectKey: generateKey(KEY_PREFIX.effect),
            name: "",
            description: "",
            tags: ["passive", "buff"],
            effectType: "Passive",
            parameters: "{\"value\": 10}",
          }}
          onClose={() => setIsAddingEffect(false)}
          onSave={async (eff) => {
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
              setIsAddingEffect(false);
              showToast("Effect definition saved successfully!");
              fetchData();
            } catch (err: any) {
              alert(err?.message || "Failed to save effect");
            }
          }}
        />
      )}

      {/* 既存 Effect 編集モーダル */}
      {editingEffect && (
        <EffectFormModal
          title="Edit Effect Definition"
          initialData={editingEffect}
          onClose={() => setEditingEffect(null)}
          onSave={async (eff) => {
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
              setEditingEffect(null);
              showToast("Effect definition updated successfully!");
              fetchData();
            } catch (err: any) {
              alert(err?.message || "Failed to save effect");
            }
          }}
        />
      )}
    </div>
  );
}

// レベルテーブル編集モーダル
function LevelTableEditModal({
  table,
  patterns,
  effects,
  onClose,
  onSave,
}: {
  table: LevelTableDefinition;
  patterns: ParamsPatternDTO[];
  effects: EffectDefinitionDTO[];
  onClose: () => void;
  onSave: (updated: LevelTableDefinition) => void;
}) {
  const [currentTable, setCurrentTable] = useState<LevelTableDefinition>(JSON.parse(JSON.stringify(table)));

  const matchedPattern = currentTable.paramsPatternId ? patterns.find((p) => p.id === currentTable.paramsPatternId) : null;
  const paramDefs = matchedPattern ? matchedPattern.paramDefs : [];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-6xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div>
            <span className="text-xs font-mono text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100">
              {currentTable.tableKey}
            </span>
            <h3 className="text-lg font-bold text-slate-900 mt-1">Edit Table: {currentTable.name}</h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-2xl font-bold">✕</button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Table Key (Unique)</label>
              <input
                type="text"
                value={currentTable.tableKey}
                onChange={(e) => setCurrentTable({ ...currentTable, tableKey: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-slate-50 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Display Name</label>
              <input
                type="text"
                value={currentTable.name}
                onChange={(e) => setCurrentTable({ ...currentTable, name: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-slate-50 font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Params Pattern</label>
              <select
                value={currentTable.paramsPatternId || ""}
                onChange={(e) => {
                  const newPatternId = e.target.value || null;
                  const newPat = patterns.find((p) => p.id === newPatternId);
                  const newDefs = newPat ? newPat.paramDefs : [];
                  // パターン変更時に各行の params キーを新しい定義に合わせて再構築
                  const updatedRows = currentTable.rows.map((r) => {
                    const newParams: Record<string, number> = {};
                    for (const pd of newDefs) {
                      newParams[pd.key] = r.params[pd.key] ?? 10;
                    }
                    return { ...r, params: newParams };
                  });
                  setCurrentTable({ ...currentTable, paramsPatternId: newPatternId, rows: updatedRows });
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-slate-50 font-mono"
              >
                <option value="">-- No Pattern --</option>
                {patterns.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.patternKey})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Max Level</label>
              <input
                type="number"
                min={1}
                max={100}
                value={currentTable.maxLevel}
                onChange={(e) => {
                  const newMax = Number(e.target.value);
                  let rows = [...currentTable.rows];
                  if (newMax > rows.length) {
                    for (let l = rows.length + 1; l <= newMax; l++) {
                      const initialParams: Record<string, number> = {};
                      for (const pd of paramDefs) {
                        initialParams[pd.key] = l * 10;
                      }
                      rows.push({
                        level: l,
                        cumulativeExp: (l - 1) * 1000,
                        params: initialParams,
                        effectIds: [],
                      });
                    }
                  } else {
                    rows = rows.slice(0, newMax);
                  }
                  setCurrentTable({ ...currentTable, maxLevel: newMax, rows });
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono bg-slate-50"
              />
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl shadow-sm">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-100 text-slate-700 font-semibold">
                <tr>
                  <th className="px-4 py-3 w-20">Level</th>
                  <th className="px-4 py-3 w-32">Cumulative EXP</th>
                  {paramDefs.map((pd) => (
                    <th key={pd.key} className="px-4 py-3 font-mono text-indigo-700">{pd.label} ({pd.key})</th>
                  ))}
                  <th className="px-4 py-3">Assigned Effects (IDs)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {currentTable.rows.map((row, rIdx) => (
                  <tr key={row.level} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-bold text-indigo-600">Lv.{row.level}</td>
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        value={row.cumulativeExp}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          const rows = [...currentTable.rows];
                          rows[rIdx].cumulativeExp = val;
                          setCurrentTable({ ...currentTable, rows });
                        }}
                        className="w-28 px-2 py-1 border border-slate-300 rounded font-mono text-xs bg-slate-50"
                      />
                    </td>
                    {paramDefs.map((pd) => (
                      <td key={pd.key} className="px-4 py-3">
                        <input
                          type="number"
                          value={row.params[pd.key] ?? 0}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            const rows = [...currentTable.rows];
                            rows[rIdx].params[pd.key] = val;
                            setCurrentTable({ ...currentTable, rows });
                          }}
                          className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-xs bg-slate-50"
                        />
                      </td>
                    ))}
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {row.effectIds.map((effId, eIdx) => (
                          <div key={eIdx} className="flex items-center space-x-1 bg-indigo-50 border border-indigo-200 px-2 py-1 rounded-lg text-xs">
                            <select
                              value={effId}
                              onChange={(e) => {
                                const newId = e.target.value;
                                const rows = [...currentTable.rows];
                                rows[rIdx].effectIds[eIdx] = newId;
                                setCurrentTable({ ...currentTable, rows });
                              }}
                              className="bg-transparent font-medium text-indigo-800 focus:outline-none"
                            >
                              {effects.map((ef) => (
                                <option key={ef.id} value={ef.id}>{ef.name} ({ef.effectKey})</option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => {
                                const rows = [...currentTable.rows];
                                rows[rIdx].effectIds = rows[rIdx].effectIds.filter((_, i) => i !== eIdx);
                                setCurrentTable({ ...currentTable, rows });
                              }}
                              className="text-red-500 hover:text-red-700 font-bold px-1"
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            const rows = [...currentTable.rows];
                            const defaultEffId = effects[0]?.id || "";
                            rows[rIdx].effectIds.push(defaultEffId);
                            setCurrentTable({ ...currentTable, rows });
                          }}
                          className="px-2.5 py-1 bg-indigo-100 hover:bg-indigo-200 text-indigo-700 text-xs font-bold rounded-lg transition"
                        >
                          + Add Effect
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end space-x-3">
          <button onClick={onClose} className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-medium rounded-xl text-sm">Cancel</button>
          <button onClick={() => onSave(currentTable)} className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-sm shadow-sm">Save Changes</button>
        </div>
      </div>
    </div>
  );
}

// Effect 登録・編集用モーダルフォーム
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
  const [form, setForm] = useState<EffectDefinitionDTO>(initialData);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <h3 className="font-bold text-slate-900 text-lg">{title}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-xl font-bold">✕</button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave(form);
          }}
          className="p-6 space-y-4"
        >
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Effect Key (Unique)</label>
              <input
                type="text"
                required
                placeholder="e.g. fire_boost"
                value={form.effectKey}
                onChange={(e) => setForm({ ...form, effectKey: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Effect Type</label>
              <select
                value={form.effectType}
                onChange={(e) => setForm({ ...form, effectType: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-slate-50"
              >
                <option value="Passive">Passive</option>
                <option value="Active">Active</option>
                <option value="Buff">Buff</option>
                <option value="Debuff">Debuff</option>
                <option value="Ultimate">Ultimate</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Effect Name</label>
            <input
              type="text"
              required
              placeholder="e.g. Flame Mastery"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Parameters (JSON)</label>
            <textarea
              rows={3}
              value={form.parameters}
              onChange={(e) => setForm({ ...form, parameters: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono bg-slate-50 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Tags (Comma-separated)</label>
            <input
              type="text"
              value={form.tags.join(", ")}
              onChange={(e) => setForm({ ...form, tags: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono bg-slate-50"
            />
          </div>

          <div className="pt-4 border-t border-slate-200 flex justify-end space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-xl text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-sm shadow-sm"
            >
              Save Effect
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
