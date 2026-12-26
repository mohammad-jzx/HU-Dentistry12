# API v1

Use /api/v1 under the matching portal origin. The public site exposes GET /public/verify/{code} and its image endpoint. Employee endpoints require the admin subdomain and writes require its exact origin. Health checks use the internal service address. Development Swagger UI is available directly at http://127.0.0.1:3000/docs and its route inventory at /openapi.json. Interactive writes must originate from the configured staff origin. The server requires Origin and X-HU with value 1 on writes, plus the HttpOnly hu cookie after login. Never put credentials in URLs. Error responses have an error string. Access failures return 401/403, conflicts 409, validation errors 400, throttling 429 and capacity limits 503.

|Method and path|Permission|Input and output|
|---|---|---|
|GET /health|Public|PostgreSQL and Redis check|
|GET /public/verify/{code}/image|Public|Rendered PNG of the final certificate only while active and unexpired. No storage URLs or original files.|
|GET /pending/selection|approve|Eligible pending codes and revisions across all matching pages, plus excluded count|
|POST /pending/activate|approve|confirmed true and up to 50 items with code and revision. Returns activated count and failed codes.|
|GET /public/verify/{code}|Public|Status and, only for Valid, approved fields|
|GET /auth/options|Staff host before login|Returns localAdmin for the isolated development account only|
|POST /auth/login|Staff host before login|JSON login, password and six-digit token (omitted for the configured local development admin only). Sets session cookie|
|GET /auth/me|Employee|Login, grants, types, policy|
|POST /auth/logout|Employee|Invalidate current session|
|GET /certificates|Employee|q for ID or name, type, qualification, graduation, issued, state, batch, page. Returns items and count. Reports permission required for format=csv or xlsx, limited to current 20-row page|
|POST /certificates|write|Multipart file alone for stamp-only registration or file and optional full metadata as JSON text. Returns draft including code, revision and URL|
|GET /certificates/{code}|Employee|Metadata, status, geometry, preset, revision and event times|
|PATCH /certificates/{code}|write|JSON revision and complete metadata for an individual draft|
|POST /certificates/{code}/stamp|write|JSON revision, confirmed true, placement, optional preset key|
|POST /certificates/{code}/activate|approve|JSON revision and confirmed true|
|POST /certificates/{code}/revoke or /replace|approve|As above plus detail containing private reason or new active code respectively|
|GET /certificates/{code}/file/{asset}|files|original, final, pdf, png or svg. png/svg refer to QR only. Pending output also requires approve|
|POST /references|write|Multipart file. Returns key and dimensions|
|GET /references/{key}/{asset}|files|original or png placeholder QR|
|GET /presets|Employee|Unarchived versions|
|POST /presets|write|JSON name, placement and either code or reference. Returns new key|
|POST /presets/{key}/archive|write|Retire a version|
|GET /template|write|CSV header row|
|GET /roster/example|write|Example name list as XLSX|
|POST /roster|write|Multipart XLSX or CSV, optional zero-based column and header boolean string. Returns headers and names.|
|POST /roster/preview|write|Name and position settings for the rendered name PNG|
|POST /batches/issue|write, files|Multipart plan JSON with request UUID key, reference, title, names, placement including recipient and confirmed true. Returns batch key.|
|POST /batches/direct|write|Multipart plan JSON containing code and revision of your first ungrouped stamp-only draft, placement, confirmed true and names (2–2,000 unique filenames beginning with that draft). Returns key. Upload remaining files, then process.|
|POST /batches|write|Multipart file, preset and optional common JSON string of defaults|
|GET /batches or /batches/{key}|Employee|Latest 50 or complete matching review with per-row state|
|POST /batches/{key}/upload|write, owner|Single multipart file with matching original filename|
|POST /batches/{key}/process|write, owner|confirmed true. Queues remaining drafts|
|POST /batches/{key}/activate|approve|confirmed true. Checks hashes and policy per row|
|GET /batches/{key}/export|files|ZIP or format=csv for active batch|
|GET /reports|Employee|Dashboard counts. reports grant includes recent verification totals|
|GET /audit|audit|page, 30 events per page|
|GET /employees|manage|Accounts and role definitions|
|POST /employees|manage|login, password, role. Returns one-time enrollment URI|
|PATCH /employees|manage|login, role, enabled|
|PATCH /roles|manage|role and grants array for non-Super roles|
|PATCH /settings|manage|separate boolean and IANA zone|
|POST /types|manage|name|

## Fictional payloads

Registration metadata follows shared/rules.ts. Optional values should be omitted. Use ISO calendar dates and strings for numeric metadata.

```json
{"name":"Fictional Learner","type":"Training","title":"Example session","program":"Practice","hours":"3","issued":"2026-09-14"}
```

Example stamp request for a compatible landscape document

```json
{"revision":0,"confirmed":true,"placement":{"qx":0.07,"qy":0.65,"size":0.15,"x":0.24,"y":0.78,"font":0.014,"family":"Sans","color":"#241732","align":"left","white":false}}
```

A visitor opening /verify/HU-DENT-2026-7K9M2X8P4R6T3W5N triggers a current database lookup. This illustrative ID is not seeded. Unregistered and draft codes return {"status":"Not Found"}. Other nonvalid responses contain only Pending, Expired, Revoked or Replaced as status. Valid stamp-only records add code alone. Valid detailed records add code, name, optional arabic, title, type, issued, expires, qualification, graduation, completion, program, hours, institution and faculty when present.
