import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The report is one page: /r/:runId must open index.html. Vite does this in
// development. In production the API server has to do the same.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  appType: "spa",
  // In development, pass API calls to the M0LT server so no address has to be set.
  server: { proxy: { "/api": "http://localhost:3001" } },
  build: { outDir: "dist" },
});
