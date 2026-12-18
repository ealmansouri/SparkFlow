const test = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const { resolve } = require("node:path");
const { readFile } = require("node:fs/promises");
const fixture = require("./fixtures/v1.json");

test("restart after failed save retains draft through a failed recovery write", async (t) => {
  const { mkdtemp, rm } = require("node:fs/promises");
  const { tmpdir } = require("node:os");
  const profile = await mkdtemp(resolve(tmpdir(), "sparkflow-test-"));
  let context;
  t.after(async () => {
    await context?.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  });
  async function launch(blockRestore = false) {
    context = await chromium.launchPersistentContext(profile, {
      channel: "msedge", headless: true, offline: true,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    if (blockRestore) await page.addInitScript(() => {
      IDBObjectStore.prototype.add = () => { throw Error("Storage full"); };
    });
    await page.goto(pathToFileURL(resolve("index.html")).href);
    await page.locator(".site").first().waitFor();
    return page;
  }
  const first = await launch();
  await first.evaluate(() => {
    records.save = async () => { throw Error("Storage full"); };
  });
  await first.locator('[data-action="new"]').first().click();
  await first.locator('[data-field="address"]').fill("Restart example");
  await first.locator("#saved.error").waitFor();
  await context.close();
  const blocked = await launch(true);
  assert.match(await blocked.locator("#recovered").innerText(), /incomplete/);
  assert.deepEqual(await blocked.evaluate(() => records.all()), []);
  await context.close();
  const reopened = await launch();
  assert.match(await reopened.locator(".site").innerText(), /Restart example.*Recovered/s);
  assert.equal(await reopened.locator(".site").count(), 1);
});

async function downloadJSON(page, action) {
  const event = page.waitForEvent("download");
  await page.locator(`[data-action="${action}"]`).click();
  return JSON.parse(await readFile(await (await event).path()));
}

async function upload(page, data) {
  await page.locator("#import").setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(data)),
  });
}

async function restoreBackup(page, data) {
  await upload(page, data);
  await page.locator("dialog .primary").click();
  await page.getByText("Restored locally").waitFor();
}

test("offline inspection, mobile layout, storage, printing and recovery", async (t) => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  t.after(() => browser.close());
  const context = await browser.newContext({ offline: true });
  const p = await context.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(3000);
  const click = (action) =>
    p
      .locator('[data-action="' + action + '"]')
      .first()
      .click();
  const fill = (k, v) => p.locator('[data-field="' + k + '"]').fill(v);
  const next = () => p.locator(".bottom .primary").click();
  const saved = () => p.getByText("Saved locally", { exact: true }).waitFor();
  const fits = async () =>
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  await p.goto(pathToFileURL(resolve("index.html")).href);
  await p.locator(".site").first().waitFor();
  assert.equal(await p.locator(".site").count(), 5);
  assert.ok((await p.locator("svg").count()) > 5);
  await fits();
  await p.setViewportSize({ width: 360, height: 760 });
  await fits();
  await click("new");
  for (const [key, val] of Object.entries({
    address: "2 Test Road",
    postcode: "BS1 1AA",
    client: "Example",
    inspector: "Alex",
    scope: "Demo only",
  }))
    await fill(key, val);
  await fits();
  await next();
  await click("add");
  await fill("circuits.0.name", "DB1");
  await fill("circuits.0.result", "Test <example>");
  await next();
  for (const [i, price] of ["55.20", "21.05"].entries()) {
    await click("add");
    await fill("findings." + i + ".work", "Example work");
    await fill("findings." + i + ".cost", price);
  }
  await next();
  await fill("summary", "Test summary");
  await saved();
  await fits();
  await p.getByRole("button", { name: "Estimate", exact: true }).click();
  assert.match(await p.locator("#paper").innerText(), /£76.25/);
  await p.emulateMedia({ media: "print" });
  assert.ok(await p.locator("#paper").isVisible());
  assert.ok(await p.locator("aside").isHidden());
  await p.emulateMedia({ media: "screen" });
  await click("review");
  await saved();
  await p.reload();
  assert.equal(await p.locator(".site").count(), 1);
  assert.equal(await p.locator(".row .pill").innerText(), "In review");
  await click("open");
  assert.equal(
    await p.locator('[data-field="address"]').inputValue(),
    "2 Test Road",
  );
  await click("backup");
  const download = p.waitForEvent("download");
  await click("export");
  const buffer = await readFile(await (await download).path());
  assert.equal(
    JSON.parse(buffer).items[0].circuits[0].result,
    "Test <example>",
  );
  await p
    .locator("#import")
    .setInputFiles({
      name: "backup.json",
      mimeType: "application/json",
      buffer,
    });
  await p.locator("dialog .primary").click();
  await p.getByText("Restored locally").waitFor();
  await click("list");
  assert.equal(await p.locator(".site").count(), 2);
  await click("properties");
  assert.equal(await p.locator(".site").count(), 1);
  await click("repeat");
  await saved();
  await next();
  assert.equal(await p.locator(".entry").count(), 0);
  await click("list");
  const other = await context.newPage();
  await other.goto(p.url());
  await other.locator('[data-action="open"]').first().click();
  await click("open");
  await fill("address", "Winning edit");
  await saved();
  await other.locator('[data-action="delete"]').click({ timeout: 5000 });
  await other.locator("dialog .primary").click();
  await other.getByText(/Delete blocked/).waitFor({ timeout: 5000 });
  await other.locator('[data-field="address"]').fill("Conflicting edit");
  await other.locator("#saved.error").waitFor({ timeout: 3000 });
  await other.getByText("Edit conflict").waitFor();
  const recovery = await downloadJSON(other, "recover");
  assert.deepEqual(recovery.items.map((r) => r.address), ["Conflicting edit"]);
  await p.reload();
  await p.locator(".site").first().waitFor();
  assert.equal(await p.getByText("Conflicting edit", { exact: false }).count(), 0);
  await other.close();
  await p.reload();
  await p.locator("#recovered").waitFor();
  await p.getByText("Conflicting edit", { exact: false }).first().waitFor();
  await p.getByText("Winning edit", { exact: false }).first().waitFor();
  await p.reload();
  await p.locator(".site").first().waitFor();
  assert.equal(await p.locator(".site").count(), 4);
  await p.getByText("Winning edit", { exact: false }).first().waitFor();
  await p.getByText("Conflicting edit", { exact: false }).first().waitFor();
  assert.deepEqual(errors, []);
});

test("aborted write keeps edits available for download and retry", async (t) => {
  const p = await workspace(t);
  await p.setViewportSize({ width: 360, height: 760 });
  await p.locator('[data-action="new"]').first().click();
  await p.getByText("Saved locally").waitFor();
  // Abort after put is queued, before IndexedDB can commit.
  await p.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      IDBObjectStore.prototype.put = put;
      const request = put.apply(this, args);
      this.transaction.abort();
      return request;
    };
  });
  const address = p.locator('[data-field="address"]');
  await address.fill("Recover me");
  await p.getByText("Save failed", { exact: true }).waitFor();
  await p.locator('[data-action="list"]').first().click();
  assert.equal(await address.inputValue(), "Recover me");
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal((await p.evaluate(() => records.all()))[0].address, "");
  assert.equal((await downloadJSON(p, "recover")).items[0].address, "Recover me");
  await p.getByText("Retry save").click();
  await p.getByText("Saved locally").waitFor();
  assert.ok(await p.locator("#recovery").isHidden());
  await p.reload();
  await p.getByText("Recover me", { exact: false }).first().waitFor();
  assert.equal(await p.locator(".site").count(), 1);
});

test("closing during rapid edits recovers the latest input exactly once", async (t) => {
  const p = await workspace(t);
  await p.locator('[data-action="new"]').first().click();
  await p.getByText("Saved locally").waitFor();
  await p.evaluate(() => {
    const save = records.save;
    records.save = async (record) => {
      await save(record);
      await new Promise((resolve) => { window.release = resolve; });
    };
  });
  const address = p.locator('[data-field="address"]');
  await address.fill("Committed");
  await p.waitForFunction(() => !!window.release);
  await address.fill("Intermediate");
  await address.fill("Latest edit");
  const next = await p.context().newPage();
  const url = p.url();
  await p.close();
  next.setDefaultTimeout(5000);
  await next.goto(url);
  await next.locator("#recovered").waitFor();
  await next.reload();
  await next.locator(".site").first().waitFor();
  const stored = await next.evaluate(() => records.all());
  assert.deepEqual(stored.map((r) => r.address).sort(), ["Committed", "Latest edit"]);
  assert.ok(await next.locator("#recovered").isHidden());
});

async function workspace(t) {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  t.after(() => browser.close());
  const context = await browser.newContext({ offline: true });
  const p = await context.newPage();
  p.setDefaultTimeout(5000);
  await p.goto(pathToFileURL(resolve("index.html")).href);
  await p.locator(".site").first().waitFor();
  return p;
}

test("v1 restore, malformed batches, rollback and fresh cross-tab export", async (t) => {
  const p = await workspace(t);
  await p.locator('[data-action="backup"]').click();
  const stale = await p.context().newPage();
  await stale.goto(p.url());
  await stale.locator('[data-action="backup"]').click();
  await restoreBackup(p, fixture);
  const original = fixture.items[0];
  const snapshot = await downloadJSON(stale, "export");
  assert.equal(snapshot.items.length, 1);
  const [copy] = snapshot.items;
  assert.notEqual(copy.id, original.id);
  assert.equal(copy.status, "Draft");
  assert.deepEqual(copy.circuits, original.circuits);
  assert.deepEqual(copy.findings, original.findings);
  for (const bad of [
    { ...fixture, sparkflow: 2 },
    { sparkflow: 1, items: [original, { ...original, date: "2023-02-29" }] },
    { sparkflow: 1, items: [original, { ...original, circuits: [{}] }] },
  ]) {
    const alert = p.waitForEvent("dialog");
    p.once("dialog", (dialog) => dialog.accept());
    await upload(p, bad);
    assert.match((await alert).message(), /Could not restore/);
  }
  // First add is valid, second lacks a key. Neither may commit.
  await assert.rejects(p.evaluate(() => records.addMany([{ id: "partial" }, {}])));
  await p.reload();
  await p.locator(".site").first().waitFor();
  assert.deepEqual(await p.evaluate(() => records.all()), snapshot.items);
  await p.locator('[data-action="open"]').first().click();
  await p.locator('[data-action="step"][data-value="3"]').first().click();
  await p.getByRole("button", { name: "Estimate", exact: true }).click();
  assert.match(await p.locator("#paper").innerText(), /£13.10/);
});
