import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements, adminAc } from "better-auth/plugins/admin/access";
import type { MiddlewareHandler } from "hono";

import type { Env } from "../auth";
import { createAuth } from "../auth";

type Resource =
  | "dashboard"
  | "contents"
  | "users"
  | "staff"
  | "system"
  | "roles"
  | "auditLogs";

type Action =
  | "read"
  | "create"
  | "update"
  | "delete"
  | "publish"
  | "assign";

export function requirePermission(
  resource: Resource,
  action: Action,
): MiddlewareHandler<{ Bindings: Env }> {
  return async (c, next) => {
    const auth = createAuth(c.env);

    const session = await auth.api.getSession({
      headers: c.req.raw.headers,
    });

    if (!session) {
      return c.json(
        { error: "Unauthorized" },
        401,
      );
    }

    const result = await auth.api.userHasPermission({
      headers: c.req.raw.headers,
      body: {
        permissions: {
          [resource]: [action],
        },
      },
    });

    if (!result.success) {
      return c.json(
        { error: "Forbidden" },
        403,
      );
    }

    await next();
  };
}

export const statement = {
  ...defaultStatements, // admin プラグイン自身のエンドポイント用 (user, session)
  dashboard: ["read"],
  contents: ["read", "create", "update", "delete", "publish"],
  users: ["read", "create", "update", "delete", "assign"],
  staff: ["read", "create", "update", "delete", "assign"],
  system: ["read", "update"],
  roles: ["read", "assign"],
  auditLogs: ["read"],
} as const;

export const ac = createAccessControl(statement);

export const root = ac.newRole({
  ...adminAc.statements,
  dashboard: ["read"],
  contents: ["read", "create", "update", "delete", "publish"],
  users: ["read", "create", "update", "delete", "assign"],
  staff: ["read", "create", "update", "delete", "assign"],
  system: ["read", "update"],
  roles: ["read", "assign"],
  auditLogs: ["read"],
});

export const seniorStaff = ac.newRole({
  dashboard: ["read"],
  contents: ["read", "create", "update", "delete"],
  users: ["read", "update"],
  staff: ["read", "update"],
  system: ["read"],
  roles: ["read"],
  auditLogs: ["read"],
});

export const staff = ac.newRole({
  dashboard: ["read"],
  contents: ["read"],
  users: ["read"],
  staff: ["read"],
});

export const user = ac.newRole({}); // 管理系の権限なし