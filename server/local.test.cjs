const test = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { createLocal } = require("./local.cjs");

test("PWA only serves shell assets and reopens offline with its saved inspection", async (t) => {
  const server = createLocal();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    if (server.listening) server.close();
  });
  const url = "http://127.0.0.1:" + server.address().port + "/";
  assert.equal((await fetch(url + ".git/config")).status, 404);
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  t.after(() => browser.close());
  const context = await browser.newContext();
  const p = await context.newPage();
  p.setDefaultTimeout(8000);
  await p.goto(url);
  await p.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await p.locator('[data-action="new"]').first().click();
  await p.locator('[data-field="address"]').fill("Offline sample");
  await p.getByText("Saved locally", { exact: true }).waitFor();
  await p.close();
  server.close();
  server.closeAllConnections();
  await context.setOffline(true);
  const next = await context.newPage();
  await next.goto(url + "index.html");
  await next.locator(".site").first().waitFor({ timeout: 5000 });
  assert.equal(await next.locator(".site").count(), 1);
  assert.match(await next.locator(".site").innerText(), /Offline sample/);
  assert.ok((await next.locator("svg").count()) > 4);
});
