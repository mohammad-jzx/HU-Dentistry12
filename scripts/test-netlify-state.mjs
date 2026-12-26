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
    HU_BOOTSTRAP_TOKEN: randomBytes(32).toString("hex"),
    STAFF_SEPARATE_HOST: "false",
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
    const { app } = await import("../backend/src/routes.ts");
    const { default: request } = await import("supertest");
    const health = await request(app).get("/api/v1/health");
    assert.equal(health.status, 200, JSON.stringify(health.body));
    const bootstrap = await request(app).post("/api/v1/auth/bootstrap")
      .set("Origin", "https://example.test").set("X-HU", "1")
      .send({ token: process.env.HU_BOOTSTRAP_TOKEN, login: "testadmin", password: "isolated-test-password-123" });
    assert.equal(bootstrap.status, 200, JSON.stringify(bootstrap.body.error));
    assert.equal(bootstrap.body.ok, true);
    assert.equal(await db.employee.count(), 1);
    const login = await request(app).post("/api/v1/auth/login")
      .set("Origin", "https://example.test").set("X-HU", "1")
      .send({ login: "testadmin", password: "isolated-test-password-123" });
    assert.equal(login.status, 200, JSON.stringify(login.body.error));
    assert.ok(login.headers["set-cookie"]);
    const repeat = await request(app).post("/api/v1/auth/bootstrap")
      .set("Origin", "https://example.test").set("X-HU", "1")
      .send({ token: process.env.HU_BOOTSTRAP_TOKEN, login: "testadmin", password: "isolated-test-password-123" });
    assert.equal(repeat.status, 409);
    console.log("Netlify state smoke test passed");
  } finally { await db.$disconnect(); }
} finally {
  await pg.stop();
  console.log("Isolated test cluster retained at " + dir);
}
