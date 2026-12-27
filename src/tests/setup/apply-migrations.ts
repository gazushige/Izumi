import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";

// Migrations are read on the Node side (vitest.config.ts) and injected as a binding.
// This applies them to the local Miniflare D1 database only.
const migrations = JSON.parse(env.TEST_MIGRATIONS);

await applyD1Migrations(env.DB, migrations);
