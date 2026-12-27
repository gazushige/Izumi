import { useEffect, useMemo, useState } from "react";
import type { Dict } from "../../types";

type BalancePolicy = "free_first" | "paid_only" | "free_only";

type CurrencyDefinition = {
  id: string;
  titleId: string;
  currencyCode: string;
  name: string;
  description: string;
  balancePolicy: BalancePolicy;
  iconUrl: string | null;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
};

type Props = { dict: Dict; titleId: string; titleName: string };

const BALANCE_POLICY_OPTIONS: { value: BalancePolicy; label: string; note: string }[] = [
  { value: "free_first", label: "Free then Paid", note: "Has paid/free pools. Consumption is fixed: free first, then paid." },
  { value: "paid_only", label: "Paid only", note: "Paid pool only (e.g. paid-only currency)." },
  { value: "free_only", label: "Free only", note: "Free pool only (e.g. reward/ticket currency)." },
];

function policyBadgeClass(policy: BalancePolicy): string {
  switch (policy) {
    case "free_first": return "bg-blue-100 text-blue-800 border-blue-200";
    case "paid_only": return "bg-amber-100 text-amber-800 border-amber-200";
    case "free_only": return "bg-emerald-100 text-emerald-800 border-emerald-200";
    default: return "bg-slate-100 text-slate-700 border-slate-200";
  }
}
function policyLabel(policy: BalancePolicy): string {
  return BALANCE_POLICY_OPTIONS.find((o) => o.value === policy)?.label ?? policy;
}

export function EconomyView({ titleId, titleName }: Props) {
  const [currencies, setCurrencies] = useState<CurrencyDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [policyFilter, setPolicyFilter] = useState<"all" | BalancePolicy>("all");
  const [isAdding, setIsAdding] = useState(false);
  const [editing, setEditing] = useState<CurrencyDefinition | null>(null);
  const [form, setForm] = useState({ currencyCode: "", name: "", description: "", balancePolicy: "free_first" as BalancePolicy, iconUrl: "", isActive: true });
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [notification, setNotification] = useState<string | null>(null);
  const showToast = (msg: string) => { setNotification(msg); setTimeout(() => setNotification(null), 3000); };

  const fetchCurrencies = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/currency/${titleId}`);
      const data = await res.json() as any;
      setCurrencies(res.ok && data.success && Array.isArray(data.currencies) ? data.currencies : []);
    } catch { setCurrencies([]); }
    finally { setLoading(false); }
  };
  useEffect(() => { fetchCurrencies(); }, [titleId]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return currencies.filter((c) => {
      const matchesSearch = !q || c.currencyCode.toLowerCase().includes(q) || c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q);
      const matchesPolicy = policyFilter === "all" || c.balancePolicy === policyFilter;
      return matchesSearch && matchesPolicy;
    });
  }, [currencies, searchQuery, policyFilter]);

  const openAdd = () => { setForm({ currencyCode: "", name: "", description: "", balancePolicy: "free_first", iconUrl: "", isActive: true }); setFormErrors([]); setEditing(null); setIsAdding(true); };
  const openEdit = (c: CurrencyDefinition) => { setForm({ currencyCode: c.currencyCode, name: c.name, description: c.description, balancePolicy: c.balancePolicy, iconUrl: c.iconUrl ?? "", isActive: c.isActive }); setFormErrors([]); setEditing(c); setIsAdding(false); };
  const closeModal = () => { setIsAdding(false); setEditing(null); setFormErrors([]); };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: string[] = [];
    if (!form.currencyCode.trim()) errs.push("Currency code is required.");
    if (!form.name.trim()) errs.push("Name is required.");
    if (errs.length) { setFormErrors(errs); return; }
    setSaving(true);
    try {
      const payload = { currencyCode: form.currencyCode.trim(), name: form.name.trim(), description: form.description.trim(), balancePolicy: form.balancePolicy, iconUrl: form.iconUrl.trim() || null, isActive: form.isActive };
      const url = isAdding ? `/api/admin/currency/${titleId}` : `/api/admin/currency/${editing!.id}`;
      const method = isAdding ? "POST" : "PUT";
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await res.json() as any;
      if (!res.ok || !data.success) throw new Error(data.error || "Save failed");
      showToast(isAdding ? `Currency "${payload.name}" created.` : `Currency "${payload.name}" updated.`);
      closeModal();
      await fetchCurrencies();
    } catch (err: any) { showToast(`Error: ${err.message}`); } finally { setSaving(false); }
  };

  const handleDelete = async (id: string) => {
    const target = currencies.find((c) => c.id === id);
    try {
      const res = await fetch(`/api/admin/currency/${id}`, { method: "DELETE" });
      const data = await res.json() as any;
      if (!res.ok || !data.success) throw new Error(data.error || "Delete failed");
      setDeletingId(null);
      showToast(`Currency "${target?.name ?? id}" deleted.`);
      await fetchCurrencies();
    } catch (err: any) { showToast(`Error: ${err.message}`); }
  };

  return (
    <div className="space-y-6">
      {notification && <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-700 flex items-center space-x-2"><span className="text-emerald-400">OK</span><span className="text-sm font-medium">{notification}</span></div>}

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-2xl shadow-xs border border-slate-200">
        <div>
          <div className="flex items-center space-x-2"><span className="text-2xl">💰</span><h1 className="text-xl font-bold text-slate-800">Currency Definitions</h1></div>
          <p className="text-sm text-slate-500 mt-1">Active Title: <span className="font-semibold text-slate-700">{titleName}</span> ({titleId}) · Register game-economy currency definitions.</p>
          <p className="text-[11px] text-slate-500 mt-1">Game currencies only (not real-world currencies). One currency code can have paid/free pools. Consumption is fixed: free then paid (or paid-only / free-only by policy). Balances/transaction logs are account-scoped (not managed here).</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-xs text-slate-500">Total: <span className="font-semibold text-slate-700">{currencies.length}</span></div>
          <button onClick={fetchCurrencies} className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium transition">Refresh</button>
          <button onClick={openAdd} className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition shadow-sm flex items-center gap-2"><span>+</span> Add Currency</button>
        </div>
      </div>

      <div className="bg-white p-4 rounded-xl shadow-xs border border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="relative md:col-span-2"><span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">🔍</span><input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search by code, name, description..." className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition" /></div>
        <div className="flex items-center gap-2"><span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Policy:</span><select value={policyFilter} onChange={(e) => setPolicyFilter(e.target.value as "all" | BalancePolicy)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"><option value="all">All Policies</option>{BALANCE_POLICY_OPTIONS.map((o) => (<option key={o.value} value={o.value}>{o.label}</option>))}</select></div>
      </div>

      <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead><tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider"><th className="py-3 px-4">Currency</th><th className="py-3 px-4">Code</th><th className="py-3 px-4">Balance Policy</th><th className="py-3 px-4">Status</th><th className="py-3 px-4 text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (<tr><td colSpan={5} className="py-10 text-center text-slate-400 animate-pulse">Loading...</td></tr>) : filtered.length === 0 ? (<tr><td colSpan={5} className="py-12 text-center text-slate-400">No currencies found.</td></tr>) : filtered.map((c) => (
                <tr key={c.id} className="hover:bg-blue-50/40 transition group">
                  <td className="py-3.5 px-4 align-top"><div className="flex items-center gap-3"><div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">{c.iconUrl ? <img src={c.iconUrl} alt={c.name} className="w-full h-full object-fill" onError={(e) => { (e.target as HTMLElement).style.display = "none"; }} /> : <span className="text-sm">🪙</span>}</div><div className="min-w-0"><div className="font-bold text-slate-900 group-hover:text-blue-600 transition">{c.name}</div><div className="text-[11px] font-mono text-slate-400 mt-0.5">id: {c.id}</div><div className="text-xs text-slate-500 mt-1 max-w-md line-clamp-2">{c.description || <span className="text-slate-300">(no description)</span>}</div></div></div></td>
                  <td className="py-3.5 px-4 align-top"><span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 text-xs font-semibold font-mono">{c.currencyCode}</span></td>
                  <td className="py-3.5 px-4 align-top"><span className={`inline-flex items-center px-2.5 py-1 rounded-full border text-[11px] font-bold ${policyBadgeClass(c.balancePolicy)}`}>{policyLabel(c.balancePolicy)}</span></td>
                  <td className="py-3.5 px-4 align-top">{c.isActive ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />Active</span> : <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400"><span className="w-1.5 h-1.5 rounded-full bg-slate-300" />Inactive</span>}</td>
                  <td className="py-3.5 px-4 align-top text-right"><div className="flex items-center justify-end gap-2"><button onClick={() => openEdit(c)} className="px-3 py-1.5 bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 rounded-lg text-xs font-medium transition">Edit</button>{deletingId === c.id ? (<div className="flex items-center gap-1"><button onClick={() => handleDelete(c.id)} className="px-2 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold transition">Confirm</button><button onClick={() => setDeletingId(null)} className="px-2 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-xs transition">Cancel</button></div>) : (<button onClick={() => setDeletingId(c.id)} className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 rounded-lg text-xs font-medium transition">Delete</button>)}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {(isAdding || editing) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200 flex flex-col max-h-[92vh]">
            <div className="bg-slate-900 text-white px-6 py-4 flex justify-between items-center"><div><h3 className="text-lg font-bold">{isAdding ? "Add Currency Definition" : `Edit Currency: ${editing?.name}`}</h3><p className="text-xs text-slate-300 mt-0.5">Define a game-economy currency (not real-world currency).</p></div><button onClick={closeModal} className="text-slate-400 hover:text-white text-lg p-1 rounded-lg transition">✕</button></div>
            <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-5 flex-1">
              {formErrors.length > 0 && <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-sm"><div className="font-bold mb-1">Please fix the following:</div><ul className="list-disc pl-5 space-y-0.5">{formErrors.map((err, i) => <li key={i}>{err}</li>)}</ul></div>}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><label className="block text-xs font-bold text-slate-700 uppercase mb-1">Currency Code (Unique)</label><input type="text" value={form.currencyCode} onChange={(e) => setForm({ ...form, currencyCode: e.target.value })} placeholder="e.g. GEM / EVENT_TICKET" className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono" /></div>
                <div><label className="block text-xs font-bold text-slate-700 uppercase mb-1">Name</label><input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Gem" className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-semibold" /></div>
              </div>
              <div><label className="block text-xs font-bold text-slate-700 uppercase mb-1">Description</label><textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="What this currency is used for..." className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" /></div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><label className="block text-xs font-bold text-slate-700 uppercase mb-1">Balance Policy</label><select value={form.balancePolicy} onChange={(e) => setForm({ ...form, balancePolicy: e.target.value as BalancePolicy })} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500">{BALANCE_POLICY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select><p className="text-[11px] text-slate-500 mt-1">{BALANCE_POLICY_OPTIONS.find((o) => o.value === form.balancePolicy)?.note}</p></div>
                <div><label className="block text-xs font-bold text-slate-700 uppercase mb-1">Icon URL (optional)</label><input type="text" value={form.iconUrl} onChange={(e) => setForm({ ...form, iconUrl: e.target.value })} placeholder="https://..." className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono" /></div>
              </div>
              <div className="flex items-center justify-between gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4"><div><div className="text-sm font-semibold text-slate-800">Active</div><div className="text-[11px] text-slate-500">Inactive definitions can be hidden from new operations.</div></div><button type="button" onClick={() => setForm({ ...form, isActive: !form.isActive })} className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${form.isActive ? "bg-emerald-500" : "bg-slate-300"}`} aria-pressed={form.isActive}><span className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${form.isActive ? "translate-x-6" : "translate-x-1"}`} /></button></div>
              <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1"><div>💡 This screen registers <span className="font-semibold">definitions only</span>. Player balances and transaction logs belong to player accounts (not defined here).</div><div>💡 Consumption order is fixed: <span className="font-semibold">free → paid</span>. Paid/free pools are separated in balance and ledger records.</div><div>💡 For now gacha is intended to use <span className="font-semibold">free_only</span> currencies.</div></div>
              <div className="pt-4 border-t border-slate-200 flex justify-end gap-3"><button type="button" onClick={closeModal} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-semibold transition">Cancel</button><button type="submit" disabled={saving} className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white rounded-xl text-sm font-semibold transition shadow-sm">{saving ? "Saving..." : (isAdding ? "Create Currency" : "Save Changes")}</button></div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
