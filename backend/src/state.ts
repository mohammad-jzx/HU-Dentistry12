import { db, netlify, redis } from "./core";

// PostgreSQL provides shared, atomic state across Netlify server instances.
export const state = {
  async ping() {
    if (!netlify) return redis.ping();
    await db.$queryRaw`SELECT 1`;
    return "PONG";
  },
  async get(key: string) {
    if (!netlify) return redis.get(key);
    const rows = await db.$queryRaw<{ value: string }[]>`
      SELECT value FROM "RuntimeState" WHERE key = ${key} AND "expiresAt" > now()`;
    return rows[0]?.value ?? null;
  },
  async set(key: string, value: string, mode: "EX", seconds: number, nx?: "NX") {
    if (!netlify) {
      return nx
        ? redis.set(key, value, mode, seconds, nx)
        : redis.set(key, value, mode, seconds);
    }
    const rows = await db.$queryRaw<{ key: string }[]>`
      INSERT INTO "RuntimeState" (key, value, "expiresAt")
      VALUES (${key}, ${value}, now() + ${seconds} * interval '1 second')
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, "expiresAt" = EXCLUDED."expiresAt"
      WHERE NOT ${Boolean(nx)} OR "RuntimeState"."expiresAt" <= now()
      RETURNING key`;
    return rows.length ? "OK" : null;
  },
  async del(key: string) {
    if (!netlify) return redis.del(key);
    return db.runtimeState.deleteMany({ where: { key } });
  },
  async increment(key: string, seconds: number) {
    if (!netlify) {
      return Number(await redis.eval(
        "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n",
        1, key, seconds,
      ));
    }
    const rows = await db.$queryRaw<{ value: string }[]>`
      INSERT INTO "RuntimeState" (key, value, "expiresAt")
      VALUES (${key}, '1', now() + ${seconds} * interval '1 second')
      ON CONFLICT (key) DO UPDATE SET
        value = CASE WHEN "RuntimeState"."expiresAt" <= now() THEN '1'
          ELSE ("RuntimeState".value::bigint + 1)::text END,
        "expiresAt" = CASE WHEN "RuntimeState"."expiresAt" <= now()
          THEN EXCLUDED."expiresAt" ELSE "RuntimeState"."expiresAt" END
      RETURNING value`;
    return Number(rows[0].value);
  },
};
