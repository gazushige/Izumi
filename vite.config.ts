import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  const { SECRET_PATH } = loadEnv(mode, process.cwd(), "");

  // 未定義は設定忘れとして停止し、空文字はルート公開にする
  if (SECRET_PATH === undefined) {
    throw new Error("SECRET_PATH is not set (use SECRET_PATH= for root)");
  }

  // 前後の空白と / を取り除く
  const secretPath = SECRET_PATH.trim().replace(/^\/+|\/+$/g, "");

  return {
    base: secretPath ? `/${secretPath}/` : "/",
    plugins: [
      react(),
      tailwindcss(),
      cloudflare({
        viteEnvironment: {
          name: "worker",
        },
        config: secretPath
          ? { assets: { base_path: `/${secretPath}` } }
          : {},
      }),
    ],

    environments: {
      worker: {
        build: {
          sourcemap: true,
        },
      },
    },
  };
});