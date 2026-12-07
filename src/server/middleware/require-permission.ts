import type { MiddlewareHandler } from "hono";

import type { Env } from "../auth";
import { createAuth } from "../auth";

type Resource =
  | "dashboard"
  | "contents"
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
      body: {
        userId: session.user.id,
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