import { Hono } from "hono";
import { createAuth, type Env } from "./auth";

import { adminOnly } from "./middleware/admin";
import { requirePermission } from "./middleware/require-permission";

const app = new Hono<{ Bindings: Env }>();

// Better Auth のハンドラー設定
app.on(["POST", "GET"], "/api/auth/*", (c) => {
  const auth = createAuth(c.env);
  return auth.handler(c.req.raw);
});

app.get("/api/health", (c) => {
  return c.json({ message: "API is running",status:200 });
});

// 管理者専用API
const adminApi = new Hono<{ Bindings: Env }>();

adminApi.use("*", adminOnly);

adminApi.get(
  "/dashboard",
  requirePermission("dashboard", "read"),
  (c) => c.json({ message: "Dashboard" }),
);

adminApi.post(
  "/contents",
  requirePermission("contents", "create"),
  (c) => c.json({ message: "Created" }),
);

adminApi.put(
  "/system",
  requirePermission("system", "update"),
  (c) => c.json({ message: "Updated" }),
);

adminApi.get("/users", (c) => {
  return c.json({
    message: "User management",
  });
});

app.route("/api/admin", adminApi);

export default app;