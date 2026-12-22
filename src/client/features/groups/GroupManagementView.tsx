import { useState, useEffect } from "react";
import type { Dict } from "../../types";

export interface GuildMember {
  id: string;
  name: string;
  role: "leader" | "sub_leader" | "member";
  level: number;
  contribution: number;
  joinedAt: string;
  lastActive: string;
}

export interface GuildPost {
  id: string;
  title: string;
  authorName: string;
  content: string;
  createdAt: string;
  replies: {
    id: string;
    authorName: string;
    content: string;
    createdAt: string;
  }[];
}

export interface GuildGroup {
  id: string;
  name: string;
  tag: string;
  level: number;
  currentNumberOfMembers: number;
  maxMembers: number;
  leaderName: string;
  notice: string;
  joinPolicy: "open" | "approval" | "invite_only";
  createdAt: string;
  members: GuildMember[];
  posts: GuildPost[];
}

export function GroupManagementView({ dict, titleId, titleName }: { dict: Dict; titleId: string; titleName: string }) {
  const [guilds, setGuilds] = useState<GuildGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchName, setSearchName] = useState("");
  const [searchTag, setSearchTag] = useState("");
  const [sortBy, setSortBy] = useState<"level" | "createdAt" | "currentNumberOfMembers" | "name">("level");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");

  // モーダル・参照用
  const [selectedGuild, setSelectedGuild] = useState<GuildGroup | null>(null);
  const [detailTab, setDetailTab] = useState<"overview" | "members" | "bbs">("overview");
  const [selectedPost, setSelectedPost] = useState<GuildPost | null>(null);
  const [notification, setNotification] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3000);
  };

  // DBからグループ（ギルド）一覧を取得
  const fetchGuilds = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/groups/${titleId}`);
      const data = await res.json() as { success?: boolean; guilds?: GuildGroup[]; error?: string };
      if (!res.ok || !data.success) {
        setGuilds([]);
        return;
      }
      setGuilds(data.guilds || []);
    } catch {
      setGuilds([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchGuilds();
  }, [titleId]);

  // フィルター処理
  const filteredGuilds = guilds.filter((g) => {
    const matchName = g.name.toLowerCase().includes(searchName.toLowerCase());
    const matchTag = g.tag.toLowerCase().includes(searchTag.toLowerCase());
    return matchName && matchTag;
  });

  // ソート処理
  const sortedGuilds = [...filteredGuilds].sort((a, b) => {
    let valA: any = a[sortBy];
    let valB: any = b[sortBy];

    if (typeof valA === "string") {
      valA = valA.toLowerCase();
      valB = valB.toLowerCase();
    }

    if (valA < valB) return sortOrder === "asc" ? -1 : 1;
    if (valA > valB) return sortOrder === "asc" ? 1 : -1;
    return 0;
  });

  // グループ削除 (DB連携)
  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to permanently delete this group from database?")) return;
    try {
      const res = await fetch(`/api/admin/groups/${id}`, { method: "DELETE" });
      const data = await res.json() as { success?: boolean; error?: string };
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to delete group");
      }
      showToast("Group permanently deleted from database.");
      setSelectedGuild(null);
      fetchGuilds();
    } catch (err: any) {
      showToast(`Error: ${err.message}`);
    }
  };

  // スレッド削除 (DB連携 / UGCモデレーション)
  const handleDeletePost = async (postId: string) => {
    if (!confirm("Are you sure you want to delete this BBS thread from database?")) return;
    try {
      const res = await fetch(`/api/admin/groups/posts/${postId}`, { method: "DELETE" });
      const data = await res.json() as { success?: boolean; error?: string };
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to delete thread");
      }
      showToast("BBS thread deleted from database.");
      setSelectedPost(null);
      fetchGuilds();
      if (selectedGuild) {
        const updatedPosts = selectedGuild.posts.filter(p => p.id !== postId);
        setSelectedGuild({ ...selectedGuild, posts: updatedPosts, currentNumberOfMembers: updatedPosts.length });
      }
    } catch (err: any) {
      showToast(`Error: ${err.message}`);
    }
  };

  // レスポンス削除 (DB連携 / UGCモデレーション)
  const handleDeleteReply = async (postId: string, replyId: string) => {
    if (!confirm("Are you sure you want to delete this reply from database?")) return;
    try {
      const res = await fetch(`/api/admin/groups/replies/${replyId}`, { method: "DELETE" });
      const data = await res.json() as { success?: boolean; error?: string };
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to delete reply");
      }
      showToast("Reply deleted from database.");
      fetchGuilds();
      if (selectedGuild && selectedPost) {
        const updatedReplies = selectedPost.replies.filter(r => r.id !== replyId);
        const updatedPost = { ...selectedPost, replies: updatedReplies };
        setSelectedPost(updatedPost);
        const updatedPosts = selectedGuild.posts.map(p => p.id === postId ? updatedPost : p);
        setSelectedGuild({ ...selectedGuild, posts: updatedPosts });
      }
    } catch (err: any) {
      showToast(`Error: ${err.message}`);
    }
  };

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
            <h1 className="text-xl font-bold text-slate-800">Group (Guild) Management</h1>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Active Title: <span className="font-semibold text-slate-700">{titleName}</span> ({titleId}) — Database Connected.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={fetchGuilds}
            className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium transition flex items-center gap-1.5"
          >
            <span>🔄</span> Refresh DB
          </button>
          <div className="text-right hidden md:block pl-3 border-l border-slate-200">
            <div className="text-xs text-slate-400">Total Groups</div>
            <div className="text-lg font-bold text-slate-700">{guilds.length}</div>
          </div>
        </div>
      </div>

      {/* 上部フィルターとソートバー */}
      <div className="bg-white p-4 rounded-xl shadow-xs border border-slate-200 flex flex-col md:flex-row justify-between items-stretch md:items-center gap-4">
        {/* フィルター入力群 */}
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-50">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">🔍</span>
            <input
              type="text"
              value={searchName}
              onChange={(e) => setSearchName(e.target.value)}
              placeholder="Filter by Name..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
            />
          </div>
          <div className="relative w-35">
            <input
              type="text"
              value={searchTag}
              onChange={(e) => setSearchTag(e.target.value)}
              placeholder="Filter Tag (e.g. DS)"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
            />
          </div>
        </div>

        {/* ソートセレクター群 */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Sort by:</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
          >
            <option value="level">Level</option>
            <option value="createdAt">Created At</option>
            <option value="currentNumberOfMembers">Members Count</option>
            <option value="name">Name</option>
          </select>
          <button
            onClick={() => setSortOrder(sortOrder === "asc" ? "desc" : "asc")}
            className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition flex items-center gap-1"
            title="Toggle sort order"
          >
            {sortOrder === "desc" ? "DESC ↓" : "ASC ↑"}
          </button>
        </div>
      </div>

      {/* グループ一覧テーブル */}
      <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="py-20 text-center text-slate-400 animate-pulse">Loading groups from database...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Group / Guild Name</th>
                  <th className="py-3 px-4">Tag</th>
                  <th className="py-3 px-4">Level</th>
                  <th className="py-3 px-4">Members</th>
                  <th className="py-3 px-4">Join Policy</th>
                  <th className="py-3 px-4">Leader</th>
                  <th className="py-3 px-4">Created At</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {sortedGuilds.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400">
                      No groups found in database for this title.
                    </td>
                  </tr>
                ) : (
                  sortedGuilds.map((g) => (
                    <tr
                      key={g.id}
                      onClick={() => { setSelectedGuild(g); setSelectedPost(null); setDetailTab("overview"); }}
                      className="hover:bg-blue-50/40 transition cursor-pointer group"
                    >
                      <td className="py-3 px-4 font-semibold text-slate-800 group-hover:text-blue-600 transition flex items-center space-x-2">
                        <span>🛡️</span>
                        <span>{g.name}</span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded font-mono text-xs font-bold">
                          [{g.tag}]
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2.5 py-0.5 bg-indigo-50 text-indigo-700 rounded-full text-xs font-bold">
                          Lv.{g.level}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600">
                        <span className="font-bold text-slate-800">{g.members?.length || g.currentNumberOfMembers}</span> / {g.maxMembers}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${
                          g.joinPolicy === "open" ? "bg-emerald-100 text-emerald-800" :
                          g.joinPolicy === "approval" ? "bg-amber-100 text-amber-800" :
                          "bg-purple-100 text-purple-800"
                        }`}>
                          {g.joinPolicy === "open" ? "Open" : g.joinPolicy === "approval" ? "Approval" : "Invite Only"}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-700 font-medium text-xs">
                        👤 {g.leaderName}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-500">
                        {g.createdAt}
                      </td>
                      <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => { setSelectedGuild(g); setSelectedPost(null); setDetailTab("overview"); }}
                          className="px-3 py-1.5 bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 rounded-lg text-xs font-medium transition"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* グループ詳細モーダル (閲覧・DB削除モデレーション専用) */}
      {selectedGuild && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl overflow-hidden border border-slate-200 flex flex-col max-h-[90vh]">
            {/* モーダルヘッダー */}
            <div className="bg-slate-900 text-white px-6 py-4 flex justify-between items-center">
              <div>
                <div className="flex items-center space-x-2">
                  <h3 className="text-lg font-bold">{selectedGuild.name}</h3>
                  <span className="px-2 py-0.5 bg-slate-800 text-slate-300 rounded font-mono text-xs font-bold">
                    [{selectedGuild.tag}]
                  </span>
                </div>
                <p className="text-xs text-slate-400 font-mono mt-0.5">ID: {selectedGuild.id}</p>
              </div>
              <button
                onClick={() => { setSelectedGuild(null); setSelectedPost(null); setDetailTab("overview"); }}
                className="text-slate-400 hover:text-white text-lg p-1 rounded-lg transition"
              >
                ✕
              </button>
            </div>

            <div className="flex border-b border-slate-200 bg-slate-50 px-6 pt-2 space-x-6 text-sm">
              <button
                onClick={() => { setDetailTab("overview"); setSelectedPost(null); }}
                className={`pb-3 font-medium border-b-2 transition ${
                  detailTab === "overview" ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                Overview & Notice
              </button>
              <button
                onClick={() => { setDetailTab("members"); setSelectedPost(null); }}
                className={`pb-3 font-medium border-b-2 transition ${
                  detailTab === "members" ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                Members ({selectedGuild.members?.length || 0})
              </button>
              <button
                onClick={() => { setDetailTab("bbs"); setSelectedPost(null); }}
                className={`pb-3 font-medium border-b-2 transition ${
                  detailTab === "bbs" ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                BBS Threads ({selectedGuild.posts?.length || 0})
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1 space-y-6">
              {detailTab === "overview" && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                      <div className="text-xs font-semibold text-slate-400 uppercase">Guild Level</div>
                      <div className="text-2xl font-bold text-indigo-600 mt-1 font-mono">Lv. {selectedGuild.level}</div>
                    </div>
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                      <div className="text-xs font-semibold text-slate-400 uppercase">Members Count</div>
                      <div className="text-2xl font-bold text-slate-800 mt-1 font-mono">
                        {selectedGuild.members?.length || selectedGuild.currentNumberOfMembers} <span className="text-sm font-normal text-slate-500">/ {selectedGuild.maxMembers}</span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-500">Join Policy (承認制):</span>
                      <span className={`px-2 py-0.5 rounded text-xs font-semibold ${
                        selectedGuild.joinPolicy === "open" ? "bg-emerald-100 text-emerald-800" :
                        selectedGuild.joinPolicy === "approval" ? "bg-amber-100 text-amber-800" :
                        "bg-purple-100 text-purple-800"
                      }`}>
                        {selectedGuild.joinPolicy === "open" ? "Open (誰でも参加可)" : selectedGuild.joinPolicy === "approval" ? "Approval (承認制)" : "Invite Only (招待制のみ)"}
                      </span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-500">Leader Name:</span>
                      <span className="font-semibold text-slate-800">{selectedGuild.leaderName}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-500">Created At:</span>
                      <span className="font-mono text-xs text-slate-700">{selectedGuild.createdAt}</span>
                    </div>
                  </div>

                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                    <div className="text-xs font-semibold text-slate-400 uppercase mb-2">Guild Notice / Announcement</div>
                    <p className="text-sm text-slate-700 bg-white p-3 rounded-lg border border-slate-200 whitespace-pre-wrap">
                      {selectedGuild.notice || "(No notice set)"}
                    </p>
                  </div>

                  <div className="flex justify-between items-center pt-2">
                    <button
                      onClick={() => { handleDelete(selectedGuild.id); }}
                      className="px-4 py-2 bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 rounded-xl text-sm font-semibold transition border border-rose-200"
                    >
                      Delete Group from DB...
                    </button>
                    <button
                      onClick={() => { setSelectedGuild(null); }}
                      className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-sm font-semibold transition"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}

              {detailTab === "members" && (
                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <div className="text-sm font-semibold text-slate-700">Roster / Affiliated Players</div>
                    <div className="text-xs text-slate-400 font-mono">Total: {selectedGuild.members?.length || 0}</div>
                  </div>
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-semibold">
                          <th className="py-2.5 px-3">Player Name</th>
                          <th className="py-2.5 px-3">Role</th>
                          <th className="py-2.5 px-3">Level</th>
                          <th className="py-2.5 px-3">Contribution (貢献度)</th>
                          <th className="py-2.5 px-3">Joined</th>
                          <th className="py-2.5 px-3">Last Active</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(!selectedGuild.members || selectedGuild.members.length === 0) ? (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-slate-400">No members found in DB.</td>
                          </tr>
                        ) : (
                          selectedGuild.members.map((m) => (
                            <tr key={m.id} className="hover:bg-slate-50 transition">
                              <td className="py-2.5 px-3 font-semibold text-slate-800">👤 {m.name}</td>
                              <td className="py-2.5 px-3">
                                <span className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] ${
                                  m.role === "leader" ? "bg-amber-100 text-amber-800" :
                                  m.role === "sub_leader" ? "bg-indigo-100 text-indigo-800" :
                                  "bg-slate-100 text-slate-700"
                                }`}>
                                  {m.role}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 font-mono font-bold text-slate-700">Lv.{m.level}</td>
                              <td className="py-2.5 px-3 font-mono font-bold text-emerald-700">⭐ {m.contribution.toLocaleString()}</td>
                              <td className="py-2.5 px-3 font-mono text-slate-500">{m.joinedAt}</td>
                              <td className="py-2.5 px-3 text-slate-500">{m.lastActive}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {detailTab === "bbs" && (
                <div className="space-y-4">
                  {!selectedPost ? (
                    <>
                      <div className="flex justify-between items-center">
                        <div className="text-sm font-semibold text-slate-700">Bulletin Board (BBS) Threads (DB)</div>
                        <div className="text-xs text-slate-400">Asynchronous board</div>
                      </div>
                      <div className="space-y-3">
                        {(!selectedGuild.posts || selectedGuild.posts.length === 0) ? (
                          <div className="py-12 text-center text-slate-400 border border-slate-200 rounded-xl">
                            No BBS threads posted in this group yet.
                          </div>
                        ) : (
                          selectedGuild.posts.map((post) => (
                            <div
                              key={post.id}
                              onClick={() => setSelectedPost(post)}
                              className="bg-slate-50 hover:bg-blue-50/50 p-4 rounded-xl border border-slate-200 cursor-pointer transition space-y-2 relative group"
                            >
                              <div className="flex justify-between items-start">
                                <h4 className="font-bold text-slate-800 text-sm hover:text-blue-600 flex items-center gap-2">
                                  <span>💬</span> {post.title}
                                </h4>
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-mono text-slate-400">{post.createdAt}</span>
                                  <button
                                    onClick={(e) => { e.stopPropagation(); handleDeletePost(post.id); }}
                                    className="px-2 py-1 bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 rounded text-xs font-medium transition"
                                    title="Delete Thread from DB (UGC Moderation)"
                                  >
                                    Delete DB
                                  </button>
                                </div>
                              </div>
                              <p className="text-xs text-slate-600 line-clamp-1">{post.content}</p>
                              <div className="flex justify-between items-center text-[11px] text-slate-400 pt-1">
                                <span>Author: <strong className="text-slate-600">{post.authorName}</strong></span>
                                <span className="font-semibold text-indigo-600">Replies: {post.replies?.length || 0} →</span>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="space-y-4">
                      <button
                        onClick={() => setSelectedPost(null)}
                        className="text-xs text-blue-600 hover:underline flex items-center gap-1 font-semibold"
                      >
                        ← Back to Thread List
                      </button>

                      <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
                        <div className="flex justify-between items-start">
                          <h4 className="font-bold text-slate-800 text-base">{selectedPost.title}</h4>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono text-slate-400">{selectedPost.createdAt}</span>
                            <button
                              onClick={() => handleDeletePost(selectedPost.id)}
                              className="px-2.5 py-1 bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 rounded text-xs font-semibold transition"
                            >
                              Delete Thread from DB
                            </button>
                          </div>
                        </div>
                        <div className="text-xs text-slate-500">Posted by <strong className="text-slate-700">{selectedPost.authorName}</strong></div>
                        <p className="text-sm text-slate-800 bg-white p-3 rounded-lg border border-slate-200 whitespace-pre-wrap mt-2">
                          {selectedPost.content}
                        </p>
                      </div>

                      <div className="space-y-3 pt-2">
                        <div className="text-xs font-semibold text-slate-500 uppercase">Responses ({selectedPost.replies?.length || 0})</div>
                        {(!selectedPost.replies || selectedPost.replies.length === 0) ? (
                          <div className="p-6 text-center text-slate-400 bg-slate-50/50 rounded-xl border border-slate-200 text-xs">
                            No responses in this thread.
                          </div>
                        ) : (
                          selectedPost.replies.map((reply) => (
                            <div key={reply.id} className="bg-white p-3.5 rounded-xl border border-slate-200 text-xs space-y-1 relative">
                              <div className="flex justify-between font-semibold text-slate-700">
                                <span className="text-slate-800">{reply.authorName}</span>
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-slate-400 font-normal">{reply.createdAt}</span>
                                  <button
                                    onClick={() => handleDeleteReply(selectedPost.id, reply.id)}
                                    className="px-1.5 py-0.5 bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 rounded text-[11px] font-medium transition"
                                    title="Delete Reply from DB"
                                  >
                                    Delete DB
                                  </button>
                                </div>
                              </div>
                              <p className="text-slate-600 whitespace-pre-wrap mt-1">{reply.content}</p>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
