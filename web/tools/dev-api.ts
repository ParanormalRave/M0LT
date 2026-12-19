/**
 * Dev-only API runner (npm run dev:api).
 *
 * Rave's src/api/server.ts guards its listen() with
 *   import.meta.url === `file://${process.argv[1]}`
 * which never matches on Windows (backslashes, drive letter), so
 * `npm run api` exits silently there. This runner imports the SAME Express
 * app — no copied routes, no second server implementation — and listens
 * itself. Dev only: tools/ is outside src/, so nothing here reaches the
 * production bundle. Requires Node with native type stripping (Node >= 22.18).
 */
import { app } from "../../src/api/server.ts";

const PORT = Number(process.env.PORT ?? 3001);

app.listen(PORT, () => {
  console.log(`[m0lt] API listening on http://localhost:${PORT}`);
});
