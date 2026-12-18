import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function run(cmd) {
  console.log(`> ${cmd}`);
  execSync(cmd, { stdio: "inherit" });
}

run("node scripts/sync-postgres-schema.mjs");
run("npx prisma generate --schema=prisma/schema.postgresql.prisma");
run("npx tsc");

// Ensure dist/ is treated as ES Module when Vercel bundles dist/ as the function root
fs.writeFileSync(
  path.resolve("dist/package.json"),
  JSON.stringify({ type: "module" }, null, 2) + "\n",
  "utf8"
);

if (process.env.POSTGRES_URL) {
  run("npx prisma db push --schema=prisma/schema.postgresql.prisma --skip-generate");
} else {
  console.log("POSTGRES_URL not set at build time; skipping prisma db push.");
}
