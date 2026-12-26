import { build } from "esbuild";
import { getConnectionString } from "@netlify/database";
import { spawnSync } from "node:child_process";
import { mkdir } from "node:fs/promises";

if (process.env.HU_NETLIFY_DEPLOY === "true") {
  await mkdir("netlify/runtime", { recursive: true });
  await build({
    entryPoints: ["backend/src/parser.ts"],
    outfile: "netlify/runtime/parser.cjs",
    bundle: true, platform: "node", format: "cjs", target: "node24",
    external: ["sharp", "@napi-rs/canvas", "pdfjs-dist/*"],
  });
  // Only the production deploy may migrate the production database.
  if (process.env.CONTEXT === "production") {
    const url = getConnectionString();
    const result = spawnSync(process.execPath, [
      "node_modules/prisma/build/index.js", "migrate", "deploy",
      "--schema", "backend/prisma/schema.prisma",
    ], { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } });
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
}
