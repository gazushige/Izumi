import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => {
  // Read migrations on the Node side and pass them into the isolated test runtime.
  // Tests apply them to the local Miniflare D1 binding; remote data is never touched.
  const migrationsPath = path.resolve("./drizzle/migrations");
  const migrations = await readD1Migrations(migrationsPath);

  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: JSON.stringify(migrations),
          },
        },
      }),
    ],
    test: {
      include: ["src/tests/**/*.test.ts"],
      setupFiles: ["src/tests/setup/apply-migrations.ts"],
      // Use isolated D1 storage per test file; do not share state across files.
      isolate: true,
      fileParallelism: false,
    },
  };
});
