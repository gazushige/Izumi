// アカウント管理画面（検索・絞り込み・ロール変更）
import { useState } from "react";
import type { Account, AccountRole, Dict } from "../../types";
import { canEditAccount, getRolePermission } from "./permissions";

interface Props {
  dict: Dict;
  accounts: Account[];
  myId: string; // ログイン中ユーザーのID
  myRole: AccountRole; // ログイン中ユーザーのロール
  updateRole: (id: string, role: AccountRole) => Promise<boolean>;
}

// ロールバッジの色
const ROLE_STYLE: Record<AccountRole, string> = {
  root: "bg-purple-100 text-purple-800",
  senior_staff: "bg-blue-100 text-blue-800",
  staff: "bg-emerald-100 text-emerald-800",
  user: "bg-slate-100 text-slate-700",
};

// 権限バッジの色
const PERM_STYLE = {
  full: "bg-emerald-50 text-emerald-700 border-emerald-200",
  senior: "bg-blue-50 text-blue-700 border-blue-200",
  readOnly: "bg-amber-50 text-amber-700 border-amber-200",
  none: "bg-slate-50 text-slate-500 border-slate-200",
};

const INPUT = "bg-white border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500";

export function AccountsView({ dict, accounts, myId, myRole, updateRole }: Props) {
  const [roleFilter, setRoleFilter] = useState("all");
  const [query, setQuery] = useState("");

  // ロールと名前（大文字小文字を区別しない）で絞り込む
  const filtered = accounts.filter(
    (a) =>
      (roleFilter === "all" || a.role === roleFilter) &&
      a.name.toLowerCase().includes(query.toLowerCase())
  );

  const roleLabel: Record<AccountRole, string> = {
    root: dict.roleRootLabel,
    senior_staff: dict.roleSeniorLabel,
    staff: dict.roleStaffLabel,
    user: dict.roleUserLabel,
  };
  const permLabel = {
    full: dict.permFull,
    senior: dict.permSenior,
    readOnly: dict.permissionReadOnly,
    none: dict.permNone,
  };

  // 選択されたロールを保存し、結果を通知する
  const handleChange = async (id: string, role: AccountRole) => {
    const ok = await updateRole(id, role);
    alert(ok ? dict.updateRoleSuccess : "Failed to update role");
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="bg-white p-8 rounded-xl shadow-xs border border-slate-200 space-y-6">
        {/* 見出しと検索条件 */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h2 className="text-2xl font-bold text-slate-800">{dict.accountsTitle}</h2>
            <p className="text-xs text-slate-500 mt-1">{dict.accountsSubtitle}</p>
          </div>
          <div className="flex items-center space-x-3">
            <input type="text" placeholder="Search by name..." value={query}
              onChange={(e) => setQuery(e.target.value)} className={`${INPUT} w-48`} />
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className={INPUT}>
              <option value="all">{dict.filterAll}</option>
              <option value="root">{dict.filterRoot}</option>
              <option value="senior_staff">{dict.filterSenior}</option>
              <option value="staff">{dict.filterStaff}</option>
              <option value="user">{dict.filterUser}</option>
            </select>
          </div>
        </div>

        <div className="text-xs text-slate-500 font-semibold pt-2">
          Showing {filtered.length} of {accounts.length} accounts
        </div>

        {/* アカウント一覧 */}
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600 uppercase tracking-wider">
                <th className="p-4">{dict.colName}</th>
                <th className="p-4">{dict.colRole}</th>
                <th className="p-4">{dict.colActions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filtered.map((acc) => {
                const perm = getRolePermission(acc.role);
                return (
                  <tr key={acc.id} className="hover:bg-slate-50/80 transition">
                    <td className="p-4 font-semibold text-slate-800">{acc.name}</td>
                    <td className="p-4">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${ROLE_STYLE[acc.role]}`}>
                        {roleLabel[acc.role]}
                      </span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center space-x-3">
                        <span className={`px-2 py-0.5 text-xs font-bold rounded border ${PERM_STYLE[perm]}`}>
                          {permLabel[perm]}
                        </span>
                        {canEditAccount(myId, myRole, acc) ? (
                          <select value={acc.role}
                            onChange={(e) => handleChange(acc.id, e.target.value as AccountRole)}
                            className="bg-white border border-slate-300 text-slate-800 text-xs font-semibold rounded px-2 py-1 focus:ring-2 focus:ring-blue-500">
                            {/* senior_staff への昇格は root のみ可能 */}
                            {myRole === "root" && <option value="senior_staff">Senior Staff</option>}
                            <option value="staff">General Staff</option>
                            <option value="user">General User</option>
                          </select>
                        ) : (
                          <span className="text-xs text-slate-400 italic">{dict.noEditPermission}</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}