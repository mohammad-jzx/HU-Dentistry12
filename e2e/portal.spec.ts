import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import jsQR from "jsqr";
import argon from "argon2";
process.loadEnvFile();
if (
  !process.env.DATABASE_URL?.endsWith("/hu_test") ||
  new URL(process.env.DATABASE_URL).hostname !== "127.0.0.1"
)
  throw Error("Local test only");
test("public verification and Arabic RTL", async ({ page }) => {
  const db = new PrismaClient();
  const c = await db.certificate.findFirstOrThrow({
    where: { state: "Active", expires: null, name: { not: "" } },
  });
  await db.$disconnect();
  await page.goto("/");
  await expect(page.locator(".faculty-logo")).toBeVisible();
  await expect(page.locator('a[href*="admin"]')).toHaveCount(0);
  expect((await page.request.get("/admin")).status()).toBe(404);
  expect((await page.request.get("/api/v1/auth/me")).status()).toBe(404);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: ".local/home.png", fullPage: true });
  await page.getByLabel("Certificate ID").fill(c.code.toLowerCase());
  await page.getByRole("button", { name: "Verify Certificate" }).click();
  await expect(
    page.getByText("Valid certificate", { exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 840 });
  await page.getByText("العربية").click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByText("الشهادة سارية وصحيحة")).toBeVisible();
  await page.screenshot({ path: ".local/rtl.png", fullPage: true });
});
test("staff registers, previews and submits PDF", async ({ page, browser }) => {
  test.setTimeout(120000);
  const { db, otp, encrypt, redis } = await import("../backend/src/core");
  const reviewer = randomUUID();
  const login = randomUUID(),
    password = randomUUID(),
    secret = otp(login);
  await db.employee.create({
    data: {
      login,
      role: "Officer",
      hash: await argon.hash(password),
      secret: encrypt(secret.secret.base32),
    },
  });
  page.on("pageerror", (e) => console.log(e.message));
  try {
    await page.goto("http://admin.localhost:5173/");
    await page.locator("form.login").waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: ".local/staff-updated.png" });
    await page.locator("[name=login]").fill(login, { timeout: 10000 });
    await page.locator("[name=password]").fill(password);
    await page.locator("[name=token]").fill(secret.generate());
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.locator(".workflow-grid").waitFor();
    await page.screenshot({ path: ".local/workflows.png" });
    await page
      .getByRole("link", { name: "Upload certificates", exact: true })
      .click({ timeout: 10000 });
    await page.getByRole("link", { name: /One certificate/ }).click();
    const doc = await PDFDocument.create();
    doc.addPage([900, 600]).drawText("Fictional example", { x: 100, y: 420 });
    await page.locator("input[type=file]").setInputFiles({
      name: "sample.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(await doc.save()),
    });
    await expect(page.locator("[name=name]")).toHaveCount(0);
    await page.getByText("Upload & position stamps").click();
    await expect(page.locator("canvas").first()).toBeVisible({
      timeout: 15000,
    });
    const canvas = page.locator("canvas").first();
    const rect = await canvas.boundingBox();
    if (!rect) throw Error("Missing preview");
    const preview = page.getByRole("button", { name: "Preview" });
    await expect(preview).toBeDisabled();
    await canvas.click({
      position: { x: rect.width * 0.2, y: rect.height * 0.56 },
    });
    await expect(preview).toBeDisabled();
    await canvas.click({
      position: { x: rect.width * 0.62, y: rect.height * 0.56 },
    });
    await expect(preview).toBeEnabled();
    await canvas.scrollIntoViewIfNeeded();
    const bounds = await canvas.boundingBox();
    if (!bounds) throw Error("Canvas missing");
    for (const x of [0.2, 0.62]) {
      await page.mouse.move(
        bounds.x + bounds.width * x,
        bounds.y + bounds.height * 0.56,
      );
      await page.mouse.down();
      await page.mouse.move(
        bounds.x + bounds.width * x,
        bounds.y + bounds.height * 0.7,
        { steps: 10 },
      );
      await page.mouse.up();
    }
    const stamped = page.waitForRequest(
      (req) => req.url().endsWith("/stamp") && req.method() === "POST",
    );
    await page.getByRole("button", { name: "Save preset" }).click();
    const modal = page.getByRole("dialog");
    await expect(modal).toBeVisible();
    await modal.locator("input").fill("Example " + login);
    await modal.getByRole("button", { name: "Save preset" }).click();
    await expect(modal).toHaveCount(0);
    await expect(page.getByText(/Selected version/)).toBeVisible();
    await page.locator(".viewer").screenshot({ path: ".local/editor.png" });
    await page.getByRole("button", { name: "Preview" }).click();
    await page.getByRole("checkbox").last().check();
    await page.getByText("Submit for activation").click();
    const placement = (await stamped).postDataJSON().placement;
    expect(placement.qy).toBeCloseTo(0.61, 1);
    expect(placement.y).toBeCloseTo(0.68425, 1);
    await expect(
      page.getByText("Pending activation", { exact: true }),
    ).toBeVisible({ timeout: 10000 });
    await page
      .getByRole("link", { name: "Upload certificates", exact: true })
      .click();
    await page.getByRole("link", { name: /Multiple certificates/ }).click();
    await page.locator(".upload-zone input").setInputFiles(
      await Promise.all(
        ["first.pdf", "second.pdf"].map(async (name) => ({
          name,
          mimeType: "application/pdf",
          buffer: Buffer.from(await doc.save()),
        })),
      ),
    );
    await page.getByRole("button", { name: "Set shared positions" }).click();
    await expect(canvas).toBeVisible({ timeout: 15000 });
    const sample = await canvas.boundingBox();
    if (!sample) throw Error("Missing group preview");
    for (const x of [0.2, 0.62])
      await canvas.click({
        position: { x: sample.width * x, y: sample.height * 0.56 },
      });
    await preview.click();
    await page.getByRole("checkbox").last().check();
    await page.getByRole("button", { name: "Yes, apply to all" }).click();
    await expect(
      page.getByText("Pending activation", { exact: true }),
    ).toHaveCount(2, { timeout: 25000 });
    expect(new Set(await page.locator("tbody a").allTextContents()).size).toBe(
      2,
    );
    await page.getByRole("link", { name: "Batches", exact: true }).click();
    const multi = await PDFDocument.create();
    for (const name of ["Student A", "Student B"])
      multi.addPage([900, 600]).drawText(name, { x: 120, y: 400 });
    await page.locator(".upload-zone input").setInputFiles({
      name: "students.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(await multi.save()),
    });
    await expect(page.getByText("2 certificates selected")).toBeVisible();
    await page.getByRole("button", { name: "Set shared positions" }).click();
    await expect(canvas).toBeVisible({ timeout: 15000 });
    async function position(x: number, y: number) {
      const bounds = await canvas.boundingBox();
      if (!bounds) throw Error("Missing canvas");
      await canvas.click({
        position: { x: bounds.width * x, y: bounds.height * y },
      });
    }
    await position(0.2, 0.7);
    await position(0.62, 0.7);
    await preview.click();
    await page.getByRole("checkbox").last().check();
    await page.getByRole("button", { name: "Yes, apply to all" }).click();
    await expect(
      page.getByText("Pending activation", { exact: true }),
    ).toHaveCount(2, { timeout: 25000 });
    await page
      .getByRole("link", { name: "Create from template", exact: true })
      .click();
    await page.getByLabel("Template", { exact: true }).setInputFiles({
      name: "blank.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(await doc.save()),
    });
    await expect(page.locator(".issue-title")).toBeVisible();
    await page.getByLabel("Excel", { exact: true }).setInputFiles({
      name: "list.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("name\nليان محمد\nTest Person"),
    });
    await expect(canvas).toBeVisible({ timeout: 15000 });
    await position(0.5, 0.4);
    await position(0.2, 0.76);
    await position(0.62, 0.76);
    await expect(preview).toBeEnabled();
    await page
      .locator(".viewer")
      .screenshot({ path: ".local/recipient-preview.png" });
    await page.getByRole("button", { name: "Next name" }).click();
    await preview.click();
    await page.getByRole("checkbox").last().check();
    await page.getByRole("button", { name: "Generate certificates" }).click();
    await expect(
      page.getByText("Pending activation", { exact: true }),
    ).toHaveCount(2, { timeout: 25000 });
    await expect(page.getByText("ليان محمد", { exact: true })).toBeVisible();
    await expect(page.getByText("Test Person", { exact: true })).toBeVisible();
    const batch = page.url().split("/").at(-1)!;
    const code = await page.locator("tbody a").first().innerText();
    const review = await browser.newPage();
    const token = otp(reviewer);
    await db.employee.create({
      data: {
        login: reviewer,
        role: "Approver",
        hash: await argon.hash(password),
        secret: encrypt(token.secret.base32),
      },
    });
    await review.goto("http://admin.localhost:5173/");
    await review.locator("[name=login]").fill(reviewer);
    await review.locator("[name=password]").fill(password);
    await review.locator("[name=token]").fill(token.generate());
    await review.getByRole("button", { name: "Sign in" }).click();
    await review.getByRole("link", { name: "Pending Activations" }).click();
    await review.getByText("More filters").click();
    await review.locator("input[name=batch]").fill(batch);
    await review.getByRole("button", { name: "Search", exact: true }).click();
    await expect(review.locator("tbody a")).toHaveCount(2);
    await review
      .getByRole("button", { name: "Activate all", exact: true })
      .click();
    await review
      .getByRole("dialog")
      .getByRole("button", { name: "Activate all (2)" })
      .click();
    await expect(review.getByText(/Activated 2 \/ 2/)).toBeVisible();
    await review.close();
    const verified = "http://localhost:5173/verify/" + code;
    await page.goto(verified);
    await expect(page.locator("#code")).toHaveValue(code);
    await expect(
      page.getByText("Valid certificate", { exact: true }),
    ).toBeVisible();
    const img = page.locator(".verified-image img");
    await expect
      .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth), {
        timeout: 15000,
      })
      .toBeGreaterThan(0);
    const png = await page.request.get(
      await img.evaluate((el: HTMLImageElement) => el.src),
    );
    const { data, info } = await sharp(await png.body())
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(
      jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data,
    ).toBe(verified);
    await page.goto("/");
    await page.getByRole("button", { name: "Scan QR" }).click();
    await page.locator(".scan-file input").setInputFiles({
      name: "scan.png",
      mimeType: "image/png",
      buffer: await png.body(),
    });
    await expect(page.locator("#code")).toHaveValue(code);
    await expect(
      page.getByText("Valid certificate", { exact: true }),
    ).toBeVisible();
    await page.goto("http://admin.localhost:5173/admin");
    await page
      .getByRole("link", { name: "Create from template", exact: true })
      .click();
    await page.locator(".paste-names summary").click();
    await page.locator(".paste-names textarea").fill("Test One\nTest Two");
    await page.getByRole("button", { name: "Use names" }).click();
    await expect(page.getByText("2 recipients")).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
  } finally {
    await db.employee.updateMany({
      where: { login: { in: [login, reviewer] } },
      data: { enabled: false },
    });
    await db.$disconnect();
    await redis.quit();
  }
});
