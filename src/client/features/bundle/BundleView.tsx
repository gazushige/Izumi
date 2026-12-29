import { useState, useEffect, useMemo } from "react";
import type { Dict } from "../../types";
import { generateKey, KEY_PREFIX } from "../../lib/keys";

type ItemDefinitionRef = {
  id: string;
  itemId: string;
  name: string;
  description?: string;
  iconUrl: string | null;
  maxStack: number | null;
  itemType: string;
  category?: string;
  tags?: string[];
  titleId?: string;
};

export type BundleItem = {
  itemId: string; // ItemDefinition.itemId (logical key)
  quantity: number; // >= 1, <= maxStack when maxStack is not null
  weight: number; // >= 1, relative weight (for drop/gacha tables); default 1
};

export type Bundle = {
  id: string;
  titleId: string;
  bundleKey: string;
  name: string;
  description: string;
  tags: string[];
  items: BundleItem[];
  version: number;
  createdAt: number;
  updatedAt: number;
};

type Props = {
  dict: Dict;
  titleId: string;
  titleName: string;
  myRole: string;
};

const PICKER_PAGE_SIZE = 200;

function formatEpochMs(v: number | null | undefined) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "-";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toISOString().replace("T", " ").substring(0, 19);
}

export function BundleView({ titleId, titleName }: Props) {
  const [bundles, setBundles] = useState<Bundle[]>([]);
  const [loadingBundles, setLoadingBundles] = useState(true);

  const [itemDefs, setItemDefs] = useState<ItemDefinitionRef[]>([]);
  const [loadingItems, setLoadingItems] = useState(true);

  const [searchQuery, setSearchQuery] = useState("");
  const [tagFilter, setTagFilter] = useState("all");

  const [editing, setEditing] = useState<Bundle | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [form, setForm] = useState({
    bundleKey: "",
    name: "",
    description: "",
    tags: [] as string[],
    items: [] as BundleItem[],
  });
  const [tagInput, setTagInput] = useState("");
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  // Item picker modal state
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [pickerType, setPickerType] = useState("all");
  const [pickerCategory, setPickerCategory] = useState("all");
  const [pickerTag, setPickerTag] = useState("all");
  const [pickerSelected, setPickerSelected] = useState<Set<string>>(new Set());

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [notification, setNotification] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3000);
  };

  const fetchBundles = async () => {
    setLoadingBundles(true);
    try {
      const res = await fetch(`/api/admin/bundles/${titleId}`);
      const data = (await res.json()) as { success?: boolean; bundles?: Bundle[]; error?: string };
      if (!res.ok || !data.success || !Array.isArray(data.bundles)) {
        setBundles([]);
        if (!res.ok) showToast(`Failed to load bundles: ${data.error || res.status}`);
        return;
      }
      // 同一タイトルのみ採用（念のため）
      setBundles(data.bundles.filter((b) => b.titleId === titleId));
    } catch {
      setBundles([]);
      showToast("Failed to load bundles.");
    } finally {
      setLoadingBundles(false);
    }
  };

  // 既存のアイテム定義を参照用に取得（同一タイトルのみ）
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingItems(true);
      setItemDefs([]); // タイトル切替時に前タイトルのアイテムを即時クリア
      try {
        const res = await fetch(`/api/admin/master/items/${titleId}`);
        const data = (await res.json()) as {
          success?: boolean;
          items?: Array<ItemDefinitionRef & { tags?: string[] | string }>;
        };
        if (cancelled) return;
        if (!res.ok || !data.success || !Array.isArray(data.items)) {
          setItemDefs([]);
          return;
        }
        const scoped = data.items
          .filter((it) => !it.titleId || it.titleId === titleId)
          .map((it) => ({
            id: String(it.id ?? ""),
            itemId: String(it.itemId ?? ""),
            name: String(it.name ?? ""),
            description: typeof it.description === "string" ? it.description : "",
            iconUrl: it.iconUrl ?? null,
            maxStack: it.maxStack === null || it.maxStack === undefined ? null : Number(it.maxStack),
            itemType: String(it.itemType ?? ""),
            category: typeof it.category === "string" ? it.category : "",
            tags: Array.isArray(it.tags) ? it.tags.map(String) : [],
            titleId,
          }))
          .filter((it) => it.itemId);
        setItemDefs(scoped);
      } catch {
        if (!cancelled) setItemDefs([]);
      } finally {
        if (!cancelled) setLoadingItems(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [titleId]);

  useEffect(() => {
    fetchBundles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [titleId]);

  const itemDefByItemId = useMemo(() => {
    const m = new Map<string, ItemDefinitionRef>();
    for (const it of itemDefs) m.set(it.itemId, it);
    return m;
  }, [itemDefs]);

  const allTags = useMemo(
    () => Array.from(new Set(bundles.flatMap((b) => b.tags))).sort(),
    [bundles],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bundles.filter((b) => {
      const matchesSearch =
        !q ||
        b.name.toLowerCase().includes(q) ||
        b.bundleKey.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q) ||
        b.id.toLowerCase().includes(q) ||
        b.tags.some((t) => t.toLowerCase().includes(q)) ||
        b.items.some((it) => it.itemId.toLowerCase().includes(q));
      const matchesTag = tagFilter === "all" || b.tags.includes(tagFilter);
      return matchesSearch && matchesTag;
    });
  }, [bundles, searchQuery, tagFilter]);

  const openAdd = () => {
    setForm({ bundleKey: generateKey(KEY_PREFIX.bundle), name: "", description: "", tags: [], items: [] });
    setTagInput("");
    setFormErrors([]);
    setEditing(null);
    setIsAdding(true);
  };

  const openEdit = (b: Bundle) => {
    setForm({
      bundleKey: b.bundleKey,
      name: b.name,
      description: b.description,
      tags: [...b.tags],
      items: b.items.map((it) => ({ ...it })),
    });
    setTagInput(b.tags.join(", "));
    setFormErrors([]);
    setEditing(b);
    setIsAdding(false);
  };

  const closeModal = () => {
    setIsAdding(false);
    setEditing(null);
    setFormErrors([]);
    setPickerOpen(false);
  };

  const setItemAt = (index: number, patch: Partial<BundleItem>) => {
    setForm((prev) => {
      const items = prev.items.map((it, i) => (i === index ? { ...it, ...patch } : it));
      return { ...prev, items };
    });
  };

  const removeItemAt = (index: number) => {
    setForm((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== index) }));
  };

  const openPicker = () => {
    setPickerQuery("");
    setPickerType("all");
    setPickerCategory("all");
    setPickerTag("all");
    setPickerSelected(new Set());
    setPickerOpen(true);
  };

  const togglePickerSelect = (itemId: string) => {
    setPickerSelected((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  };

  const addPickedItems = () => {
    if (pickerSelected.size === 0) return;
    setForm((prev) => {
      const existing = new Set(prev.items.map((it) => it.itemId));
      const toAdd: BundleItem[] = [];
      for (const itemId of pickerSelected) {
        if (!existing.has(itemId)) {
          toAdd.push({ itemId, quantity: 1, weight: 1 });
          existing.add(itemId);
        }
      }
      return { ...prev, items: [...prev.items, ...toAdd] };
    });
    setPickerOpen(false);
    setPickerSelected(new Set());
  };

  const validate = (): string[] => {
    const errs: string[] = [];
    if (!form.bundleKey.trim()) errs.push("Bundle key is required.");
    if (!form.name.trim()) errs.push("Name is required.");
    if (form.items.length === 0) errs.push("At least one item is required.");

    const seen = new Set<string>();
    form.items.forEach((row, idx) => {
      const label = row.itemId || `row ${idx + 1}`;
      if (!row.itemId) {
        errs.push(`Row ${idx + 1}: item is required.`);
        return;
      }
      if (seen.has(row.itemId)) errs.push(`${label}: duplicate item.`);
      seen.add(row.itemId);

      if (!Number.isInteger(row.quantity) || row.quantity < 1) {
        errs.push(`${label}: quantity must be an integer >= 1.`);
      }
      if (!Number.isInteger(row.weight) || row.weight < 1) {
        errs.push(`${label}: weight must be an integer >= 1.`);
      }

      const def = itemDefByItemId.get(row.itemId);
      if (def && def.maxStack !== null && row.quantity > def.maxStack) {
        errs.push(`${label}: quantity (${row.quantity}) exceeds maxStack (${def.maxStack}).`);
      }
    });
    return errs;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validate();
    if (errs.length > 0) {
      setFormErrors(errs);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        bundleKey: form.bundleKey.trim(),
        name: form.name.trim(),
        description: form.description.trim(),
        tags: form.tags,
        items: form.items.map((it) => ({ ...it })),
      };

      if (isAdding) {
        const res = await fetch(`/api/admin/bundles/${titleId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as { success?: boolean; error?: string };
        if (!res.ok || !data.success) throw new Error(data.error || "Failed to create bundle.");
        showToast(`Bundle "${payload.name}" created.`);
      } else if (editing) {
        const res = await fetch(`/api/admin/bundles/${editing.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as { success?: boolean; error?: string };
        if (!res.ok || !data.success) throw new Error(data.error || "Failed to update bundle.");
        showToast(`Bundle "${payload.name}" updated.`);
      }

      closeModal();
      await fetchBundles();
    } catch (err: any) {
      showToast(`Error: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const target = bundles.find((b) => b.id === id);
    try {
      const res = await fetch(`/api/admin/bundles/${id}`, { method: "DELETE" });
      const data = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to delete bundle.");
      setDeletingId(null);
      showToast(`Bundle "${target?.name ?? id}" deleted.`);
      await fetchBundles();
    } catch (err: any) {
      showToast(`Error: ${err.message}`);
    }
  };

  const totalWeight = form.items.reduce((s, it) => s + (Number.isFinite(it.weight) ? it.weight : 0), 0);

  // Picker: 同一タイトルのアイテム定義のみ（このstateはtitleId単位で取得済み）
  const pickerTypes = useMemo(
    () => Array.from(new Set(itemDefs.map((d) => d.itemType).filter(Boolean))).sort(),
    [itemDefs],
  );
  const pickerCategories = useMemo(
    () => Array.from(new Set(itemDefs.map((d) => d.category || "").filter(Boolean))).sort(),
    [itemDefs],
  );
  const pickerTags = useMemo(
    () => Array.from(new Set(itemDefs.flatMap((d) => d.tags || []))).sort(),
    [itemDefs],
  );

  const pickerResults = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    const already = new Set(form.items.map((it) => it.itemId));
    return itemDefs.filter((d) => {
      if (d.titleId && d.titleId !== titleId) return false; // 同一タイトルのみ
      if (already.has(d.itemId)) return false;
      const matchesQuery =
        !q ||
        d.itemId.toLowerCase().includes(q) ||
        d.name.toLowerCase().includes(q) ||
        (d.description || "").toLowerCase().includes(q) ||
        (d.category || "").toLowerCase().includes(q) ||
        d.itemType.toLowerCase().includes(q) ||
        (d.tags || []).some((t) => t.toLowerCase().includes(q));
      const matchesType = pickerType === "all" || d.itemType === pickerType;
      const matchesCategory = pickerCategory === "all" || (d.category || "") === pickerCategory;
      const matchesTag = pickerTag === "all" || (d.tags || []).includes(pickerTag);
      return matchesQuery && matchesType && matchesCategory && matchesTag;
    });
  }, [itemDefs, form.items, pickerQuery, pickerType, pickerCategory, pickerTag, titleId]);

  const pickerVisible = pickerResults.slice(0, PICKER_PAGE_SIZE);

  return (
    <div className="space-y-6">
      {notification && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-700 flex items-center space-x-2">
          <span className="text-emerald-400">OK</span>
          <span className="text-sm font-medium">{notification}</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-2xl shadow-xs border border-slate-200">
        <div>
          <div className="flex items-center space-x-2">
            <span className="text-2xl">📦</span>
            <h1 className="text-xl font-bold text-slate-800">Bundle Management</h1>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Active Title: <span className="font-semibold text-slate-700">{titleName}</span> ({titleId})
            {" · "}Define item bundles for rewards, drops, gacha tables, etc.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={fetchBundles}
            className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium transition"
          >
            Refresh
          </button>
          <button
            onClick={openAdd}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition shadow-sm flex items-center gap-2"
          >
            <span>+</span> Add Bundle
          </button>
        </div>
      </div>

      <div className="bg-white p-4 rounded-xl shadow-xs border border-slate-200 grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="relative md:col-span-2">
          <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">🔍</span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search bundles by key, name, description, tag, itemId..."
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
          />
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
        <div className="flex items-center text-xs text-slate-500">
          {loadingItems ? (
            <span className="animate-pulse">Loading item definitions...</span>
          ) : (
            <span>
              Item definitions (this title): <span className="font-semibold text-slate-700">{itemDefs.length}</span>
            </span>
          )}
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
        {loadingBundles ? (
          <div className="py-16 text-center text-slate-400 animate-pulse">Loading bundles...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Bundle</th>
                  <th className="py-3 px-4">Tags</th>
                  <th className="py-3 px-4">Items</th>
                  <th className="py-3 px-4">Version</th>
                  <th className="py-3 px-4">Updated At</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-400">
                      No bundles found.
                    </td>
                  </tr>
                ) : (
                  filtered.map((b) => {
                    const missing = b.items.filter((it) => !itemDefByItemId.has(it.itemId)).length;
                    return (
                      <tr key={b.id} className="hover:bg-blue-50/40 transition group">
                        <td className="py-3.5 px-4 align-top">
                          <div className="font-bold text-slate-900 text-base group-hover:text-blue-600 transition">
                            {b.name}
                          </div>
                          <div className="text-xs font-mono text-slate-500 mt-0.5">
                            key: <span className="text-slate-700">{b.bundleKey}</span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-400 mt-0.5">{b.id}</div>
                          <div className="text-xs text-slate-500 mt-1 max-w-xl line-clamp-2">
                            {b.description || <span className="text-slate-300">(no description)</span>}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          <div className="flex flex-wrap gap-1 max-w-xs">
                            {b.tags.length === 0 ? (
                              <span className="text-xs text-slate-300">-</span>
                            ) : (
                              b.tags.map((tag) => (
                                <span key={tag} className="px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded text-[10px] font-mono">
                                  #{tag}
                                </span>
                              ))
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          <div className="text-xs text-slate-700 font-medium">
                            {b.items.length} item{b.items.length === 1 ? "" : "s"}
                            {missing > 0 && (
                              <span className="ml-2 text-rose-600 font-semibold">({missing} missing)</span>
                            )}
                          </div>
                          <div className="mt-1 space-y-0.5 max-w-md">
                            {b.items.slice(0, 4).map((it) => {
                              const def = itemDefByItemId.get(it.itemId);
                              return (
                                <div key={it.itemId} className="text-[11px] text-slate-500 font-mono truncate">
                                  <span className={def ? "text-slate-700" : "text-rose-600"}>{it.itemId}</span>
                                  <span className="text-slate-400"> x{it.quantity}</span>
                                  <span className="text-slate-400"> (w:{it.weight})</span>
                                  {def ? <span className="text-slate-400"> — {def.name}</span> : <span className="text-rose-500"> — not found</span>}
                                </div>
                              );
                            })}
                            {b.items.length > 4 && <div className="text-[11px] text-slate-400">+{b.items.length - 4} more</div>}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 align-top text-xs font-mono text-slate-600">v{b.version}</td>
                        <td className="py-3.5 px-4 align-top text-xs font-mono text-slate-500">{formatEpochMs(b.updatedAt)}</td>
                        <td className="py-3.5 px-4 align-top text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={() => openEdit(b)}
                              className="px-3 py-1.5 bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 rounded-lg text-xs font-medium transition"
                            >
                              Edit
                            </button>
                            {deletingId === b.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  onClick={() => handleDelete(b.id)}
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
                                onClick={() => setDeletingId(b.id)}
                                className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 rounded-lg text-xs font-medium transition"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {(isAdding || editing) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl overflow-hidden border border-slate-200 flex flex-col max-h-[92vh]">
            <div className="bg-slate-900 text-white px-6 py-4 flex justify-between items-center">
              <div>
                <h3 className="text-lg font-bold">
                  {isAdding ? "Add New Bundle" : `Edit Bundle: ${editing?.name}`}
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Same-title item definitions only. Quantity is validated against maxStack. Weight is relative (drop/gacha).
                </p>
              </div>
              <button onClick={closeModal} className="text-slate-400 hover:text-white text-lg p-1 rounded-lg transition">
                ✕
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-5 flex-1">
              {formErrors.length > 0 && (
                <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-sm">
                  <div className="font-bold mb-1">Please fix the following:</div>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {formErrors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Bundle Key (Unique)</label>
                  <input
                    type="text"
                    value={form.bundleKey}
                    onChange={(e) => setForm({ ...form, bundleKey: e.target.value })}
                    placeholder="e.g. drop_goblin_normal"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Bundle Name</label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Goblin Drop Table"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Description</label>
                  <textarea
                    rows={2}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder="What this bundle is used for (reward, drop table, gacha pool, etc.)"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Tags (comma-separated)</label>
                  <input
                    type="text"
                    value={tagInput}
                    onChange={(e) => {
                      setTagInput(e.target.value);
                      const tags = e.target.value.split(",").map((t) => t.trim()).filter(Boolean);
                      setForm({ ...form, tags });
                    }}
                    placeholder="drop, goblin, stage1"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono"
                  />
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-slate-800">Bundle Items</div>
                    <div className="text-[11px] text-slate-500">
                      quantity: 1..maxStack (or unlimited when maxStack is null). weight: relative integer (&gt;= 1).
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-xs text-slate-500">
                      Total weight: <span className="font-semibold text-slate-700">{totalWeight}</span>
                    </div>
                    <button
                      type="button"
                      onClick={openPicker}
                      className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition shadow-sm"
                    >
                      + Add Items
                    </button>
                  </div>
                </div>

                <div className="p-4 space-y-3">
                  <div className="text-[11px] text-slate-500">
                    Item definitions are loaded from the selected title only. Use "Add Items" to search by itemId / name / category / type / tag.
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                          <th className="py-2 pr-2">Item (itemId)</th>
                          <th className="py-2 pr-2 w-28">Quantity</th>
                          <th className="py-2 pr-2 w-28">Weight</th>
                          <th className="py-2 pr-2 w-28">Chance</th>
                          <th className="py-2 pr-2 w-44">Limit</th>
                          <th className="py-2 w-20 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {form.items.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-sm text-slate-400">
                              No items in this bundle yet. Click "Add Items" to select item definitions.
                            </td>
                          </tr>
                        ) : (
                          form.items.map((row, idx) => {
                            const def = itemDefByItemId.get(row.itemId);
                            const overMax = def != null && def.maxStack !== null && row.quantity > def.maxStack;
                            const invalidQty = !Number.isInteger(row.quantity) || row.quantity < 1;
                            const invalidWeight = !Number.isInteger(row.weight) || row.weight < 1;
                            const pct = totalWeight > 0 ? (row.weight / totalWeight) * 100 : 0;
                            return (
                              <tr key={`${row.itemId}-${idx}`} className="align-top">
                                <td className="py-2 pr-2">
                                  <div className="flex items-center gap-2">
                                    <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                                      {def?.iconUrl ? (
                                        <img src={def.iconUrl} alt={def.name} className="w-full h-full object-fill" onError={(e) => { (e.target as HTMLElement).style.display = "none"; }} />
                                      ) : (
                                        <span className="text-[8px] font-bold text-slate-400">NO IMG</span>
                                      )}
                                    </div>
                                    <div className="min-w-0">
                                      <div className={`text-sm font-mono truncate ${def ? "text-slate-800" : "text-rose-700"}`}>{row.itemId}</div>
                                      <div className="text-[11px] text-slate-500 truncate">{def ? def.name : "Item definition not found (same title)"}</div>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-2 pr-2">
                                  <input
                                    type="number"
                                    min={1}
                                    step={1}
                                    value={row.quantity}
                                    onChange={(e) => setItemAt(idx, { quantity: Number(e.target.value) })}
                                    className={`w-full px-2 py-1.5 bg-white border rounded-lg text-sm font-mono text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 ${overMax || invalidQty ? "border-rose-400 bg-rose-50" : "border-slate-200"}`}
                                  />
                                  {overMax && <div className="text-[10px] text-rose-600 mt-1">exceeds maxStack ({def?.maxStack})</div>}
                                  {invalidQty && <div className="text-[10px] text-rose-600 mt-1">must be integer &gt;= 1</div>}
                                </td>
                                <td className="py-2 pr-2">
                                  <input
                                    type="number"
                                    min={1}
                                    step={1}
                                    value={row.weight}
                                    onChange={(e) => setItemAt(idx, { weight: Number(e.target.value) })}
                                    className={`w-full px-2 py-1.5 bg-white border rounded-lg text-sm font-mono text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 ${invalidWeight ? "border-rose-400 bg-rose-50" : "border-slate-200"}`}
                                  />
                                  {invalidWeight && <div className="text-[10px] text-rose-600 mt-1">must be integer &gt;= 1</div>}
                                </td>
                                <td className="py-2 pr-2 text-xs font-mono text-slate-600 pt-3">
                                  {totalWeight > 0 ? `${pct.toFixed(1)}%` : "-"}
                                </td>
                                <td className="py-2 pr-2 text-xs text-slate-600 pt-3">
                                  {def ? (def.maxStack === null ? <span className="text-slate-400">∞ (unlimited)</span> : <span>max {def.maxStack}</span>) : <span className="text-rose-500">unknown</span>}
                                  {def && <span className="ml-2 text-slate-400">[{def.itemType}]</span>}
                                </td>
                                <td className="py-2 text-right pt-2">
                                  <button
                                    type="button"
                                    onClick={() => removeItemAt(idx)}
                                    className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 rounded-lg text-xs font-medium transition"
                                  >
                                    Remove
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
                    <div>💡 <span className="font-semibold">quantity</span>: number of units to grant/drop (validated against item maxStack on server too).</div>
                    <div>💡 <span className="font-semibold">weight</span>: relative selection weight for drop/gacha tables. For fixed reward bundles, leave as 1.</div>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex justify-end gap-3">
                <button type="button" onClick={closeModal} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-semibold transition">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white rounded-xl text-sm font-semibold transition shadow-sm">
                  {saving ? "Saving..." : (isAdding ? "Create Bundle" : "Save Changes")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {pickerOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl overflow-hidden border border-slate-200 flex flex-col max-h-[90vh]">
            <div className="bg-slate-800 text-white px-6 py-4 flex justify-between items-center">
              <div>
                <h3 className="text-lg font-bold">Select Item Definitions</h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Same title only: <span className="font-semibold text-white">{titleName}</span> ({titleId}). Search by itemId / name / description / category / type / tag.
                </p>
              </div>
              <button onClick={() => setPickerOpen(false)} className="text-slate-400 hover:text-white text-lg p-1 rounded-lg transition">
                ✕
              </button>
            </div>

            <div className="p-4 border-b border-slate-200 space-y-3 bg-slate-50">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="md:col-span-2 relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">🔍</span>
                  <input
                    type="text"
                    value={pickerQuery}
                    onChange={(e) => setPickerQuery(e.target.value)}
                    placeholder="Search by itemId, name, description, category, type, tag..."
                    className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
                <div>
                  <select
                    value={pickerType}
                    onChange={(e) => setPickerType(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  >
                    <option value="all">All Types</option>
                    {pickerTypes.map((v) => (
                      <option key={v} value={v}>{v}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <select
                    value={pickerCategory}
                    onChange={(e) => setPickerCategory(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  >
                    <option value="all">All Categories</option>
                    {pickerCategories.map((v) => (
                      <option key={v} value={v}>{v}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
                <div className="flex items-center gap-2 sm:w-72">
                  <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Tag:</span>
                  <select
                    value={pickerTag}
                    onChange={(e) => setPickerTag(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  >
                    <option value="all">All Tags</option>
                    {pickerTags.map((v) => (
                      <option key={v} value={v}>#{v}</option>
                    ))}
                  </select>
                </div>
                <div className="text-xs text-slate-500">
                  Matches: <span className="font-semibold text-slate-700">{pickerResults.length}</span>
                  {pickerResults.length > PICKER_PAGE_SIZE && (
                    <span className="ml-2 text-amber-700">(showing first {PICKER_PAGE_SIZE} — refine search)</span>
                  )}
                  <span className="ml-3">Selected: <span className="font-semibold text-blue-700">{pickerSelected.size}</span></span>
                </div>
              </div>
            </div>

            <div className="overflow-auto flex-1">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-white z-10">
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-2 px-4 w-12">
                      <input
                        type="checkbox"
                        checked={pickerVisible.length > 0 && pickerVisible.every((d) => pickerSelected.has(d.itemId))}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setPickerSelected((prev) => {
                            const next = new Set(prev);
                            for (const d of pickerVisible) {
                              if (checked) next.add(d.itemId);
                              else next.delete(d.itemId);
                            }
                            return next;
                          });
                        }}
                        aria-label="Select all visible"
                      />
                    </th>
                    <th className="py-2 px-2">Item</th>
                    <th className="py-2 px-2">Type</th>
                    <th className="py-2 px-2">Category</th>
                    <th className="py-2 px-2">Tags</th>
                    <th className="py-2 px-2">Max Stack</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {loadingItems ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-400 animate-pulse">Loading item definitions...</td>
                    </tr>
                  ) : pickerVisible.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-400">
                        No item definitions found (same title, not already added).
                      </td>
                    </tr>
                  ) : (
                    pickerVisible.map((d) => {
                      const checked = pickerSelected.has(d.itemId);
                      return (
                        <tr
                          key={d.itemId}
                          className={`cursor-pointer transition ${checked ? "bg-blue-50" : "hover:bg-slate-50"}`}
                          onClick={() => togglePickerSelect(d.itemId)}
                        >
                          <td className="py-2 px-4" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => togglePickerSelect(d.itemId)}
                              aria-label={`Select ${d.itemId}`}
                            />
                          </td>
                          <td className="py-2 px-2">
                            <div className="flex items-center gap-2">
                              <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                                {d.iconUrl ? (
                                  <img src={d.iconUrl} alt={d.name} className="w-full h-full object-fill" onError={(e) => { (e.target as HTMLElement).style.display = "none"; }} />
                                ) : (
                                  <span className="text-[8px] font-bold text-slate-400">NO IMG</span>
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-slate-800 truncate">{d.name}</div>
                                <div className="text-[11px] font-mono text-slate-500 truncate">{d.itemId}</div>
                              </div>
                            </div>
                          </td>
                          <td className="py-2 px-2">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">
                              {d.itemType}
                            </span>
                          </td>
                          <td className="py-2 px-2 text-xs text-slate-700">{d.category || "-"}</td>
                          <td className="py-2 px-2">
                            <div className="flex flex-wrap gap-1 max-w-xs">
                              {(d.tags || []).slice(0, 5).map((tag) => (
                                <span key={tag} className="px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded text-[10px] font-mono">#{tag}</span>
                              ))}
                              {(d.tags || []).length > 5 && (
                                <span className="text-[10px] text-slate-400">+{(d.tags || []).length - 5}</span>
                              )}
                            </div>
                          </td>
                          <td className="py-2 px-2 text-xs font-mono text-slate-600">
                            {d.maxStack === null ? <span className="text-slate-400">∞</span> : d.maxStack}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-white flex flex-col sm:flex-row justify-between items-center gap-3">
              <div className="text-[11px] text-slate-500">
                Only item definitions belonging to this title are listed. Already-added items are hidden.
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-semibold transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={addPickedItems}
                  disabled={pickerSelected.size === 0}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:text-slate-500 text-white rounded-xl text-sm font-semibold transition shadow-sm"
                >
                  Add Selected ({pickerSelected.size})
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
