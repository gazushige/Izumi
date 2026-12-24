// アカウント一覧の取得とロール更新（API通信）を担当するフック
import { useCallback, useEffect, useState } from "react";
import type { Account, AccountRole } from "../../types";

type UserDto = {
  id: string;
  name: string;
  email?: string | null;
  role: AccountRole | null;
  banned?: boolean | null;
  banReason?: string | null;
  createdAt?: number | string | null;
  updatedAt?: number | string | null;
  authMethods?: string[] | null;
};

const toAccount = (u: UserDto): Account => ({
  id: u.id,
  name: u.name,
  email: u.email ?? "",
  role: u.role || "user",
  banned: !!u.banned,
  banReason: u.banReason ?? null,
  createdAt: Number(u.createdAt ?? 0),
  updatedAt: Number(u.updatedAt ?? 0),
  authMethods: Array.isArray(u.authMethods) ? u.authMethods : [],
});

export function useAccounts(userId: string | undefined) {
  const [accounts, setAccounts] = useState<Account[]>([]);

  const fetchAccounts = useCallback(async (cancelled?: { current: boolean }) => {
    try {
      const res = await fetch("/api/admin/users", { credentials: "include" });
      if (!res.ok) {
        console.error("Failed to fetch users:", res.status, await res.text());
        return;
      }
      const data = (await res.json()) as { users?: UserDto[] };
      if (!cancelled?.current && data.users) {
        setAccounts(data.users.map(toAccount));
      }
    } catch (err) {
      console.error("Failed to fetch users:", err);
    }
  }, []);

  // ログインユーザーが変わるたびに一覧を再取得する
  useEffect(() => {
    if (!userId) {
      setAccounts([]);
      return;
    }
    const cancelled = { current: false };
    void fetchAccounts(cancelled);
    return () => {
      cancelled.current = true;
    };
  }, [userId, fetchAccounts]);

  /** ロールを更新する。成功ならtrue、失敗ならfalse を返す */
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

  const softDeleteAccount = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/users/${id}/soft-delete`, {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) {
        console.error("Soft delete failed:", res.status, await res.text());
        return false;
      }
      setAccounts((prev) =>
        prev.map((a) => (a.id === id ? { ...a, banned: true, banReason: a.banReason ?? "soft_deleted" } : a)),
      );
      return true;
    } catch (err) {
      console.error("Soft delete failed:", err);
      return false;
    }
  };

  const restoreAccount = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/users/${id}/restore`, {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) {
        console.error("Restore failed:", res.status, await res.text());
        return false;
      }
      setAccounts((prev) =>
        prev.map((a) => (a.id === id ? { ...a, banned: false, banReason: null } : a)),
      );
      return true;
    } catch (err) {
      console.error("Restore failed:", err);
      return false;
    }
  };

  const hardDeleteAccount = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        console.error("Hard delete failed:", res.status, await res.text());
        return false;
      }
      setAccounts((prev) => prev.filter((a) => a.id !== id));
      return true;
    } catch (err) {
      console.error("Hard delete failed:", err);
      return false;
    }
  };

  return { accounts, updateRole, softDeleteAccount, restoreAccount, hardDeleteAccount, refreshAccounts: () => fetchAccounts() };
}
