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

test("local wording suggestions need explicit approval, survive reload and use only the note", async (t) => {
  const server = createLocal(async (req, res) => {
    if (req.url !== "/api/wording") return res.writeHead(404).end();
    if (req.method === "GET") return res.writeHead(204).end();
    const body = [];
    for await (const chunk of req) body.push(chunk);
    assert.deepEqual(JSON.parse(Buffer.concat(body)), { note: "example note" });
    res.end(JSON.stringify({ suggestion: "Example note." }));
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  t.after(() => browser.close());
  const p = await browser.newPage();
  p.setDefaultTimeout(5000);
  await p.goto("http://127.0.0.1:" + server.address().port + "/");
  await p.waitForFunction(() => wordingAvailable);
  const click = (name) =>
    p
      .locator('[data-action="' + name + '"]')
      .first()
      .click();
  await click("new");
  await p.locator('[data-field="client"]').fill("Unshared client");
  await p.locator('[data-action="step"][data-value="2"]').first().click();
  await click("add");
  const field = p.locator('[data-field="findings.0.note"]');
  await field.fill("example note");
  await click("wording");
  await p.getByText("Suggest wording").click();
  await p.getByText("Apply wording").waitFor();
  assert.equal(await field.inputValue(), "example note");
  await p.getByText("Keep original").click();
  assert.equal(await field.inputValue(), "example note");
  await click("wording");
  await p.getByText("Suggest wording").click();
  await p.getByText("Apply wording").click();
  await p.getByText("Saved locally").waitFor();
  await p.reload();
  await p.locator(".site").waitFor();
  assert.equal(
    await p.evaluate(async () => (await records.all())[0].findings[0].note),
    "Example note.",
  );
});
