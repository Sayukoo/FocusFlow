/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// @ts-expect-error process is a nodejs global
const host = process.env.TAURI_DEV_HOST;

export default defineConfig(async () => ({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
  build: {
    // PERF: KaTeX is loaded lazily (see components/ui/KaTeXTooltip.tsx) and
    // lands in its own chunk already; declaring it here as well keeps Rollup
    // from ever inlining it back into the entry if that dynamic import is
    // refactored.
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          // KaTeX pulls ~280 kB of JS and ~1 MB of webfonts. Nothing on the
          // first screen needs it, so it must not sit in the startup chunk.
          if (id.includes("node_modules/katex")) return "katex";
          return null;
        },
      },
    },
    // PERF: report the real payload once per build instead of re-gzipping
    // every asset (~1 MB of fonts) on each run.
    reportCompressedSize: false,
    // Matches the WebView2 / WKWebView baseline Tauri 2 ships with.
    target: "es2021",
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/test/setup.ts",
  },
}));
