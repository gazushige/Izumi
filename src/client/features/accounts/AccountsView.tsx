// アカウント管理画面（検索・絞り込み・ロール変更・詳細モーダル）
import { useState } from "react";
import type { Account, AccountRole, Dict } from "../../types";
import { canEditAccount, getRolePermission } from "./permissions";

interface Props {
  dict: Dict;
  accounts: Account[];
  myId: string; // ログイン中ユーザーのID
  myRole: AccountRole; // ログイン中ユーザーのロール
  updateRole: (id: string, role: AccountRole) => Promise<boolean>;
  softDeleteAccount: (id: string) => Promise<boolean>;
  restoreAccount: (id: string) => Promise<boolean>;
  hardDeleteAccount: (id: string) => Promise<boolean>;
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

const INPUT =
  "bg-white border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500";

const formatDateTime = (value: number) => {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString();
};

const authMethodLabel = (method: string, dict: Dict) => {
  switch (method) {
    case "credential":
      return dict.authMethodEmail;
    case "passkey":
      return dict.authMethodPasskey;
    case "google":
      return "Google";
    case "apple":
      return "Apple";
    default:
      return method;
  }
};

export function AccountsView({
  dict,
  accounts,
  myId,
  myRole,
  updateRole,
  softDeleteAccount,
  restoreAccount,
  hardDeleteAccount,
}: Props) {
  const [roleFilter, setRoleFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hardDeleteName, setHardDeleteName] = useState("");
  const [busy, setBusy] = useState<"soft" | "restore" | "hard" | null>(null);

  const selected = accounts.find((a) => a.id === selectedId) ?? null;

  // ロールと名前（大文字小文字を区別しない）で絞り込む
  const filtered = accounts.filter(
    (a) =>
      (roleFilter === "all" || a.role === roleFilter) &&
      a.name.toLowerCase().includes(query.toLowerCase()),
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
    alert(ok ? dict.updateRoleSuccess : dict.actionFailed);
  };

  const openDetails = (id: string) => {
    setSelectedId(id);
    setHardDeleteName("");
    setBusy(null);
  };

  const closeDetails = () => {
    setSelectedId(null);
    setHardDeleteName("");
    setBusy(null);
  };

  const handleSoftDelete = async (acc: Account) => {
    if (!window.confirm(dict.confirmSoftDelete)) return;
    setBusy("soft");
    const ok = await softDeleteAccount(acc.id);
    setBusy(null);
    if (!ok) alert(dict.actionFailed);
  };

  const handleRestore = async (acc: Account) => {
    setBusy("restore");
    const ok = await restoreAccount(acc.id);
    setBusy(null);
    if (!ok) alert(dict.actionFailed);
  };

  const handleHardDelete = async (acc: Account) => {
    if (!window.confirm(dict.confirmHardDelete)) return;
    setBusy("hard");
    const ok = await hardDeleteAccount(acc.id);
    setBusy(null);
    if (!ok) {
      alert(dict.actionFailed);
      return;
    }
    closeDetails();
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
            <input
              type="text"
              placeholder="Search by name..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className={`${INPUT} w-48`}
            />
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
                    <td className="p-4 font-semibold text-slate-800">
                      <div className="flex items-center gap-2">
                        <span>{acc.name}</span>
                        {acc.banned && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">
                            {dict.statusDeleted}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 font-normal">{acc.email}</div>
                    </td>
                    <td className="p-4">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${ROLE_STYLE[acc.role]}`}>
                        {roleLabel[acc.role]}
                      </span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-3 flex-wrap">
                        <span className={`px-2 py-0.5 text-xs font-bold rounded border ${PERM_STYLE[perm]}`}>
                          {permLabel[perm]}
                        </span>
                        {canEditAccount(myId, myRole, acc) ? (
                          <select
                            value={acc.role}
                            onChange={(e) => handleChange(acc.id, e.target.value as AccountRole)}
                            className="bg-white border border-slate-300 text-slate-800 text-xs font-semibold rounded px-2 py-1 focus:ring-2 focus:ring-blue-500"
                          >
                            {/* senior_staff への昇格は root のみ可能 */}
                            {myRole === "root" && <option value="senior_staff">Senior Staff</option>}
                            <option value="staff">General Staff</option>
                            <option value="user">General User</option>
                          </select>
                        ) : (
                          <span className="text-xs text-slate-400 italic">{dict.noEditPermission}</span>
                        )}
                        <button
                          type="button"
                          onClick={() => openDetails(acc.id)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
                        >
                          {dict.viewDetails}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {selected && (
        <AccountDetailModal
          dict={dict}
          account={selected}
          myId={myId}
          myRole={myRole}
          roleLabel={roleLabel[selected.role]}
          hardDeleteName={hardDeleteName}
          setHardDeleteName={setHardDeleteName}
          busy={busy}
          onClose={closeDetails}
          onSoftDelete={() => handleSoftDelete(selected)}
          onRestore={() => handleRestore(selected)}
          onHardDelete={() => handleHardDelete(selected)}
        />
      )}
    </div>
  );
}

function AccountDetailModal({
  dict,
  account,
  myId,
  myRole,
  roleLabel,
  hardDeleteName,
  setHardDeleteName,
  busy,
  onClose,
  onSoftDelete,
  onRestore,
  onHardDelete,
}: {
  dict: Dict;
  account: Account;
  myId: string;
  myRole: AccountRole;
  roleLabel: string;
  hardDeleteName: string;
  setHardDeleteName: (v: string) => void;
  busy: "soft" | "restore" | "hard" | null;
  onClose: () => void;
  onSoftDelete: () => void;
  onRestore: () => void;
  onHardDelete: () => void;
}) {
  const canManage = canEditAccount(myId, myRole, account);
  const isSelf = account.id === myId;
  const hardDeleteReady = account.banned && hardDeleteName === account.name;

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex items-start justify-between gap-4">
          <div>
            <h3 className="text-xl font-bold text-slate-800">{dict.accountDetails}</h3>
            <p className="text-xs text-slate-500 mt-1 break-all">{account.email}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
          >
            {dict.close}
          </button>
        </div>

        <div className="p-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <DetailField label={dict.colName} value={account.name} />
            <DetailField label={dict.colEmail} value={account.email} />
            <DetailField label={dict.colRole} value={roleLabel} />
            <DetailField
              label={dict.statusLabel}
              value={account.banned ? dict.statusDeleted : dict.statusActive}
              valueClassName={account.banned ? "text-rose-700" : "text-emerald-700"}
            />
            <DetailField label={dict.colCreatedAt} value={formatDateTime(account.createdAt)} />
            <DetailField label={dict.colUpdatedAt} value={formatDateTime(account.updatedAt)} />
          </div>

          <div>
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
              {dict.colAuthMethods}
            </div>
            <div className="flex flex-wrap gap-2">
              {account.authMethods.length === 0 ? (
                <span className="text-sm text-slate-400">{dict.noAuthMethods}</span>
              ) : (
                account.authMethods.map((method) => (
                  <span
                    key={method}
                    className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200"
                  >
                    {authMethodLabel(method, dict)}
                  </span>
                ))
              )}
            </div>
          </div>

          <div className="border-t border-slate-200 pt-5">
            <div className="flex items-center justify-between gap-4 mb-3">
              <div>
                <div className="text-sm font-bold text-slate-800">Danger Zone</div>
                <p className="text-xs text-slate-500 mt-1">{dict.hardDeleteLockedHint}</p>
              </div>
              {account.banned && (
                <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-700">
                  {dict.statusDeleted}
                </span>
              )}
            </div>

            {canManage && !isSelf ? (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-3">
                  {!account.banned ? (
                    <button
                      type="button"
                      onClick={onSoftDelete}
                      disabled={busy !== null}
                      className="px-4 py-2 text-sm font-semibold rounded-lg bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {busy === "soft" ? "..." : dict.softDeleteBtn}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onRestore}
                      disabled={busy !== null}
                      className="px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {busy === "restore" ? "..." : dict.restoreBtn}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onHardDelete}
                    disabled={!hardDeleteReady || busy !== null}
                    className="px-4 py-2 text-sm font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed"
                    title={!account.banned ? dict.hardDeleteLockedHint : undefined}
                  >
                    {busy === "hard" ? "..." : dict.hardDeleteBtn}
                  </button>
                </div>

                <div className="max-w-md">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    {dict.hardDeleteTypeLabel}
                  </label>
                  <input
                    type="text"
                    value={hardDeleteName}
                    onChange={(e) => setHardDeleteName(e.target.value)}
                    placeholder={account.name}
                    disabled={!account.banned || busy !== null}
                    className="w-full bg-white border border-slate-300 text-slate-800 text-sm rounded-lg px-3 py-2 focus:ring-2 focus:ring-rose-500 disabled:bg-slate-50 disabled:text-slate-400"
                  />
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-400 italic">{dict.noEditPermission}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function DetailField({
  label,
  value,
  valueClassName = "text-slate-800",
}: {
  label: string;
  value: string;
  valueClassName?: string;
}) {
  return (
    <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3">
      <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">{label}</div>
      <div className={`mt-1 text-sm font-semibold break-words ${valueClassName}`}>{value}</div>
    </div>
  );
}
