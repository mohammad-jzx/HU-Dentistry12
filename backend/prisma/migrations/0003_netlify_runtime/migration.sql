CREATE TABLE "RuntimeState" (
  "key" TEXT PRIMARY KEY,
  "value" TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "RuntimeState_expiresAt_idx" ON "RuntimeState"("expiresAt");
CREATE TABLE "StampJob" (
  "code" TEXT PRIMARY KEY,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "availableAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  "leaseUntil" TIMESTAMPTZ(3),
  "leaseToken" TEXT
);
CREATE INDEX "StampJob_availableAt_idx" ON "StampJob"("availableAt");
