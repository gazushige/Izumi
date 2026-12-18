// 権限判定ロジック（画面表示の制御用。最終的な権限チェックはサーバー側で行うこと）
// - root         : root 以外を変更できる
// - senior_staff : staff と user のみ変更できる
// - staff / user : 変更できない
import type { Account, AccountRole } from "../../types";

/** 対象アカウント自身が持つ権限の種類を返す */
export const getRolePermission = (role: AccountRole) => {
  switch (role) {
    case "root":
      return "full";
    case "senior_staff":
      return "senior";
    case "staff":
      return "readOnly";
    default:
      return "none";
  }
};

/** ログイン中ユーザーが、対象アカウントのロールを変更できるか */
export const canEditAccount = (myId: string, myRole: AccountRole, target: Account) => {
  if (target.id === myId) return false; // 自分自身は変更不可
  if (myRole === "root") return target.role !== "root";
  if (myRole === "senior_staff") return target.role === "staff" || target.role === "user";
  return false;
};