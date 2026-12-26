# Render staging deployment

The root render.yaml defines an API, a background worker and PostgreSQL. It is a starting point for a private staging deployment with fictional data. Review the proposed paid resources and region in Render before creating them. The blueprint has not been deployed or tested on Render.

## Prerequisites

1. Create a Render Key Value instance in Frankfurt with persistence and no eviction. Enable internal authentication in its Connections settings and obtain its authenticated internal URL. Use it as REDIS_URL. Keep external access disabled.
2. Prepare a private S3 bucket for persistent shared files. Block public access, enable encryption and versioning, and create narrowly scoped credentials for the original/, final/ and reference/ prefixes. Set BUCKET, AWS_REGION, AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY in Render. The API and worker both need access.
3. Prepare a private ClamAV service reachable from the API and worker on TCP 3310. Set CLAMD_HOST to its private hostname. The Render deployment rejects uploads if the scanner is not configured or reachable. Configure the scanner stream limit for MAX_MB.
4. Generate a 32-byte encryption key as 64 lowercase hex characters with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` on a trusted computer. Set KEY in Render and escrow it securely. Never commit or share the key.

## Deploy

1. Push render.yaml and the code to the GitHub repository.
2. In the Render dashboard select New → Blueprint, connect the GitHub repository and review the plan and costs. Enter the requested secret values. The worker references the API environment variables.
3. The API runs Prisma migrations before deploy. Wait for the API and worker to become healthy. Check the API health endpoint at its public URL plus /api/v1/health.
4. In Netlify add API_ORIGIN with the Render API's HTTPS origin, without a trailing slash. Trigger a fresh build so the generated proxy rewrite uses it. Keep the site origin set to https://dentistry-hu.netlify.app.
5. Bootstrap the first administrator from the protected Render API shell using `npm run admin -- employee.login` with HU_PASSWORD supplied privately for that invocation. The command prints a TOTP enrollment URI. Enroll it in your authenticator, clear the terminal and unset HU_PASSWORD. Do not paste credentials or the URI into chat or logs.
6. Test /admin login, logout and public verification with fictional data. Netlify proxy rewrites have a 26-second timeout, so test uploads and batch operations against that limit.

## Before institutional use

The blueprint uses the Render database owner connection for staging migrations and runtime. Provision a separate restricted runtime role and apply equivalent privileges from backend/prisma/grants.sql before production. Keep migration credentials separate from runtime credentials. Review authorization, privacy, storage and backup procedures in operations.md. Arrange an independent security review and institutional approval before processing real records. Check that the chosen region and all external services meet the data owner's requirements.
