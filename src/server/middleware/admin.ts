import type { MiddlewareHandler } from "hono";

import type { Env } from "../auth";
import { createAuth } from "../auth";

export const adminOnly: MiddlewareHandler<{
  Bindings: Env;
}> = async (c, next) => {
  const auth = createAuth(c.env);

  const session = await auth.api.getSession({
    headers: c.req.raw.headers,
  });

  if (!session) {
    return c.json(
      { error: "Unauthorized" },
      401
    );
  }

  // staff, senior_staff, root を管理画面APIアクセス許可対象とする
  const role = session.user.role;
  if (!role || role === "user") {
    return c.json(
      { error: "Forbidden" },
      403
    );
  }

  await next();
};