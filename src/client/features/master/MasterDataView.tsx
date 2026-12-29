// マスターデータ（Item Definitions）の管理画面（DB連携版）
import { useState, useEffect } from "react";
import type { Dict } from "../../types";
import { generateItemKey } from "../../lib/keys";

export interface ItemDefinition {
  id: string;
  itemId: string;
  name: string;
  description: string;
  iconUrl: string | null;
  itemType: "Equipment" | "Consumable" | "Material" | "Currency" | "Character" | "miscellaneous";
  category: string;
  tags: string[];
  rarity: number;
  maxStack: number | null;
  levelTableId: string | null;
  skillTreeId: string | null;
  version: number;
  updatedAt: string;
}

export interface LevelTable {
  id: string;
  tableKey: string;
  maxLevel: number;
}

export interface SkillTree {
  id: string;
  graphKey: string;
  name: string;
}

export function MasterDataView({ dict, titleId, titleName, myRole }: { dict: Dict; titleId: string; titleName: string; myRole: string }) {
  const [items, setItems] = useState<ItemDefinition[]>([]);
  const [levelTables, setLevelTables] = useState<LevelTable[]>([]);
  const [skillTrees, setSkillTrees] = useState<SkillTree[]>([]);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [tagFilter, setTagFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"none" | "rarity" | "version" | "updatedAt">("none");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  
  // モーダル関連 (Add / Edit)
  const [editingItem, setEditingItem] = useState<ItemDefinition | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [formData, setFormData] = useState<Partial<ItemDefinition>>({});
  const [tagInput, setTagInput] = useState("");
  
  // 削除確認用
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [notification, setNotification] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3000);
  };

  // DBからアイテム定義・レベルテーブル・スキルツリーを取得
  const fetchItems = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/master/items/${titleId}`);
      const data = await res.json() as { success?: boolean; items?: ItemDefinition[]; levelTables?: LevelTable[]; skillTrees?: SkillTree[]; error?: string };
      if (!res.ok || !data.success) {
        setItems([]);
        setLevelTables([]);
        setSkillTrees([]);
        return;
      }
      setItems(data.items || []);
      setLevelTables(data.levelTables || []);
      setSkillTrees(data.skillTrees || []);
    } catch {
      setItems([]);
      setLevelTables([]);
      setSkillTrees([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchItems();
  }, [titleId]);

  // ユニークな category と tag のリストを抽出（フィルター用）
  const allCategories = Array.from(new Set(items.map((i) => i.category).filter(Boolean)));
  const allTags = Array.from(new Set(items.flatMap((i) => i.tags)));
  const allTypes = Array.from(new Set(items.map((i) => i.itemType)));

  // フィルター・ソート処理
  const filteredItems = items.filter((item) => {
    const matchesSearch =
      item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.itemId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.description.toLowerCase().includes(searchQuery.toLowerCase());
    
    const matchesType = typeFilter === "all" || item.itemType === typeFilter;
    const matchesCategory = categoryFilter === "all" || item.category === categoryFilter;
    const matchesTag = tagFilter === "all" || item.tags.includes(tagFilter);

    return matchesSearch && matchesType && matchesCategory && matchesTag;
  });

  const sortedItems = [...filteredItems].sort((a, b) => {
    if (sortBy === "none") return 0;
    let valA: any = a[sortBy];
    let valB: any = b[sortBy];

    if (sortBy === "updatedAt") {
      valA = new Date(a.updatedAt).getTime();
      valB = new Date(b.updatedAt).getTime();
    }

    if (valA < valB) return sortOrder === "asc" ? -1 : 1;
    if (valA > valB) return sortOrder === "asc" ? 1 : -1;
    return 0;
  });

  // 保存処理 (Add / Edit) - API経由でDBに反映
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.itemId || !formData.itemType) {
      showToast("Error: Name, Item ID, and Item Type are required.");
      return;
    }

    const selectedLevelTableId = formData.levelTableId || null;
    if (selectedLevelTableId !== null && selectedLevelTableId !== "") {
      const exists = levelTables.some((lt) => lt.id === selectedLevelTableId);
      if (!exists) {
        showToast(`Error: Selected level table ID "${selectedLevelTableId}" does not exist.`);
        return;
      }
    }

    const selectedSkillTreeId = formData.skillTreeId || null;
    if (selectedSkillTreeId !== null && selectedSkillTreeId !== "") {
      const exists = skillTrees.some((st) => st.id === selectedSkillTreeId);
      if (!exists) {
        showToast(`Error: Selected skill tree ID "${selectedSkillTreeId}" does not exist.`);
        return;
      }
    }

    try {
      if (isAdding) {
        const res = await fetch(`/api/admin/master/items/${titleId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            itemId: formData.itemId,
            name: formData.name,
            description: formData.description || "",
            iconUrl: formData.iconUrl?.trim() || null,
            itemType: formData.itemType,
            category: formData.category || "General",
            tags: formData.tags || [],
            rarity: Number(formData.rarity) || 1,
            maxStack: formData.maxStack !== undefined ? formData.maxStack : 99,
            levelTableId: selectedLevelTableId,
            skillTreeId: selectedSkillTreeId,
          }),
        });
        const data = await res.json() as { success?: boolean; error?: string };
        if (!res.ok || !data.success) {
          throw new Error(data.error || "Failed to create item definition");
        }
        showToast(`Item "${formData.name}" created in database successfully.`);
      } else if (editingItem) {
        const res = await fetch(`/api/admin/master/items/${editingItem.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            itemId: formData.itemId,
            name: formData.name,
            description: formData.description || "",
            iconUrl: formData.iconUrl !== undefined ? (formData.iconUrl?.trim() || null) : null,
            itemType: formData.itemType,
            category: formData.category || "General",
            tags: formData.tags || [],
            rarity: Number(formData.rarity) || 1,
            maxStack: formData.maxStack !== undefined ? formData.maxStack : null,
            levelTableId: selectedLevelTableId,
            skillTreeId: selectedSkillTreeId,
          }),
        });
        const data = await res.json() as { success?: boolean; error?: string };
        if (!res.ok || !data.success) {
          throw new Error(data.error || "Failed to update item definition");
        }
        showToast(`Item "${formData.name}" updated in database successfully.`);
      }

      setEditingItem(null);
      setIsAdding(false);
      setFormData({});
      fetchItems();
    } catch (err: any) {
      showToast(`Error: ${err.message}`);
    }
  };

  // 削除処理 - API経由でDBから削除
  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/master/items/${id}`, {
        method: "DELETE",
      });
      const data = await res.json() as { success?: boolean; error?: string };
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to delete item definition");
      }
      showToast("Item definition deleted from database successfully.");
      setDeletingId(null);
      fetchItems();
    } catch (err: any) {
      showToast(`Error: ${err.message}`);
    }
  };

  return (
    <div className="space-y-6">
      {/* トースト通知 */}
      {notification && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-700 flex items-center space-x-2 animate-bounce">
          <span className="text-emerald-400">✓</span>
          <span className="text-sm font-medium">{notification}</span>
        </div>
      )}

      {/* ヘッダー */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-2xl shadow-xs border border-slate-200">
        <div>
          <div className="flex items-center space-x-2">
            <span className="text-2xl">📦</span>
            <h1 className="text-xl font-bold text-slate-800">Master Data: Item Definitions (Database Connected)</h1>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Active Title: <span className="font-semibold text-slate-700">{titleName}</span> ({titleId}) — Live D1 Database Storage.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={fetchItems}
            className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium transition flex items-center gap-1.5"
          >
            <span>🔄</span> Refresh
          </button>
          <button
            onClick={() => {
              const itemType = "Equipment" as const;
              setFormData({
                itemId: generateItemKey(itemType),
                itemType,
                rarity: 1,
                maxStack: 99,
                tags: [],
                iconUrl: "",
                levelTableId: null,
                skillTreeId: null,
              });
              setIsAdding(true);
            }}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition shadow-sm flex items-center gap-2"
          >
            <span>➕</span> Add Item Definition
          </button>
        </div>
      </div>

      {/* 検索とフィルター・ソートバー */}
      <div className="bg-white p-4 rounded-xl shadow-xs border border-slate-200 grid grid-cols-1 md:grid-cols-6 gap-4">
        <div className="relative md:col-span-2">
          <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">🔍</span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search items by name or ID..."
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Type:</span>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
          >
            <option value="all">All Types</option>
            {allTypes.map((type) => (
              <option key={type} value={type}>{type}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Category:</span>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
          >
            <option value="all">All Categories</option>
            {allCategories.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Tag:</span>
          <select
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
          >
            <option value="all">All Tags</option>
            {allTags.map((tag) => (
              <option key={tag} value={tag}>#{tag}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Sort:</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="w-full px-2 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
          >
            <option value="none">Default (None)</option>
            <option value="rarity">Rarity</option>
            <option value="version">Version</option>
            <option value="updatedAt">Updated At</option>
          </select>
          <button
            onClick={() => setSortOrder(sortOrder === "asc" ? "desc" : "asc")}
            title="Toggle Ascending / Descending"
            className="px-2 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition shrink-0"
          >
            {sortOrder === "asc" ? "⬆️" : "⬇️"}
          </button>
        </div>
      </div>

      {/* アイテム一覧テーブル */}
      <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="py-20 text-center text-slate-400 animate-pulse">Loading item definitions from database...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4 w-16 text-center">Icon</th>
                  <th className="py-3 px-4">Item Name / ID</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Tags</th>
                  <th className="py-3 px-4">Rarity</th>
                  <th className="py-3 px-4">Version</th>
                  <th className="py-3 px-4">Updated At</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {sortedItems.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      No item definitions found matching your criteria.
                    </td>
                  </tr>
                ) : (
                  sortedItems.map((item) => (
                    <tr key={item.id} className="hover:bg-blue-50/40 transition group">
                      {/* アイコン画像 (一番左) / nullの場合はわかりやすいプレースホルダー(No Image) */}
                      <td className="py-3.5 px-4 text-center">
                        <div className="w-12 h-12 mx-auto rounded-xl overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center shadow-xs">
                          {item.iconUrl ? (
                            <img
                              src={item.iconUrl}
                              alt={item.name}
                              className="w-full h-full object-fill"
                              onError={(e) => {
                                (e.target as HTMLElement).style.display = "none";
                              }}
                            />
                          ) : (
                            <div className="flex flex-col items-center justify-center text-[10px] text-slate-400 font-bold tracking-tighter leading-tight select-none">
                              <span>NO</span>
                              <span>IMG</span>
                            </div>
                          )}
                        </div>
                      </td>

                      {/* 一番目立つように name を太字・大きく表示 */}
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900 text-base group-hover:text-blue-600 transition flex items-center space-x-2">
                          <span>{item.name}</span>
                        </div>
                        <div className="text-xs font-mono text-slate-400 mt-0.5">
                          itemId: <span className="text-slate-600">{item.itemId}</span>
                          {item.levelTableId && (
                            <span className="ml-2 px-1.5 py-0.5 bg-blue-50 text-blue-600 rounded font-mono text-[10px] border border-blue-200">
                              LT: {item.levelTableId}
                            </span>
                          )}
                          {item.skillTreeId && (
                            <span className="ml-2 px-1.5 py-0.5 bg-purple-50 text-purple-700 rounded font-mono text-[10px] border border-purple-200">
                              ST: {item.skillTreeId}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-1 line-clamp-1 max-w-md">
                          {item.description}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          item.itemType === "Equipment" ? "bg-blue-100 text-blue-800" :
                          item.itemType === "Consumable" ? "bg-emerald-100 text-emerald-800" :
                          item.itemType === "Material" ? "bg-amber-100 text-amber-800" :
                          item.itemType === "Currency" ? "bg-purple-100 text-purple-800" :
                          "bg-slate-100 text-slate-800"
                        }`}>
                          {item.itemType}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 text-xs font-medium">
                        {item.category || "-"}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap gap-1 max-w-xs">
                          {item.tags.map((tag) => (
                            <span key={tag} className="px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded text-[10px] font-mono">
                              #{tag}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="text-amber-500 font-bold text-xs tracking-wider">
                          {"★".repeat(item.rarity || 1)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono text-slate-600">
                        v{item.version}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono text-slate-500">
                        {item.updatedAt}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => {
                              setEditingItem(item);
                              setFormData(item);
                              setTagInput(item.tags.join(", "));
                              setIsAdding(false);
                            }}
                            className="px-3 py-1.5 bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 rounded-lg text-xs font-medium transition"
                          >
                            Edit
                          </button>
                          {deletingId === item.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => handleDelete(item.id)}
                                className="px-2 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold transition"
                              >
                                Confirm
                              </button>
                              <button
                                onClick={() => setDeletingId(null)}
                                className="px-2 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-xs transition"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setDeletingId(item.id)}
                              className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 rounded-lg text-xs font-medium transition"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit モーダル */}
      {(isAdding || editingItem) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden border border-slate-200 flex flex-col max-h-[90vh]">
            <div className="bg-slate-900 text-white px-6 py-4 flex justify-between items-center">
              <h3 className="text-lg font-bold">
                {isAdding ? "Add New Item Definition" : `Edit Item: ${editingItem?.name}`}
              </h3>
              <button
                onClick={() => { setIsAdding(false); setEditingItem(null); }}
                className="text-slate-400 hover:text-white text-lg p-1 rounded-lg transition"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-4 flex-1">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Item ID (Unique Key)</label>
                  <input
                    type="text"
                    required
                    value={formData.itemId || ""}
                    onChange={(e) => setFormData({ ...formData, itemId: e.target.value })}
                    placeholder="e.g. weapon_flame_sword"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Display Name</label>
                  <input
                    type="text"
                    required
                    value={formData.name || ""}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. Flame Sword"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Icon URL (jpg, png, webp, svg - Optional)</label>
                <div className="flex gap-2 items-center">
                  <input
                    type="text"
                    value={formData.iconUrl || ""}
                    onChange={(e) => setFormData({ ...formData, iconUrl: e.target.value })}
                    placeholder="https://example.com/icons/sword.png"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono text-xs"
                  />
                  {formData.iconUrl ? (
                    <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                      <img src={formData.iconUrl} alt="Preview" className="w-full h-full object-fill" onError={(e) => { (e.target as HTMLElement).style.display = "none"; }} />
                    </div>
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 shrink-0 flex items-center justify-center text-[9px] font-bold text-slate-400">
                      NO IMG
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">Leave empty to use the default NO IMG placeholder.</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Description</label>
                <textarea
                  rows={2}
                  value={formData.description || ""}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Detailed lore or status effect description..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Item Type</label>
                  <select
                    value={formData.itemType || "Equipment"}
                    onChange={(e) => setFormData({ ...formData, itemType: e.target.value as any })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  >
                    <option value="Equipment">Equipment</option>
                    <option value="Consumable">Consumable</option>
                    <option value="Material">Material</option>
                    <option value="Currency">Currency</option>
                    <option value="Character">Character</option>
                    <option value="miscellaneous">Miscellaneous</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Category</label>
                  <input
                    type="text"
                    value={formData.category || ""}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    placeholder="e.g. Weapon, Potion"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Rarity (1-5)</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={formData.rarity || 1}
                    onChange={(e) => setFormData({ ...formData, rarity: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Max Stack (Leave blank for infinite)</label>
                  <input
                    type="number"
                    value={formData.maxStack !== null && formData.maxStack !== undefined ? formData.maxStack : ""}
                    onChange={(e) => setFormData({ ...formData, maxStack: e.target.value === "" ? null : Number(e.target.value) })}
                    placeholder="e.g. 99"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Tags (Comma-separated)</label>
                  <input
                    type="text"
                    value={tagInput}
                    onChange={(e) => {
                      setTagInput(e.target.value);
                      const tags = e.target.value.split(",").map(t => t.trim()).filter(Boolean);
                      setFormData({ ...formData, tags });
                    }}
                    placeholder="sword, holy, rare"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono"
                  />
                </div>
              </div>

              {/* level_table_id 選択セクション */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Level Table ID (Optional)</label>
                <select
                  value={formData.levelTableId || ""}
                  onChange={(e) => setFormData({ ...formData, levelTableId: e.target.value ? e.target.value : null })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono"
                >
                  <option value="">-- None (null) --</option>
                  {levelTables.map((lt) => (
                    <option key={lt.id} value={lt.id}>
                      {lt.id} ({lt.tableKey} - Max Lvl: {lt.maxLevel})
                    </option>
                  ))}
                </select>
                {formData.levelTableId && (
                  <div className="mt-2 p-3 bg-blue-50/50 rounded-lg border border-blue-200 text-xs text-blue-900 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <span>📊</span> Selected Level Table Details:
                    </div>
                    {(() => {
                      const matched = levelTables.find((lt) => lt.id === formData.levelTableId);
                      if (!matched) {
                        return <span className="text-rose-600 font-bold">⚠️ Error: Selected Level Table ID does not exist!</span>;
                      }
                      return (
                        <div className="grid grid-cols-2 gap-2 font-mono text-[11px] pt-1">
                          <div>Table Key: <span className="font-semibold">{matched.tableKey}</span></div>
                          <div>Max Level: <span className="font-semibold">{matched.maxLevel}</span></div>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>

              {/* skill_tree_id 選択セクション */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Skill Tree (DAG Graph) (Optional)</label>
                <select
                  value={formData.skillTreeId || ""}
                  onChange={(e) => setFormData({ ...formData, skillTreeId: e.target.value ? e.target.value : null })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono"
                >
                  <option value="">-- None (null) --</option>
                  {skillTrees.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.id} ({st.name} / {st.graphKey})
                    </option>
                  ))}
                </select>
                {formData.skillTreeId && (
                  <div className="mt-2 p-3 bg-purple-50/50 rounded-lg border border-purple-200 text-xs text-purple-900 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <span>🌳</span> Selected Skill Tree Details:
                    </div>
                    {(() => {
                      const matched = skillTrees.find((st) => st.id === formData.skillTreeId);
                      if (!matched) {
                        return <span className="text-rose-600 font-bold">⚠️ Error: Selected skill tree ID does not exist!</span>;
                      }
                      return (
                        <div className="grid grid-cols-2 gap-2 font-mono text-[11px] pt-1">
                          <div>Name: <span className="font-semibold">{matched.name}</span></div>
                          <div>Graph Key: <span className="font-semibold">{matched.graphKey}</span></div>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>

              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs text-slate-500">
                💡 Note: Changes will be securely persisted to the Cloudflare D1 database and synchronized with client master versions.
              </div>

              <div className="pt-4 border-t border-slate-200 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => { setIsAdding(false); setEditingItem(null); }}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-semibold transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition shadow-sm"
                >
                  {isAdding ? "Create Item Definition" : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
