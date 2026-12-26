import { Queue } from "bullmq";
import { z } from "zod";
import archiver from "archiver";
import { once } from "node:events";
import { renderName } from "./documents";
import {
  db,
  today,
  identifier,
  verificationUrl,
  env,
  ensure,
  audit,
  digest,
  netlify,
} from "./core";
import { route } from "./http";
import { processFile } from "./isolate";
import { headers, manifest, spreadsheet } from "./sheets";
import {
  groupNames,
  rosterNames,
  namePosition,
  field,
  codeSchema,
  layout,
  warning,
  metadata,
  dimensions,
} from "../../shared/rules";
import { values, register, transition, status, stampOnly } from "./records";
import { get } from "./storage";
import { enqueueStamps } from "./jobs";
const bullQueue = netlify ? null : new Queue("stamp", { connection: { url: env.REDIS_URL } });
export const queue = { close: async () => { await bullQueue?.close(); } };
const rows = z.array(
  z.object({ filename: z.string(), metadata: metadata.optional() }),
);
route("get", "/roster/example", "write", async (r, s) =>
  spreadsheet(s, "xlsx", [["الاسم"], ["أحمد خالد العلي"], ["ليان محمد سالم"]]),
);
route(
  "post",
  "/roster",
  "write",
  async (r) => {
    ensure(
      r.file && r.file.size <= 2097152,
      "Choose an XLSX or CSV under 2 MB",
    );
    const rows = await processFile("sheet", r.file.buffer);
    ensure(
      rows.length > 0 &&
        rows.length <= 2001 &&
        rows.every((row) => row.length <= 32),
      "Check sheet size",
    );
    const headers = rows[0].map((v) => v.trim());
    const detected = headers.findIndex((v) =>
      /^(name|full name|student name|recipient|الاسم|الإسم|الاسم الكامل|اسم الطالب|اسم المشارك|اسم المستفيد)$/i.test(
        v,
      ),
    );
    const column = z.coerce
      .number()
      .int()
      .min(0)
      .max(31)
      .parse(r.body.column ?? Math.max(0, detected));
    const header =
      r.body.header === undefined ? detected >= 0 : r.body.header === "true";
    const names = rows
      .slice(header ? 1 : 0)
      .map((row) => row[column]?.trim() || "")
      .filter(Boolean);
    ensure(names.length <= 2000, "Maximum 2000 names");
    return {
      headers,
      column,
      header,
      names,
      skipped: rows.length - Number(header) - names.length,
    };
  },
  true,
);
route("post", "/roster/preview", "write", async (r, s) => {
  const { name, position } = z
    .object({ name: field, position: namePosition })
    .parse(r.body);
  s.type("png").send(renderName(name, position));
});
route(
  "post",
  "/batches/issue",
  "write",
  async (r, s, a) => {
    const { names, reference, title, placement, key } = z
      .object({
        key: z.uuid(),
        reference: z.uuid(),
        names: rosterNames,
        title: field,
        placement: layout.extend({ recipient: namePosition }),
        confirmed: z.literal(true),
      })
      .strict()
      .parse(JSON.parse(r.body.plan));
    ensure(a.grants.includes("files"), "Template access required", 403);
    const ref = await db.reference.findUniqueOrThrow({
      where: { key: reference },
    });
    const d = dimensions.parse(ref.dimensions),
      error = warning(placement, d);
    ensure(!error, error);
    await get(ref.file, ref.hash);
    const issued = today();
    const manifest = names.map((name, i) => ({
      filename:
        String(i + 1).padStart(4, "0") + (d.format === "pdf" ? ".pdf" : ".png"),
      metadata: metadata.parse({ name, title, type: "Other", issued }),
    }));
    const existing = await db.batch.findUnique({
      where: { key },
      include: { layout: true },
    });
    if (existing) {
      ensure(
        existing.owner === a.id &&
          existing.layout.reference === reference &&
          existing.layout.name === "Issue " + key,
        "Already submitted",
        409,
      );
      return { key };
    }
    const records = manifest.map((row) => {
      const code = identifier(issued.slice(0, 4));
      return {
        ...values(row.metadata),
        filename: row.filename,
        code,
        url: verificationUrl(code),
        preparer: a.id,
        batch: key,
        original: ref.file + "#" + code,
        originalHash: ref.hash,
        dimensions: d,
      };
    });
    await db.$transaction(
      async (tx) => {
        const preset = await tx.preset.create({
          data: {
            reference,
            name: "Issue " + key,
            version: 1,
            dimensions: d,
            placement,
            archived: true,
            author: a.id,
          },
        });
        await tx.batch.create({
          data: {
            key,
            owner: a.id,
            preset: preset.key,
            manifest,
            confirmed: true,
          },
        });
        await tx.certificate.createMany({ data: records });
        await audit(
          tx,
          a,
          "Template batch confirmed",
          undefined,
          key + " · " + records.length,
        );
      },
      { timeout: 30000 },
    );
    await enqueue(records);
    return { key };
  },
  true,
);
// Reuse the first document's permanent ID. Freeze a private layout version for this batch.
route(
  "post",
  "/batches/direct",
  "write",
  async (r, s, a) => {
    const { names, code, revision, placement } = z
      .object({
        names: groupNames,
        code: codeSchema,
        revision: z.int().nonnegative(),
        placement: layout,
        confirmed: z.literal(true),
      })
      .strict()
      .parse(JSON.parse(r.body.plan));
    return db.$transaction(async (tx) => {
      const first = await tx.certificate.findUniqueOrThrow({ where: { code } });
      ensure(
        first.preparer === a.id &&
          stampOnly(first) &&
          first.filename === names[0],
        "Select your own uploaded first file",
        403,
      );
      ensure(
        first.state === "Draft" && !first.batch && first.revision === revision,
        "Already grouped or submitted",
        409,
      );
      const d = dimensions.parse(first.dimensions);
      const error = warning(placement, d);
      ensure(!error, error);
      const frozen = await tx.preset.create({
        data: {
          name: "Batch " + code,
          version: 1,
          dimensions: d,
          placement,
          archived: true,
          author: a.id,
        },
      });
      const b = await tx.batch.create({
        data: {
          owner: a.id,
          preset: frozen.key,
          manifest: names.map((filename) => ({ filename })),
        },
      });
      await tx.certificate.update({
        where: { code, revision, state: "Draft", batch: null },
        data: { batch: b.key, revision: { increment: 1 } },
      });
      await audit(
        tx,
        a,
        "Batch positions confirmed",
        code,
        b.key + " · " + names.length,
      );
      return { key: b.key };
    });
  },
  true,
);
const batch = (key: unknown) =>
  db.batch.findUniqueOrThrow({ where: { key: z.uuid().parse(key) } });
route("get", "/template", "write", async (r, s) =>
  spreadsheet(s, "csv", [headers]),
);
route(
  "post",
  "/batches",
  "write",
  async (r, s, a) => {
    ensure(r.file && r.file.size <= 2097152, "Select a spreadsheet under 2 MB");
    const preset = z.uuid().parse(r.body.preset);
    await db.preset.findUniqueOrThrow({
      where: { key: preset, archived: false },
    });
    const items = manifest(
      await processFile("sheet", r.file.buffer),
      z.record(z.string(), z.string()).parse(JSON.parse(r.body.common || "{}")),
    );
    return db.$transaction(async (t) => {
      const b = await t.batch.create({
        data: { manifest: items, preset, owner: a.id },
      });
      await audit(t, a, "Batch created", undefined, b.key);
      return { key: b.key };
    });
  },
  true,
);
route("get", "/batches", "", async () =>
  db.batch.findMany({
    orderBy: { created: "desc" },
    take: 50,
    select: {
      key: true,
      created: true,
      confirmed: true,
      records: { take: 1, select: { title: true } },
      _count: { select: { records: true } },
    },
  }),
);
route("get", "/batches/:key", "", async (r) => {
  const b = await batch(r.params.key);
  const records = await db.certificate.findMany({
    where: { batch: b.key },
    select: {
      code: true,
      filename: true,
      state: true,
      error: true,
      original: true,
    },
  });
  const map = new Map(
    records.map((c) => [
      c.filename,
      { code: c.code, state: c.state, error: c.error },
    ]),
  );
  return {
    confirmed: b.confirmed,
    preset: b.preset,
    template: records.some((c) => c.original.startsWith("reference/")),
    items: rows
      .parse(b.manifest)
      .map((m) => ({ ...m, ...map.get(m.filename) })),
  };
});
route(
  "post",
  "/batches/:key/upload",
  "write",
  async (r, s, a) => {
    const b = await batch(r.params.key);
    ensure(a.id === b.owner && !b.confirmed && r.file, "Batch unavailable");
    const item = (b.manifest as unknown as z.infer<typeof rows>).find(
      (m) =>
        m.filename ===
        Buffer.from(r.file!.originalname, "latin1").toString("utf8"),
    );
    ensure(item, "Filename not listed");
    const existing = await db.certificate.findUnique({
      where: { batch_filename: { batch: b.key, filename: item.filename } },
      select: { code: true, originalHash: true },
    });
    if (existing) {
      ensure(
        existing.originalHash === digest(r.file.buffer),
        "Filename already used for a different file",
        409,
      );
      return { code: existing.code };
    }
    return {
      code: (
        await register(a, r.file.buffer, item.metadata, b.key, item.filename)
      ).code,
    };
  },
  true,
);
route("post", "/batches/:key/process", "write", async (r, s, a) => {
  const b = await batch(r.params.key);
  ensure(a.id === b.owner && r.body.confirmed === true);
  const records = await db.certificate.findMany({
    where: { batch: b.key },
    select: { code: true, state: true, filename: true },
  });
  const listed = rows.parse(b.manifest);
  const uploaded = new Set(records.map((r) => r.filename));
  ensure(
    records.length === listed.length &&
      listed.every((row) => uploaded.has(row.filename)),
    "Missing files",
  );
  await db.$transaction(async (t) => {
    await t.batch.update({ where: { key: b.key }, data: { confirmed: true } });
    await audit(t, a, "Batch matches confirmed", undefined, b.key);
  });
  await enqueue(records.filter((c) => c.state === "Draft"));
});
async function enqueue(records: { code: string }[]) {
  if (!records.length) return;
  if (netlify) {
    await enqueueStamps(records.map((c) => c.code));
    return;
  }
  await bullQueue!.addBulk(
    records.map((c) => ({
      name: "stamp",
      data: { code: c.code },
      opts: {
        jobId: c.code,
        attempts: 3,
        backoff: { type: "exponential", delay: 2000 },
        removeOnFail: true,
        removeOnComplete: true,
      },
    })),
  );
}
route("post", "/batches/:key/activate", "approve", async (r, s, a) => {
  const b = await batch(r.params.key);
  ensure(b.confirmed && r.body.confirmed === true);
  const records = await db.certificate.findMany({ where: { batch: b.key } });
  ensure(
    records.length === rows.parse(b.manifest).length &&
      records.every((c) => c.state === "Pending" || c.state === "Active"),
    "Resolve failures first",
  );
  for (const c of records)
    if (c.state === "Pending") {
      await get(c.final!, c.finalHash!);
      await db.$transaction((t) => transition(t, a, c, "activate"), {
        isolationLevel: "Serializable",
      });
    }
  await audit(db, a, "Batch activated", undefined, b.key);
});
route("get", "/batches/:key/export", "files", async (r, s, a) => {
  const b = await batch(r.params.key);
  const records = await db.certificate.findMany({ where: { batch: b.key } });
  ensure(
    records.length && records.every((c) => status(c) === "Active"),
    "Active documents required",
  );
  await audit(db, a, "Batch export", undefined, b.key);
  if (
    r.query.format === "csv" &&
    records.every((c) => c.original.startsWith("reference/"))
  )
    return spreadsheet(s, "csv", [
      ["filename", "name", "code", "url"],
      ...records
        .sort((a, b) => a.filename!.localeCompare(b.filename!))
        .map((c) => [
          c.code +
            (dimensions.parse(c.dimensions).format === "pdf" ? ".pdf" : ".png"),
          c.name,
          c.code,
          c.url,
        ]),
    ]);
  if (r.query.format === "csv")
    return spreadsheet(s, "csv", [
      ["filename", "code", "url"],
      ...records.map((c) => [c.filename!, c.code, c.url]),
    ]);
  s.attachment("certificates.zip");
  const zip = archiver("zip", { store: true });
  zip.on("error", () => s.destroy());
  zip.pipe(s);
  for (const c of records) {
    if (s.destroyed) {
      zip.abort();
      return;
    }
    const data = await get(c.final!, c.finalHash!),
      entry = once(zip, "entry");
    zip.append(data, {
      name:
        c.code +
        (dimensions.parse(c.dimensions).format === "pdf" ? ".pdf" : ".png"),
    });
    await entry;
  }
  await zip.finalize();
});
