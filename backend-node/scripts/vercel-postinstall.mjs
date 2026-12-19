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

const directOrSessionUrl =
  process.env.DIRECT_URL ||
  (process.env.POSTGRES_URL &&
  !process.env.POSTGRES_URL.includes("pgbouncer=true") &&
  !process.env.POSTGRES_URL.includes(":6543/")
    ? process.env.POSTGRES_URL
    : "");

if (directOrSessionUrl) {
  run("npx prisma db push --schema=prisma/schema.postgresql.prisma --skip-generate");
} else {
  console.log(
    "No direct/non-pgbouncer PostgreSQL URL set at build time; skipping prisma db push."
  );
}
