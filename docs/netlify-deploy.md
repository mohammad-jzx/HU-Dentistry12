# Netlify deployment

The Netlify integration uses Server, Database and Blobs. It is opt-in. Review Netlify credits and plan limits before publishing. Server is an early-access feature.

## Configure the production context

Set these in Netlify environment variables for production only.

- `HU_NETLIFY_DEPLOY=true`
- `ORIGIN` and `VERIFY_ORIGIN` both to `https://dentistry-hu.netlify.app`
- `KEY` to a persistent random 32-byte key encoded as 64 lowercase hex characters
- `HU_BOOTSTRAP_TOKEN` to a different random 64-character hex token for initial administrator setup

Generate each secret privately with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Keep KEY securely backed up. Never commit secrets. Remove HU_BOOTSTRAP_TOKEN after creating the first administrator.

The build applies Prisma migrations to the production Netlify Database when the flag is enabled. Review migrations and take a backup before subsequent production schema changes. Deploy previews must not have the production flag or secrets.

After publishing, open `/admin/setup`, enter the setup token and a strong password, and enroll the displayed secret in your authenticator. The secret is shown once. Then remove the bootstrap token and sign in at `/admin`.

## Validation and operational limits

Verify `/api/v1/health`, sign-in, permissions, uploads, approval, background processing and public verification. The scheduled recovery task checks pending jobs every five minutes. Test with fictional records first. Netlify Blobs is not currently offered as HIPAA-compliant storage. Review institutional privacy requirements and the security checklist in operations.md before handling real records. Configure CLAMD_HOST for malware scanning; uploads otherwise use the existing document validation only. Netlify usage can exhaust free credits and pause the project.

Local checks include `npm run check`, `npm run build`, and the parser smoke test after running `HU_NETLIFY_DEPLOY=true node scripts/netlify-prepare.mjs` in a shell with that environment variable set. `scripts/test-netlify-state.mjs` uses an isolated local PostgreSQL cluster.
