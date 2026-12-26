import { randomUUID } from "node:crypto";
import { getContext } from "@netlify/server";
import { db, log } from "./core";

export async function enqueueStamps(codes: string[]) {
  await db.stampJob.createMany({ data: codes.map((code) => ({ code })), skipDuplicates: true });
  // The database remains the source of truth if the instance stops.
  try {
    const context = getContext();
    context.waitUntil(drainJobs().catch(() => log.error("Job drain failed")));
  } catch {
    log.warn("Job wake-up deferred to scheduled recovery");
  }
}

export async function drainJobs() {
  const { processStamp } = await import("./stamp");
  await db.runtimeState.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  for (let round = 0; round < 5; round++) {
    const token = randomUUID();
    const jobs = await db.$queryRaw<{ code: string; attempts: number }[]>`
      UPDATE "StampJob" SET "leaseToken" = ${token},
        "leaseUntil" = now() + interval '5 minutes', attempts = attempts + 1
      WHERE code IN (
        SELECT code FROM "StampJob"
        WHERE "availableAt" <= now() AND ("leaseUntil" IS NULL OR "leaseUntil" <= now())
        ORDER BY "availableAt" FOR UPDATE SKIP LOCKED LIMIT 2
      ) RETURNING code, attempts`;
    if (!jobs.length) break;
    await Promise.all(jobs.map(async ({ code, attempts }) => {
      try {
        if (attempts > 3) throw Error("Retry limit reached");
        await processStamp(code, attempts);
        await db.stampJob.deleteMany({ where: { code, leaseToken: token } });
      } catch {
        if (attempts >= 3) {
          await db.certificate.updateMany({
            where: { code, state: "Draft" }, data: { error: "Stamping failed" },
          });
          await db.stampJob.deleteMany({ where: { code, leaseToken: token } });
        } else {
          await db.stampJob.updateMany({ where: { code, leaseToken: token }, data: {
            leaseUntil: null, leaseToken: null,
            availableAt: new Date(Date.now() + 2000 * 2 ** attempts),
          } });
        }
        log.error({ attempt: attempts }, "Stamp job failed");
      }
    }));
  }
}
