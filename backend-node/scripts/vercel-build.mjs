import { execSync } from "node:child_process";

function run(cmd) {
  console.log(`> ${cmd}`);
  execSync(cmd, { stdio: "inherit" });
}

run("node scripts/sync-postgres-schema.mjs");
run("npx prisma generate --schema=prisma/schema.postgresql.prisma");
run("npx tsc");

if (process.env.POSTGRES_URL) {
  run("npx prisma db push --schema=prisma/schema.postgresql.prisma --skip-generate");
} else {
  console.log("POSTGRES_URL not set at build time; skipping prisma db push.");
}
