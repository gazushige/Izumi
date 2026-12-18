// アカウント一覧の取得とロール更新（API通信）を担当するフック
import { useEffect, useState } from "react";
import type { Account, AccountRole } from "../../types";

export function useAccounts(userId: string | undefined) {
  const [accounts, setAccounts] = useState<Account[]>([]);

  // ログインユーザーが変わるたびに一覧を再取得する
  useEffect(() => {
    if (!userId) {
      setAccounts([]);
      return;
    }
    // 古いリクエストの結果を反映しないためのフラグ
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/users", { credentials: "include" });
        if (!res.ok) {
          console.error("Failed to fetch users:", res.status, await res.text());
          return;
        }
        const data = (await res.json()) as {
          users?: Array<{ id: string; name: string; role: AccountRole | null }>;
        };
        if (!cancelled && data.users) {
          // ロール未設定のアカウントは一般ユーザー扱い
          setAccounts(data.users.map((u) => ({ id: u.id, name: u.name, role: u.role || "user" })));
        }
      } catch (err) {
        console.error("Failed to fetch users:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  /** ロールを更新する。成功なら true、失敗なら false を返す */
  const updateRole = async (id: string, role: AccountRole) => {
    try {
      const res = await fetch(`/api/admin/users/${id}/role`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      if (!res.ok) {
        console.error("Role update failed:", res.status, await res.text());
        return false;
      }
      // 再取得せず、画面上の該当行だけを書き換える
      setAccounts((prev) => prev.map((a) => (a.id === id ? { ...a, role } : a)));
      return true;
    } catch (err) {
      console.error("Error updating role:", err);
      return false;
    }
  };

  return { accounts, updateRole };
}