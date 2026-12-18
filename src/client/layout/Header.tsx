// 上部ヘッダー（タイトル選択・新規追加・環境表示・ユーザー名・サインアウト）
import { useState } from "react";
import { authClient } from "../lib/auth-client";
import type { Dict, GameTitle } from "../types";

interface Props {
  dict: Dict;
  titles: GameTitle[];
  selectedId: string;
  onSelect: (id: string) => void;
  onAddClick: () => void;
  environment: string;
  userName: string;
}

export function Header({ dict, titles, selectedId, onSelect, onAddClick, environment, userName }: Props) {
  const [signingOut, setSigningOut] = useState(false);
  // ヘッダー表示時刻（ログイン後に表示されるため、ほぼログイン時刻になる）
  const [loginTime] = useState(() => new Date().toLocaleTimeString());

  const handleSignOut = async () => {
    setSigningOut(true);
    await authClient.signOut({ fetchOptions: { onSuccess: () => setSigningOut(false) } });
  };

  return (
    <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between shadow-xs">
      <div className="flex items-center space-x-4">
        <div className="flex flex-col">
          <label htmlFor="title-select" className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
            {dict.activeTitle}
          </label>
          <div className="flex items-center space-x-2">
            <select id="title-select" value={selectedId} onChange={(e) => onSelect(e.target.value)}
              className="bg-slate-50 border border-slate-300 text-slate-800 text-sm font-bold rounded-lg px-3 py-1.5 focus:ring-2 focus:ring-blue-500 focus:outline-none">
              {titles.map((x) => (
                <option key={x.id} value={x.id}>{x.name} ({x.id})</option>
              ))}
            </select>
            <button onClick={onAddClick} title="Add New Game Title"
              className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-600 font-bold text-xs rounded-lg border border-blue-200 transition">
              {dict.newTitleBtn}
            </button>
          </div>
        </div>
        <div className="hidden md:block pl-4 border-l border-slate-200">
          <span className="px-2 py-0.5 text-xs font-semibold bg-emerald-100 text-emerald-800 rounded">{environment}</span>
        </div>
      </div>

      <div className="flex items-center space-x-6">
        <div className="text-right hidden sm:block">
          <p className="text-sm font-semibold text-slate-700">{userName}</p>
          <p className="text-xs text-slate-500">{dict.loginTime}: {loginTime}</p>
        </div>
        <button onClick={handleSignOut} disabled={signingOut}
          className="px-4 py-2 bg-red-50 hover:bg-red-100 text-red-600 font-medium text-sm rounded-lg border border-red-200 transition duration-200 disabled:opacity-50">
          {signingOut ? dict.signingOut : dict.signOut}
        </button>
      </div>
    </header>
  );
}