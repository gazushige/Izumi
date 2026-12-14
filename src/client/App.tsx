import { useState, useEffect } from "react";
import { authClient } from "./lib/auth-client";

type MenuKey = "dashboard" | "players" | "master" | "inventory" | "economy" | "events" | "settings";

export default function App() {
  const { data: session, isPending } = authClient.useSession();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [currentMenu, setCurrentMenu] = useState<MenuKey>("dashboard");
  const [loading, setLoading] = useState(false);

  // ログイン時刻を保持（初回セッション取得時またはコンポーネントマウント時）
  const [loginTime] = useState(() => new Date().toLocaleTimeString());

  // ダッシュボード用モック/実データ
  const [titleInfo, setTitleInfo] = useState({
    titleId: "game-title-001",
    titleName: "Epic Fantasy Online",
    environment: "Production",
    activePlayersToday: 1428,
    totalRegisteredPlayers: 25600,
    serverStatus: "Healthy",
  });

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

  if (isPending) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-slate-900 text-slate-300">
        <p className="text-lg animate-pulse">Loading dashboard...</p>
      </div>
    );
  }

  // 未ログイン時はログイン/新規登録画面
  if (!session) {
    return <AuthScreen />;
  }

  const menuItems: { key: MenuKey; label: string; icon: string }[] = [
    { key: "dashboard", label: "Dashboard Overview", icon: "📊" },
    { key: "players", label: "Players Management", icon: "👥" },
    { key: "master", label: "Master Data", icon: "📦" },
    { key: "inventory", label: "Inventory & Items", icon: "🎒" },
    { key: "economy", label: "Economy & Currency", icon: "🪙" },
    { key: "events", label: "Events & Missions", icon: "🎯" },
    { key: "settings", label: "Title Settings", icon: "⚙️" },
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
            <span className="font-bold text-white text-lg tracking-wider">
              ADMIN CORE
            </span>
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
              {sidebarOpen && <span>{item.label}</span>}
            </button>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-800 text-xs text-slate-500 text-center">
          {sidebarOpen && <p>v1.0.0-beta</p>}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Header */}
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between shadow-xs">
          <div className="flex items-center space-x-6">
            <div>
              <div className="flex items-center space-x-2">
                <span className="px-2 py-0.5 text-xs font-semibold bg-blue-100 text-blue-800 rounded">
                  {titleInfo.titleId}
                </span>
                <h1 className="text-xl font-bold text-slate-800">{titleInfo.titleName}</h1>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Environment: <span className="font-medium text-emerald-600">{titleInfo.environment}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-6">
            <div className="text-right hidden sm:block">
              <p className="text-sm font-semibold text-slate-700">{session.user.name}</p>
              <p className="text-xs text-slate-500">
                Logged in at: {loginTime}
              </p>
            </div>
            <button
              onClick={handleSignOut}
              disabled={loading}
              className="px-4 py-2 bg-red-50 hover:bg-red-100 text-red-600 font-medium text-sm rounded-lg border border-red-200 transition duration-200 disabled:opacity-50"
            >
              {loading ? "Signing out..." : "Sign Out"}
            </button>
          </div>
        </header>

        {/* Dynamic Content View */}
        <main className="flex-1 overflow-y-auto p-6">
          {currentMenu === "dashboard" ? (
            <div className="space-y-6">
              {/* Top Banner / Summary Cards */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                <div className="bg-white p-6 rounded-xl shadow-xs border border-slate-200">
                  <p className="text-sm font-medium text-slate-500">Active Players (Today)</p>
                  <p className="text-3xl font-bold text-slate-800 mt-2">
                    {titleInfo.activePlayersToday.toLocaleString()}
                  </p>
                  <span className="text-xs text-emerald-600 font-medium mt-1 inline-block">↑ +12% from yesterday</span>
                </div>
                <div className="bg-white p-6 rounded-xl shadow-xs border border-slate-200">
                  <p className="text-sm font-medium text-slate-500">Total Registered</p>
                  <p className="text-3xl font-bold text-slate-800 mt-2">
                    {titleInfo.totalRegisteredPlayers.toLocaleString()}
                  </p>
                  <span className="text-xs text-slate-500 font-medium mt-1 inline-block">Stable growth</span>
                </div>
                <div className="bg-white p-6 rounded-xl shadow-xs border border-slate-200">
                  <p className="text-sm font-medium text-slate-500">Server Health</p>
                  <p className="text-3xl font-bold text-emerald-600 mt-2 flex items-center">
                    <span className="w-3 h-3 bg-emerald-500 rounded-full inline-block mr-2 animate-pulse"></span>
                    {titleInfo.serverStatus}
                  </p>
                  <span className="text-xs text-slate-500 font-medium mt-1 inline-block">All regions optimal</span>
                </div>
                <div className="bg-white p-6 rounded-xl shadow-xs border border-slate-200">
                  <p className="text-sm font-medium text-slate-500">Current Role</p>
                  <p className="text-xl font-bold text-blue-600 mt-3 uppercase tracking-wider">
                    {session.user.role || "Admin / Staff"}
                  </p>
                  <span className="text-xs text-slate-500 font-medium mt-1 inline-block">Full Permission Scope</span>
                </div>
              </div>

              {/* Detailed Summary Section */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="bg-white p-6 rounded-xl shadow-xs border border-slate-200 lg:col-span-2">
                  <h3 className="text-lg font-bold text-slate-800 mb-4">Title Overview & Quick Metrics</h3>
                  <div className="space-y-4">
                    <div className="flex justify-between items-center p-3 bg-slate-50 rounded-lg">
                      <span className="text-sm text-slate-600">Cloudflare D1 Database Storage</span>
                      <span className="text-sm font-semibold text-slate-800">42.8 MB / 10 GB</span>
                    </div>
                    <div className="flex justify-between items-center p-3 bg-slate-50 rounded-lg">
                      <span className="text-sm text-slate-600">Active Custom API Endpoints</span>
                      <span className="text-sm font-semibold text-slate-800">14 Active</span>
                    </div>
                    <div className="flex justify-between items-center p-3 bg-slate-50 rounded-lg">
                      <span className="text-sm text-slate-600">Recent Master Data Version</span>
                      <span className="text-sm font-semibold text-blue-600">v2.4.0-stable</span>
                    </div>
                    <div className="flex justify-between items-center p-3 bg-slate-50 rounded-lg">
                      <span className="text-sm text-slate-600">Queued Background Jobs</span>
                      <span className="text-sm font-semibold text-emerald-600">0 pending</span>
                    </div>
                  </div>
                </div>

                <div className="bg-white p-6 rounded-xl shadow-xs border border-slate-200">
                  <h3 className="text-lg font-bold text-slate-800 mb-4">Quick Actions</h3>
                  <div className="space-y-3">
                    <button className="w-full text-left px-4 py-3 bg-blue-50 hover:bg-blue-100 text-blue-700 font-medium rounded-lg text-sm transition">
                      📢 Broadcast Notice to Players
                    </button>
                    <button className="w-full text-left px-4 py-3 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium rounded-lg text-sm transition">
                      🔄 Sync Master Data Cache
                    </button>
                    <button className="w-full text-left px-4 py-3 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium rounded-lg text-sm transition">
                      🔍 Search Player Accounts
                    </button>
                    <button className="w-full text-left px-4 py-3 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium rounded-lg text-sm transition">
                      📋 Export Audit Logs
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white p-8 rounded-xl shadow-xs border border-slate-200 text-center py-20">
              <h2 className="text-2xl font-bold text-slate-700 capitalize">
                {currentMenu} Management
              </h2>
              <p className="text-slate-500 mt-2">
                This management module is currently under development.
              </p>
              <button
                onClick={() => setCurrentMenu("dashboard")}
                className="mt-6 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition"
              >
                Back to Dashboard Overview
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

// ログイン画面コンポーネント
function AuthScreen() {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMessage(null);

    try {
      if (isSignUp) {
        const { error } = await authClient.signUp.email({
          email,
          password,
          name: name || email.split("@")[0],
        });
        if (error) {
          setErrorMessage(error.message || "Sign up failed");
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
            Game Backend Admin
          </span>
          <h1 className="text-2xl font-bold text-slate-800 mt-2">
            {isSignUp ? "Create Admin Account" : "Admin Sign In"}
          </h1>
        </div>

        {errorMessage && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleAuth} className="space-y-4">
          {isSignUp && (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Admin Name"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@example.com"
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
            {loading ? "Processing..." : isSignUp ? "Sign Up" : "Sign In"}
          </button>
        </form>

        <div className="mt-6 text-center">
          <button
            onClick={() => {
              setIsSignUp(!isSignUp);
              setErrorMessage(null);
            }}
            className="text-sm text-blue-600 hover:underline focus:outline-none font-medium"
          >
            {isSignUp
              ? "Already have an account? Sign In"
              : "Need an account? Sign Up"}
          </button>
        </div>
      </div>
    </main>
  );
}
