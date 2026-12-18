import type { IncomingMessage, ServerResponse } from "node:http";
import type { FastifyInstance } from "fastify";
import { env } from "../src/config/env.js";
import { ensureDatabaseIndexesOnce } from "../src/db/prisma.js";
import { buildApp } from "../src/app.js";

let appPromise: Promise<FastifyInstance> | null = null;

function getApp(): Promise<FastifyInstance> {
  if (!appPromise) {
    appPromise = (async () => {
      const app = await buildApp();
      await app.ready();
      return app;
    })().catch((err) => {
      appPromise = null;
      throw err;
    });
  }
  return appPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const app = await getApp();
  const url = req.url || "/";
  if (!url.startsWith("/api/v1/health/") && env.databaseUrl.startsWith("postgres")) {
    await ensureDatabaseIndexesOnce();
  }
  app.server.emit("request", req, res);
}
