import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import pkg from "./package.json" with { type: "json" };

// Shown in the top bar so testers can tell which build they have. CI sets AIVE_BUILD_ID.
const buildId = loadEnv("production", ".", "AIVE_").AIVE_BUILD_ID || "dev";

// Tauri expects a fixed port in dev and serves the built files from dist/.
export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_ID__: JSON.stringify(buildId),
  },
  clearScreen: false,
  server: { port: 1420, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
  envPrefix: ["VITE_", "TAURI_ENV_"],
  build: { target: "es2021", sourcemap: false },
  // Inline (empty) PostCSS config so Vite never picks up a postcss.config.js from a parent folder.
  css: { postcss: {} },
});
