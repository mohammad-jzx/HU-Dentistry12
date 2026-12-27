import { it, expect, afterAll } from "vitest";
import Excel from "exceljs";
import request from "supertest";
import { randomUUID } from "node:crypto";
import argon from "argon2";
import sharp from "sharp";
import { app } from "../src/routes";
import {
  staffHost,
  staffOrigin,
  db,
  redis,
  env,
  identifier,
} from "../src/core";
import { allocate } from "../src/records";
import { queue } from "../src/batches";
import jsQR from "jsqr";
import { get as readAsset } from "../src/storage";
import { initial, codeSchema, groupNames } from "../../shared/rules";
import { manifest } from "../src/sheets";
if (
  !env.DATABASE_URL.endsWith("/hu_test") ||
  process.env.NODE_ENV === "production" ||
  new URL(env.DATABASE_URL).hostname !== "127.0.0.1"
)
  throw Error("Use isolated local hu_test");
const api = "/api/v1",
  http = request(app);
const post = (path: string, cookie = "") =>
  http
    .post(api + path)
    .set("Cookie", cookie)
    .set("Host", staffHost)
    .set("Origin", staffOrigin)
    .set("X-HU", "1");
const get = (path: string, cookie = "") =>
  http
    .get(api + path)
    .set(
      "Host",
      path.startsWith("/public/") ? new URL(env.ORIGIN).host : staffHost,
    )
    .set("Cookie", cookie);
const names: string[] = [];
async function account(role: string) {
  const login = randomUUID(),
    password = randomUUID();
  names.push(login);
  await db.employee.create({
    data: {
      login,
      role,
      hash: await argon.hash(password),
    },
  });
  const response = await post("/auth/login")
    .send({ login, password })
    .expect(200);
  return String(response.headers["set-cookie"]).split(";")[0];
}
afterAll(async () => {
  await db.employee.updateMany({
    where: { login: { in: names } },
    data: { enabled: false },
  });
  await queue.close();
  await redis.quit();
  await db.$disconnect();
});
it("records one sign-in per employee and retains other audit events", async () => {
  const login = randomUUID(), password = randomUUID();
  names.push(login);
  const employee = await db.employee.create({
    data: { login, role: "Auditor", hash: await argon.hash(password) },
  });
  await post("/auth/login").send({ login, password }).expect(200);
  const session = await post("/auth/login").send({ login, password }).expect(200);
  expect(await db.event.count({ where: { actor: employee.id, action: "Login" } })).toBe(1);
  await db.event.create({ data: { actor: employee.id, action: "Login" } });
  await db.event.create({ data: { actor: employee.id, action: "Test operation" } });
  const cookie = String(session.headers["set-cookie"]).split(";")[0];
  const logs = await get("/audit", cookie).expect(200);
  const mine = logs.body.filter((v: { user: { login: string } | null }) => v.user?.login === login);
  expect(mine.filter((v: { action: string }) => v.action === "Login")).toHaveLength(1);
  expect(mine.some((v: { action: string }) => v.action === "Test operation")).toBe(true);
}, 30000);
it("secure format, normalization, collision retry", async () => {
  const codes = new Set(
    Array.from({ length: 10000 }, () => identifier("2026")),
  );
  expect(codes.size).toBe(10000);
  let retry = false;
  const code = await allocate("2026", async (v) => {
    if (!retry) {
      retry = true;
      throw { code: "P2002", meta: { target: ["code"] } };
    }
    return v;
  });
  expect(codeSchema.parse(" " + code.toLowerCase())).toBe(code);
  expect(codeSchema.safeParse("HU-123").success).toBe(false);
});
it("issues named certificates from a single template and Excel", async () => {
  const officer = await account("Officer"),
    approver = await account("Approver");
  const book = new Excel.Workbook();
  book.addWorksheet("names").addRows([
    ["No", "الاسم"],
    [1, "ليان محمد"],
    [2, "Ahmed Ali"],
    [3, "ليان محمد"],
  ]);
  const roster = await post("/roster", officer)
    .attach("file", Buffer.from(await book.xlsx.writeBuffer()), "names.xlsx")
    .expect(200);
  expect(roster.body.names).toEqual(["ليان محمد", "Ahmed Ali", "ليان محمد"]);
  const data = await sharp({
    create: { width: 1800, height: 1200, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  const ref = await post("/references", officer)
    .attach("file", data, "template.png")
    .expect(200);
  const plan = {
    key: randomUUID(),
    reference: ref.body.key,
    names: roster.body.names,
    title: "Dental workshop",
    placement: {
      ...initial,
      recipient: { x: 0.2, y: 0.35, width: 0.6, size: 0.04, color: "#223344" },
    },
    confirmed: true,
  };
  const create = () =>
    post("/batches/issue", officer)
      .field("plan", JSON.stringify(plan))
      .expect(200);
  await create();
  await create();
  await expect
    .poll(
      () =>
        db.certificate.count({ where: { batch: plan.key, state: "Pending" } }),
      { timeout: 35000, interval: 500 },
    )
    .toBe(3);
  const records = await db.certificate.findMany({
    where: { batch: plan.key },
    orderBy: { filename: "asc" },
  });
  expect(records.map((c) => c.name)).toEqual(plan.names);
  expect(new Set(records.map((c) => c.code)).size).toBe(3);
  const pixels = [];
  for (const c of records) {
    const file = await readAsset(c.final!, c.finalHash!);
    pixels.push(
      await sharp(file)
        .extract({ left: 360, top: 420, width: 1080, height: 129 })
        .png()
        .toBuffer(),
    );
    const { data, info } = await sharp(file)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(
      jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data,
    ).toBe(c.url);
  }
  expect(pixels[0].equals(pixels[1])).toBe(false);
  expect(pixels[0].equals(pixels[2])).toBe(true);
  const imagePath = "/public/verify/" + records[0].code + "/image";
  await get(imagePath).expect(404);
  await get("/pending/selection", officer).expect(403);
  const selection = await get(
    "/pending/selection?batch=" + plan.key,
    approver,
  ).expect(200);
  expect(selection.body.eligible.length).toBe(3);
  await post("/pending/activate", officer)
    .send({ confirmed: true, items: selection.body.eligible })
    .expect(403);
  const activated = await post("/pending/activate", approver)
    .send({ confirmed: true, items: selection.body.eligible })
    .expect(200);
  expect(activated.body).toEqual({ activated: 3, failed: [] });
  const preview = await get(imagePath).expect(200);
  expect(preview.headers["cache-control"]).toContain("no-store");
  expect((await sharp(preview.body).metadata()).format).toBe("png");
  const png = await get(
    "/certificates/" + records[0].code + "/file/png",
    officer,
  ).expect(200);
  expect((await sharp(png.body).stats()).channels[3].min).toBe(0);
  expect(records[0].url).toBe(env.ORIGIN + "/verify/" + records[0].code);
  for (const c of records)
    expect((await get("/public/verify/" + c.code)).body).toMatchObject({
      name: c.name,
      status: "Valid",
      title: plan.title,
    });
  await get("/batches/" + plan.key + "/export", officer).expect(200);
}, 60000);
it("direct group accepts up to 2000 distinct files", () => {
  const list = Array.from({ length: 2000 }, (_, n) => n + ".pdf");
  expect(groupNames.parse(list)).toHaveLength(2000);
  expect(groupNames.safeParse([...list, "more.pdf"]).success).toBe(false);
});
it("direct group stamps one layout with individually readable codes", async () => {
  const officer = await account("Officer");
  const image = (width: number, height: number) =>
    sharp({ create: { width, height, channels: 3, background: "white" } })
      .png()
      .toBuffer();
  const data = await image(1800, 1200);
  const first = await post("/certificates", officer)
    .attach("file", data, "first.png")
    .expect(200);
  const plan = (names: string[]) =>
    post("/batches/direct", officer).field(
      "plan",
      JSON.stringify({
        names,
        code: first.body.code,
        revision: 0,
        confirmed: true,
        placement: initial,
      }),
    );
  await plan(["first.png", "first.png"]).expect(400);
  const b = await plan(["first.png", "second.png", "third.png"]).expect(200);
  const path = "/batches/" + b.body.key;
  const upload = (name: string, buf: Buffer) =>
    post(path + "/upload", officer).attach("file", buf, name);
  await upload("second.png", await image(1200, 1800)).expect(400);
  const second = await upload("second.png", data).expect(200);
  expect((await upload("second.png", data)).body.code).toBe(second.body.code);
  await post(path + "/process", officer)
    .send({ confirmed: true })
    .expect(400);
  await upload("third.png", data).expect(200);
  await post(path + "/process", officer)
    .send({ confirmed: true })
    .expect(200);
  await expect
    .poll(
      () =>
        db.certificate.count({
          where: { batch: b.body.key, state: "Pending" },
        }),
      { timeout: 30000, interval: 500 },
    )
    .toBe(3);
  const records = await db.certificate.findMany({
    where: { batch: b.body.key },
  });
  expect(records).toHaveLength(3);
  expect(records.map((c) => c.code)).toContain(first.body.code);
  expect(new Set(records.map((c) => c.code)).size).toBe(3);
  for (const c of records) {
    expect(c.placement).toEqual(initial);
    expect(c.url.endsWith("/verify/" + c.code)).toBe(true);
    const result = await sharp(await readAsset(c.final!, c.finalHash!))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(
      jsQR(
        new Uint8ClampedArray(result.data),
        result.info.width,
        result.info.height,
      )?.data,
    ).toBe(c.url);
  }
}, 60000);
it("rejects duplicate filenames and incomplete rows", () => {
  expect(() => manifest([["filename"], ["a"]], {})).toThrow();
  expect(() =>
    manifest([["filename"], ["a"], ["a"]], {
      name: "Fictional",
      issued: "2026-01-01",
      type: "Other",
      title: "Test",
    }),
  ).toThrow(/duplicate/);
});
it("registers in parallel, protects private files, issues, replaces and revokes", async () => {
  const officer = await account("Officer"),
    approver = await account("Approver"),
    superAdmin = await account("Super");
  const data = await sharp({
    create: { width: 1800, height: 1200, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  const own = await post("/certificates", superAdmin)
    .attach("file", data, "admin-test.png")
    .expect(200);
  const ownPath = "/certificates/" + codeSchema.parse(own.body.code);
  await post(ownPath + "/stamp", superAdmin)
    .send({ revision: 0, confirmed: true, placement: initial })
    .expect(200);
  const eligible = await get("/pending/selection", superAdmin).expect(200);
  expect(eligible.body.eligible).toContainEqual({ code: own.body.code, revision: 1 });
  await post(ownPath + "/activate", superAdmin)
    .send({ revision: 1, confirmed: true })
    .expect(200);
  expect((await get("/public/verify/" + own.body.code)).body.status).toBe("Valid");
  const m = {
    name: "Fictional Example",
    title: "Fictional workshop",
    type: "Other",
    issued: "2026-01-01",
    student: "PRIVATE",
  };
  await http
    .post(api + "/certificates")
    .set("Host", staffHost)
    .expect(403);
  await http
    .get(api + "/auth/me")
    .set("Host", new URL(env.ORIGIN).host)
    .set("Cookie", officer)
    .expect(404);
  await http
    .post(api + "/auth/login")
    .set("Host", staffHost)
    .set("Origin", env.ORIGIN)
    .set("X-HU", "1")
    .expect(403);
  await get("/certificates").expect(401);
  const direct = await post("/certificates", officer)
    .attach("file", data, "ready.png")
    .expect(200);
  expect(direct.body.stampOnly).toBe(true);
  const directCode = codeSchema.parse(direct.body.code);
  const directPath = "/certificates/" + directCode;
  await post(directPath + "/stamp", officer)
    .send({ revision: 0, confirmed: true, placement: initial })
    .expect(200);
  await post(directPath + "/activate", approver)
    .send({ revision: 1, confirmed: true })
    .expect(200);
  expect((await get("/public/verify/" + directCode)).body).toEqual({
    status: "Valid",
    code: directCode,
  });
  const ref = await post("/references", officer)
    .attach("file", data, "layout.png")
    .expect(200);
  await get("/references/" + ref.body.key + "/original", officer).expect(200);
  await post("/presets", officer)
    .send({ reference: ref.body.key, name: randomUUID(), placement: initial })
    .expect(200);
  console.log("Initial dataset", await db.certificate.count());
  const start = performance.now();
  const records = await Promise.all(
    [0, 1, 2].map(async (i) => {
      const res = await post("/certificates", officer)
        .field(
          "metadata",
          JSON.stringify(i === 2 ? { ...m, expires: "2026-01-02" } : m),
        )
        .attach("file", data, "test.png");
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      return res.body.code as string;
    }),
  );
  console.log("Register three ms", performance.now() - start);
  const lookup = (code: string) => get("/public/verify/" + code.toLowerCase());
  for (const code of records) {
    const path = "/certificates/" + code;
    expect((await lookup(code)).body.status).toBe("Not Found");
    await get(path + "/file/original").expect(401);
    await post(path + "/stamp", officer)
      .send({ placement: initial, confirmed: true, revision: 0 })
      .expect(200);
    expect((await lookup(code)).body).toEqual({ status: "Pending" });
    await post(path + "/activate", officer)
      .send({ confirmed: true, revision: 1 })
      .expect(403);
    await post(path + "/activate", approver)
      .send({ confirmed: true, revision: 1 })
      .expect(200);
  }
  const [first, second, expired] = records;
  expect((await lookup(expired)).body).toEqual({ status: "Expired" });
  const valid = await lookup(first);
  expect(valid.body.status).toBe("Valid");
  expect(valid.text).not.toContain("PRIVATE");
  const now = performance.now();
  for (let i = 0; i < 4; i++)
    await Promise.all(
      Array.from({ length: 8 }, () => lookup(first).expect(200)),
    );
  console.log("32 lookups concurrency 8 ms", performance.now() - now);
  await post("/certificates/" + first + "/replace", approver)
    .send({ confirmed: true, revision: 2, detail: second })
    .expect(200);
  await post("/certificates/" + second + "/revoke", approver)
    .send({ confirmed: true, revision: 2, detail: "PRIVATE" })
    .expect(200);
  expect((await lookup(first)).body).toEqual({ status: "Replaced" });
  expect((await lookup(second)).body).toEqual({ status: "Revoked" });
  for (const code of [first, second, expired])
    await get("/public/verify/" + code + "/image").expect(404);
  const p = await post("/presets", officer)
    .send({ code: first, name: randomUUID(), placement: initial })
    .expect(200);
  const files = Array.from({ length: 12 }, (_, i) => "file" + i + ".png");
  const book = new Excel.Workbook();
  book
    .addWorksheet("Data")
    .addRows([
      ["filename", "name", "title", "type", "issued"],
      ...files.map((f, i) => [
        f,
        "Fictional " + i,
        "Sample",
        "Other",
        "2026-01-01",
      ]),
    ]);
  const b = await post("/batches", officer)
    .field("preset", p.body.key)
    .attach("file", Buffer.from(await book.xlsx.writeBuffer()), "test.xlsx")
    .expect(200);
  const path = "/batches/" + b.body.key;
  await post(path + "/process", officer)
    .send({ confirmed: true })
    .expect(400);
  for (const file of files.reverse())
    await post(path + "/upload", officer)
      .attach("file", data, file)
      .expect(200);
  const time = performance.now();
  await post(path + "/process", officer)
    .send({ confirmed: true })
    .expect(200);
  for (let i = 0; i < 110; i++) {
    const res = await get(path, officer);
    if (res.body.items.every((v: { state: string }) => v.state === "Pending"))
      break;
    await new Promise((r) => setTimeout(r, 400));
  }
  console.log("Batch twelve ms", performance.now() - time);
  await post(path + "/activate", approver)
    .send({ confirmed: true })
    .expect(200);
  await get(path + "/export", officer).expect(200);
  await get(path + "/export?format=csv", officer).expect(200);
  await get("/certificates?format=xlsx", officer).expect(403);
  const auditor = await account("Auditor");
  await get("/certificates?format=xlsx", auditor).expect(200);
  await get("/audit", auditor).expect(200);
  await get("/certificates/" + first + "/file/original", auditor).expect(403);
  await Promise.all(Array.from({ length: 60 }, () => lookup(first)));
  await lookup(first).expect(429);
  await redis.del("limit:verify:::ffff:127.0.0.1", "limit:verify:127.0.0.1");
  await post("/auth/logout", officer).send({}).expect(200);
  await get("/certificates", officer).expect(401);
}, 90000);
