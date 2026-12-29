import { useEffect, useMemo, useState } from "react";
import { generateKey, KEY_PREFIX } from "../../lib/keys";
import type { Dict } from "../../types";

type GachaPullOption = { count: number; cost: number };
type Gacha = { id: string; titleId: string; gachaKey: string; name: string; description: string; bundleId: string; currencyCode: string; singleCost: number; multiCosts: GachaPullOption[]; pityType: "hard" | "rate_up" | null; pityThreshold: number | null; pityItemId: string | null; pityRateMultiplier: number | null; isActive: boolean };
type Bundle = { id: string; bundleKey: string; name: string; items?: Array<{ itemId: string; quantity: number; weight: number }> };
type Currency = { currencyCode: string; name: string; isActive: boolean; balancePolicy: string };

type Props = { dict: Dict; titleId: string; titleName: string };

export function GachaView({ titleId, titleName }: Props) {
  const [gachas, setGachas] = useState<Gacha[]>([]);
  const [bundles, setBundles] = useState<Bundle[]>([]);
  const [currencies, setCurrencies] = useState<Currency[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [editing, setEditing] = useState<Gacha | null>(null);
  const [form, setForm] = useState({ gachaKey: "", name: "", description: "", bundleId: "", currencyCode: "", singleCost: 0, isActive: true, pityType: "" as "" | "hard" | "rate_up", pityThreshold: 100, pityItemId: "", pityRateMultiplier: 2 });
  const [multiCosts, setMultiCosts] = useState<GachaPullOption[]>([]);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [notification, setNotification] = useState<string | null>(null);
  const showToast = (msg: string) => { setNotification(msg); setTimeout(() => setNotification(null), 3000); };

  const load = async () => {
    setLoading(true);
    try {
      const [gRes, bRes, cRes] = await Promise.all([
        fetch(`/api/admin/gacha/${titleId}`),
        fetch(`/api/admin/bundles/${titleId}`),
        fetch(`/api/admin/currency/${titleId}`),
      ]);
      const [gData, bData, cData] = await Promise.all([gRes.json() as any, bRes.json() as any, cRes.json() as any]);
      setGachas(gRes.ok && gData.success && Array.isArray(gData.gachas) ? gData.gachas : []);
      setBundles(bRes.ok && bData.success && Array.isArray(bData.bundles) ? bData.bundles : []);
      setCurrencies(cRes.ok && cData.success && Array.isArray(cData.currencies) ? cData.currencies : []);
    } catch { setGachas([]); setBundles([]); setCurrencies([]); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [titleId]);

  const bundleName = (id: string) => bundles.find((b) => b.id === id)?.name ?? id;
  const bundleKey = (id: string) => bundles.find((b) => b.id === id)?.bundleKey ?? "";

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return gachas;
    return gachas.filter((g) => [g.id, g.gachaKey, g.name, g.description, g.bundleId, bundleName(g.bundleId), g.currencyCode].join(" ").toLowerCase().includes(q));
  }, [gachas, searchQuery, bundles]);

  const openAdd = () => { setForm({ gachaKey: generateKey(KEY_PREFIX.gacha), name: "", description: "", bundleId: bundles[0]?.id ?? "", currencyCode: currencies.find(c=>c.isActive)?.currencyCode ?? currencies[0]?.currencyCode ?? "", singleCost: 0, isActive: true, pityType: "", pityThreshold: 100, pityItemId: "", pityRateMultiplier: 2 }); setMultiCosts([{ count: 10, cost: 0 }]); setFormErrors([]); setEditing(null); setIsAdding(true); };
  const openEdit = (g: Gacha) => { setForm({ gachaKey: g.gachaKey, name: g.name, description: g.description, bundleId: g.bundleId, currencyCode: g.currencyCode, singleCost: g.singleCost, isActive: g.isActive, pityType: (g.pityType ?? "") as any, pityThreshold: g.pityThreshold ?? 100, pityItemId: g.pityItemId ?? "", pityRateMultiplier: g.pityRateMultiplier ?? 2 }); setMultiCosts(g.multiCosts.map((m) => ({ ...m }))); setFormErrors([]); setEditing(g); setIsAdding(false); };
  const closeModal = () => { setIsAdding(false); setEditing(null); setFormErrors([]); };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: string[] = [];
    if (!form.gachaKey.trim()) errs.push("gachaKey is required.");
    if (!form.name.trim()) errs.push("Name is required.");
    if (!form.bundleId) errs.push("Bundle is required.");
    if (!form.currencyCode) errs.push("Currency is required.");
    if (!Number.isInteger(Number(form.singleCost)) || Number(form.singleCost) < 0) errs.push("singleCost must be integer >= 0.");
    multiCosts.forEach((m, i) => { if (!Number.isInteger(m.count) || m.count < 2) errs.push(`multiCosts[${i}] count must be >=2`); if (!Number.isInteger(m.cost) || m.cost < 0) errs.push(`multiCosts[${i}] cost must be >=0`); });
    if (form.pityType) {
      if (!Number.isInteger(Number(form.pityThreshold)) || Number(form.pityThreshold) < 1) errs.push("pityThreshold must be integer >= 1.");
      if (!form.pityItemId.trim()) errs.push("pityItemId is required when pity is enabled.");
      if (form.pityType === "rate_up" && (!Number.isInteger(Number(form.pityRateMultiplier)) || Number(form.pityRateMultiplier) < 2)) errs.push("pityRateMultiplier must be integer >= 2 for rate_up.");
    }
    if (errs.length) { setFormErrors(errs); return; }
    setSaving(true);
    try {
      const payload = { gachaKey: form.gachaKey.trim(), name: form.name.trim(), description: form.description.trim(), bundleId: form.bundleId, currencyCode: form.currencyCode, singleCost: Number(form.singleCost), multiCosts: multiCosts.map(m=>({count:Number(m.count), cost:Number(m.cost)})), pityType: form.pityType || null, pityThreshold: form.pityType ? Number(form.pityThreshold) : null, pityItemId: form.pityType ? form.pityItemId.trim() : null, pityRateMultiplier: form.pityType === "rate_up" ? Number(form.pityRateMultiplier) : null, isActive: form.isActive };
      const url = isAdding ? `/api/admin/gacha/${titleId}` : `/api/admin/gacha/${editing!.id}`;
      const method = isAdding ? "POST" : "PUT";
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await res.json() as any;
      if (!res.ok || !data.success) throw new Error(data.error || "Save failed");
      showToast(isAdding ? `Gacha "${payload.name}" created.` : `Gacha "${payload.name}" updated.`);
      closeModal();
      await load();
    } catch (err: any) { showToast(`Error: ${err.message}`); } finally { setSaving(false); }
  };

  const handleDelete = async (id: string) => {
    const target = gachas.find((g) => g.id === id);
    try {
      const res = await fetch(`/api/admin/gacha/${id}`, { method: "DELETE" });
      const data = await res.json() as any;
      if (!res.ok || !data.success) throw new Error(data.error || "Delete failed");
      setDeletingId(null);
      showToast(`Gacha "${target?.name ?? id}" deleted.`);
      await load();
    } catch (err: any) { showToast(`Error: ${err.message}`); }
  };

  const pullOptionsLabel = (g: Gacha) => [{ count: 1, cost: g.singleCost }, ...g.multiCosts].map((o) => `x${o.count} (${o.cost} ${g.currencyCode})`).join(" / ");

  return (
    <div className="space-y-6">
      {notification && <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-700 flex items-center space-x-2"><span className="text-emerald-400">OK</span><span className="text-sm font-medium">{notification}</span></div>}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-2xl shadow-xs border border-slate-200">
        <div>
          <div className="flex items-center space-x-2"><span className="text-2xl">🎰</span><h1 className="text-xl font-bold text-slate-800">Gacha Management</h1></div>
          <p className="text-sm text-slate-500 mt-1">Active Title: <span className="font-semibold text-slate-700">{titleName}</span> ({titleId}) · Configure gacha definitions (server-authoritative draw via API).</p>
          <p className="text-[11px] text-amber-700 mt-1">Note: For now gacha draw is intended for <span className="font-semibold">free_only</span> currencies only.</p>
        </div>
        <div className="flex items-center gap-3"><div className="text-xs text-slate-500">Total: <span className="font-semibold text-slate-700">{gachas.length}</span></div><button onClick={load} className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium transition">Refresh</button><button onClick={openAdd} className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition shadow-sm flex items-center gap-2"><span>+</span> Add Gacha</button></div>
      </div>

      <div className="bg-white p-4 rounded-xl shadow-xs border border-slate-200"><div className="relative max-w-xl"><span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">🔍</span><input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search gachas by id, key, name, bundle..." className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition" /></div></div>

      <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden"><div className="overflow-x-auto"><table className="w-full text-left border-collapse"><thead><tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider"><th className="py-3 px-4">Gacha</th><th className="py-3 px-4">Bundle (Prize List)</th><th className="py-3 px-4">Single Cost</th><th className="py-3 px-4">Multi / Pull Options</th><th className="py-3 px-4">Pity (天井)</th><th className="py-3 px-4 text-right">Actions</th></tr></thead><tbody className="divide-y divide-slate-100 text-sm">{loading ? (<tr><td colSpan={6} className="py-10 text-center text-slate-400 animate-pulse">Loading...</td></tr>) : filtered.length === 0 ? (<tr><td colSpan={6} className="py-12 text-center text-slate-400">No gachas found.</td></tr>) : filtered.map((g) => (
        <tr key={g.id} className="hover:bg-blue-50/40 transition group">
          <td className="py-3.5 px-4 align-top"><div className="font-bold text-slate-900 text-base group-hover:text-blue-600 transition">{g.name}</div><div className="text-[11px] font-mono text-slate-400 mt-0.5">id: {g.id}</div><div className="text-[11px] font-mono text-slate-500 mt-0.5">key: {g.gachaKey}</div><div className="text-xs text-slate-500 mt-1 max-w-md line-clamp-2">{g.description || <span className="text-slate-300">(no description)</span>}</div>{!g.isActive && <div className="text-[11px] text-rose-600 mt-1 font-semibold">Inactive</div>}</td>
          <td className="py-3.5 px-4 align-top"><div className="text-sm font-medium text-slate-800">{bundleName(g.bundleId)}</div><div className="text-[11px] font-mono text-slate-500 mt-0.5">{bundleKey(g.bundleId) || g.bundleId}</div></td>
          <td className="py-3.5 px-4 align-top"><span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 text-xs font-semibold font-mono">{g.singleCost} {g.currencyCode}</span><div className="text-[11px] text-slate-400 mt-1">per 1 pull</div></td>
          <td className="py-3.5 px-4 align-top">{g.multiCosts.length === 0 ? <span className="text-xs text-slate-300">-</span> : <div className="flex flex-wrap gap-1.5">{g.multiCosts.map((m) => <span key={m.count} className="inline-flex items-center px-2 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-100 text-[11px] font-semibold font-mono">x{m.count} = {m.cost} {g.currencyCode}</span>)}</div>}<div className="text-[11px] text-slate-400 mt-2 max-w-sm">{pullOptionsLabel(g)}</div></td>
          <td className="py-3.5 px-4 align-top">{!g.pityType ? <span className="text-xs text-slate-300">-</span> : <div className="text-xs text-slate-700 space-y-1"><div><span className="font-semibold">{g.pityType === "hard" ? "Hard (確定)" : "Rate-up (倍率UP)"}</span></div><div className="text-[11px] text-slate-500">threshold: <span className="font-mono">{g.pityThreshold}</span></div><div className="text-[11px] text-slate-500">item: <span className="font-mono">{g.pityItemId}</span></div>{g.pityType === "rate_up" && <div className="text-[11px] text-slate-500">multiplier: <span className="font-mono">x{g.pityRateMultiplier}</span></div>}</div>}</td>
          <td className="py-3.5 px-4 align-top text-right"><div className="flex items-center justify-end gap-2"><button onClick={() => openEdit(g)} className="px-3 py-1.5 bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 rounded-lg text-xs font-medium transition">Edit</button>{deletingId === g.id ? (<div className="flex items-center gap-1"><button onClick={() => handleDelete(g.id)} className="px-2 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold transition">Confirm</button><button onClick={() => setDeletingId(null)} className="px-2 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-xs transition">Cancel</button></div>) : (<button onClick={() => setDeletingId(g.id)} className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 rounded-lg text-xs font-medium transition">Delete</button>)}</div></td>
        </tr>
      ))}</tbody></table></div></div>

      {(isAdding || editing) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden border border-slate-200 flex flex-col max-h-[92vh]">
            <div className="bg-slate-900 text-white px-6 py-4 flex justify-between items-center"><div><h3 className="text-lg font-bold">{isAdding ? "Add New Gacha" : `Edit Gacha: ${editing?.name}`}</h3><p className="text-xs text-slate-300 mt-0.5">Fields: gachaKey(id), name, description, bundle(prize list), single_cost, multi_cost.</p></div><button onClick={closeModal} className="text-slate-400 hover:text-white text-lg p-1 rounded-lg transition">✕</button></div>
            <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-5 flex-1">
              {formErrors.length > 0 && <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-sm"><div className="font-bold mb-1">Please fix the following:</div><ul className="list-disc pl-5 space-y-0.5">{formErrors.map((err, i) => <li key={i}>{err}</li>)}</ul></div>}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><label className="block text-xs font-bold text-slate-700 uppercase mb-1">Gacha Key (Unique)</label><input type="text" value={form.gachaKey} onChange={(e) => setForm({ ...form, gachaKey: e.target.value })} placeholder="e.g. beginner_gacha" className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono" /></div>
                <div><label className="block text-xs font-bold text-slate-700 uppercase mb-1">Name</label><input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Beginner Gacha" className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-semibold" /></div>
              </div>
              <div><label className="block text-xs font-bold text-slate-700 uppercase mb-1">Description</label><textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Describe this gacha..." className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" /></div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><label className="block text-xs font-bold text-slate-700 uppercase mb-1">Bundle (Prize List)</label><select value={form.bundleId} onChange={(e) => setForm({ ...form, bundleId: e.target.value })} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"><option value="">Select bundle...</option>{bundles.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.bundleKey})</option>)}{form.bundleId && !bundles.some(b=>b.id===form.bundleId) && <option value={form.bundleId}>{form.bundleId} (missing)</option>}</select></div>
                <div><label className="block text-xs font-bold text-slate-700 uppercase mb-1">Currency Code</label><select value={form.currencyCode} onChange={(e) => setForm({ ...form, currencyCode: e.target.value })} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"><option value="">Select currency...</option>{currencies.map((c) => <option key={c.currencyCode} value={c.currencyCode}>{c.name} ({c.currencyCode}){c.isActive ? "" : " [inactive]"}</option>)}{form.currencyCode && !currencies.some(c=>c.currencyCode===form.currencyCode) && <option value={form.currencyCode}>{form.currencyCode} (unregistered)</option>}</select><p className="text-[11px] text-slate-500 mt-1">For now gacha draw API accepts free_only currencies only.</p></div>
              </div>
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-slate-50 px-4 py-3 border-b border-slate-200"><div className="text-sm font-bold text-slate-800">Pull Costs</div><div className="text-[11px] text-slate-500">Single pull cost and optional multi-pull options (e.g. x10).</div></div>
                <div className="p-4 space-y-4">
                  <div className="max-w-xs"><label className="block text-xs font-bold text-slate-700 uppercase mb-1">Single Cost (x1)</label><div className="flex items-center gap-2"><input type="number" min={0} step={1} value={form.singleCost} onChange={(e) => setForm({ ...form, singleCost: Number(e.target.value) })} className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono" /><span className="text-xs font-mono text-slate-500 whitespace-nowrap">{form.currencyCode || "currency"}</span></div></div>
                  <div>
                    <div className="flex items-center justify-between gap-3 mb-2"><div><label className="block text-xs font-bold text-slate-700 uppercase">Multi Costs (optional)</label><p className="text-[11px] text-slate-500">Add options like 5-pull or 10-pull.</p></div><button type="button" onClick={() => setMultiCosts((p) => [...p, { count: 10, cost: 0 }])} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition">+ Add Option</button></div>
                    <div className="space-y-2">{multiCosts.length === 0 ? <div className="text-sm text-slate-400 bg-slate-50 border border-slate-200 rounded-lg p-3">No multi-pull options. (Single pull only)</div> : multiCosts.map((m, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-end bg-slate-50 border border-slate-200 rounded-lg p-3">
                        <div className="col-span-4 sm:col-span-3"><label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Count</label><div className="flex items-center gap-1"><span className="text-xs text-slate-500 font-mono">x</span><input type="number" min={2} step={1} value={m.count} onChange={(e) => setMultiCosts((p) => p.map((x,i)=> i===idx ? {...x, count:Number(e.target.value)} : x))} className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-sm font-mono text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" /></div></div>
                        <div className="col-span-5 sm:col-span-5"><label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Cost</label><div className="flex items-center gap-2"><input type="number" min={0} step={1} value={m.cost} onChange={(e) => setMultiCosts((p) => p.map((x,i)=> i===idx ? {...x, cost:Number(e.target.value)} : x))} className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-sm font-mono text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" /><span className="text-[11px] font-mono text-slate-500 whitespace-nowrap">{form.currencyCode || "currency"}</span></div></div>
                        <div className="col-span-3 sm:col-span-4 flex justify-end"><button type="button" onClick={() => setMultiCosts((p) => p.filter((_,i)=>i!==idx))} className="px-3 py-1.5 bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 rounded-lg text-xs font-medium transition">Remove</button></div>
                      </div>
                    ))}</div>
                  </div>
                </div>
              </div>
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-slate-50 px-4 py-3 border-b border-slate-200"><div className="text-sm font-bold text-slate-800">Pity (天井)</div><div className="text-[11px] text-slate-500">Optional. `hard`: guarantee pity item at threshold. `rate_up`: boost pity item's weight at/after threshold until it is drawn.</div></div>
                <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Pity Type</label>
                    <select value={form.pityType} onChange={(e) => setForm({ ...form, pityType: e.target.value as any })} className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500">
                      <option value="">(none)</option>
                      <option value="hard">hard (確定)</option>
                      <option value="rate_up">rate_up (倍率UP)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Pity Threshold (pulls)</label>
                    <input type="number" min={1} step={1} disabled={!form.pityType} value={form.pityThreshold} onChange={(e) => setForm({ ...form, pityThreshold: Number(e.target.value) })} className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono disabled:bg-slate-100" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Pity Item ID (bundle item)</label>
                    <input type="text" disabled={!form.pityType} value={form.pityItemId} onChange={(e) => setForm({ ...form, pityItemId: e.target.value })} placeholder="e.g. sr_ticket" className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono disabled:bg-slate-100" />
                    <p className="text-[11px] text-slate-500 mt-1">Must match an itemId in the selected bundle.</p>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Rate Multiplier (rate_up only)</label>
                    <input type="number" min={2} step={1} disabled={form.pityType !== "rate_up"} value={form.pityRateMultiplier} onChange={(e) => setForm({ ...form, pityRateMultiplier: Number(e.target.value) })} className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono disabled:bg-slate-100" />
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4"><div><div className="text-sm font-semibold text-slate-800">Active</div><div className="text-[11px] text-slate-500">Inactive gachas cannot be drawn.</div></div><button type="button" onClick={() => setForm({ ...form, isActive: !form.isActive })} className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${form.isActive ? "bg-emerald-500" : "bg-slate-300"}`} aria-pressed={form.isActive}><span className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${form.isActive ? "translate-x-6" : "translate-x-1"}`} /></button></div>
              <div className="pt-4 border-t border-slate-200 flex justify-end gap-3"><button type="button" onClick={closeModal} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-semibold transition">Cancel</button><button type="submit" disabled={saving} className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white rounded-xl text-sm font-semibold transition shadow-sm">{saving ? "Saving..." : (isAdding ? "Create Gacha" : "Save Changes")}</button></div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
