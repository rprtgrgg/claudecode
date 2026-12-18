import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Tauri expects a fixed port in dev and serves the built files from dist/.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 1420, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
  envPrefix: ["VITE_", "TAURI_ENV_"],
  build: { target: "es2021", sourcemap: false },
  // Inline (empty) PostCSS config so Vite never picks up a postcss.config.js from a parent folder.
  css: { postcss: {} },
});
