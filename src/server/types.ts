
/// <reference types="@cloudflare/workers-types" />

interface Bindings {
  DB: D1Database;
  CACHE?: KVNamespace;
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;

  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;

  APPLE_CLIENT_ID: string;
  APPLE_CLIENT_SECRET: string;

  // Asset storage config (wrangler.jsonc vars)
  ASSETS_ENABLED?: string; // "true" / "false"
  R2_PUBLIC_BUCKET?: string;
}

export type AppEnv = {
  Bindings: Bindings;
};
