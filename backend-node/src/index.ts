import { env } from "./config/env.js";
import { ensureDatabaseIndexesOnce } from "./db/prisma.js";
import { buildApp } from "./app.js";

const app = await buildApp();

// Ensure partial unique indexes once per runtime container when Postgres is configured
app.addHook("onRequest", async (request) => {
  if (request.url.startsWith("/api/v1/health/")) return;
  if (!env.databaseUrl.startsWith("postgres")) return;
  await ensureDatabaseIndexesOnce();
});

await app.listen({ port: env.port, host: env.host });

export default app;
