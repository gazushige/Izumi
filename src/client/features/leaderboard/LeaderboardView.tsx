import { useEffect, useMemo, useState } from "react";
import type { AccountRole, Dict } from "../../types";

type BoardSummary = {
  id: string;
  titleId: string;
  leaderboardName: string;
  displayName: string;
  description: string;
  sortOrder: "asc" | "desc";
  recordMode: "best" | "append";
  seasonKey: string | null;
  isArchived: boolean;
  createdAt: number;
  updatedAt: number;
  entryCount: number;
};

type LeaderboardEntry = {
  id: string;
  titleId: string;
  leaderboardName: string;
  playerId: string;
  playerDisplayName: string | null;
  score: number;
  metadata: unknown;
  createdAt: number;
  updatedAt: number;
};

type SortOrder = "desc" | "asc";

export function LeaderboardView({
  dict: _dict,
  titleId,
  titleName,
  myRole,
}: {
  dict: Dict;
  titleId: string;
  titleName: string;
  myRole: AccountRole;
}) {
  const canManage = myRole === "root" || myRole === "senior_staff";

  const [boards, setBoards] = useState<BoardSummary[]>([]);
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [selectedBoard, setSelectedBoard] = useState<string>("");
  const [boardFilter, setBoardFilter] = useState("");
  const [loadingBoards, setLoadingBoards] = useState(true);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");

  // create board modal
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDisplayName, setNewDisplayName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newSortOrder, setNewSortOrder] = useState<SortOrder>("desc");
  const [newRecordMode, setNewRecordMode] = useState<"best" | "append">("best");
  const [newSeasonKey, setNewSeasonKey] = useState("");
  const [creating, setCreating] = useState(false);

  // delete board confirm
  const [deleteTarget, setDeleteTarget] = useState<BoardSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const selectedDef = useMemo(
    () => boards.find((b) => b.leaderboardName === selectedBoard) ?? null,
    [boards, selectedBoard],
  );

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 3000);
  };

  const fetchBoards = async (keepSelection = true) => {
    setLoadingBoards(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/leaderboards/boards/${titleId}`);
      const data = (await res.json()) as { success?: boolean; boards?: BoardSummary[]; error?: string };
      if (!res.ok || data.error) throw new Error(data.error || "Failed to load leaderboards");
      const next = data.boards || [];
      setBoards(next);
      if (!keepSelection) {
        const first = next[0]?.leaderboardName ?? "";
        setSelectedBoard(first);
        const def = next[0];
        if (def) setSortOrder(def.sortOrder);
      } else {
        setSelectedBoard((prev) => {
          if (prev && next.some((b) => b.leaderboardName === prev)) return prev;
          const first = next[0]?.leaderboardName ?? "";
          const def = next[0];
          if (def) setSortOrder(def.sortOrder);
          return first;
        });
      }
    } catch (e: any) {
      setBoards([]);
      setError(e?.message || "Failed to load leaderboards");
    } finally {
      setLoadingBoards(false);
    }
  };

  const fetchEntries = async (boardName: string, sort: SortOrder) => {
    if (!boardName) {
      setEntries([]);
      setTotal(0);
      return;
    }
    setLoadingEntries(true);
    setError(null);
    try {
      const params = new URLSearchParams({ name: boardName, limit: "200", offset: "0", sort });
      const res = await fetch(`/api/admin/leaderboards/entries/${titleId}?${params.toString()}`);
      const data = (await res.json()) as {
        success?: boolean;
        entries?: LeaderboardEntry[];
        total?: number;
        error?: string;
      };
      if (!res.ok || data.error) throw new Error(data.error || "Failed to load entries");
      setEntries(data.entries || []);
      setTotal(data.total ?? 0);
    } catch (e: any) {
      setEntries([]);
      setTotal(0);
      setError(e?.message || "Failed to load entries");
    } finally {
      setLoadingEntries(false);
    }
  };

  useEffect(() => {
    setSelectedBoard("");
    fetchBoards(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [titleId]);

  useEffect(() => {
    fetchEntries(selectedBoard, sortOrder);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBoard, titleId, sortOrder]);

  const filteredBoards = useMemo(() => {
    const q = boardFilter.trim().toLowerCase();
    if (!q) return boards;
    return boards.filter(
      (b) =>
        b.leaderboardName.toLowerCase().includes(q) ||
        b.displayName.toLowerCase().includes(q) ||
        (b.seasonKey ?? "").toLowerCase().includes(q),
    );
  }, [boards, boardFilter]);

  const formatDate = (ms: number | null | undefined) => {
    if (!ms) return "-";
    return new Date(ms).toLocaleString();
  };

  const onSelectBoard = (name: string) => {
    setSelectedBoard(name);
    const def = boards.find((b) => b.leaderboardName === name);
    if (def) setSortOrder(def.sortOrder);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const leaderboardName = newName.trim();
    const displayName = newDisplayName.trim() || leaderboardName;
    if (!leaderboardName) {
      alert("leaderboardName is required.");
      return;
    }
    if (!/^[a-zA-Z0-9_.-]{1,64}$/.test(leaderboardName)) {
      alert("leaderboardName must match /^[a-zA-Z0-9_.-]{1,64}$/");
      return;
    }
    setCreating(true);
    try {
      const res = await fetch(`/api/admin/leaderboards/boards/${titleId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leaderboardName,
          displayName,
          description: newDescription,
          sortOrder: newSortOrder,
          recordMode: newRecordMode,
          seasonKey: newSeasonKey.trim() || null,
        }),
      });
      const data = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || data.error) throw new Error(data.error || "Failed to create board");
      setShowCreate(false);
      setNewName("");
      setNewDisplayName("");
      setNewDescription("");
      setNewSortOrder("desc");
      setNewRecordMode("best");
      setNewSeasonKey("");
      showNotice(`Board "${leaderboardName}" created.`);
      await fetchBoards(true);
      setSelectedBoard(leaderboardName);
      setSortOrder(newSortOrder);
    } catch (e: any) {
      alert(e?.message || "Failed to create board");
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/admin/leaderboards/boards/${encodeURIComponent(titleId)}/${encodeURIComponent(deleteTarget.leaderboardName)}`,
        { method: "DELETE" },
      );
      const data = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || data.error) throw new Error(data.error || "Failed to delete board");
      showNotice(`Board "${deleteTarget.leaderboardName}" deleted.`);
      setDeleteTarget(null);
      await fetchBoards(false);
    } catch (e: any) {
      alert(e?.message || "Failed to delete board");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {notice && (
        <div className="fixed top-5 right-5 z-50 bg-emerald-600 text-white px-5 py-3 rounded-xl shadow-2xl">
          <span className="font-semibold">{notice}</span>
        </div>
      )}

      <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2 text-indigo-600 font-medium text-sm mb-1">
              <span>🏆 Leaderboards</span>
              <span>/</span>
              <span className="text-slate-500">{titleName}</span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900">Leaderboards</h1>
            <p className="text-slate-500 text-sm mt-1">
              Manage ranking boards for this title. Entry registration is API-only (server-authoritative).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => { fetchBoards(true); fetchEntries(selectedBoard, sortOrder); }}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-xl text-sm transition"
            >
              ↻ Refresh
            </button>
            {canManage && (
              <button
                onClick={() => setShowCreate(true)}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-sm shadow-sm transition"
              >
                + Create Board
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 左: ボード一覧 */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-slate-900">Boards</h2>
              <span className="text-xs text-slate-500">{boards.length} total</span>
            </div>
            <input
              type="text"
              placeholder="Filter by name..."
              value={boardFilter}
              onChange={(e) => setBoardFilter(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="max-h-[560px] overflow-y-auto divide-y divide-slate-100">
            {loadingBoards ? (
              <div className="p-6 text-sm text-slate-400 animate-pulse">Loading boards...</div>
            ) : filteredBoards.length === 0 ? (
              <div className="p-8 text-center text-slate-400">
                <div className="text-3xl mb-2">📭</div>
                <p className="text-sm font-medium">No leaderboards yet</p>
                <p className="text-xs mt-1">{canManage ? "Create a board to get started." : "Boards are created by senior staff."}</p>
              </div>
            ) : (
              filteredBoards.map((b) => (
                <button
                  key={b.id}
                  onClick={() => onSelectBoard(b.leaderboardName)}
                  className={`w-full text-left px-5 py-4 hover:bg-slate-50 transition ${
                    selectedBoard === b.leaderboardName ? "bg-indigo-50 border-l-4 border-indigo-500" : "border-l-4 border-transparent"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 text-sm truncate">{b.displayName}</span>
                    <span className="text-[11px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full whitespace-nowrap">
                      {b.entryCount} entries
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 font-mono truncate">{b.leaderboardName}</div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100">
                      {b.sortOrder === "desc" ? "↓ desc" : "↑ asc"}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                      {b.recordMode === "best" ? "best (1/player)" : "append (multi)"}
                    </span>
                    {b.seasonKey && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                        season: {b.seasonKey}
                      </span>
                    )}
                    {b.isArchived && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-slate-200 text-slate-600">archived</span>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* 右: エントリ一覧（閲覧のみ） */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-slate-900">
                  {selectedDef ? `Entries: ${selectedDef.displayName}` : "Entries"}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {selectedDef ? (
                    <>
                      <span className="font-mono">{selectedDef.leaderboardName}</span>
                      <span> · {total} entries (showing up to 200) · {selectedDef.recordMode === "best" ? "self-best per player" : "append mode (multiple rows per player allowed)"}</span>
                    </>
                  ) : "Select a board to view entries."}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-lg border border-slate-300 bg-white overflow-hidden">
                  <button
                    onClick={() => setSortOrder("desc")}
                    className={`px-3 py-1.5 text-xs font-semibold transition ${sortOrder === "desc" ? "bg-indigo-600 text-white" : "text-slate-700 hover:bg-slate-50"}`}
                    title="Higher score is better"
                  >
                    ↓ Desc
                  </button>
                  <button
                    onClick={() => setSortOrder("asc")}
                    className={`px-3 py-1.5 text-xs font-semibold transition border-l border-slate-300 ${sortOrder === "asc" ? "bg-indigo-600 text-white" : "text-slate-700 hover:bg-slate-50"}`}
                    title="Lower score is better"
                  >
                    ↑ Asc
                  </button>
                </div>
                {canManage && selectedDef && (
                  <button
                    onClick={() => setDeleteTarget(selectedDef)}
                    className="px-3 py-1.5 bg-white border border-red-200 hover:bg-red-50 text-red-600 text-xs font-medium rounded-lg transition"
                  >
                    Delete Board
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-100 text-slate-700">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold w-20">Rank</th>
                    <th className="px-4 py-3 text-left font-semibold">Player</th>
                    <th className="px-4 py-3 text-left font-semibold">Player ID</th>
                    <th className="px-4 py-3 text-right font-semibold">Score</th>
                    <th className="px-4 py-3 text-left font-semibold">Metadata</th>
                    <th className="px-4 py-3 text-left font-semibold">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {loadingEntries ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-400 animate-pulse">Loading entries...</td>
                    </tr>
                  ) : !selectedBoard ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-400">Select a leaderboard from the left.</td>
                    </tr>
                  ) : entries.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-400">No entries in this leaderboard.</td>
                    </tr>
                  ) : (
                    entries.map((entry, index) => (
                      <tr key={entry.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono text-slate-700">#{index + 1}</td>
                        <td className="px-4 py-3 text-slate-900 font-medium">
                          {entry.playerDisplayName || <span className="text-slate-400">(unknown)</span>}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">{entry.playerId}</td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-indigo-700">{entry.score}</td>
                        <td className="px-4 py-3 text-xs text-slate-600 font-mono max-w-[280px] truncate" title={entry.metadata == null ? "" : JSON.stringify(entry.metadata)}>
                          {entry.metadata == null ? <span className="text-slate-300">-</span> : JSON.stringify(entry.metadata)}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{formatDate(entry.updatedAt)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-600 space-y-1">
            <p className="font-semibold text-slate-700">Policy</p>
            <p>• View: staff+. Board create/delete: senior+ (UI buttons shown only to senior+).</p>
            <p>• Entry registration/update/delete is API-only (server-authoritative). No ranking manipulation in this UI.</p>
            <p>• Record modes: <code className="font-mono">best</code> = 1 row per player (self-best), <code className="font-mono">append</code> = multiple rows allowed (same player can appear multiple times).</p>
            <p>• <code className="font-mono">seasonKey</code> is reserved for future Schedule-based season/period activation.</p>
          </div>
        </div>
      </div>

      {/* Create Board Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="font-bold text-slate-900 text-lg">Create Leaderboard Board</h3>
              <button onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-600 text-xl font-bold">✕</button>
            </div>
            <form onSubmit={handleCreate} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Board Key (leaderboardName)</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. combat_power"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono bg-slate-50"
                />
                <p className="text-[11px] text-slate-500 mt-1">Unique per title. Allowed: a-z A-Z 0-9 _ . -</p>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Display Name</label>
                <input
                  type="text"
                  required
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  placeholder="e.g. 戦闘力ランキング"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Description (optional)</label>
                <textarea
                  rows={2}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-slate-50"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Sort Order</label>
                  <select
                    value={newSortOrder}
                    onChange={(e) => setNewSortOrder(e.target.value as SortOrder)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-slate-50"
                  >
                    <option value="desc">Desc (higher is better)</option>
                    <option value="asc">Asc (lower is better)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Record Mode</label>
                  <select
                    value={newRecordMode}
                    onChange={(e) => setNewRecordMode(e.target.value as "best" | "append")}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-slate-50"
                  >
                    <option value="best">Best (1 row per player)</option>
                    <option value="append">Append (multiple rows per player)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Season Key (optional, reserved)</label>
                <input
                  type="text"
                  value={newSeasonKey}
                  onChange={(e) => setNewSeasonKey(e.target.value)}
                  placeholder="e.g. season_2026_spring (future use)"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono bg-slate-50"
                />
              </div>
              <div className="pt-4 border-t border-slate-200 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-xl text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold rounded-xl text-sm shadow-sm"
                >
                  {creating ? "Creating..." : "Create Board"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Board Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center gap-3">
              <span className="text-3xl">⚠️</span>
              <h3 className="text-lg font-bold text-slate-900">Delete leaderboard board?</h3>
            </div>
            <p className="text-sm text-slate-600">
              This will delete the board definition <span className="font-mono font-semibold">{deleteTarget.leaderboardName}</span> and <span className="font-semibold">all its entries</span> ({deleteTarget.entryCount}). This action cannot be undone.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-xl text-sm"
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="px-5 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-semibold rounded-xl text-sm shadow-sm"
              >
                {deleting ? "Deleting..." : "Delete Board"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
