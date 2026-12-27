import { createServer } from "vite";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";

// Runs against the local UI with a simulated API. No production data is used.
const server = await createServer({
  configFile: "frontend/vite.config.ts",
  server: { port: 5179, strictPort: true },
  logLevel: "error",
});
await server.listen();
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
});
const user = {
  login: "admin",
  grants: ["write", "approve", "files", "reports", "audit", "manage"],
  kinds: ["Graduation"],
  settings: { separate: true, zone: "Asia/Amman" },
};
try {
  for (const width of [320, 390, 768, 1280]) {
    for (const lang of ["en", "ar"]) {
      const context = await browser.newContext({
        viewport: { width, height: 850 },
        isMobile: width < 600,
        hasTouch: width < 600,
      });
      await context.addInitScript(
        (value) => localStorage.setItem("lang", value),
        lang,
      );
      let loggedIn = true;
      await context.route("**/api/v1/**", async (route) => {
        const path = new URL(route.request().url()).pathname.replace(
          "/api/v1",
          "",
        );
        if (path === "/auth/me" && !loggedIn)
          return route.fulfill({
            status: 401,
            json: { error: "Sign in required" },
          });
        const data =
          path === "/auth/me"
            ? user
            : path === "/auth/options"
              ? { localAdmin: false }
              : path === "/reports"
                ? { counts: { Total: 0 }, statistics: [] }
                : path === "/employees"
                  ? { users: [], roles: [] }
                  : path === "/certificates"
                    ? { items: [], count: 0 }
                    : [];
        return route.fulfill({ json: data });
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const checks = [
        "/",
        "/admin/setup",
        "/admin",
        "/admin/new",
        "/admin/issue",
        "/admin/bulk",
        "/admin/records",
        "/admin/presets",
        "/admin/pending",
        "/admin/accounts",
        "/admin/settings",
      ].map((path) => ({ path, authenticated: true }));
      checks.push({ path: "/admin", authenticated: false });
      for (const { path, authenticated } of checks) {
        loggedIn = authenticated;
        await page.goto(`http://127.0.0.1:5179${path}`, {
          waitUntil: "domcontentloaded",
        });
        await page.locator("h1").first().waitFor();
        await page.waitForLoadState("networkidle");
        const size = await page.evaluate(() => ({
          viewport: document.documentElement.clientWidth,
          content: document.documentElement.scrollWidth,
        }));
        assert.ok(
          size.content <= size.viewport + 1,
          `${width} ${lang} ${path} overflows`,
        );
        assert.deepEqual(errors, [], `${width} ${lang} ${path} failed`);
      }
      loggedIn = true;
      await page.goto("http://127.0.0.1:5179/admin");
      if (width <= 960) {
        const toggle = page.locator(".admin-menu-toggle");
        await toggle.click();
        assert.equal(await toggle.getAttribute("aria-expanded"), "true");
        await page
          .locator('#staff-navigation a[href="/admin/records"]')
          .click();
        assert.equal(await toggle.getAttribute("aria-expanded"), "false");
      } else {
        assert.equal(
          await page.locator(".admin-menu-toggle").isVisible(),
          false,
        );
      }
      await context.close();
    }
  }
  console.log("Responsive UI checks passed.");
} finally {
  await browser.close();
  await server.close();
}
