import express from "express";
import { createServer } from "node:http";
import { getContext } from "@netlify/server";
import type { Config } from "@netlify/server";
import { validJobSignature } from "../../backend/src/job-auth";

const wrapper = express();
wrapper.disable("x-powered-by");
if (process.env.HU_NETLIFY_DEPLOY === "true") {
  process.env.HU_NETLIFY_DATABASE = "true";
  process.env.HU_NETLIFY_BLOBS = "true";
  process.env.STAFF_SEPARATE_HOST = "false";
  process.env.NODE_ENV = "production";
  const { app } = await import("../../backend/src/routes");
  const { env } = await import("../../backend/src/core");
  const { drainJobs } = await import("../../backend/src/jobs");
  wrapper.post("/api/internal/drain", (req, res) => {
    if (!validJobSignature(env.KEY, String(req.get("x-hu-job-time") || ""),
      String(req.get("x-hu-job-signature") || ""))) {
      res.sendStatus(404);
      return;
    }
    getContext().waitUntil(drainJobs());
    res.status(202).json({ accepted: true });
  });
  wrapper.use(app);
} else {
  wrapper.use((_req, res) => res.status(503).json({ error: "Service unavailable" }));
}
export const config: Config = {
  path: "/api/*",
  includedFiles: [
    "../../netlify/runtime/**",
    "../../node_modules/sharp/**",
    "../../node_modules/@img/**",
    "../../node_modules/@napi-rs/**",
    "../../node_modules/pdfjs-dist/**",
    "../../node_modules/detect-libc/**",
    "../../node_modules/semver/**",
    "../../node_modules/color*/**",
    "../../node_modules/simple-swizzle/**",
    "../../node_modules/is-arrayish/**",
    "../../node_modules/argon2/**",
    "../../node_modules/.prisma/client/**",
    "../../node_modules/@prisma/client/**",
  ],
};
export default createServer(wrapper);
