import { createRequire } from "node:module";

export function createS3Storage(bucket: string) {
  // Load the optional S3 adapter only for deployments that configure a bucket.
  const require = createRequire(process.cwd() + "/package.json");
  const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } =
    require("@aws-sdk/client-s3") as typeof import("@aws-sdk/client-s3");
  const client = new S3Client({ endpoint: process.env.S3_ENDPOINT || undefined, forcePathStyle: true });
  return {
    async put(key: string, data: Buffer) {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: data,
        ServerSideEncryption: "AES256", IfNoneMatch: "*" }));
    },
    async get(key: string) {
      const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      return Buffer.from(await result.Body!.transformToByteArray());
    },
    async delete(key: string) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
  };
}
