// プレイヤー管理画面（モックデータとUI実装）
import { useState } from "react";
import type { Dict } from "../../types";

export interface MockPlayer {
  account_id: string;      // Better Auth User IDに相当
  user_id: string;         // タイトルごとの Player ID
  display_name: string;
  email: string;
  ip: string;
  last_login_at: string;
  status: "active" | "banned" | "suspended";
  level: number;
  gold: number;
  gems: number;
  created_at: string;
}

const INITIAL_PLAYERS: MockPlayer[] = [
  {
    account_id: "acc_usr_9f81a2c3",
    user_id: "ply_001_hero",
    display_name: "ValiantKnight",
    email: "knight@example.com",
    ip:"192.168.1.100",
    last_login_at: "2026-12-18 14:32:00",
    status: "active",
    level: 45,
    gold: 125000,
    gems: 1200,
    created_at: "2026-10-01 10:00:00",
  },
  {
    account_id: "acc_usr_4b72e1f9",
    user_id: "ply_002_mage",
    display_name: "ArcaneMage",
    email: "mage@example.com",
    ip:"192.168.1.101",
    last_login_at: "2026-12-18 12:15:00",
    status: "active",
    level: 42,
    gold: 84000,
    gems: 450,
    created_at: "2026-10-05 11:20:00",
  },
  {
    account_id: "acc_usr_7c33d8a1",
    user_id: "ply_003_rogue",
    display_name: "ShadowRogue",
    email: "rogue@example.com",
    ip: "192.168.1.102",
    last_login_at: "2026-12-17 19:40:00",
    status: "suspended",
    level: 30,
    gold: 15200,
    gems: 50,
    created_at: "2026-11-01 15:10:00",
  },
  {
    account_id: "acc_usr_1d88b4e2",
    user_id: "ply_004_tank",
    display_name: "IronBastion",
    email: "tank@example.com",
    ip: "192.168.1.103",
    last_login_at: "2026-12-15 08:22:00",
    status: "banned",
    level: 18,
    gold: 3400,
    gems: 0,
    created_at: "2026-11-12 09:00:00",
  },
  {
    account_id: "acc_usr_5e99f6c7",
    user_id: "ply_005_healer",
    display_name: "DivinePriest",
    email: "priest@example.com",
    ip: "192.168.1.104",
    last_login_at: "2026-12-18 15:05:00",
    status: "active",
    level: 44,
    gold: 98000,
    gems: 2400,
    created_at: "2026-10-02 14:30:00",
  },
  {
    account_id: "acc_usr_3a22c1b8",
    user_id: "ply_006_archer",
    display_name: "WindSniper",
    email: "archer@example.com",
    ip: "192.168.1.105",
    last_login_at: "2026-12-16 22:11:00",
    status: "active",
    level: 37,
    gold: 45000,
    gems: 300,
    created_at: "2026-10-20 18:00:00",
  }
];

export function PlayersView({ dict, titleName }: { dict: Dict; titleName: string }) {
  const [players, setPlayers] = useState<MockPlayer[]>(INITIAL_PLAYERS);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedPlayer, setSelectedPlayer] = useState<MockPlayer | null>(null);
  const [activeTab, setActiveTab] = useState<"info" | "inventory" | "economy" | "userdata">("info");
  const [notification, setNotification] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3000);
  };

  const handleStatusChange = (userId: string, newStatus: MockPlayer["status"]) => {
    setPlayers(players.map(p => p.user_id === userId ? { ...p, status: newStatus } : p));
    if (selectedPlayer && selectedPlayer.user_id === userId) {
      setSelectedPlayer({ ...selectedPlayer, status: newStatus });
    }
    showToast(`Player ${userId} status updated to [${newStatus}]`);
  };

  const filteredPlayers = players.filter(p => {
    const matchesSearch =
      p.display_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.user_id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.account_id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.email.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === "all" || p.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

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
            <span className="text-2xl">👥</span>
            <h1 className="text-xl font-bold text-slate-800">Players Management</h1>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Active Title: <span className="font-semibold text-slate-700">{titleName}</span> — Manage player accounts, states, and game data.
          </p>
        </div>
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <div className="text-right hidden md:block">
            <div className="text-xs text-slate-400">Total Players</div>
            <div className="text-lg font-bold text-slate-700">{players.length}</div>
          </div>
        </div>
      </div>

      {/* 検索とフィルターバー */}
      <div className="bg-white p-4 rounded-xl shadow-xs border border-slate-200 flex flex-col sm:flex-row justify-between gap-4">
        <div className="relative flex-1">
          <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">🔍</span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Display Name, Player ID, Account ID, or Email..."
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500">Status:</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="banned">Banned</option>
          </select>
        </div>
      </div>

      {/* プレイヤー一覧テーブル */}
      <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Display Name / IDs</th>
                <th className="py-3 px-4">Last IP</th>
                <th className="py-3 px-4">Last Login</th>
                <th className="py-3 px-4">Created At</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredPlayers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    No players found matching your query.
                  </td>
                </tr>
              ) : (
                filteredPlayers.map((player) => (
                  <tr
                    key={player.user_id}
                    onClick={() => { setSelectedPlayer(player); setActiveTab("info"); }}
                    className="hover:bg-blue-50/40 transition cursor-pointer group"
                  >
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-800 group-hover:text-blue-600 transition flex items-center space-x-2">
                        <span>{player.display_name}</span>
                      </div>
                      <div className="text-xs font-mono text-slate-400 mt-0.5">
                        User: <span className="text-slate-600">{player.user_id}</span> | Acc: <span className="text-slate-600">{player.account_id}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-600 text-xs">
                      {player.ip}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-slate-500">
                      {player.last_login_at}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-slate-500">
                      {player.created_at}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        player.status === "active" ? "bg-emerald-100 text-emerald-800" :
                        player.status === "suspended" ? "bg-amber-100 text-amber-800" :
                        "bg-rose-100 text-rose-800"
                      }`}>
                        {player.status.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => { setSelectedPlayer(player); setActiveTab("info"); }}
                          className="px-3 py-1.5 bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 rounded-lg text-xs font-medium transition"
                        >
                          Details
                        </button>
                        {player.status === "active" ? (
                          <button
                            onClick={() => handleStatusChange(player.user_id, "banned")}
                            className="px-2 py-1.5 bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 rounded-lg text-xs font-medium transition"
                            title="Ban Player"
                          >
                            Ban
                          </button>
                        ) : (
                          <button
                            onClick={() => handleStatusChange(player.user_id, "active")}
                            className="px-2 py-1.5 bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-600 rounded-lg text-xs font-medium transition"
                            title="Unban / Activate"
                          >
                            Activate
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
      </div>

      {/* プレイヤー詳細モーダル */}
      {selectedPlayer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl overflow-hidden border border-slate-200 flex flex-col max-h-[90vh]">
            {/* モーダルヘッダー */}
            <div className="bg-slate-900 text-white px-6 py-4 flex justify-between items-center">
              <div>
                <div className="flex items-center space-x-3">
                  <h3 className="text-lg font-bold">{selectedPlayer.display_name}</h3>
                  <span className={`px-2 py-0.5 rounded text-xs font-semibold ${
                    selectedPlayer.status === "active" ? "bg-emerald-500 text-white" : "bg-rose-500 text-white"
                  }`}>
                    {selectedPlayer.status.toUpperCase()}
                  </span>
                </div>
                <p className="text-xs text-slate-400 font-mono mt-0.5">
                  Player ID: {selectedPlayer.user_id} | Account ID: {selectedPlayer.account_id}
                </p>
              </div>
              <button
                onClick={() => setSelectedPlayer(null)}
                className="text-slate-400 hover:text-white text-lg p-1 rounded-lg transition"
              >
                ✕
              </button>
            </div>

            {/* タブナビゲーション */}
            <div className="flex border-b border-slate-200 bg-slate-50 px-6 pt-2 space-x-6 text-sm">
              <button
                onClick={() => setActiveTab("info")}
                className={`pb-3 font-medium border-b-2 transition ${
                  activeTab === "info" ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                Profile & Status
              </button>
              <button
                onClick={() => setActiveTab("inventory")}
                className={`pb-3 font-medium border-b-2 transition ${
                  activeTab === "inventory" ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                Inventory Items
              </button>
              <button
                onClick={() => setActiveTab("economy")}
                className={`pb-3 font-medium border-b-2 transition ${
                  activeTab === "economy" ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                Virtual Currency
              </button>
              <button
                onClick={() => setActiveTab("userdata")}
                className={`pb-3 font-medium border-b-2 transition ${
                  activeTab === "userdata" ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                User Data (KV)
              </button>
            </div>

            {/* モーダルコンテンツ */}
            <div className="p-6 overflow-y-auto flex-1 space-y-6">
              {activeTab === "info" && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                      <div className="text-xs font-semibold text-slate-400 uppercase">Account Information</div>
                      <div className="mt-3 space-y-2 text-sm">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Email:</span>
                          <span className="font-medium text-slate-800">{selectedPlayer.email}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Account ID:</span>
                          <span className="font-mono text-xs text-slate-700">{selectedPlayer.account_id}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Created At:</span>
                          <span className="font-mono text-xs text-slate-700">{selectedPlayer.created_at}</span>
                        </div>
                      </div>
                    </div>

                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                      <div className="text-xs font-semibold text-slate-400 uppercase">Game Progress & State</div>
                      <div className="mt-3 space-y-2 text-sm">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Player ID:</span>
                          <span className="font-mono text-xs text-slate-700">{selectedPlayer.user_id}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Level:</span>
                          <span className="font-bold text-slate-800">Lv.{selectedPlayer.level}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Last Login:</span>
                          <span className="font-mono text-xs text-slate-700">{selectedPlayer.last_login_at}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* ステータス変更・BAN操作 */}
                  <div className="bg-rose-50/50 p-4 rounded-xl border border-rose-200">
                    <div className="text-xs font-semibold text-rose-800 uppercase">Moderation Actions</div>
                    <p className="text-xs text-slate-600 mt-1">
                      Change player moderation status or apply temporary/permanent bans.
                    </p>
                    <div className="mt-4 flex items-center gap-3">
                      <button
                        onClick={() => handleStatusChange(selectedPlayer.user_id, "active")}
                        className={`px-4 py-2 rounded-lg text-xs font-semibold transition ${
                          selectedPlayer.status === "active"
                            ? "bg-emerald-600 text-white shadow-xs"
                            : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        Active
                      </button>
                      <button
                        onClick={() => handleStatusChange(selectedPlayer.user_id, "suspended")}
                        className={`px-4 py-2 rounded-lg text-xs font-semibold transition ${
                          selectedPlayer.status === "suspended"
                            ? "bg-amber-600 text-white shadow-xs"
                            : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        Suspend (Temporary)
                      </button>
                      <button
                        onClick={() => handleStatusChange(selectedPlayer.user_id, "banned")}
                        className={`px-4 py-2 rounded-lg text-xs font-semibold transition ${
                          selectedPlayer.status === "banned"
                            ? "bg-rose-600 text-white shadow-xs"
                            : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        Ban (Permanent)
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "inventory" && (
                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <div className="text-sm font-semibold text-slate-700">Equipped & Stored Items</div>
                    <button onClick={() => showToast("Mock: Grant Item dialog opened")} className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-medium hover:bg-blue-700 transition">
                      + Grant Item
                    </button>
                  </div>
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs font-semibold text-slate-500 uppercase border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-4">Item Name</th>
                          <th className="py-2.5 px-4">Category</th>
                          <th className="py-2.5 px-4 text-center">Quantity / Level</th>
                          <th className="py-2.5 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        <tr>
                          <td className="py-3 px-4 font-medium text-slate-800">Excalibur (Weapon)</td>
                          <td className="py-3 px-4 text-xs text-slate-500">Weapon</td>
                          <td className="py-3 px-4 text-center font-mono">Lv.10 (Qty: 1)</td>
                          <td className="py-3 px-4 text-right">
                            <button onClick={() => showToast("Mock: Item removed")} className="text-xs text-rose-600 hover:underline">Revoke</button>
                          </td>
                        </tr>
                        <tr>
                          <td className="py-3 px-4 font-medium text-slate-800">Health Potion (Consumable)</td>
                          <td className="py-3 px-4 text-xs text-slate-500">Consumable</td>
                          <td className="py-3 px-4 text-center font-mono">Qty: 48</td>
                          <td className="py-3 px-4 text-right">
                            <button onClick={() => showToast("Mock: Item removed")} className="text-xs text-rose-600 hover:underline">Revoke</button>
                          </td>
                        </tr>
                        <tr>
                          <td className="py-3 px-4 font-medium text-slate-800">Mithril Ore (Material)</td>
                          <td className="py-3 px-4 text-xs text-slate-500">Material</td>
                          <td className="py-3 px-4 text-center font-mono">Qty: 125</td>
                          <td className="py-3 px-4 text-right">
                            <button onClick={() => showToast("Mock: Item removed")} className="text-xs text-rose-600 hover:underline">Revoke</button>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {activeTab === "economy" && (
                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <div className="text-sm font-semibold text-slate-700">Virtual Currency Balances</div>
                    <button onClick={() => showToast("Mock: Adjust Currency dialog opened")} className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-medium hover:bg-blue-700 transition">
                      + Adjust Currency
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="bg-amber-50/50 p-4 rounded-xl border border-amber-200 flex justify-between items-center">
                      <div>
                        <div className="text-xs font-semibold text-amber-800 uppercase">Gold (In-game Currency)</div>
                        <div className="text-2xl font-bold text-amber-900 mt-1 font-mono">{selectedPlayer.gold.toLocaleString()} G</div>
                      </div>
                      <span className="text-2xl">🪙</span>
                    </div>
                    <div className="bg-purple-50/50 p-4 rounded-xl border border-purple-200 flex justify-between items-center">
                      <div>
                        <div className="text-xs font-semibold text-purple-800 uppercase">Gems (Paid Currency)</div>
                        <div className="text-2xl font-bold text-purple-900 mt-1 font-mono">{selectedPlayer.gems.toLocaleString()} Gems</div>
                      </div>
                      <span className="text-2xl">💎</span>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "userdata" && (
                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <div className="text-sm font-semibold text-slate-700">Player Custom KV Data (User Data)</div>
                    <button onClick={() => showToast("Mock: Add KV Key dialog opened")} className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-medium hover:bg-blue-700 transition">
                      + Add Key
                    </button>
                  </div>
                  <div className="bg-slate-900 text-emerald-400 p-4 rounded-xl font-mono text-xs overflow-x-auto shadow-inner">
                    <pre>{JSON.stringify({
                      tutorial_completed: true,
                      last_checkpoint: "stage_3_boss",
                      settings: { bgm_volume: 0.8, sfx_volume: 1.0 },
                      unlocked_achievements: ["first_win", "collector_1", "boss_slayer"]
                    }, null, 2)}</pre>
                  </div>
                </div>
              )}
            </div>

            {/* モーダルフッター */}
            <div className="bg-slate-50 px-6 py-3 border-t border-slate-200 flex justify-end">
              <button
                onClick={() => setSelectedPlayer(null)}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-sm font-medium transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
