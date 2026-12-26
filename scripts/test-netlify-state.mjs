import EmbeddedPostgres from "embedded-postgres";
import { randomBytes } from "node:crypto";
import { mkdtemp, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { createServer } from "node:net";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";

// Uses an isolated local cluster, never the configured application database.
await mkdir(".local", { recursive: true });
const dir = await mkdtemp(resolve(".local", "netlify-test-"));
const listener = createServer();
await new Promise((done) => listener.listen(0, "127.0.0.1", done));
const port = listener.address().port;
await new Promise((done) => listener.close(done));
const password = randomBytes(24).toString("hex");
const pg = new EmbeddedPostgres({
  databaseDir: dir, user: "hu_test", password, port,
  persistent: true, autoRehydrateSymlinks: true,
});
await pg.initialise();
await pg.start();
try {
  Object.assign(process.env, {
    DATABASE_URL: `postgresql://hu_test:${password}@127.0.0.1:${port}/postgres`,
    HU_NETLIFY_DEPLOY: "true", HU_NETLIFY_DATABASE: "false",
    HU_NETLIFY_BLOBS: "false", NODE_ENV: "test",
    ORIGIN: "https://example.test", VERIFY_ORIGIN: "https://example.test",
    KEY: randomBytes(32).toString("hex"),
  });
  const migration = spawnSync(process.execPath, [
    "node_modules/prisma/build/index.js", "migrate", "deploy",
    "--schema", "backend/prisma/schema.prisma",
  ], { env: process.env, stdio: "inherit" });
  if (migration.status !== 0) throw Error("Local migration failed");
  const { state } = await import("../backend/src/state.ts");
  const { db } = await import("../backend/src/core.ts");
  try {
    const counts = await Promise.all(Array.from({ length: 12 }, () => state.increment("test:limit", 60)));
    assert.deepEqual(counts.sort((a, b) => a - b), Array.from({ length: 12 }, (_, i) => i + 1));
    assert.equal(await state.set("test:nonce", "a", "EX", 60, "NX"), "OK");
    assert.equal(await state.set("test:nonce", "b", "EX", 60, "NX"), null);
    assert.equal(await state.get("test:nonce"), "a");
    await state.del("test:nonce");
    assert.equal(await state.get("test:nonce"), null);
    console.log("Netlify state smoke test passed");
  } finally { await db.$disconnect(); }
} finally {
  await pg.stop();
  console.log("Isolated test cluster retained at " + dir);
}
