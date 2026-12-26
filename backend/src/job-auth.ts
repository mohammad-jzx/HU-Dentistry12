import { createHmac, timingSafeEqual } from "node:crypto";

export function jobSignature(key: string, time: string) {
  return createHmac("sha256", key).update("hu-job-drain:" + time).digest("hex");
}
export function validJobSignature(key: string, time: string, signature: string) {
  if (!/^\d{13}$/.test(time) || Math.abs(Date.now() - Number(time)) > 60000 ||
      !/^[a-f0-9]{64}$/.test(signature)) return false;
  return timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(jobSignature(key, time), "hex"));
}
