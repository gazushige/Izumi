import { useState } from "react";
import type { Dict } from "../../types";

export interface TitleDataEntryItem {
  id: string;
  key: string;
  value: string; // JSON string
  readPermission: string; // "Public" | "ReadOnly" (or Internal mapping) | "Internal"
}

interface Props {
  dict: Dict;
  entries: TitleDataEntryItem[];
  onChange: (entries: TitleDataEntryItem[]) => void;
}

const INPUT =
  "w-full px-3 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800 font-mono text-xs";

export function TitleDataTab({ entries, onChange }: Props) {
  const [activeTab, setActiveTab] = useState<"TitleData" | "ReadOnly" | "Internal">("TitleData");

  // タブごとの readPermission 判定
  // TitleData: readPermission === "Public"
  // ReadOnly: readPermission === "ReadOnly"
  // Internal: readPermission === "Internal"
  const getPermissionForTab = (tab: "TitleData" | "ReadOnly" | "Internal") => {
    if (tab === "TitleData") return "Public";
    if (tab === "ReadOnly") return "ReadOnly";
    return "Internal";
  };

  const currentPermission = getPermissionForTab(activeTab);
  const currentEntries = entries.filter((e) => e.readPermission === currentPermission);

  const handleAdd = () => {
    const newEntry: TitleDataEntryItem = {
      id: "td_" + Math.random().toString(36).substring(2, 9),
      key: "new_key",
      value: "{}",
      readPermission: currentPermission,
    };
    onChange([...entries, newEntry]);
  };

  const handleUpdate = (id: string, field: "key" | "value", val: string) => {
    onChange(
      entries.map((item) => (item.id === id ? { ...item, [field]: val } : item))
    );
  };

  const handleDelete = (id: string) => {
    if (confirm("Are you sure you want to delete this key-value pair?")) {
      onChange(entries.filter((item) => item.id !== id));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-bold text-slate-800">Title Data & Key-Value Storage</h3>
          <p className="text-xs text-slate-500">Manage key-value configuration data categorized by visibility and permissions.</p>
        </div>
      </div>

      {/* タブ切り替えボタン */}
      <div className="flex border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab("TitleData")}
          className={`px-4 py-2 font-bold text-sm border-b-2 transition ${
            activeTab === "TitleData"
              ? "border-blue-600 text-blue-600 bg-blue-50/50"
              : "border-transparent text-slate-600 hover:text-slate-800 hover:bg-slate-50"
          }`}
        >
          TitleData
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("ReadOnly")}
          className={`px-4 py-2 font-bold text-sm border-b-2 transition ${
            activeTab === "ReadOnly"
              ? "border-blue-600 text-blue-600 bg-blue-50/50"
              : "border-transparent text-slate-600 hover:text-slate-800 hover:bg-slate-50"
          }`}
        >
          ReadOnly
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("Internal")}
          className={`px-4 py-2 font-bold text-sm border-b-2 transition ${
            activeTab === "Internal"
              ? "border-blue-600 text-blue-600 bg-blue-50/50"
              : "border-transparent text-slate-600 hover:text-slate-800 hover:bg-slate-50"
          }`}
        >
          Internal
        </button>
      </div>

      {/* タブ説明文 */}
      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 flex items-center justify-between">
        <div>
          {activeTab === "TitleData" && "💡 TitleData: Read/Write accessible by clients and servers."}
          {activeTab === "ReadOnly" && "🔒 ReadOnly: Read-only for clients, writable only via admin dashboard/server."}
          {activeTab === "Internal" && "🛡️ Internal: Strictly server and admin only. Never exposed to clients."}
        </div>
        <button
          type="button"
          onClick={handleAdd}
          className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg text-xs transition shadow shrink-0"
        >
          + Add K/V Pair
        </button>
      </div>

      {/* リスト表示 */}
      <div className="border border-slate-200 rounded-lg bg-white overflow-hidden shadow-xs">
        <div className="grid grid-cols-12 bg-slate-50 border-b border-slate-200 text-slate-600 text-[11px] font-bold uppercase tracking-wider px-3 py-2">
          <div className="col-span-3">Key</div>
          <div className="col-span-8">Value (JSON)</div>
          <div className="col-span-1 text-right">Action</div>
        </div>
        <div className="divide-y divide-slate-200 max-h-125 overflow-y-auto">
          {currentEntries.length === 0 ? (
            <div className="p-6 text-center text-slate-500 text-xs">
              No entries found in {activeTab}. Click "+ Add K/V Pair" to add one.
            </div>
          ) : (
            currentEntries.map((entry) => (
              <div key={entry.id} className="grid grid-cols-12 gap-2 items-center px-3 py-2 hover:bg-slate-50/80">
                <div className="col-span-3">
                  <input
                    type="text"
                    value={entry.key}
                    onChange={(e) => handleUpdate(entry.id, "key", e.target.value)}
                    placeholder="Key name..."
                    className={INPUT}
                  />
                </div>
                <div className="col-span-8">
                  <input
                    type="text"
                    value={entry.value}
                    onChange={(e) => handleUpdate(entry.id, "value", e.target.value)}
                    placeholder="JSON value..."
                    className={INPUT}
                  />
                </div>
                <div className="col-span-1 text-right">
                  <button
                    type="button"
                    onClick={() => handleDelete(entry.id)}
                    className="p-1 text-red-600 hover:text-red-800 hover:bg-red-50 rounded text-xs font-semibold transition"
                    title="Delete Entry"
                  >
                    🗑️
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
