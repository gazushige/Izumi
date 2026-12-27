import { Hono } from "hono";
import { createAuth, type Env } from "./auth";
import { createDb } from "./db";
import { user } from "./db/auth-schema";
import {  eq } from "drizzle-orm";

import { adminApi } from "./admin/admin";
import { clientApi,serverApi } from "./api";
import { playersAdminApi } from "./admin/players";
import { masterAdminApi } from "./admin/master";
import { bundleAdminApi } from "./admin/bundle";
import { levelAdminApi } from "./admin/level";
import { skillsAdminApi } from "./admin/skills";
import { supportAdminApi } from "./admin/support";
import { leaderboardAdminApi } from "./admin/leaderboard";
import { currencyAdminApi } from "./admin/currency";
import { gachaAdminApi } from "./admin/gacha";

const app = new Hono<{ Bindings: Env }>();

// ルートユーザー自動シード用ミドルウェア / フック
let rootEnsured = false; // isolate 単位のフラグ

app.use("*", async (c, next) => {
  if (!rootEnsured && c.env.ROOT_EMAIL) {
    rootEnsured = true; // 失敗時もリクエスト毎の再試行はしない
    const password = c.env.ROOT_PASSWORD;
    if (!password) {
      console.error("[Bootstrap] ROOT_PASSWORD is not set. Root user was not created.");
    } else {
      try {
        const auth = createAuth(c.env);
        const db = createDb(c.env.DB);
        const existing = await db
          .select({ id: user.id })
          .from(user)
          .where(eq(user.email, c.env.ROOT_EMAIL))
          .get();
        if (!existing) {
          await auth.api.signUpEmail({
            body: {
              email: c.env.ROOT_EMAIL,
              password,
              name: c.env.ROOT_USER_NAME || "Root Admin",
            },
          });
          await db.update(user).set({ role: "root" }).where(eq(user.email, c.env.ROOT_EMAIL));
          console.log(`[Bootstrap] Root user created: ${c.env.ROOT_EMAIL}`);
        }
      } catch (e) {
        console.error("[Bootstrap] Failed:", e);
      }
    }
  }
  await next();
});

// Better Auth のハンドラー設定
app.on(["POST", "GET"], "/api/auth/*", (c) => {
  const auth = createAuth(c.env);
  return auth.handler(c.req.raw);
});

app.get("/api/health", (c) => {
  return c.json({ message: "API is running",status:200 });
});

app.route("/api/admin", adminApi);
app.route("/api/admin/players", playersAdminApi);
app.route("/api/admin/master", masterAdminApi);
app.route("/api/admin/bundles", bundleAdminApi);
app.route("/api/admin/level", levelAdminApi);
app.route("/api/admin/skills", skillsAdminApi);
app.route("/api/admin/support", supportAdminApi);
app.route("/api/admin/leaderboards", leaderboardAdminApi);
app.route("/api/admin/currency", currencyAdminApi);
app.route("/api/admin/gacha", gachaAdminApi);

app.route("/api/v1/client", clientApi);
app.route("/api/v1/server", serverApi);
export default app;