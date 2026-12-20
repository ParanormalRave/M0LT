import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The report is a single-page story: /r/:runId must resolve to index.html.
// In dev, Vite's SPA fallback handles this (appType: "spa", the default).
// In production the API server must do the same — note for Rave lives in
// docs/design/GAPS.md ("the server must serve index.html for /r/:runId").
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  appType: "spa",
  build: {
    outDir: "dist",
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
