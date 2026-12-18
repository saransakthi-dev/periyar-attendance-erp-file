import { env } from "./config/env.js";
import { ensureDatabaseIndexesOnce } from "./db/prisma.js";
import { buildApp } from "./app.js";

const app = await buildApp();

// Ensure partial unique indexes once per runtime container when Postgres tables exist
app.addHook("onRequest", async () => {
  await ensureDatabaseIndexesOnce();
});

await app.listen({ port: env.port, host: env.host });

export default app;
