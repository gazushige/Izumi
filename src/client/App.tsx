import { useAccounts } from "./features/accounts/useAccounts";
import { AccountsView } from "./features/accounts/AccountsView";
import { DashboardView } from "./features/dashboard/DashboardView";
import { normalizeTitle } from "./features/titles/normalizeTitle";
import type { AccountRole, GameTitle } from "./types";
import { useEffect, useState } from "react";
import { authClient } from "./lib/auth-client";
import { t } from "./lib/t";

type MenuKey = "dashboard" | "players" | "master" | "inventory" | "economy" | "events" | "skills" | "group" | "settings" | "global-settings" | "accounts";
type Language = "en" | "ja";


export default function App() {
  const { data: session, isPending } = authClient.useSession();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [currentMenu, setCurrentMenu] = useState<MenuKey>("dashboard");
  const [loading, setLoading] = useState(false);

  // デフォルト言語は英語 ("en")
  const [lang, setLang] = useState<Language>("en");
  const dict = t[lang];

  const [loginTime] = useState(() => new Date().toLocaleTimeString());

  const [titles, setTitles] = useState<GameTitle[]>([]);
  const [selectedTitleId, setSelectedTitleId] = useState<string>("");
  const [showAddModal, setShowAddModal] = useState(false);
  const [newTitleName, setNewTitleName] = useState("");

  // DBからタイトル一覧を取得し、最後に編集したタイトル（最初のエントリ）をデフォルト選択する
  useEffect(() => {
    if (!session) {
      setTitles([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/titles", { credentials: "include" });
        if (!res.ok) {
          console.error("Failed to fetch titles:", res.status, await res.text());
          return;
        }
        const data = (await res.json()) as { titles?: GameTitle[] };
        if (!cancelled && data.titles && data.titles.length > 0) {
          setTitles(data.titles.map(normalizeTitle));
          // ページを開いた時には最後に編集したタイトル（一番上）が選択されて表示される
          setSelectedTitleId(data.titles[0].id);
          setEditTitleName(data.titles[0].name);
          setEditTitleEnv(data.titles[0].environment);
        }
      } catch (err) {
        console.error("Failed to fetch titles:", err);
      }
    })();
    return () => { cancelled = true; };
  }, [session?.user.id]);

  // タイトル設定画面用の編集ステート
  const currentTitle = titles.find((t) => t.id === selectedTitleId) || titles[0] || {
    id: "default",
    name: "Loading...",
    environment: "Development",
    activePlayersToday: 0,
    totalRegisteredPlayers: 0,
    activeEndpoints: 0,
    serverStatus: "Normal",
    masterVersion: "1.0.0",
    dbUsage: "0 MB",
  };
  const [editTitleName, setEditTitleName] = useState(currentTitle.name);
  const [editTitleEnv, setEditTitleEnv] = useState(currentTitle.environment);
  const [showDeleteConfirmModal, setShowDeleteConfirmModal] = useState(false);
  const [deleteInputName, setDeleteInputName] = useState("");

  // アカウント一覧（画面を切り替えても再取得しないよう App で保持）
const { accounts, updateRole } = useAccounts(session?.user.id);

if (!session) {
    return <AuthScreen />;
  }

  // 現在のログインユーザーのロール（簡易的に session.user.role またはデフォルト "senior_staff" / "root"）
  const currentUserRole: AccountRole = (session.user as any).role || "senior_staff";

  // 権限判定ロジックは features/accounts/permissions.ts を参照


  // 選択タイトルが変わったら編集用ステートも同期
  const handleSelectTitleChange = (newId: string) => {
    setSelectedTitleId(newId);
    const found = titles.find((t) => t.id === newId);
    if (found) {
      setEditTitleName(found.name);
      setEditTitleEnv(found.environment);
    }
  };

  const handleSignOut = async () => {
    setLoading(true);
    await authClient.signOut({
      fetchOptions: {
        onSuccess: () => {
          setLoading(false);
        },
      },
    });
  };

  const handleCreateTitle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitleName.trim()) return;

    try {
      const res = await fetch("/api/admin/titles", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newTitleName.trim() }),
      });
      if (res.ok) {
        const data = (await res.json()) as { title?: GameTitle };
        if (data.title) {
          setTitles([normalizeTitle(data.title), ...titles]);
          setSelectedTitleId(data.title.id);
          setEditTitleName(data.title.name);
          setEditTitleEnv(data.title.environment);
        }
        setNewTitleName("");
        setShowAddModal(false);
      } else {
        console.error("Failed to create title:", res.status, await res.text());
        alert("Failed to create title");
      }
    } catch (err) {
      console.error("Error creating title:", err);
      alert("Failed to create title");
    }
  };

  if (isPending) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-slate-900 text-slate-300">
        <p className="text-lg animate-pulse">Loading indie game platform...</p>
      </div>
    );
  }

  if (!session) {
    return <AuthScreen />;
  }

  const menuItems: { key: MenuKey; labelKey: keyof typeof t.en; icon: string }[] = [
    { key: "dashboard", labelKey: "menu_dashboard", icon: "📊" },
    { key: "players", labelKey: "menu_players", icon: "👥" },
    { key: "master", labelKey: "menu_master", icon: "📦" },
    { key: "inventory", labelKey: "menu_inventory", icon: "🎒" },
    { key: "economy", labelKey: "menu_economy", icon: "🪙" },
    { key: "events", labelKey: "menu_events", icon: "🎯" },
    { key: "skills", labelKey: "menu_skills", icon: "⚡" },
    { key: "group", labelKey: "menu_group", icon: "👥" },
    { key: "accounts", labelKey: "menu_accounts", icon: "🔐" },
    { key: "settings", labelKey: "menu_settings", icon: "⚙️" },
    { key: "global-settings", labelKey: "menu_globalSettings", icon: "🌐" },
  ];

  return (
    <div className="flex h-screen bg-slate-100 overflow-hidden font-sans">
      {/* Sidebar */}
      <aside
        className={`${
          sidebarOpen ? "w-64" : "w-20"
        } bg-slate-900 text-slate-300 transition-all duration-300 flex flex-col border-r border-slate-800`}
      >
        <div className="flex items-center justify-between p-4 border-b border-slate-800">
          {sidebarOpen && (
            <div>
              <span className="font-bold text-white text-base tracking-wider block">
                IZUMI SERVER
              </span>
              <span className="text-xs text-blue-400 font-medium">{dict.hub}</span>
            </div>
          )}
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white focus:outline-none"
            title="Toggle Sidebar"
          >
            ☰
          </button>
        </div>

        <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
          {menuItems.map((item) => (
            <button
              key={item.key}
              onClick={() => setCurrentMenu(item.key)}
              className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                currentMenu === item.key
                  ? "bg-blue-600 text-white shadow-md"
                  : "hover:bg-slate-800 text-slate-400 hover:text-white"
              }`}
            >
              <span className="text-xl">{item.icon}</span>
              {sidebarOpen && <span>{dict[item.labelKey]}</span>}
            </button>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-800 text-xs text-slate-500 text-center">
          {sidebarOpen && <p>{dict.engine}</p>}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Header */}
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between shadow-xs">
          <div className="flex items-center space-x-4">
            <div className="flex flex-col">
              <label htmlFor="title-select" className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                {dict.activeTitle}
              </label>
              <div className="flex items-center space-x-2">
                <select
                  id="title-select"
                  value={selectedTitleId}
                  onChange={(e) => handleSelectTitleChange(e.target.value)}
                  className="bg-slate-50 border border-slate-300 text-slate-800 text-sm font-bold rounded-lg px-3 py-1.5 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                >
                  {titles.map((tItem) => (
                    <option key={tItem.id} value={tItem.id}>
                      {tItem.name} ({tItem.id})
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => setShowAddModal(true)}
                  className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-600 font-bold text-xs rounded-lg border border-blue-200 transition"
                  title="Add New Game Title"
                >
                  {dict.newTitleBtn}
                </button>
              </div>
            </div>

            <div className="hidden md:block pl-4 border-l border-slate-200">
              <span className="px-2 py-0.5 text-xs font-semibold bg-emerald-100 text-emerald-800 rounded">
                {currentTitle.environment}
              </span>
            </div>
          </div>

          <div className="flex items-center space-x-6">
            <div className="text-right hidden sm:block">
              <p className="text-sm font-semibold text-slate-700">{session.user.name}</p>
              <p className="text-xs text-slate-500">
                {dict.loginTime}: {loginTime}
              </p>
            </div>
            <button
              onClick={handleSignOut}
              disabled={loading}
              className="px-4 py-2 bg-red-50 hover:bg-red-100 text-red-600 font-medium text-sm rounded-lg border border-red-200 transition duration-200 disabled:opacity-50"
            >
              {loading ? dict.signingOut : dict.signOut}
            </button>
          </div>
        </header>

        {/* Dynamic Content View */}
        <main className="flex-1 overflow-y-auto p-6">
          {/* 選択中のメニューに応じて画面を切り替える */}
          {currentMenu === "dashboard" ? (
            <DashboardView dict={dict} title={currentTitle} />
          ) : currentMenu === "accounts" ? (
            <AccountsView
              dict={dict}
              accounts={accounts}
              myId={session.user.id}
              myRole={currentUserRole}
              updateRole={updateRole}
            />
          ) : currentMenu === "settings" ? (
            /* タイトル設定画面 (Title Settings): 名称変更、ステータス変更、削除(安全機構付き) */
            <div className="space-y-6 max-w-2xl">
              <div className="bg-white p-8 rounded-xl shadow-xs border border-slate-200 space-y-6">
                <h2 className="text-2xl font-bold text-slate-800">{dict.titleSettingsTitle}</h2>
                <div className="border-t border-slate-200 pt-6 space-y-4">
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-1">
                      {dict.titleNameUpdateLabel}
                    </label>
                    <input
                      type="text"
                      value={editTitleName}
                      onChange={(e) => setEditTitleName(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-1">
                      {dict.titleEnvUpdateLabel}
                    </label>
                    <select
                      value={editTitleEnv}
                      onChange={(e) => setEditTitleEnv(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white font-medium text-slate-800"
                    >
                      <option value="Development">Development (開発)</option>
                      <option value="Staging">Staging (検証)</option>
                      <option value="Production">Production (本番)</option>
                    </select>
                  </div>

                  <div className="pt-4">
                    <button
                      onClick={async () => {
                        try {
                          const res = await fetch(`/api/admin/titles/${selectedTitleId}`, {
                            method: "PUT",
                            credentials: "include",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ name: editTitleName, environment: editTitleEnv }),
                          });
                          if (res.ok) {
                            const data = (await res.json()) as { title?: GameTitle };
                            if (data.title) {
                              setTitles(titles.map((tItem) =>
                                  tItem.id === selectedTitleId ? normalizeTitle({ ...tItem, ...data.title }) : tItem
                                ));
                            }
                            alert("Title settings updated successfully!");
                          } else {
                            console.error("Failed to update title:", res.status, await res.text());
                            alert("Failed to update title");
                          }
                        } catch (err) {
                          console.error("Error updating title:", err);
                          alert("Failed to update title");
                        }
                      }}
                      className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg text-sm transition shadow"
                    >
                      {dict.saveChanges}
                    </button>
                  </div>
                </div>
              </div>

              {/* Danger Zone: 削除安全機構 */}
              <div className="bg-red-50 p-8 rounded-xl shadow-xs border border-red-200 space-y-4">
                <h3 className="text-lg font-bold text-red-800">{dict.dangerZone}</h3>
                <p className="text-xs text-red-600 leading-relaxed">
                  {dict.deleteTitleWarning}
                </p>
                <div>
                  <button
                    onClick={() => {
                      setDeleteInputName("");
                      setShowDeleteConfirmModal(true);
                    }}
                    className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg text-sm transition shadow"
                  >
                    {dict.deleteTitleBtn}
                  </button>
                </div>
              </div>
            </div>
          ) : currentMenu === "global-settings" ? (
            /* グローバル設定画面 (Global Settings): 言語切り替え */
            <div className="bg-white p-8 rounded-xl shadow-xs border border-slate-200 space-y-6 max-w-2xl">
              <h2 className="text-2xl font-bold text-slate-800">{dict.settingsTitle}</h2>
              <div className="border-t border-slate-200 pt-6 space-y-4">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">
                    {dict.languageLabel}
                  </label>
                  <p className="text-xs text-slate-500 mb-3">{dict.languageDesc}</p>
                  <div className="flex space-x-4">
                    <button
                      onClick={() => setLang("en")}
                      className={`px-4 py-2 rounded-lg font-semibold text-sm border transition ${
                        lang === "en"
                          ? "bg-blue-600 text-white border-blue-600 shadow"
                          : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      English (Default)
                    </button>
                    <button
                      onClick={() => setLang("ja")}
                      className={`px-4 py-2 rounded-lg font-semibold text-sm border transition ${
                        lang === "ja"
                          ? "bg-blue-600 text-white border-blue-600 shadow"
                          : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      日本語 (Japanese)
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white p-8 rounded-xl shadow-xs border border-slate-200 text-center py-20">
              <h2 className="text-2xl font-bold text-slate-700 capitalize">
                {currentMenu} — {currentTitle.name}
              </h2>
              <p className="text-slate-500 mt-2">{dict.underDevelopment}</p>
              <button
                onClick={() => setCurrentMenu("dashboard")}
                className="mt-6 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition"
              >
                {dict.backToDashboard}
              </button>
            </div>
          )}
        </main>
      </div>

      {/* 新規タイトル追加モーダル */}
      {showAddModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
            <h3 className="text-xl font-bold text-slate-800 mb-4">{dict.registerTitleModalTitle}</h3>
            <form onSubmit={handleCreateTitle} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">{dict.titleNameLabel}</label>
                <input
                  type="text"
                  required
                  value={newTitleName}
                  onChange={(e) => setNewTitleName(e.target.value)}
                  placeholder="e.g. Space Shooter 2D"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="flex justify-end space-x-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-sm rounded-lg transition"
                >
                  {dict.cancel}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm rounded-lg transition"
                >
                  {dict.createTitle}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* タイトル削除確認モーダル（安全機構） */}
      {showDeleteConfirmModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4 border border-red-200">
            <h3 className="text-xl font-bold text-red-600">{dict.deleteConfirmModalTitle}</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {dict.deleteConfirmPrompt} <br />
              <strong className="text-slate-900 font-mono bg-slate-100 px-1.5 py-0.5 rounded">{currentTitle.name}</strong>
            </p>
            <input
              type="text"
              value={deleteInputName}
              onChange={(e) => setDeleteInputName(e.target.value)}
              placeholder={currentTitle.name}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500 font-medium text-slate-800"
            />
            <div className="flex justify-end space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteConfirmModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-sm rounded-lg transition"
              >
                {dict.cancel}
              </button>
              <button
                type="button"
                disabled={deleteInputName !== currentTitle.name}
                onClick={async () => {
                  if (deleteInputName === currentTitle.name) {
                    try {
                      const res = await fetch(`/api/admin/titles/${currentTitle.id}`, {
                        method: "DELETE",
                        credentials: "include",
                      });
                      if (res.ok) {
                        const remaining = titles.filter((t) => t.id !== currentTitle.id);
                        if (remaining.length === 0) {
                          alert("Cannot delete the last remaining title.");
                          setShowDeleteConfirmModal(false);
                          return;
                        }
                        setTitles(remaining);
                        handleSelectTitleChange(remaining[0].id);
                        setCurrentMenu("dashboard");
                        setShowDeleteConfirmModal(false);
                      } else {
                        const errText = await res.text();
                        console.error("Failed to delete title:", res.status, errText);
                        alert("Failed to delete title");
                      }
                    } catch (err) {
                      console.error("Error deleting title:", err);
                      alert("Failed to delete title");
                    }
                  }
                }}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-semibold text-sm rounded-lg transition disabled:opacity-40 disabled:cursor-not-allowed shadow"
              >
                {dict.deleteAction}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AuthScreen() {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  // サインアップ時のスタッフロール選択 ("staff" または "senior_staff" のみ。一般ユーザーはクライアントAPI経由のため管理画面サインアップ不可)
  const [selectedRole, setSelectedRole] = useState<"staff" | "senior_staff">("staff");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      if (isSignUp) {
        // 管理画面からのサインアップはスタッフ申請扱い（上位スタッフの承認が必要）
        const { error } = await authClient.signUp.email({
          email,
          password,
          name: name || email.split("@")[0],
          // better-auth の拡張やメタデータに requestedRole を渡す設計を想定
        });
        if (error) {
          setErrorMessage(error.message || "Sign up failed");
        } else {
          setSuccessMessage(
            "Sign up request submitted successfully! Your account is pending approval by Root or Senior Staff."
          );
        }
      } else {
        const { error } = await authClient.signIn.email({
          email,
          password,
        });
        if (error) {
          setErrorMessage(error.message || "Sign in failed");
        }
      }
    } catch (err: any) {
      setErrorMessage(err.message || "An unexpected error occurred");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex flex-col items-center justify-center min-h-screen bg-slate-900 p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl p-8">
        <div className="text-center mb-6">
          <span className="px-3 py-1 bg-blue-100 text-blue-800 text-xs font-bold rounded-full uppercase tracking-wider">
            Indie Game Server Platform
          </span>
          <h1 className="text-2xl font-bold text-slate-800 mt-2">
            {isSignUp ? "Staff Sign Up Request" : "Developer Sign In"}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {isSignUp
              ? "General users are created via client API. Staff accounts require approval."
              : "Manage multiple game titles under one roof"}
          </p>
        </div>

        {errorMessage && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
            {errorMessage}
          </div>
        )}

        {successMessage && (
          <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-lg text-sm">
            {successMessage}
          </div>
        )}

        <form onSubmit={handleAuth} className="space-y-4">
          {isSignUp && (
            <>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Developer / Staff Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Indie Dev"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Requested Staff Role</label>
                <select
                  value={selectedRole}
                  onChange={(e) => setSelectedRole(e.target.value as "staff" | "senior_staff")}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                >
                  <option value="staff">3. General Staff (Requires Senior/Root Approval)</option>
                  <option value="senior_staff">2. Senior Staff (Requires Root Approval)</option>
                </select>
                <p className="text-[11px] text-slate-400 mt-1">
                  * General users (Level 4) cannot sign up here and must be created via client API.
                </p>
              </div>
            </>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="developer@example.com"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg shadow-md transition duration-200 disabled:opacity-50"
          >
            {loading ? "Processing..." : isSignUp ? "Submit Staff Request" : "Sign In"}
          </button>
        </form>

        <div className="mt-6 text-center">
          <button
            onClick={() => {
              setIsSignUp(!isSignUp);
              setErrorMessage(null);
              setSuccessMessage(null);
            }}
            className="text-sm text-blue-600 hover:underline focus:outline-none font-medium"
          >
            {isSignUp
              ? "Already have an account? Sign In"
              : "Need a staff account? Request Sign Up"}
          </button>
        </div>
      </div>
    </main>
  );
}
