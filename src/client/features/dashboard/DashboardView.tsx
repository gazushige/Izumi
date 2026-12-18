// ダッシュボード画面（指標カード・タイトル詳細・クイックアクション）
import type { ReactNode } from "react";
import type { Dict, GameTitle } from "../../types";

const CARD = "bg-white p-6 rounded-xl shadow-xs border border-slate-200";

/** 上段の指標カード1枚 */
function StatCard({ label, note, noteColor = "text-slate-500", children }: {
  label: string;
  note: string;
  noteColor?: string;
  children: ReactNode;
}) {
  return (
    <div className={CARD}>
      <p className="text-sm font-medium text-slate-500">{label}</p>
      {children}
      <span className={`text-xs font-medium mt-1 inline-block ${noteColor}`}>{note}</span>
    </div>
  );
}

export function DashboardView({ dict, title }: { dict: Dict; title: GameTitle }) {
  const big = "text-3xl font-bold text-slate-800 mt-2";

  // タイトル詳細の行データ: [項目名, 値, 値の文字色]
  const details = [
    [dict.titleUniqueId, title.id, "font-mono text-slate-800"],
    [dict.dbAllocation, title.dbUsage, "text-slate-800"],
    [dict.activeEndpoints, `${title.activeEndpoints} Active`, "text-slate-800"],
    [dict.targetPlatforms, "Unity / Unreal Engine / Godot / Web", "text-blue-600"],
  ];
  // クイックアクション（クリック時の処理は未実装）
  const actions = [dict.broadcastNotice, dict.uploadMaster, dict.queryInventory, dict.viewLogs];

  return (
    <div className="space-y-6">
      {/* 指標カード */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <StatCard label={dict.activePlayers} note={dict.liveTelemetry} noteColor="text-emerald-600">
          <p className={big}>{title.activePlayersToday.toLocaleString()}</p>
        </StatCard>
        <StatCard label={dict.totalRegistered} note={dict.acrossClients}>
          <p className={big}>{title.totalRegisteredPlayers.toLocaleString()}</p>
        </StatCard>
        <StatCard label={dict.serverHealth} note={dict.cluster}>
          <p className="text-3xl font-bold text-emerald-600 mt-2 flex items-center">
            <span className="w-3 h-3 bg-emerald-500 rounded-full inline-block mr-2 animate-pulse" />
            {title.serverStatus}
          </p>
        </StatCard>
        <StatCard label={dict.masterVersion} note={dict.synchronized}>
          <p className="text-xl font-bold text-blue-600 mt-3">{title.masterVersion}</p>
        </StatCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* タイトル詳細 */}
        <div className={`${CARD} lg:col-span-2`}>
          <h3 className="text-lg font-bold text-slate-800 mb-4">
            {dict.titleDetails}: <span className="text-blue-600">{title.name}</span>
          </h3>
          <div className="space-y-4">
            {details.map(([label, value, color]) => (
              <div key={label} className="flex justify-between items-center p-3 bg-slate-50 rounded-lg">
                <span className="text-sm text-slate-600">{label}</span>
                <span className={`text-sm font-semibold ${color}`}>{value}</span>
              </div>
            ))}
          </div>
        </div>

        {/* クイックアクション（先頭のみ青で強調） */}
        <div className={CARD}>
          <h3 className="text-lg font-bold text-slate-800 mb-4">{dict.quickActions}</h3>
          <div className="space-y-3">
            {actions.map((label, i) => (
              <button key={label}
                className={`w-full text-left px-4 py-3 font-medium rounded-lg text-sm transition ${
                  i === 0 ? "bg-blue-50 hover:bg-blue-100 text-blue-700" : "bg-slate-50 hover:bg-slate-100 text-slate-700"
                }`}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}