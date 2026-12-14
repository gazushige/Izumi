import { betterAuth } from "better-auth";
import { admin } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";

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

  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;

  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;

  APPLE_CLIENT_ID: string;
  APPLE_CLIENT_SECRET: string;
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
    socialProviders: {
      google: {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
      },
      
      apple: {
        clientId: env.APPLE_CLIENT_ID,
        clientSecret: env.APPLE_CLIENT_SECRET,
      },
    },
    plugins: [
      admin({
        ac,
        roles: {
          root,
          senior_staff: seniorStaff,
          staff,
          user,
        },
        defaultRole: "user",
      }),
      passkey(),
    ],
  });
}
