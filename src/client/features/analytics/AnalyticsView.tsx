import { useMemo, useState } from "react";
import type { Dict } from "../../types";

type ViewMode = "table" | "bar" | "pie";
type RangeKey = "7d" | "14d" | "30d";
type MetricKey = "event_count" | "unique_players" | "sum_value";

interface DailyRow {
  date: string; // YYYY-MM-DD (UTC)
  eventKey: string;
  eventName: string;
  eventCount: number;
  uniquePlayers: number;
  sumValue: number;
  sumField: string | null;
}

interface RawEventRow {
  event_id: string;
  event_key: string;
  occurred_at: string;
  player_id: string; // pseudonymized
  session_id: string; // pseudonymized
  source: "server" | "client" | "system";
  payload: Record<string, string | number | boolean | null>;
}

interface EventDefMeta {
  key: string;
  name: string;
  category: string;
  source: "server" | "client" | "system";
  sumField: string | null;
  useForRetention: boolean;
  useForChurn: boolean;
}

const EVENT_DEFS: EventDefMeta[] = [
  { key: "session_start", name: "Session Start", category: "session", source: "server", sumField: null, useForRetention: true, useForChurn: false },
  { key: "session_end", name: "Session End", category: "session", source: "server", sumField: "duration_sec", useForRetention: false, useForChurn: true },
  { key: "login", name: "Login", category: "session", source: "server", sumField: null, useForRetention: true, useForChurn: false },
  { key: "stage_clear", name: "Stage Clear", category: "progression", source: "server", sumField: "score", useForRetention: false, useForChurn: true },
  { key: "shop_purchase", name: "Shop Purchase", category: "economy", source: "server", sumField: "price", useForRetention: false, useForChurn: false },
  { key: "tutorial_step", name: "Tutorial Step", category: "progression", source: "client", sumField: null, useForRetention: false, useForChurn: true },
];

function makeDailyRows(): DailyRow[] {
  // 30 days ending 2026-12-24 (mock, deterministic-ish)
  const base: Record<string, { count: number; unique: number; sum: number; sumField: string | null; name: string }> = {
    session_start: { count: 520, unique: 310, sum: 0, sumField: null, name: "Session Start" },
    session_end: { count: 500, unique: 305, sum: 420000, sumField: "duration_sec", name: "Session End" },
    login: { count: 480, unique: 330, sum: 0, sumField: null, name: "Login" },
    stage_clear: { count: 260, unique: 140, sum: 3120000, sumField: "score", name: "Stage Clear" },
    shop_purchase: { count: 75, unique: 52, sum: 184000, sumField: "price", name: "Shop Purchase" },
    tutorial_step: { count: 340, unique: 120, sum: 0, sumField: null, name: "Tutorial Step" },
  };
  const rows: DailyRow[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.UTC(2026, 11, 24 - i)); // Dec 2026
    const date = d.toISOString().slice(0, 10);
    const weekend = d.getUTCDay() === 0 || d.getUTCDay() === 6 ? 1.18 : 1;
    const trend = 0.75 + ((29 - i) / 29) * 0.35; // slight growth
    for (const def of EVENT_DEFS) {
      const b = base[def.key];
      const noise = 0.85 + (((i * 7 + def.key.length * 3) % 17) / 100); // deterministic
      const factor = weekend * trend * noise;
      const eventCount = Math.max(0, Math.round(b.count * factor));
      const uniquePlayers = Math.max(0, Math.min(eventCount, Math.round(b.unique * factor)));
      const sumValue = b.sumField ? Math.max(0, Math.round(b.sum * factor)) : 0;
      rows.push({ date, eventKey: def.key, eventName: def.name, eventCount, uniquePlayers, sumValue, sumField: b.sumField });
    }
  }
  return rows;
}

const DAILY_ROWS: DailyRow[] = makeDailyRows();

function makeRawEvents(): RawEventRow[] {
  // Small PII-scrubbed sample. No email/name/IP/device IDs.
  const samples: RawEventRow[] = [
    { event_id: "ev_0001", event_key: "login", occurred_at: "2026-12-24T01:02:11Z", player_id: "pid_a13f2c", session_id: "sid_91c001", source: "server", payload: { login_method: "google" } },
    { event_id: "ev_0002", event_key: "session_start", occurred_at: "2026-12-24T01:02:13Z", player_id: "pid_a13f2c", session_id: "sid_91c001", source: "server", payload: { platform: "ios", app_version: "1.4.2" } },
    { event_id: "ev_0003", event_key: "stage_clear", occurred_at: "2026-12-24T01:15:40Z", player_id: "pid_a13f2c", session_id: "sid_91c001", source: "server", payload: { stage_id: "stage_1_3", clear_time_sec: 93, score: 12400 } },
    { event_id: "ev_0004", event_key: "shop_purchase", occurred_at: "2026-12-24T01:18:05Z", player_id: "pid_a13f2c", session_id: "sid_91c001", source: "server", payload: { shop_item_id: "gem_pack_s", price: 120, currency_code: "JPY" } },
    { event_id: "ev_0005", event_key: "session_end", occurred_at: "2026-12-24T01:33:02Z", player_id: "pid_a13f2c", session_id: "sid_91c001", source: "server", payload: { duration_sec: 1849 } },
    { event_id: "ev_0006", event_key: "login", occurred_at: "2026-12-24T03:20:45Z", player_id: "pid_77bd01", session_id: "sid_91c0a2", source: "server", payload: { login_method: "email" } },
    { event_id: "ev_0007", event_key: "tutorial_step", occurred_at: "2026-12-24T03:22:10Z", player_id: "pid_77bd01", session_id: "sid_91c0a2", source: "client", payload: { step: "open_inventory", step_index: 3 } },
    { event_id: "ev_0008", event_key: "stage_clear", occurred_at: "2026-12-24T04:05:10Z", player_id: "pid_77bd01", session_id: "sid_91c0a2", source: "server", payload: { stage_id: "stage_1_1", clear_time_sec: 55, score: 8600 } },
    { event_id: "ev_0009", event_key: "session_end", occurred_at: "2026-12-24T04:20:00Z", player_id: "pid_77bd01", session_id: "sid_91c0a2", source: "server", payload: { duration_sec: 3555 } },
    { event_id: "ev_0010", event_key: "login", occurred_at: "2026-12-24T05:44:18Z", player_id: "pid_c902ee", session_id: "sid_91c0f9", source: "server", payload: { login_method: "guest" } },
    { event_id: "ev_0011", event_key: "tutorial_step", occurred_at: "2026-12-24T05:45:02Z", player_id: "pid_c902ee", session_id: "sid_91c0f9", source: "client", payload: { step: "first_battle", step_index: 1 } },
    { event_id: "ev_0012", event_key: "session_start", occurred_at: "2026-12-24T05:44:20Z", player_id: "pid_c902ee", session_id: "sid_91c0f9", source: "server", payload: { platform: "android", app_version: "1.4.2" } },
  ];
  return samples;
}

const RAW_EVENTS: RawEventRow[] = makeRawEvents();

function formatNumber(n: number): string {
  return n.toLocaleString("en-US");
}

function metricLabel(metric: MetricKey, sumField: string | null): string {
  if (metric === "event_count") return "Event Count";
  if (metric === "unique_players") return "Unique Players";
  return sumField ? `Sum (${sumField})` : "Sum (value)";
}

function metricValue(row: DailyRow, metric: MetricKey): number {
  if (metric === "event_count") return row.eventCount;
  if (metric === "unique_players") return row.uniquePlayers;
  return row.sumValue;
}

function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function rangeDays(range: RangeKey): number {
  if (range === "7d") return 7;
  if (range === "14d") return 14;
  return 30;
}

function pct(n: number, d: number): string {
  if (d <= 0) return "0.0%";
  return `${((n / d) * 100).toFixed(1)}%`;
}


const PIE_COLORS = ["#2563eb", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4", "#64748b"];

function BarChart({ rows, metric }: { rows: { label: string; value: number }[]; metric: MetricKey }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  const width = 920;
  const height = 280;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 40;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const barW = rows.length > 0 ? (innerW / rows.length) * 0.7 : 10;
  const gap = rows.length > 0 ? (innerW / rows.length) * 0.3 : 0;

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[720px] h-[280px]">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = padT + innerH - innerH * t;
          const val = Math.round(max * t);
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#e2e8f0" strokeDasharray={t === 0 ? "" : "4 4"} />
              <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#64748b">{formatNumber(val)}</text>
            </g>
          );
        })}
        {rows.map((r, i) => {
          const x = padL + i * (barW + gap) + gap / 2;
          const h = (r.value / max) * innerH;
          const y = padT + innerH - h;
          return (
            <g key={r.label}>
              <rect x={x} y={y} width={barW} height={Math.max(0, h)} rx={4} fill="#3b82f6" />
              {rows.length <= 14 && (
                <text x={x + barW / 2} y={height - 10} textAnchor="middle" fontSize="9" fill="#64748b">
                  {r.label.slice(5)}
                </text>
              )}
              {rows.length > 14 && i % 2 === 0 && (
                <text x={x + barW / 2} y={height - 10} textAnchor="middle" fontSize="9" fill="#64748b">
                  {r.label.slice(8)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="text-[11px] text-slate-500 mt-1 px-1">
        Bar chart: {metricLabel(metric, null)} by day (mock data).
      </div>
    </div>
  );
}

function PieChart({ slices }: { slices: { label: string; value: number }[] }) {
  const total = slices.reduce((a, b) => a + b.value, 0);
  const size = 260;
  const cx = size / 2;
  const cy = size / 2;
  const r = 100;
  let angle = -Math.PI / 2;

  const arcs = slices.map((s, i) => {
    const ratio = total > 0 ? s.value / total : 0;
    const next = angle + ratio * Math.PI * 2;
    const large = next - angle > Math.PI ? 1 : 0;
    const x1 = cx + r * Math.cos(angle);
    const y1 = cy + r * Math.sin(angle);
    const x2 = cx + r * Math.cos(next);
    const y2 = cy + r * Math.sin(next);
    const d = total <= 0
      ? ""
      : `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`;
    const mid = (angle + next) / 2;
    const labelR = r * 0.62;
    const lx = cx + labelR * Math.cos(mid);
    const ly = cy + labelR * Math.sin(mid);
    angle = next;
    return { ...s, d, color: PIE_COLORS[i % PIE_COLORS.length], ratio, lx, ly };
  });

  return (
    <div className="flex flex-col lg:flex-row items-center gap-6">
      <svg viewBox={`0 0 ${size} ${size}`} className="w-[260px] h-[260px] shrink-0">
        {total === 0 ? (
          <circle cx={cx} cy={cy} r={r} fill="#e2e8f0" />
        ) : (
          arcs.map((a) => (
            <path key={a.label} d={a.d} fill={a.color} stroke="#ffffff" strokeWidth="2" />
          ))
        )}
        {total > 0 && arcs.filter((a) => a.ratio >= 0.07).map((a) => (
          <text key={a.label + "_t"} x={a.lx} y={a.ly} textAnchor="middle" dominantBaseline="middle" fontSize="10" fill="#ffffff" fontWeight="700">
            {Math.round(a.ratio * 100)}%
          </text>
        ))}
        <circle cx={cx} cy={cy} r={42} fill="#ffffff" />
        <text x={cx} y={cy - 2} textAnchor="middle" fontSize="10" fill="#64748b">Total</text>
        <text x={cx} y={cy + 14} textAnchor="middle" fontSize="12" fill="#0f172a" fontWeight="700">{formatNumber(total)}</text>
      </svg>
      <div className="flex-1 w-full space-y-2">
        {arcs.map((a) => (
          <div key={a.label} className="flex items-center gap-3 text-sm">
            <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: a.color }} />
            <span className="flex-1 text-slate-700 truncate">{a.label}</span>
            <span className="font-mono text-slate-600 text-xs">{formatNumber(a.value)}</span>
            <span className="w-14 text-right text-xs text-slate-500">{pct(a.value, total)}</span>
          </div>
        ))}
        <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-100">
          Pie chart is best for composition/share. For trends, use Table or Bar.
        </div>
      </div>
    </div>
  );
}

export function AnalyticsView({ dict: _dict, titleId, titleName }: { dict: Dict; titleId: string; titleName: string }) {
  const [viewMode, setViewMode] = useState<ViewMode>("table");
  const [range, setRange] = useState<RangeKey>("14d");
  const [selectedEventKey, setSelectedEventKey] = useState<string>("all");
  const [metric, setMetric] = useState<MetricKey>("event_count");
  const [notification, setNotification] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3000);
  };

  const days = rangeDays(range);
  const sinceDate = useMemo(() => {
    const end = new Date(Date.UTC(2026, 11, 24));
    end.setUTCDate(end.getUTCDate() - (days - 1));
    return end.toISOString().slice(0, 10);
  }, [days]);

  const filteredRows = useMemo(() => {
    return DAILY_ROWS.filter((r) => r.date >= sinceDate && (selectedEventKey === "all" || r.eventKey === selectedEventKey));
  }, [sinceDate, selectedEventKey]);

  const selectedDef = EVENT_DEFS.find((d) => d.key === selectedEventKey) || null;
  const activeSumField = selectedDef?.sumField ?? null;

  const series = useMemo(() => {
    // aggregate by date across selected events
    const map = new Map<string, number>();
    for (const r of filteredRows) {
      map.set(r.date, (map.get(r.date) || 0) + metricValue(r, metric));
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([label, value]) => ({ label, value }));
  }, [filteredRows, metric]);

  const totals = useMemo(() => {
    let eventCount = 0;
    let uniqueApprox = 0; // sum of daily uniques (mock approximation)
    let sumValue = 0;
    for (const r of filteredRows) {
      eventCount += r.eventCount;
      uniqueApprox += r.uniquePlayers;
      sumValue += r.sumValue;
    }
    // mock DAU/retention/churn values derived for display
    const dau = Math.round(uniqueApprox / Math.max(1, days));
    const d1Retention = 42.8;
    const d7Retention = 18.4;
    const churnRate = 6.2;
    return { eventCount, dau, d1Retention, d7Retention, churnRate, sumValue };
  }, [filteredRows, days]);

  const breakdown = useMemo(() => {
    const map = new Map<string, { key: string; name: string; eventCount: number; uniquePlayers: number; sumValue: number; sumField: string | null }>();
    for (const r of filteredRows) {
      const cur = map.get(r.eventKey) || { key: r.eventKey, name: r.eventName, eventCount: 0, uniquePlayers: 0, sumValue: 0, sumField: r.sumField };
      cur.eventCount += r.eventCount;
      cur.uniquePlayers += r.uniquePlayers;
      cur.sumValue += r.sumValue;
      map.set(r.eventKey, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.eventCount - a.eventCount);
  }, [filteredRows]);

  const pieSlices = useMemo(() => {
    return breakdown.map((b) => ({ label: b.name, value: metric === "event_count" ? b.eventCount : metric === "unique_players" ? b.uniquePlayers : b.sumValue }));
  }, [breakdown, metric]);

  const tableRows = useMemo(() => {
    // for table: show per-day per-event rows (filtered)
    return [...filteredRows].sort((a, b) => (a.date === b.date ? a.eventKey.localeCompare(b.eventKey) : b.date.localeCompare(a.date)));
  }, [filteredRows]);

  const handleExportRawJson = () => {
    const exportPayload = {
      export_version: "1.0",
      export_type: "raw_events",
      exported_at: new Date().toISOString(),
      title: { id: titleId, name: titleName },
      scope: {
        from: `${sinceDate}T00:00:00Z`,
        to: "2026-12-24T23:59:59Z",
        timezone: "UTC",
      },
      filters: {
        event_keys: selectedEventKey === "all" ? EVENT_DEFS.map((d) => d.key) : [selectedEventKey],
      },
      privacy: {
        pii_included: false,
        notes: [
          "No email, name, IP, precise location, device identifiers, or access tokens.",
          "player_id/session_id are pseudonymized sample values.",
          "payload contains allowlisted fields only.",
          "client-source events are telemetry and may be untrusted.",
        ],
      },
      schema: {
        event: {
          event_id: "string",
          event_key: "string",
          occurred_at: "ISO-8601 UTC string",
          player_id: "pseudonymized string",
          session_id: "pseudonymized string",
          source: "server|client|system",
          payload: "object (allowlisted keys only)",
        },
      },
      event_definitions: EVENT_DEFS.filter((d) => selectedEventKey === "all" || d.key === selectedEventKey).map((d) => ({
        event_key: d.key,
        name: d.name,
        category: d.category,
        source: d.source,
        sum_field: d.sumField,
        use_for_retention: d.useForRetention,
        use_for_churn: d.useForChurn,
      })),
      events: RAW_EVENTS.filter((e) => selectedEventKey === "all" || e.event_key === selectedEventKey),
    };
    downloadJson(`analytics-raw-events-${titleId}-${sinceDate}-2026-12-24.json`, exportPayload);
    showToast("Raw JSON exported (PII-scrubbed mock).");
  };

  const handleExportAggregatedJson = () => {
    const exportPayload = {
      export_version: "1.0",
      export_type: "aggregated_metrics",
      exported_at: new Date().toISOString(),
      title: { id: titleId, name: titleName },
      scope: { from: `${sinceDate}T00:00:00Z`, to: "2026-12-24T23:59:59Z", timezone: "UTC", granularity: "day" },
      filters: { event_keys: selectedEventKey === "all" ? EVENT_DEFS.map((d) => d.key) : [selectedEventKey], metric },
      privacy: { pii_included: false, notes: ["Aggregated output. No per-user PII."] },
      rows: tableRows.map((r) => ({
        date: r.date,
        event_key: r.eventKey,
        event_name: r.eventName,
        event_count: r.eventCount,
        unique_players: r.uniquePlayers,
        sum_value: r.sumValue,
        sum_field: r.sumField,
      })),
    };
    downloadJson(`analytics-aggregated-${titleId}-${sinceDate}-2026-12-24.json`, exportPayload);
    showToast("Aggregated JSON exported.");
  };

  return (
    <div className="space-y-6">
      {notification && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-700 flex items-center space-x-2 animate-bounce">
          <span className="text-emerald-400">✓</span>
          <span className="text-sm font-medium">{notification}</span>
        </div>
      )}

      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4 bg-white p-6 rounded-2xl shadow-xs border border-slate-200">
        <div>
          <div className="flex items-center space-x-2">
            <span className="text-2xl">📈</span>
            <h1 className="text-xl font-bold text-slate-800">Analytics</h1>
            <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] font-bold border border-amber-200">UI ONLY / MOCK</span>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Active Title: <span className="font-semibold text-slate-700">{titleName}</span> ({titleId})  E
            Aggregated telemetry insights (retention / churn / event reactions).
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Source definitions come from Event Tracking. Raw export is PII-scrubbed and schema-based for AI analysis.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={handleExportAggregatedJson} className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition border border-slate-200">
            Export Aggregated JSON
          </button>
          <button onClick={handleExportRawJson} className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition shadow-sm">
            Export Raw JSON (PII-safe)
          </button>
        </div>
      </div>

      <div className="bg-white p-4 rounded-xl shadow-xs border border-slate-200 grid grid-cols-1 md:grid-cols-4 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Date Range (UTC)</label>
          <select value={range} onChange={(e) => setRange(e.target.value as RangeKey)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500">
            <option value="7d">Last 7 days</option>
            <option value="14d">Last 14 days</option>
            <option value="30d">Last 30 days</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Event</label>
          <select value={selectedEventKey} onChange={(e) => setSelectedEventKey(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500">
            <option value="all">All events</option>
            {EVENT_DEFS.map((d) => <option key={d.key} value={d.key}>{d.name} ({d.key})</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Metric</label>
          <select value={metric} onChange={(e) => setMetric(e.target.value as MetricKey)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500">
            <option value="event_count">Event Count</option>
            <option value="unique_players">Unique Players</option>
            <option value="sum_value">Sum (numeric payload)</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">View</label>
          <div className="flex rounded-lg border border-slate-200 overflow-hidden bg-slate-50">
            {([
              { key: "table", label: "Table" },
              { key: "bar", label: "Bar" },
              { key: "pie", label: "Pie" },
            ] as const).map((v) => (
              <button
                key={v.key}
                onClick={() => setViewMode(v.key)}
                className={`flex-1 px-3 py-2 text-sm font-semibold transition ${viewMode === v.key ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 uppercase">Avg DAU (mock)</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{formatNumber(totals.dau)}</div>
          <div className="text-[11px] text-slate-400 mt-1">Based on daily unique players</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 uppercase">Event Count</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{formatNumber(totals.eventCount)}</div>
          <div className="text-[11px] text-slate-400 mt-1">{sinceDate} to 2026-12-24</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 uppercase">D1 Retention (mock)</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">{totals.d1Retention.toFixed(1)}%</div>
          <div className="text-[11px] text-slate-400 mt-1">Uses login/session_start cohort</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 uppercase">D7 Retention (mock)</div>
          <div className="text-2xl font-bold text-blue-700 mt-1">{totals.d7Retention.toFixed(1)}%</div>
          <div className="text-[11px] text-slate-400 mt-1">Trend indicator (prototype)</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 uppercase">Churn Signal (mock)</div>
          <div className="text-2xl font-bold text-rose-700 mt-1">{totals.churnRate.toFixed(1)}%</div>
          <div className="text-[11px] text-slate-400 mt-1">Derived from inactivity/drop-off</div>
        </div>
      </div>

      {selectedEventKey === "all" && metric === "sum_value" && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-3 text-xs">
          Note: "Sum" across different event types can mix different units (e.g. score + duration). Select a single event for a meaningful sum.
        </div>
      )}

      <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-800">
              {viewMode === "table" ? "Metric Table" : viewMode === "bar" ? "Daily Trend (Bar Chart)" : "Composition (Pie Chart)"}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Metric: <span className="font-semibold text-slate-700">{metricLabel(metric, activeSumField)}</span>
              {selectedDef ? <span>  EEvent: <span className="font-semibold text-slate-700">{selectedDef.name}</span></span> : <span>  EEvent: <span className="font-semibold text-slate-700">All</span></span>}
            </p>
          </div>
          <div className="text-[11px] text-slate-400">Mock data / no DB / no API</div>
        </div>

        <div className="p-5">
          {viewMode === "bar" && <BarChart rows={series} metric={metric} />}
          {viewMode === "pie" && <PieChart slices={pieSlices} />}
          {viewMode === "table" && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-3">Date (UTC)</th>
                    <th className="py-3 px-3">Event</th>
                    <th className="py-3 px-3">Event Key</th>
                    <th className="py-3 px-3 text-right">Count</th>
                    <th className="py-3 px-3 text-right">Unique Players</th>
                    <th className="py-3 px-3 text-right">Sum</th>
                    <th className="py-3 px-3">Sum Field</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {tableRows.length === 0 ? (
                    <tr><td colSpan={7} className="py-10 text-center text-slate-400">No rows for the selected filters.</td></tr>
                  ) : (
                    tableRows.slice(0, 120).map((r, idx) => (
                      <tr key={`${r.date}-${r.eventKey}-${idx}`} className="hover:bg-blue-50/40 transition">
                        <td className="py-2.5 px-3 font-mono text-xs text-slate-600">{r.date}</td>
                        <td className="py-2.5 px-3 text-slate-800">{r.eventName}</td>
                        <td className="py-2.5 px-3 font-mono text-xs text-slate-500">{r.eventKey}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-700">{formatNumber(r.eventCount)}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-700">{formatNumber(r.uniquePlayers)}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-700">{r.sumField ? formatNumber(r.sumValue) : <span className="text-slate-300">-</span>}</td>
                        <td className="py-2.5 px-3 text-xs text-slate-500 font-mono">{r.sumField || <span className="text-slate-300">-</span>}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
              {tableRows.length > 120 && (
                <div className="text-[11px] text-slate-400 mt-3">Showing first 120 rows (mock). Export for full data.</div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-sm font-bold text-slate-800">Event Breakdown (Selected Range)</h2>
          <p className="text-xs text-slate-500 mt-0.5">Compare event reaction volume and unique players. Useful for choosing pie/bar/table views.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Event</th>
                <th className="py-3 px-4">Source</th>
                <th className="py-3 px-4 text-right">Count</th>
                <th className="py-3 px-4 text-right">Unique Players</th>
                <th className="py-3 px-4 text-right">Sum</th>
                <th className="py-3 px-4">Retention/Churn</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {breakdown.map((b) => {
                const def = EVENT_DEFS.find((d) => d.key === b.key);
                return (
                  <tr key={b.key} className="hover:bg-blue-50/40 transition">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-800">{b.name}</div>
                      <div className="text-xs font-mono text-slate-500">{b.key}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${def?.source === "server" ? "bg-emerald-100 text-emerald-800" : def?.source === "client" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700"}`}>
                        {def?.source || "-"}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-700">{formatNumber(b.eventCount)}</td>
                    <td className="py-3 px-4 text-right font-mono text-slate-700">{formatNumber(b.uniquePlayers)}</td>
                    <td className="py-3 px-4 text-right font-mono text-slate-700">{b.sumField ? formatNumber(b.sumValue) : <span className="text-slate-300">-</span>}</td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1">
                        {def?.useForRetention && <span className="px-1.5 py-0.5 bg-emerald-50 text-emerald-700 rounded text-[10px] font-semibold border border-emerald-200">Retention</span>}
                        {def?.useForChurn && <span className="px-1.5 py-0.5 bg-rose-50 text-rose-700 rounded text-[10px] font-semibold border border-rose-200">Churn</span>}
                        {!def?.useForRetention && !def?.useForChurn && <span className="text-slate-300 text-xs">-</span>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-600 space-y-1">
        <div className="font-semibold text-slate-700">Export / Privacy notes (prototype)</div>
        <div>• Raw JSON export is designed for AI analysis: fixed keys, ISO-8601 UTC timestamps, explicit scope/filters/schema, and allowlisted payload fields.</div>
        <div>• PII must be excluded (no email/name/IP/device IDs/tokens/free-text PII). Player/session IDs should be pseudonymized when present.</div>
        <div>• Raw export should be permission-gated and audit-logged in production; aggregated export is preferred when possible.</div>
      </div>
    </div>
  );
}
