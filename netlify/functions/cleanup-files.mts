import { getDatabase } from "@netlify/database";
import { getStore } from "@netlify/blobs";

export default async function cleanupFiles() {
  if (process.env.HU_NETLIFY_DEPLOY !== "true" ||
      process.env.HU_NETLIFY_BLOBS !== "true") return;
  const db = getDatabase();
  const files = await db.sql`SELECT key FROM "FileCleanup" ORDER BY created LIMIT 100`;
  if (!files.length) return;
  const store = getStore({ name: "hu-private-files", consistency: "strong" });
  for (const { key } of files) {
    if (typeof key !== "string" || !/^(original|final)\/[a-f0-9-]{36}$/.test(key))
      throw Error("Invalid cleanup key");
    const refs = await db.sql`SELECT EXISTS (
      SELECT 1 FROM "Certificate"
      WHERE original = ${key} OR original LIKE ${key + "#%"} OR "final" = ${key}
      UNION ALL SELECT 1 FROM "Reference" WHERE file = ${key}
    ) AS used`;
    if (refs[0]?.used) throw Error("Cleanup file is still referenced");
    await store.delete(key);
    await db.sql`DELETE FROM "FileCleanup" WHERE key = ${key}`;
  }
}

export const config = { schedule: "*/5 * * * *" };
