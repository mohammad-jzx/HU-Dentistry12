import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { digest, ensure } from "./core";
import { getStore } from "@netlify/blobs";
if (process.env.RENDER && process.env.NODE_ENV === "production" && !process.env.BUCKET)
  throw new Error("BUCKET is required on Render for shared persistent storage");
const blobs = process.env.HU_NETLIFY_BLOBS === "true"
  ? getStore({ name: "hu-private-files", consistency: "strong" })
  : null;
const root = process.env.STORAGE || "private",
  Bucket = process.env.BUCKET;
const s3 = Bucket
  ? new S3Client({
      endpoint: process.env.S3_ENDPOINT || undefined,
      forcePathStyle: true,
    })
  : null;
export async function put(
  folder: "original" | "final" | "reference",
  data: Buffer,
) {
  const Key = folder + "/" + randomUUID();
  if (blobs) {
    const result = await blobs.set(Key, Uint8Array.from(data).buffer, { onlyIfNew: true });
    ensure(result.modified, "File already exists", 409);
  } else if (s3)
    await s3.send(
      new PutObjectCommand({
        Bucket,
        Key,
        Body: data,
        ServerSideEncryption: "AES256",
        IfNoneMatch: "*",
      }),
    );
  else {
    await mkdir(join(root, folder), { recursive: true, mode: 0o700 });
    await writeFile(join(root, Key), data, { flag: "wx", mode: 0o600 });
  }
  return Key;
}
export async function get(Key: string, hash: string) {
  // Per-certificate logical originals share the immutable, hash-checked template bytes.
  Key = Key.replace(
    /^(reference\/[a-f0-9-]{36})#HU-DENT-\d{4}-[A-Z0-9]{16}$/,
    "$1",
  );
  ensure(/^(original|final|reference)\/[a-f0-9-]{36}$/.test(Key));
  const blobData = blobs ? await blobs.get(Key, { type: "arrayBuffer" }) : null;
  if (blobs) ensure(blobData !== null, "File not found", 404);
  const data = blobData !== null
    ? Buffer.from(blobData)
    : s3
    ? Buffer.from(
        await (
          await s3.send(new GetObjectCommand({ Bucket, Key }))
        ).Body!.transformToByteArray(),
      )
    : await readFile(join(root, Key));
  ensure(digest(data) === hash, "File integrity check failed", 409);
  return data;
}
export async function discardUncommitted(Key: string) {
  if (blobs) await blobs.delete(Key);
  else if (s3) await s3.send(new DeleteObjectCommand({ Bucket, Key }));
  else await unlink(join(root, Key));
}
