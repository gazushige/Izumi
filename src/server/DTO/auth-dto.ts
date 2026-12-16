/**
 * 管理画面 (スタッフ認証・承認) ドメインの型。
 * ゲームデータとは関心が異なるため game-dto.ts から分離している。
 *
 * auth-schema.ts (better-auth 管理・変更不可) には次の方針で合わせる:
 * - 認証テーブルの行型は手書きせず、スキーマから $inferSelect で導出する (乖離防止)
 * - user.role / user.requestedRole は DB 上 text (enum 制約なし) なので、
 *   境界で型ガードを通してから StaffRole として扱う
 */

import type { EpochMs } from "./game-dto";
// 型のみの import (実行時には影響しない)。パスは実際の配置に合わせて調整すること
import type { user } from "../db/auth-schema";

/**
 * better-auth 管理の user 行。
 * 注意: createdAt / updatedAt / banExpires は Date 型。
 * JSON で API 応答に直接載せると string 化されるため、公開時は必要な項目だけ
 * 取り出して EpochMs に変換した別 DTO を作ること。
 */
export type AuthUserRow = typeof user.$inferSelect;
export type AuthUserId = AuthUserRow["id"];

/** user_single_root (部分ユニーク索引) により root は全体で 1 ユーザーのみ */
export const ROOT_ROLE = "root" as const;

/** 申請可能なスタッフロール (root は申請対象外と想定) */
export const STAFF_ROLES = ["senior_staff", "staff"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

/** user.role / user.requestedRole (string | null) を StaffRole に絞る型ガード */
export function isStaffRole(value: string | null | undefined): value is StaffRole {
  return value != null && (STAFF_ROLES as readonly string[]).includes(value);
}

export const STAFF_APPROVAL_STATUSES = ["Pending", "Approved", "Rejected"] as const;
export type StaffApprovalStatus = (typeof STAFF_APPROVAL_STATUSES)[number];

/**
 * スタッフ昇格申請の履歴。
 * 注意: auth-schema の user.requestedRole と情報が重複する。
 * 不変条件 (トランザクション内で維持すること):
 * - Pending の申請が存在する ⇔ user.requestedRole が非 null かつ申請内容と一致
 * - 承認時は user.role を更新し user.requestedRole を null に戻す
 */
export interface StaffApprovalRequestDTO {
  id: string;
  userId: AuthUserId;
  requestedRole: StaffRole;
  status: StaffApprovalStatus;
  approvedByUserId?: AuthUserId | null;
  createdAt: EpochMs;
}