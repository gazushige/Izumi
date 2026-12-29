import { betterAuth } from "better-auth";
import { passkey } from "@better-auth/passkey";
import { admin, bearer } from "better-auth/plugins";

import { drizzleAdapter } from "better-auth/adapters/drizzle";

import { createDb } from "./db";

import {
  ac,
  root,
  seniorStaff,
  staff,
  user,
} from "./lib/permissions";

export interface Env {
  DB: D1Database;
  // Optional KV for cache-aside reads (e.g. item definitions). Missing binding falls back to DB.
  CACHE?: KVNamespace;

  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;

  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;

  APPLE_CLIENT_ID: string;
  APPLE_CLIENT_SECRET: string;

  ROOT_USER_NAME?: string;
  ROOT_EMAIL?: string;
  ROOT_PASSWORD?: string;

  // Asset storage config (wrangler.jsonc vars)
  ASSETS_ENABLED?: string; // "true" / "false"
  R2_PUBLIC_BUCKET?: string;
}

export function createAuth(env: Env) {
  const db = createDb(env.DB);

  return betterAuth({
    database: drizzleAdapter(db, {
      provider: "sqlite",
    }),

    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,

    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
    },

    // 一時的な無効化　実装したら有効化
    // socialProviders: {
    //   google: {
    //     clientId: env.GOOGLE_CLIENT_ID,
    //     clientSecret: env.GOOGLE_CLIENT_SECRET,
    //   },
      
    //   apple: {
    //     clientId: env.APPLE_CLIENT_ID,
    //     clientSecret: env.APPLE_CLIENT_SECRET,
    //   },
    // },
    plugins: [
  admin({
    ac,
    roles: { root, senior_staff: seniorStaff, staff, user },
    defaultRole: "user",
    adminRoles: ["root"], // 既定は ["admin"]。このプロジェクトに "admin" ロールはない
  }),
  bearer(),
  passkey(),
],
  });
}
