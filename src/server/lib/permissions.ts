import { createAccessControl } from "better-auth/plugins/access";

import {
  defaultStatements,
  adminAc,
  userAc,
} from "better-auth/plugins/admin/access";

// 管理対象のリソースと操作
const statement = {
  ...defaultStatements,

  dashboard: [
    "read",
  ],

  users: [
    "read",
    "update",
    "ban",
    "delete",
  ],

  contents: [
    "read",
    "create",
    "update",
    "delete",
    "publish",
  ],

  staff: [
    "read",
    "create",
    "update",
    "delete",
  ],

  system: [
    "read",
    "update",
  ],

  roles: [
    "read",
    "assign",
  ],

  auditLogs: [
    "read",
  ],
} as const;

export const ac = createAccessControl(statement);

// 一般ユーザー
export const user = ac.newRole({
  ...userAc.statements,
});

// 一般スタッフ
export const staff = ac.newRole({
  ...userAc.statements,

  dashboard: ["read"],

  users: ["read"],

  contents: [
    "read",
    "create",
    "update",
  ],

  auditLogs: [],
});

// 上級スタッフ
export const seniorStaff = ac.newRole({
  ...userAc.statements,

  dashboard: ["read"],

  users: [
    "read",
    "update",
    "ban",
  ],

  contents: [
    "read",
    "create",
    "update",
    "delete",
    "publish",
  ],

  staff: ["read"],

  auditLogs: ["read"],
});

// ルート管理者
export const root = ac.newRole({
  ...adminAc.statements,

  dashboard: ["read"],

  users: [
    "read",
    "update",
    "ban",
    "delete",
  ],

  contents: [
    "read",
    "create",
    "update",
    "delete",
    "publish",
  ],

  staff: [
    "read",
    "create",
    "update",
    "delete",
  ],

  system: [
    "read",
    "update",
  ],

  roles: [
    "read",
    "assign",
  ],

  auditLogs: ["read"],
});