BEGIN;

-- Audit targets remain as historical identifiers after a certificate is removed.
ALTER TABLE "Event" DROP CONSTRAINT "Event_target_fkey";

CREATE TABLE "FileCleanup" (
  "key" TEXT PRIMARY KEY,
  "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Only the five certificates explicitly selected for this cleanup can match.
-- A fresh installation has no matches and needs no data cleanup.
DO $cleanup$
DECLARE
  hashes text[] := ARRAY[
    '24095e521e493f462ff80268a6fcf405b9dd56070bb9d6d738f3976028e86be9',
    'd21d04a4a891473765db6c54522741560999336cdff9d21fe11842da73ba765b',
    'aee3f99705ec6eaec73d3e14fcab8460a6e3d8f7a42cbdd409ccc6c48290bb17',
    '647d2496b72080da604491498f6fea13d98f64484d705e86b6879dd79a8d4927',
    'b84b10367b6189fdac8df9fbb3b3e2a135ea5b0c1bbc32638af89cadcab8f056'
  ];
  matches integer;
BEGIN
  SELECT count(*) INTO matches FROM "Certificate"
  WHERE encode(sha256(convert_to(code, 'UTF8')), 'hex') = ANY(hashes);
  IF matches = 0 THEN RETURN; END IF;
  IF matches <> 5 THEN RAISE EXCEPTION 'Incomplete cleanup selection'; END IF;
  IF EXISTS (
    SELECT 1 FROM "Certificate"
    WHERE encode(sha256(convert_to(code, 'UTF8')), 'hex') = ANY(hashes)
      AND (original !~ '^original/[a-f0-9-]{36}$'
        OR ("final" IS NOT NULL AND "final" !~ '^final/[a-f0-9-]{36}$')
        OR successor IS NOT NULL)
  ) OR EXISTS (
    SELECT 1 FROM "Certificate" c JOIN "Certificate" s ON c.successor = s.code
    WHERE encode(sha256(convert_to(s.code, 'UTF8')), 'hex') = ANY(hashes)
  ) THEN RAISE EXCEPTION 'Unexpected certificate file or replacement dependency'; END IF;

  INSERT INTO "FileCleanup" ("key")
  SELECT original FROM "Certificate"
  WHERE encode(sha256(convert_to(code, 'UTF8')), 'hex') = ANY(hashes)
  UNION
  SELECT "final" FROM "Certificate"
  WHERE encode(sha256(convert_to(code, 'UTF8')), 'hex') = ANY(hashes)
    AND "final" IS NOT NULL;

  -- The trigger is restored within the same locked transaction.
  ALTER TABLE "Certificate" DISABLE TRIGGER protect_record;
  DELETE FROM "Certificate"
  WHERE encode(sha256(convert_to(code, 'UTF8')), 'hex') = ANY(hashes);
  ALTER TABLE "Certificate" ENABLE TRIGGER protect_record;
  INSERT INTO "Event" (id, action, detail)
  VALUES (gen_random_uuid(), 'Test certificates removed', '5 certificates');
END
$cleanup$;

COMMIT;
