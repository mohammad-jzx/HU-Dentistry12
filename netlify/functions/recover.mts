import { getDatabase } from "@netlify/database";
import { jobSignature } from "../../backend/src/job-auth";

export default async function recover() {
  if (process.env.HU_NETLIFY_DEPLOY !== "true") return;
  const db = getDatabase();
  const rows = await db.sql`SELECT EXISTS (
    SELECT 1 FROM "StampJob" WHERE "availableAt" <= now()
      AND ("leaseUntil" IS NULL OR "leaseUntil" <= now())
  ) AS pending`;
  if (!rows[0]?.pending) return;
  const key = process.env.KEY;
  const origin = process.env.ORIGIN;
  if (!key || !/^[a-f0-9]{64}$/.test(key) || !origin) throw Error("Missing job configuration");
  const time = String(Date.now());
  const response = await fetch(origin + "/api/internal/drain", {
    method: "POST",
    headers: {
      "x-hu-job-time": time,
      "x-hu-job-signature": jobSignature(key, time),
    },
    signal: AbortSignal.timeout(25000),
  });
  if (response.status !== 202) throw Error("Job recovery unavailable");
}
export const config = { schedule: "*/5 * * * *" };
