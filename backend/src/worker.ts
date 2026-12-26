import { Worker } from "bullmq";
import { db, env, log, redis } from "./core";
import { processStamp } from "./stamp";
if (!env.REDIS_URL) throw Error("REDIS_URL required for the standalone worker");
const worker = new Worker(
  "stamp",
  (job) => processStamp(job.data.code, job.attemptsMade + 1),
  { connection: { url: env.REDIS_URL }, concurrency: 2 },
);
worker.on("failed", (j) => log.error({ id: j?.id }, "Stamp failed"));
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    await worker.close();
    await db.$disconnect();
    await redis.quit();
  });
