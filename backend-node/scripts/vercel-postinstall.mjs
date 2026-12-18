import { execSync } from "node:child_process";

if (!process.env.VERCEL && !process.env.VERCEL_ENV) {
  process.exit(0);
}

function run(cmd) {
  console.log(`> ${cmd}`);
  execSync(cmd, { stdio: "inherit" });
}

run("node scripts/sync-postgres-schema.mjs");
run("npx prisma generate --schema=prisma/schema.postgresql.prisma");

if (process.env.POSTGRES_URL) {
  run("npx prisma db push --schema=prisma/schema.postgresql.prisma --skip-generate");
} else {
  console.log("POSTGRES_URL not set at build time; skipping prisma db push.");
}
