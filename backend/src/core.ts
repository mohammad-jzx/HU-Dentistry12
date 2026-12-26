import { PrismaClient, Prisma } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Redis } from "ioredis";
import { z } from "zod";
import {
  randomBytes,
  createHash,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import pino from "pino";
import { getConnectionString } from "@netlify/database";
import { TOTP } from "otpauth";
export const netlify = process.env.HU_NETLIFY_DEPLOY === "true";
export const prod = process.env.NODE_ENV === "production";
export const env = z
  .object({
    ORIGIN: z.string().url(),
    VERIFY_ORIGIN: z.string().url().startsWith("https://"),
    KEY: z.string().regex(/^[a-f0-9]{64}$/),
    DATABASE_URL: z.string().url(),
    REDIS_URL: z.string().url().optional(),
    MAX_MB: z.coerce.number().int().min(1).max(50).default(15),
  })
  .parse({
    ...process.env,
    DATABASE_URL: process.env.HU_NETLIFY_DATABASE === "true"
      ? getConnectionString()
      : process.env.DATABASE_URL,
  });
if (
  [env.ORIGIN, env.VERIFY_ORIGIN].some((v) => new URL(v).origin !== v) ||
  (prod &&
    (env.ORIGIN !== env.VERIFY_ORIGIN ||
      /localhost|\.invalid/.test(env.ORIGIN) ||
      /^(.)\1+$/.test(env.KEY) ||
      (!netlify && (!env.REDIS_URL || !new URL(env.REDIS_URL).password)) ||
      !new URL(env.DATABASE_URL).password))
)
  throw Error("Invalid origin or credentials");
export const verificationUrl = (code: string) =>
  (!prod && env.VERIFY_ORIGIN === "https://example.invalid"
    ? env.ORIGIN
    : env.VERIFY_ORIGIN) +
  "/verify/" +
  code;
const staffUrl = new URL(env.ORIGIN);
// Development keeps its existing loopback staff host by default.
export const separateStaffHost =
  process.env.STAFF_SEPARATE_HOST === undefined
    ? !prod
    : process.env.STAFF_SEPARATE_HOST === "true";
if (separateStaffHost)
  staffUrl.hostname = "admin." + staffUrl.hostname;
export const staffOrigin = staffUrl.origin;
export const staffHost = staffUrl.host;
export const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.DATABASE_URL, max: 3, connectionTimeoutMillis: 10000 }),
}),
  log = pino(),
  redis = new Redis(env.REDIS_URL || "redis://127.0.0.1:6379", {
    maxRetriesPerRequest: 2,
    lazyConnect: netlify,
  });
export const digest = (b: Buffer | string) =>
  createHash("sha256").update(b).digest("hex");
export class Problem extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function ensure(
  condition: unknown,
  message = "Invalid request",
  status = 400,
): asserts condition {
  if (!condition) throw new Problem(message, status);
}
export function identifier(year: string) {
  return (
    "HU-DENT-" +
    year +
    "-" +
    Array.from(
      randomBytes(16),
      (n) => "0123456789ABCDEFGHJKMNPQRSTVWXYZ"[n & 31],
    ).join("")
  );
}
export function encrypt(secret: string) {
  const iv = randomBytes(12),
    c = createCipheriv("aes-256-gcm", Buffer.from(env.KEY, "hex"), iv);
  return Buffer.concat([
    iv,
    c.update(secret),
    c.final(),
    c.getAuthTag(),
  ]).toString("base64");
}
export function otp(login: string, stored?: string) {
  if (!stored) return new TOTP({ issuer: "HU-Dentistry", label: login });
  const b = Buffer.from(stored, "base64"),
    d = createDecipheriv(
      "aes-256-gcm",
      Buffer.from(env.KEY, "hex"),
      b.subarray(0, 12),
    );
  d.setAuthTag(b.subarray(-16));
  return new TOTP({
    issuer: "HU-Dentistry",
    label: login,
    secret: Buffer.concat([
      d.update(b.subarray(12, -16)),
      d.final(),
    ]).toString(),
  });
}
export type Actor = {
  localAdmin?: boolean;
  id: string;
  login: string;
  grants: string[];
  request: string;
};
export type Tx = Prisma.TransactionClient;
export const audit = (
  tx: Tx,
  a: Actor | undefined,
  action: string,
  target?: string,
  detail?: string,
) =>
  tx.event.create({
    data: { actor: a?.id, request: a?.request, action, target, detail },
  });
export const today = () => new Date().toISOString().slice(0, 10);
export const settings = () =>
  db.settings.findUniqueOrThrow({ where: { key: "main" } });
export const login = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._@-]{3,80}$/);
export const password = z.string().min(14).max(128);
