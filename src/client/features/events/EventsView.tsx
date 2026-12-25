import { useState } from "react";
import type { Dict } from "../../types";

type EventSource = "server" | "client" | "system";
type EventStatus = "active" | "draft" | "disabled";
type EventCategory = "session" | "progression" | "economy" | "social" | "custom";
type PayloadFieldType = "string" | "number" | "boolean" | "object";

interface PayloadField {
  id: string;
  name: string;
  type: PayloadFieldType;
  required: boolean;
  description: string;
}

interface EventDefinition {
  id: string;
  eventKey: string;
  name: string;
  description: string;
  category: EventCategory;
  source: EventSource;
  status: EventStatus;
  triggerDescription: string;
  payloadFields: PayloadField[];
  metricCount: boolean;
  metricUniquePlayers: boolean;
  metricSumField: string;
  useForRetention: boolean;
  useForChurn: boolean;
  version: number;
  updatedAt: string;
}

const CATEGORY_OPTIONS: EventCategory[] = ["session", "progression", "economy", "social", "custom"];
const SOURCE_OPTIONS: EventSource[] = ["server", "client", "system"];
const STATUS_OPTIONS: EventStatus[] = ["active", "draft", "disabled"];
const FIELD_TYPE_OPTIONS: PayloadFieldType[] = ["string", "number", "boolean", "object"];

function nowLabel(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

const INITIAL_EVENTS: EventDefinition[] = [
  {
    id: "evt_001",
    eventKey: "session_start",
    name: "Session Start",
    description: "プレイヤーがセッションを開始したときに記録する標準イベント。",
    category: "session",
    source: "server",
    status: "active",
    triggerDescription: "認証済みプレイヤーのセッション開始API成功時にサーバーで記録する。",
    payloadFields: [
      { id: "pf_1", name: "platform", type: "string", required: false, description: "ios/android/web など" },
      { id: "pf_2", name: "app_version", type: "string", required: false, description: "クライアントのアプリバージョン" },
    ],
    metricCount: true,
    metricUniquePlayers: true,
    metricSumField: "",
    useForRetention: true,
    useForChurn: false,
    version: 1,
    updatedAt: "2026-12-20 09:00",
  },
  {
    id: "evt_002",
    eventKey: "session_end",
    name: "Session End",
    description: "プレイヤーのセッション終了を記録する標準イベント。",
    category: "session",
    source: "server",
    status: "active",
    triggerDescription: "セッション終了またはタイムアウト確定時にサーバーで記録する。",
    payloadFields: [
      { id: "pf_3", name: "duration_sec", type: "number", required: false, description: "セッション継続秒数" },
    ],
    metricCount: true,
    metricUniquePlayers: true,
    metricSumField: "duration_sec",
    useForRetention: false,
    useForChurn: true,
    version: 1,
    updatedAt: "2026-12-20 09:00",
  },
  {
    id: "evt_003",
    eventKey: "login",
    name: "Login",
    description: "ログイン成功時の標準イベント。日次アクティブ判定の基礎データ。",
    category: "session",
    source: "server",
    status: "active",
    triggerDescription: "ログインAPI成功時にサーバーで記録する。",
    payloadFields: [
      { id: "pf_4", name: "login_method", type: "string", required: false, description: "email/google/apple/guest など" },
    ],
    metricCount: true,
    metricUniquePlayers: true,
    metricSumField: "",
    useForRetention: true,
    useForChurn: false,
    version: 1,
    updatedAt: "2026-12-20 09:00",
  },
  {
    id: "evt_004",
    eventKey: "stage_clear",
    name: "Stage Clear",
    description: "ステージクリア時に記録する進行イベント。",
    category: "progression",
    source: "server",
    status: "active",
    triggerDescription: "ステージクリア判定APIが成功したときにサーバーで記録する。",
    payloadFields: [
      { id: "pf_5", name: "stage_id", type: "string", required: true, description: "クリアしたステージID" },
      { id: "pf_6", name: "clear_time_sec", type: "number", required: false, description: "クリアタイム（秒）" },
      { id: "pf_7", name: "score", type: "number", required: false, description: "スコア" },
    ],
    metricCount: true,
    metricUniquePlayers: true,
    metricSumField: "score",
    useForRetention: false,
    useForChurn: true,
    version: 1,
    updatedAt: "2026-12-21 14:30",
  },
  {
    id: "evt_005",
    eventKey: "shop_purchase",
    name: "Shop Purchase",
    description: "ショップ購入完了時に記録する経済イベント。",
    category: "economy",
    source: "server",
    status: "draft",
    triggerDescription: "購入処理がサーバーで確定したときに記録する（クライアント報告は採用しない）。",
    payloadFields: [
      { id: "pf_8", name: "shop_item_id", type: "string", required: true, description: "購入した商品ID" },
      { id: "pf_9", name: "price", type: "number", required: true, description: "支払い額" },
      { id: "pf_10", name: "currency_code", type: "string", required: true, description: "通貨コード" },
    ],
    metricCount: true,
    metricUniquePlayers: true,
    metricSumField: "price",
    useForRetention: false,
    useForChurn: false,
    version: 1,
    updatedAt: "2026-12-22 10:15",
  },
  {
    id: "evt_006",
    eventKey: "tutorial_step",
    name: "Tutorial Step",
    description: "チュートリアル進行を記録するクライアント計測イベント。",
    category: "progression",
    source: "client",
    status: "active",
    triggerDescription: "クライアントがチュートリアルの各ステップ到達時に送信する（分析用テレメトリ）。",
    payloadFields: [
      { id: "pf_11", name: "step", type: "string", required: true, description: "ステップ識別子" },
      { id: "pf_12", name: "step_index", type: "number", required: false, description: "ステップ番号" },
    ],
    metricCount: true,
    metricUniquePlayers: true,
    metricSumField: "",
    useForRetention: false,
    useForChurn: true,
    version: 1,
    updatedAt: "2026-12-23 16:45",
  },
];

function emptyForm(): Partial<EventDefinition> {
  return {
    eventKey: "",
    name: "",
    description: "",
    category: "custom",
    source: "server",
    status: "draft",
    triggerDescription: "",
    payloadFields: [],
    metricCount: true,
    metricUniquePlayers: true,
    metricSumField: "",
    useForRetention: false,
    useForChurn: false,
  };
}

function badgeClass(kind: string): string {
  switch (kind) {
    case "server":
      return "bg-emerald-100 text-emerald-800";
    case "client":
      return "bg-amber-100 text-amber-800";
    case "system":
      return "bg-slate-100 text-slate-700";
    case "active":
      return "bg-emerald-100 text-emerald-800";
    case "draft":
      return "bg-blue-100 text-blue-800";
    case "disabled":
      return "bg-slate-200 text-slate-600";
    case "session":
      return "bg-violet-100 text-violet-800";
    case "progression":
      return "bg-blue-100 text-blue-800";
    case "economy":
      return "bg-amber-100 text-amber-800";
    case "social":
      return "bg-pink-100 text-pink-800";
    case "custom":
      return "bg-slate-100 text-slate-700";
    default:
      return "bg-slate-100 text-slate-700";
  }
}

export function EventsView({ dict: _dict, titleId, titleName }: { dict: Dict; titleId: string; titleName: string }) {
  const [events, setEvents] = useState<EventDefinition[]>(INITIAL_EVENTS);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const [isAdding, setIsAdding] = useState(false);
  const [editing, setEditing] = useState<EventDefinition | null>(null);
  const [formData, setFormData] = useState<Partial<EventDefinition>>(emptyForm());
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [notification, setNotification] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3000);
  };

  const filtered = events.filter((ev) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !q ||
      ev.name.toLowerCase().includes(q) ||
      ev.eventKey.toLowerCase().includes(q) ||
      ev.description.toLowerCase().includes(q) ||
      ev.triggerDescription.toLowerCase().includes(q);
    const matchesCategory = categoryFilter === "all" || ev.category === categoryFilter;
    const matchesSource = sourceFilter === "all" || ev.source === sourceFilter;
    const matchesStatus = statusFilter === "all" || ev.status === statusFilter;
    return matchesSearch && matchesCategory && matchesSource && matchesStatus;
  });

  const openAdd = () => {
    setFormData(emptyForm());
    setEditing(null);
    setIsAdding(true);
  };

  const openEdit = (ev: EventDefinition) => {
    setEditing(ev);
    setFormData({ ...ev, payloadFields: ev.payloadFields.map((f) => ({ ...f })) });
    setIsAdding(false);
  };

  const closeModal = () => {
    setIsAdding(false);
    setEditing(null);
    setFormData(emptyForm());
  };

  const updateField = <K extends keyof EventDefinition>(key: K, value: EventDefinition[K]) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const addPayloadField = () => {
    const next: PayloadField = { id: uid("pf"), name: "", type: "string", required: false, description: "" };
    setFormData((prev) => ({ ...prev, payloadFields: [...(prev.payloadFields || []), next] }));
  };

  const updatePayloadField = (id: string, patch: Partial<PayloadField>) => {
    setFormData((prev) => ({
      ...prev,
      payloadFields: (prev.payloadFields || []).map((f) => (f.id === id ? { ...f, ...patch } : f)),
    }));
  };

  const removePayloadField = (id: string) => {
    setFormData((prev) => ({ ...prev, payloadFields: (prev.payloadFields || []).filter((f) => f.id !== id) }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const key = (formData.eventKey || "").trim();
    const name = (formData.name || "").trim();
    if (!key || !name) {
      showToast("Error: Event Key and Display Name are required.");
      return;
    }
    if (!/^[a-z0-9_.:-]+$/.test(key)) {
      showToast("Error: Event Key must use lowercase letters, numbers, _, ., :, - .");
      return;
    }
    const duplicate = events.some((ev) => ev.eventKey === key && ev.id !== editing?.id);
    if (duplicate) {
      showToast(`Error: Event Key "${key}" already exists.`);
      return;
    }
    const payloadFields = (formData.payloadFields || []).map((f) => ({ ...f, name: f.name.trim() }));
    if (payloadFields.some((f) => !f.name)) {
      showToast("Error: All payload field names are required (or remove empty rows).");
      return;
    }
    const names = payloadFields.map((f) => f.name);
    if (new Set(names).size !== names.length) {
      showToast("Error: Payload field names must be unique.");
      return;
    }

    const base: EventDefinition = {
      id: editing?.id || uid("evt"),
      eventKey: key,
      name,
      description: (formData.description || "").trim(),
      category: (formData.category as EventCategory) || "custom",
      source: (formData.source as EventSource) || "server",
      status: (formData.status as EventStatus) || "draft",
      triggerDescription: (formData.triggerDescription || "").trim(),
      payloadFields,
      metricCount: !!formData.metricCount,
      metricUniquePlayers: !!formData.metricUniquePlayers,
      metricSumField: (formData.metricSumField || "").trim(),
      useForRetention: !!formData.useForRetention,
      useForChurn: !!formData.useForChurn,
      version: editing ? editing.version + 1 : 1,
      updatedAt: nowLabel(),
    };

    if (editing) {
      setEvents((prev) => prev.map((ev) => (ev.id === editing.id ? base : ev)));
      showToast(`Event "${base.name}" updated.`);
    } else {
      setEvents((prev) => [base, ...prev]);
      showToast(`Event "${base.name}" created.`);
    }
    closeModal();
  };

  const handleDelete = (id: string) => {
    const target = events.find((ev) => ev.id === id);
    setEvents((prev) => prev.filter((ev) => ev.id !== id));
    setDeletingId(null);
    showToast(`Event "${target?.name || id}" deleted.`);
  };

  const sourceLabel = (s: EventSource) => (s === "server" ? "Server" : s === "client" ? "Client" : "System");
  const statusLabel = (s: EventStatus) => (s === "active" ? "Active" : s === "draft" ? "Draft" : "Disabled");

  return (
    <div className="space-y-6">
      {notification && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-700 flex items-center space-x-2 animate-bounce">
          <span className="text-emerald-400">✓</span>
          <span className="text-sm font-medium">{notification}</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-2xl shadow-xs border border-slate-200">
        <div>
          <div className="flex items-center space-x-2">
            <span className="text-2xl">🎯</span>
            <h1 className="text-xl font-bold text-slate-800">Event Tracking (Telemetry)</h1>
            <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] font-bold border border-amber-200">UI ONLY / MOCK</span>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Active Title: <span className="font-semibold text-slate-700">{titleName}</span> ({titleId})  E
            Define telemetry events and collection triggers. Raw logs are aggregated in <span className="font-semibold text-slate-700">Analytics</span>.
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Live-ops/campaign events (period, rewards, progress) are planned for the Schedule menu.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={openAdd}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition shadow-sm flex items-center gap-2"
          >
            <span>＋</span> Add Event Definition
          </button>
        </div>
      </div>

      <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-3 text-xs leading-relaxed">
        <span className="font-bold">Server authority note:</span> events that affect game state (currency, inventory, rewards, progression) should be recorded on the <span className="font-semibold">server</span>. Client-source events are telemetry only and must not be trusted for authoritative game data.
      </div>

      <div className="bg-white p-4 rounded-xl shadow-xs border border-slate-200 grid grid-cols-1 md:grid-cols-5 gap-4">
        <div className="relative md:col-span-2">
          <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">🔍</span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by event key, name, description..."
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Category:</span>
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition">
            <option value="all">All</option>
            {CATEGORY_OPTIONS.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Source:</span>
          <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition">
            <option value="all">All</option>
            {SOURCE_OPTIONS.map((s) => <option key={s} value={s}>{sourceLabel(s)}</option>)}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Status:</span>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition">
            <option value="all">All</option>
            {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
          </select>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Event</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Source</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Trigger (Declarative)</th>
                <th className="py-3 px-4">Metrics</th>
                <th className="py-3 px-4">Analytics Use</th>
                <th className="py-3 px-4">Updated</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">No event definitions found.</td>
                </tr>
              ) : (
                filtered.map((ev) => (
                  <tr key={ev.id} className="hover:bg-blue-50/40 transition group">
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900 text-sm group-hover:text-blue-600 transition">{ev.name}</div>
                      <div className="text-xs font-mono text-slate-500 mt-0.5">{ev.eventKey}</div>
                      <div className="text-xs text-slate-500 mt-1 line-clamp-2 max-w-md">{ev.description || <span className="text-slate-300">No description</span>}</div>
                      <div className="text-[10px] text-slate-400 mt-1">{ev.payloadFields.length} payload field(s)  Ev{ev.version}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${badgeClass(ev.category)}`}>{ev.category}</span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${badgeClass(ev.source)}`}>{sourceLabel(ev.source)}</span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${badgeClass(ev.status)}`}>{statusLabel(ev.status)}</span>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 max-w-xs">
                      <div className="line-clamp-3">{ev.triggerDescription || <span className="text-slate-300">Not set</span>}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap gap-1">
                        {ev.metricCount && <span className="px-1.5 py-0.5 bg-slate-100 text-slate-700 rounded text-[10px] font-mono">count</span>}
                        {ev.metricUniquePlayers && <span className="px-1.5 py-0.5 bg-slate-100 text-slate-700 rounded text-[10px] font-mono">unique_players</span>}
                        {ev.metricSumField && <span className="px-1.5 py-0.5 bg-blue-50 text-blue-700 rounded text-[10px] font-mono">sum({ev.metricSumField})</span>}
                        {!ev.metricCount && !ev.metricUniquePlayers && !ev.metricSumField && <span className="text-slate-300 text-xs">-</span>}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap gap-1">
                        {ev.useForRetention && <span className="px-1.5 py-0.5 bg-emerald-50 text-emerald-700 rounded text-[10px] font-semibold border border-emerald-200">Retention</span>}
                        {ev.useForChurn && <span className="px-1.5 py-0.5 bg-rose-50 text-rose-700 rounded text-[10px] font-semibold border border-rose-200">Churn</span>}
                        {!ev.useForRetention && !ev.useForChurn && <span className="text-slate-300 text-xs">-</span>}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono text-slate-500 whitespace-nowrap">{ev.updatedAt}</td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button onClick={() => openEdit(ev)} className="px-3 py-1.5 bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 rounded-lg text-xs font-medium transition">Edit</button>
                        {deletingId === ev.id ? (
                          <div className="flex items-center gap-1">
                            <button onClick={() => handleDelete(ev.id)} className="px-2 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold transition">Confirm</button>
                            <button onClick={() => setDeletingId(null)} className="px-2 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-xs transition">Cancel</button>
                          </div>
                        ) : (
                          <button onClick={() => setDeletingId(ev.id)} className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 rounded-lg text-xs font-medium transition">Delete</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      {(isAdding || editing) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden border border-slate-200 flex flex-col max-h-[92vh]">
            <div className="bg-slate-900 text-white px-6 py-4 flex justify-between items-center">
              <div>
                <h3 className="text-lg font-bold">{isAdding ? "Add Event Definition" : `Edit Event: ${editing?.name}`}</h3>
                <p className="text-xs text-slate-300 mt-0.5">Declarative telemetry definition (no DB/API in this step).</p>
              </div>
              <button onClick={closeModal} className="text-slate-400 hover:text-white text-lg p-1 rounded-lg transition">✕</button>
            </div>

            <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-5 flex-1">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Event Key (Stable ID)</label>
                  <input
                    type="text"
                    required
                    value={formData.eventKey || ""}
                    onChange={(e) => updateField("eventKey", e.target.value)}
                    placeholder="e.g. stage_clear"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">Lowercase + numbers + `_ . : -` recommended. Used as the analytics key.</p>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Display Name</label>
                  <input
                    type="text"
                    required
                    value={formData.name || ""}
                    onChange={(e) => updateField("name", e.target.value)}
                    placeholder="e.g. Stage Clear"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Description</label>
                <textarea
                  rows={2}
                  value={formData.description || ""}
                  onChange={(e) => updateField("description", e.target.value)}
                  placeholder="What this event means and when it should be emitted..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Category</label>
                  <select value={formData.category || "custom"} onChange={(e) => updateField("category", e.target.value as EventCategory)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500">
                    {CATEGORY_OPTIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Source</label>
                  <select value={formData.source || "server"} onChange={(e) => updateField("source", e.target.value as EventSource)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500">
                    {SOURCE_OPTIONS.map((s) => <option key={s} value={s}>{sourceLabel(s)}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Status</label>
                  <select value={formData.status || "draft"} onChange={(e) => updateField("status", e.target.value as EventStatus)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500">
                    {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
                  </select>
                </div>
              </div>

              <div className={`p-3 rounded-lg border text-xs ${formData.source === "client" ? "bg-amber-50 border-amber-200 text-amber-900" : "bg-emerald-50 border-emerald-200 text-emerald-900"}`}>
                {formData.source === "client"
                  ? "Client source: treat as telemetry only. Do not use this event to grant currency/items/rewards or to finalize important game state."
                  : formData.source === "system"
                    ? "System source: emitted by server-side jobs/workflows. Use for scheduled or internal lifecycle events."
                    : "Server source: recommended for authoritative game events (progression, economy, rewards)."}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Trigger (Declarative)</label>
                <textarea
                  rows={2}
                  value={formData.triggerDescription || ""}
                  onChange={(e) => updateField("triggerDescription", e.target.value)}
                  placeholder="e.g. Record when stage clear API succeeds on the server."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
                <p className="text-[11px] text-slate-400 mt-1">v1 is declarative (what/when to collect). Rule-builder / automatic condition engine is intentionally out of scope.</p>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-slate-700 uppercase">Payload Schema</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">Define fields carried by this event (for validation/aggregation later). Do not include PII or secrets.</div>
                  </div>
                  <button type="button" onClick={addPayloadField} className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold transition">+ Add Field</button>
                </div>
                <div className="p-3 space-y-2">
                  {(formData.payloadFields || []).length === 0 ? (
                    <div className="text-xs text-slate-400 py-4 text-center">No payload fields. Add fields if this event carries context (e.g. stage_id, score).</div>
                  ) : (
                    (formData.payloadFields || []).map((f) => (
                      <div key={f.id} className="grid grid-cols-12 gap-2 items-start bg-white border border-slate-200 rounded-lg p-2">
                        <div className="col-span-3">
                          <input type="text" value={f.name} onChange={(e) => updatePayloadField(f.id, { name: e.target.value })} placeholder="field_name" className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs font-mono text-slate-800" />
                        </div>
                        <div className="col-span-2">
                          <select value={f.type} onChange={(e) => updatePayloadField(f.id, { type: e.target.value as PayloadFieldType })} className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-800">
                            {FIELD_TYPE_OPTIONS.map((t) => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </div>
                        <div className="col-span-1 flex items-center justify-center pt-1.5">
                          <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                            <input type="checkbox" checked={f.required} onChange={(e) => updatePayloadField(f.id, { required: e.target.checked })} />
                            Req
                          </label>
                        </div>
                        <div className="col-span-5">
                          <input type="text" value={f.description} onChange={(e) => updatePayloadField(f.id, { description: e.target.value })} placeholder="Description (optional)" className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-800" />
                        </div>
                        <div className="col-span-1 flex justify-end pt-0.5">
                          <button type="button" onClick={() => removePayloadField(f.id)} className="px-2 py-1.5 text-rose-600 hover:bg-rose-50 rounded text-xs font-semibold">Remove</button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                <div>
                  <div className="text-xs font-bold text-slate-700 uppercase">Analytics Hints</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Metadata for how Analytics should aggregate this event. (Aggregation itself is implemented in Analytics.)</div>
                </div>
                <div className="flex flex-wrap gap-4">
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" checked={!!formData.metricCount} onChange={(e) => updateField("metricCount", e.target.checked)} />
                    Count events
                  </label>
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" checked={!!formData.metricUniquePlayers} onChange={(e) => updateField("metricUniquePlayers", e.target.checked)} />
                    Unique players
                  </label>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Sum field (optional)</label>
                    <input type="text" value={formData.metricSumField || ""} onChange={(e) => updateField("metricSumField", e.target.value)} placeholder="e.g. score / price / duration_sec" className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 font-mono" />
                    <p className="text-[11px] text-slate-400 mt-1">Must match a numeric payload field name when used.</p>
                  </div>
                  <div className="flex flex-col justify-end gap-2 pb-1">
                    <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                      <input type="checkbox" checked={!!formData.useForRetention} onChange={(e) => updateField("useForRetention", e.target.checked)} />
                      Use for retention analysis
                    </label>
                    <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                      <input type="checkbox" checked={!!formData.useForChurn} onChange={(e) => updateField("useForChurn", e.target.checked)} />
                      Use for churn / drop-off analysis
                    </label>
                  </div>
                </div>
              </div>

              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs text-slate-500 space-y-1">
                <div>💡 This screen manages <span className="font-semibold text-slate-700">definitions</span> only. Raw event ingestion/log storage and aggregation charts belong to Analytics / backend implementation.</div>
                <div>💡 Future backend work (not done now): DB schema, ingestion API, validation, idempotency, retention/churn aggregation jobs.</div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex justify-end gap-3">
                <button type="button" onClick={closeModal} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-semibold transition">Cancel</button>
                <button type="submit" className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition shadow-sm">
                  {isAdding ? "Create Event Definition" : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
