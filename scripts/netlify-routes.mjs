import { writeFile } from "node:fs/promises";
const origin = process.env.API_ORIGIN;
let proxy = "";
if (process.env.HU_NETLIFY_DEPLOY === "true") {
  await writeFile("frontend/dist/public/_redirects",
    "/admin /index.html 200\n/admin/* /index.html 200\n/verify/* /index.html 200\n");
  process.exit(0);
}
if (origin) {
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.origin !== origin)
    throw new Error("API_ORIGIN must be an HTTPS origin without a trailing slash");
  proxy = `/api/* ${origin}/api/:splat 200\n`;
} else {
  // Fail closed when the registry is not connected.
  proxy = "/api/* /api-unavailable.json 404\n";
}
await writeFile("frontend/dist/public/_redirects", proxy + "/* /index.html 200\n");
