import { Hono } from "hono";

import { adminOnly } from "./middleware/admin";
import { requirePermission } from "./middleware/require-permission";

const app = new Hono();

app.get("/api/health", (c) => {
  return c.json({ message: "API is running",status:200 });
});

// 管理者専用API
const adminApi = new Hono();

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