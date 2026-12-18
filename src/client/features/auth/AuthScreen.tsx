// 認証画面（サインイン / スタッフのサインアップ申請）
import { useState } from "react";
import { authClient } from "../../lib/auth-client";

export function AuthScreen() {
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
