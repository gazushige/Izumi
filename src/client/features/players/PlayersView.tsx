import { useState, useEffect } from "react";
import type { Dict } from "../../types";

export interface DBPlayer {
  account_id: string;      // Better Auth User ID
  user_id: string;         // タイトルごとの Player ID
  display_name: string;
  email: string;
  ip: string;
  last_login_at: string;
  created_at: string;
  status: "active" | "suspended" | "banned";
  level: number;
  gold: number;
  gems: number;
  guild: { id: string; name: string; role: string } | null;
}

interface FriendRelation {
  id: string;
  other_player_id: string;
  other_display_name: string;
  status: "Pending" | "Accepted" | "Blocked";
  direction: "outgoing" | "incoming";
  created_at: string;
  updated_at: string;
}

export function PlayersView({ dict, titleId, titleName, myRole }: { dict: Dict; titleId: string; titleName: string; myRole: string }) {
  const [players, setPlayers] = useState<DBPlayer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedPlayer, setSelectedPlayer] = useState<DBPlayer | null>(null);
  const [activeTab, setActiveTab] = useState<"info" | "inventory" | "economy" | "userdata" | "friends">("info");
  const [notification, setNotification] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [friends, setFriends] = useState<FriendRelation[]>([]);
  const [friendsLoading, setFriendsLoading] = useState(false);
  const [friendsError, setFriendsError] = useState<string | null>(null);
  const [selectedPurchase, setSelectedPurchase] = useState<any | null>(null);
  const [economyLogTab, setEconomyLogTab] = useState<"billing" | "gacha">("billing");

  const showToast = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3000);
  };

  // ① 選択中のタイトルのプレイヤー一覧をDBから取得
  const fetchPlayers = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/players/${titleId}`);
      const data = await res.json() as { success?: boolean; players?: DBPlayer[]; error?: string };
      if (!res.ok || !data.success) {
        setPlayers([]);
        return;
      }
      setPlayers(data.players || []);
    } catch {
      setPlayers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPlayers();
  }, [titleId]);

  const fetchFriends = async (playerId: string) => {
    setFriendsLoading(true);
    setFriendsError(null);
    try {
      const res = await fetch(`/api/admin/players/${playerId}/friends`);
      const data = await res.json() as { success?: boolean; friends?: FriendRelation[]; error?: string };
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to load friends");
      }
      setFriends(data.friends || []);
    } catch (err: any) {
      setFriends([]);
      setFriendsError(err.message || "Failed to load friends");
    } finally {
      setFriendsLoading(false);
    }
  };

  useEffect(() => {
    if (selectedPlayer && activeTab === "friends") {
      fetchFriends(selectedPlayer.user_id);
    }
  }, [selectedPlayer?.user_id, activeTab]);

  // ② プレイヤーのステータス変更（BAN / Suspend / Active）
  const handleStatusChange = async (playerId: string, newStatus: DBPlayer["status"]) => {
    // 権限チェック (root または senior_staff のみ)
    if (myRole !== "root" && myRole !== "senior_staff") {
      showToast("Error: Senior staff or root admin role is required to modify player status.");
      return;
    }

    try {
      const res = await fetch(`/api/admin/players/${playerId}/status`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json() as { success?: boolean; error?: string };
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to update status");
      }
      showToast(`Player status updated to [${newStatus}] successfully.`);
      fetchPlayers();
      if (selectedPlayer && selectedPlayer.user_id === playerId) {
        setSelectedPlayer({ ...selectedPlayer, status: newStatus });
      }
    } catch (err: any) {
      showToast(`Error: ${err.message}`);
    }
  };

  // ②③ ハードデリート（法的トラブル等の非常用・rootのみ）
  const handleHardDelete = async (playerId: string) => {
    if (myRole !== "root") {
      showToast("Error: Only root admin can perform hard deletion.");
      return;
    }

    try {
      const res = await fetch(`/api/admin/players/${playerId}`, {
        method: "DELETE",
      });
      const data = await res.json() as { success?: boolean; error?: string };
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to delete player");
      }
      showToast("Player permanently deleted.");
      setShowDeleteConfirm(false);
      setSelectedPlayer(null);
      fetchPlayers();
    } catch (err: any) {
      showToast(`Error: ${err.message}`);
    }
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
            Active Title: <span className="font-semibold text-slate-700">{titleName}</span> ({titleId}) — Filtered to current game title.
          </p>
        </div>
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <button
            onClick={fetchPlayers}
            className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium transition flex items-center gap-1.5"
          >
            <span>🔄</span> Refresh
          </button>
          <div className="text-right hidden md:block pl-3 border-l border-slate-200">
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
        {loading ? (
          <div className="py-20 text-center text-slate-400 animate-pulse">Loading players from database...</div>
        ) : (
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
                      No players found for this title matching your query.
                    </td>
                  </tr>
                ) : (
                  filteredPlayers.map((player) => (
                    <tr
                      key={player.user_id}
                      onClick={() => { setSelectedPlayer(player); setActiveTab("info"); setShowDeleteConfirm(false); setFriends([]); setFriendsError(null); }}
                      className="hover:bg-blue-50/40 transition cursor-pointer group"
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800 group-hover:text-blue-600 transition flex items-center space-x-2">
                          <span>{player.display_name}</span>
                        </div>
                        <div className="text-xs font-mono text-slate-400 mt-0.5">
                          Player: <span className="text-slate-600">{player.user_id}</span> | Account: <span className="text-slate-600">{player.account_id}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 text-xs font-mono">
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
                            onClick={() => { setSelectedPlayer(player); setActiveTab("info"); setShowDeleteConfirm(false); setFriends([]); setFriendsError(null); }}
                            className="px-3 py-1.5 bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 rounded-lg text-xs font-medium transition"
                          >
                            Details
                          </button>
                          {player.status === "active" ? (
                            <button
                              onClick={() => handleStatusChange(player.user_id, "banned")}
                              className="px-2 py-1.5 bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 rounded-lg text-xs font-medium transition"
                              title="Ban Player (Requires Senior+)"
                            >
                              Ban
                            </button>
                          ) : (
                            <button
                              onClick={() => handleStatusChange(player.user_id, "active")}
                              className="px-2 py-1.5 bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-600 rounded-lg text-xs font-medium transition"
                              title="Activate Player (Requires Senior+)"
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
        )}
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
                onClick={() => { setSelectedPlayer(null); setSelectedPurchase(null); }}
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
                Economy
              </button>
              <button
                onClick={() => setActiveTab("userdata")}
                className={`pb-3 font-medium border-b-2 transition ${
                  activeTab === "userdata" ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                User Data (KV)
              </button>
              <button
                onClick={() => setActiveTab("friends")}
                className={`pb-3 font-medium border-b-2 transition ${
                  activeTab === "friends" ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                Friends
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
                          <span className="text-slate-500">Last IP:</span>
                          <span className="font-mono text-xs text-slate-700">{selectedPlayer.ip}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Last Login:</span>
                          <span className="font-mono text-xs text-slate-700">{selectedPlayer.last_login_at}</span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="text-slate-500">Guild:</span>
                          {selectedPlayer.guild ? (
                            <span className="font-medium text-slate-800 text-right">
                              {selectedPlayer.guild.name}
                              <span className="ml-2 text-xs text-slate-500">({selectedPlayer.guild.role})</span>
                            </span>
                          ) : (
                            <span className="text-slate-400">Not in a guild</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* ステータス変更・BAN操作 (シニアスタッフ以上) */}
                  <div className="bg-rose-50/50 p-4 rounded-xl border border-rose-200">
                    <div className="text-xs font-semibold text-rose-800 uppercase flex justify-between items-center">
                      <span>Moderation Actions (Requires Senior Staff or Root)</span>
                      <span className="text-slate-500 font-normal">Your Role: {myRole}</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      Change player moderation status. Normal practice uses soft status changes (Ban / Suspend).
                    </p>
                    <div className="mt-4 flex flex-wrap items-center gap-3">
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

                    {/* ハードデリート（法的トラブル・ユーザーからの削除要請時の非常用・Rootのみ） */}
                    <div className="mt-6 pt-4 border-t border-rose-200 flex justify-between items-center">
                      <div>
                        <div className="text-xs font-bold text-rose-900">Danger Zone: Hard Deletion</div>
                        <div className="text-[11px] text-rose-700">Permanent physical deletion from DB (for legal requests or user data removal). Root only.</div>
                      </div>
                      {!showDeleteConfirm ? (
                        <button
                          onClick={() => setShowDeleteConfirm(true)}
                          className="px-3 py-1.5 bg-rose-700 hover:bg-rose-800 text-white rounded-lg text-xs font-medium transition"
                        >
                          Hard Delete...
                        </button>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleHardDelete(selectedPlayer.user_id)}
                            className="px-3 py-1.5 bg-rose-900 hover:bg-black text-white rounded-lg text-xs font-bold transition animate-pulse"
                          >
                            Confirm Delete
                          </button>
                          <button
                            onClick={() => setShowDeleteConfirm(false)}
                            className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-xs font-medium transition"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "inventory" && (
                <div className="space-y-4">
                  <div className="text-sm font-semibold text-slate-700">Equipped & Stored Items (Database Connected)</div>
                  <div className="border border-slate-200 rounded-xl overflow-hidden p-6 text-center text-slate-500 text-xs">
                    Inventory and item management for this player will be populated from DB repositories.
                  </div>
                </div>
              )}

                                          {activeTab === "economy" && (
                <div className="space-y-6">
                  {(() => {
                    const purchaseHistory: any[] = [];

                    return (
                      <>
                        <div>
                          <div className="flex items-center justify-between gap-3">
                            <div>
                              <div className="text-sm font-semibold text-slate-700">Virtual Currency Balances</div>
                              <p className="text-[11px] text-slate-500 mt-1">
                                Account scope (shared across players in the same account/title). Account ID: <span className="font-mono">{selectedPlayer.account_id}</span>
                              </p>
                            </div>
                            <span className="text-[10px] px-2 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200 font-semibold">Account scope</span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-3">
                            <div className="bg-amber-50/50 p-4 rounded-xl border border-amber-200">
                              <div className="flex items-start justify-between gap-3">
                                <div>
                                  <div className="text-xs font-semibold text-amber-800 uppercase">GEM (free_first)</div>
                                  <div className="text-2xl font-bold text-amber-900 mt-1 font-mono">{(selectedPlayer.gems + 120).toLocaleString()}</div>
                                  <div className="text-[11px] text-amber-800/80 mt-1">Total = paid + free</div>
                                </div>
                                <span className="text-2xl">💎</span>
                              </div>
                              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                                <div className="bg-white/70 border border-amber-200 rounded-lg px-2.5 py-2">
                                  <div className="text-amber-700 font-semibold">Paid</div>
                                  <div className="font-mono text-amber-900 mt-0.5">{Math.floor(selectedPlayer.gems * 0.4).toLocaleString()}</div>
                                </div>
                                <div className="bg-white/70 border border-amber-200 rounded-lg px-2.5 py-2">
                                  <div className="text-amber-700 font-semibold">Free</div>
                                  <div className="font-mono text-amber-900 mt-0.5">{(selectedPlayer.gems - Math.floor(selectedPlayer.gems * 0.4) + 120).toLocaleString()}</div>
                                </div>
                              </div>
                            </div>

                            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                              <div className="flex items-start justify-between gap-3">
                                <div>
                                  <div className="text-xs font-semibold text-slate-700 uppercase">EVENT_TICKET (free_only)</div>
                                  <div className="text-2xl font-bold text-slate-900 mt-1 font-mono">3</div>
                                  <div className="text-[11px] text-slate-500 mt-1">Free pool only</div>
                                </div>
                                <span className="text-2xl">🎟️</span>
                              </div>
                              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                                <div className="bg-white border border-slate-200 rounded-lg px-2.5 py-2">
                                  <div className="text-slate-500 font-semibold">Paid</div>
                                  <div className="font-mono text-slate-400 mt-0.5">-</div>
                                </div>
                                <div className="bg-white border border-slate-200 rounded-lg px-2.5 py-2">
                                  <div className="text-slate-600 font-semibold">Free</div>
                                  <div className="font-mono text-slate-900 mt-0.5">3</div>
                                </div>
                              </div>
                            </div>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-2">
                            Consumption rule (fixed): free → paid. Balances/ledger are separated by paid/free pools.
                          </p>
                        </div>

                                                <div className="border-t border-slate-200 pt-4">
                          <div className="flex items-center justify-between gap-3 mb-3">
                            <div>
                              <div className="text-sm font-semibold text-slate-700">Transaction Log</div>
                              <p className="text-[11px] text-slate-500 mt-1">
                                Account-scoped logs. Billing logs and gacha logs are separated.
                              </p>
                            </div>
                          </div>

                          <div className="flex border-b border-slate-200 mb-3 space-x-4 text-sm">
                            <button
                              onClick={() => setEconomyLogTab("billing")}
                              className={`pb-2 font-medium border-b-2 transition ${economyLogTab === "billing" ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500 hover:text-slate-800"}`}
                            >
                              課金ログ
                            </button>
                            <button
                              onClick={() => setEconomyLogTab("gacha")}
                              className={`pb-2 font-medium border-b-2 transition ${economyLogTab === "gacha" ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500 hover:text-slate-800"}`}
                            >
                              ガチャログ
                            </button>
                          </div>

                          {economyLogTab === "billing" && (
                            <>
                              <p className="text-[11px] text-slate-500 mb-2">
                                Money-related only (Purchase/Refund). Gacha draw history is excluded.
                              </p>
                              <div className="border border-slate-200 rounded-xl overflow-hidden">
                                <table className="w-full text-left text-sm">
                                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 uppercase">
                                    <tr>
                                      <th className="py-2.5 px-4">Date</th>
                                      <th className="py-2.5 px-4">Type</th>
                                      <th className="py-2.5 px-4">Item / Reason</th>
                                      <th className="py-2.5 px-4">Amount</th>
                                      <th className="py-2.5 px-4">Balance After (P/F)</th>
                                      <th className="py-2.5 px-4 text-right">Detail</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {purchaseHistory.length === 0 ? (
                                      <tr><td colSpan={6} className="py-8 text-center text-slate-400 text-xs">No money-related purchase/refund history.</td></tr>
                                    ) : purchaseHistory.map((row) => (
                                      <tr key={row.id} className="hover:bg-slate-50">
                                        <td className="py-2.5 px-4 text-xs font-mono text-slate-500 whitespace-nowrap">{row.date}</td>
                                        <td className="py-2.5 px-4">
                                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                                            row.type === "Purchase"
                                              ? "bg-blue-50 text-blue-700 border-blue-200"
                                              : "bg-rose-50 text-rose-700 border-rose-200"
                                          }`}>
                                            {row.type}
                                          </span>
                                        </td>
                                        <td className="py-2.5 px-4 text-xs text-slate-700">
                                          <div>{row.reason}</div>
                                          <div className="text-[11px] text-slate-400 font-mono mt-0.5">{row.provider} / {row.providerTransactionId}</div>
                                        </td>
                                        <td className="py-2.5 px-4 text-xs font-mono text-slate-700 whitespace-nowrap">
                                          <div className={row.paidAmountChange >= 0 ? "text-emerald-700 font-semibold" : "text-rose-700 font-semibold"}>
                                            {row.paidAmountChange > 0 ? `+${row.paidAmountChange}` : row.paidAmountChange} {row.currencyCode} (paid)
                                          </div>
                                          <div className="text-[11px] text-slate-500 mt-0.5">
                                            {row.realMoneyCurrency} {row.realMoneyAmount}
                                          </div>
                                        </td>
                                        <td className="py-2.5 px-4 text-xs font-mono text-slate-600 whitespace-nowrap">{row.paidBalanceAfter.toLocaleString()} / {row.freeBalanceAfter.toLocaleString()}</td>
                                        <td className="py-2.5 px-4 text-right">
                                          <button
                                            onClick={() => setSelectedPurchase(row)}
                                            className="px-3 py-1.5 bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 rounded-lg text-xs font-medium transition"
                                          >
                                            Details
                                          </button>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                              <p className="text-[11px] text-slate-500 mt-2">
                                Audit note: money-related records are protected from account/player deletion and stored as immutable snapshots (no post-hoc edit/hide/tamper).
                              </p>
                            </>
                          )}

                          {economyLogTab === "gacha" && (
                            <>
                              <p className="text-[11px] text-slate-500 mb-2">
                                Gacha draw logs (server-authoritative). Includes draw result snapshot / RNG seed for verification. Stored separately from money-related billing logs.
                              </p>
                              <div className="border border-slate-200 rounded-xl overflow-hidden">
                                <table className="w-full text-left text-sm">
                                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 uppercase">
                                    <tr>
                                      <th className="py-2.5 px-4">Date</th>
                                      <th className="py-2.5 px-4">Gacha</th>
                                      <th className="py-2.5 px-4">Pulls</th>
                                      <th className="py-2.5 px-4">Cost</th>
                                      <th className="py-2.5 px-4">Result</th>
                                      <th className="py-2.5 px-4 text-right">Detail</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    <tr><td colSpan={6} className="py-8 text-center text-slate-400 text-xs">No gacha draw logs.</td></tr>
                                  </tbody>
                                </table>
                              </div>
                            </>
                          )}
                        </div>
{selectedPurchase && (
                          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
                            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden border border-slate-200 flex flex-col max-h-[90vh]">
                              <div className="bg-slate-900 text-white px-6 py-4 flex justify-between items-center">
                                <div>
                                  <h3 className="text-lg font-bold">Purchase History Detail</h3>
                                  <p className="text-xs text-slate-300 mt-0.5 font-mono">{selectedPurchase.id} / {selectedPurchase.type}</p>
                                </div>
                                <button onClick={() => setSelectedPurchase(null)} className="text-slate-400 hover:text-white text-lg p-1 rounded-lg transition">✕</button>
                              </div>
                              <div className="p-6 overflow-y-auto space-y-4">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                                  {[
                                    ["Transaction ID", selectedPurchase.id],
                                    ["Date", selectedPurchase.date],
                                    ["Type", selectedPurchase.type],
                                    ["Reason", selectedPurchase.reason],
                                    ["Account ID (snapshot)", selectedPurchase.accountIdSnapshot],
                                    ["Player ID (snapshot)", selectedPurchase.playerIdSnapshot],
                                    ["Title ID", selectedPurchase.titleId],
                                    ["Currency", selectedPurchase.currencyCode],
                                    ["Paid Δ", String(selectedPurchase.paidAmountChange)],
                                    ["Free Δ", String(selectedPurchase.freeAmountChange)],
                                    ["Balance After (Paid)", String(selectedPurchase.paidBalanceAfter)],
                                    ["Balance After (Free)", String(selectedPurchase.freeBalanceAfter)],
                                    ["Provider", selectedPurchase.provider],
                                    ["Provider Transaction ID", selectedPurchase.providerTransactionId],
                                    ["Provider Event ID", selectedPurchase.providerEventId],
                                    ["Real Money Amount", `${selectedPurchase.realMoneyCurrency} ${selectedPurchase.realMoneyAmount}`],
                                    ["Idempotency Key", selectedPurchase.idempotencyKey],
                                    ["Snapshot Hash", selectedPurchase.snapshotHash],
                                  ].map(([label, value]) => (
                                    <div key={String(label)} className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                                      <div className="text-[11px] font-semibold text-slate-500 uppercase">{label}</div>
                                      <div className="text-sm text-slate-800 mt-1 font-mono break-all">{String(value ?? "-")}</div>
                                    </div>
                                  ))}
                                </div>

                                <div>
                                  <div className="text-xs font-bold text-slate-700 uppercase mb-2">Metadata (JSON)</div>
                                  <pre className="bg-slate-900 text-emerald-400 p-4 rounded-xl font-mono text-xs overflow-x-auto shadow-inner">
{JSON.stringify(selectedPurchase.metadata, null, 2)}
                                  </pre>
                                </div>

                                <div>
                                  <div className="text-xs font-bold text-slate-700 uppercase mb-2">Full Record (Immutable Snapshot)</div>
                                  <pre className="bg-slate-900 text-slate-200 p-4 rounded-xl font-mono text-xs overflow-x-auto shadow-inner">
{JSON.stringify(selectedPurchase, null, 2)}
                                  </pre>
                                </div>

                                <div className="text-[11px] text-slate-500 bg-amber-50 border border-amber-200 rounded-lg p-3">
                                  This record is audit-protected: append-only, no update/delete, and retained even if account/player is deleted. Snapshot/hash is fixed at creation time.
                                </div>
                              </div>
                              <div className="px-6 py-4 border-t border-slate-200 bg-white flex justify-end">
                                <button onClick={() => setSelectedPurchase(null)} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-semibold transition">Close</button>
                              </div>
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}
{activeTab === "userdata" && (
                <div className="space-y-4">
                  <div className="text-sm font-semibold text-slate-700">Player Custom KV Data (User Data)</div>
                  <div className="bg-slate-900 text-emerald-400 p-4 rounded-xl font-mono text-xs overflow-x-auto shadow-inner">
                    <pre>{JSON.stringify({
                      tutorial_completed: true,
                      last_checkpoint: "stage_1",
                    }, null, 2)}</pre>
                  </div>
                </div>
              )}

              {activeTab === "friends" && (
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="text-sm font-semibold text-slate-700">Friend Relationships (Read-only)</div>
                      <p className="text-xs text-slate-500 mt-1">
                        View-only. Admins do not intervene in player relationships. If either player is deleted, the friend relation is removed automatically (cascade).
                      </p>
                    </div>
                    <button
                      onClick={() => fetchFriends(selectedPlayer.user_id)}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium transition"
                    >
                      Refresh
                    </button>
                  </div>

                  {friendsLoading ? (
                    <div className="py-10 text-center text-slate-400 animate-pulse">Loading friend relations...</div>
                  ) : friendsError ? (
                    <div className="p-4 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-sm">{friendsError}</div>
                  ) : friends.length === 0 ? (
                    <div className="py-10 text-center text-slate-400 border border-slate-200 rounded-xl bg-slate-50">
                      No friend relations found for this player.
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                          <div className="text-[11px] font-semibold text-emerald-700 uppercase">Mutual</div>
                          <div className="text-lg font-bold text-emerald-900">{friends.filter((f) => f.status === "Accepted").length}</div>
                        </div>
                        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                          <div className="text-[11px] font-semibold text-amber-700 uppercase">Pending (Sent)</div>
                          <div className="text-lg font-bold text-amber-900">{friends.filter((f) => f.status === "Pending" && f.direction === "outgoing").length}</div>
                        </div>
                        <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                          <div className="text-[11px] font-semibold text-blue-700 uppercase">Pending (Received)</div>
                          <div className="text-lg font-bold text-blue-900">{friends.filter((f) => f.status === "Pending" && f.direction === "incoming").length}</div>
                        </div>
                        <div className="bg-slate-100 border border-slate-200 rounded-lg p-3">
                          <div className="text-[11px] font-semibold text-slate-600 uppercase">Blocked</div>
                          <div className="text-lg font-bold text-slate-800">{friends.filter((f) => f.status === "Blocked").length}</div>
                        </div>
                      </div>

                      <div className="border border-slate-200 rounded-xl overflow-hidden">
                        <table className="w-full text-left text-sm">
                          <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 uppercase">
                            <tr>
                              <th className="py-2.5 px-4">Other Player</th>
                              <th className="py-2.5 px-4">Status</th>
                              <th className="py-2.5 px-4">Direction</th>
                              <th className="py-2.5 px-4">Created</th>
                              <th className="py-2.5 px-4">Updated</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {friends.map((f) => {
                              const label =
                                f.status === "Accepted"
                                  ? "Mutual (Accepted)"
                                  : f.status === "Pending" && f.direction === "outgoing"
                                    ? "Pending (Sent by this player)"
                                    : f.status === "Pending" && f.direction === "incoming"
                                      ? "Pending (Received)"
                                      : f.status === "Blocked" && f.direction === "outgoing"
                                        ? "Blocked (by this player)"
                                        : "Blocked (by other player)";
                              const badgeClass =
                                f.status === "Accepted"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : f.status === "Pending"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-slate-200 text-slate-700";
                              return (
                                <tr key={f.id} className="hover:bg-slate-50">
                                  <td className="py-2.5 px-4">
                                    <div className="font-medium text-slate-800">{f.other_display_name}</div>
                                    <div className="text-xs font-mono text-slate-400">{f.other_player_id}</div>
                                  </td>
                                  <td className="py-2.5 px-4">
                                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${badgeClass}`}>
                                      {label}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-4 text-xs text-slate-600">
                                    {f.direction === "outgoing" ? "This player → Other" : "Other → This player"}
                                  </td>
                                  <td className="py-2.5 px-4 text-xs font-mono text-slate-500">{f.created_at}</td>
                                  <td className="py-2.5 px-4 text-xs font-mono text-slate-500">{f.updated_at}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* モーダルフッター */}
            <div className="bg-slate-50 px-6 py-3 border-t border-slate-200 flex justify-end">
              <button
                onClick={() => { setSelectedPlayer(null); setSelectedPurchase(null); }}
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
