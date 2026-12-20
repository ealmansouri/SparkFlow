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
      channel: "msedge",
      headless: true,
      offline: true,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    if (blockRestore)
      await page.addInitScript(() => {
        IDBObjectStore.prototype.add = () => {
          throw Error("Storage full");
        };
      });
    await page.goto(pathToFileURL(resolve("index.html")).href);
    await page.locator(".site").first().waitFor();
    return page;
  }
  const first = await launch();
  await first.evaluate(() => {
    records.save = async () => {
      throw Error("Storage full");
    };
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
  assert.match(
    await reopened.locator(".site").innerText(),
    /Restart example.*Recovered/s,
  );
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
  await p.locator(".site").first().waitFor();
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
  await p.locator("#import").setInputFiles({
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
  assert.deepEqual(
    recovery.items.map((r) => r.address),
    ["Conflicting edit"],
  );
  await p.reload();
  await p.locator(".site").first().waitFor();
  assert.equal(
    await p.getByText("Conflicting edit", { exact: false }).count(),
    0,
  );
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
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  assert.equal((await p.evaluate(() => records.all()))[0].address, "");
  assert.equal(
    (await downloadJSON(p, "recover")).items[0].address,
    "Recover me",
  );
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
      await new Promise((resolve) => {
        window.release = resolve;
      });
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
  assert.deepEqual(stored.map((r) => r.address).sort(), [
    "Committed",
    "Latest edit",
  ]);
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
  await assert.rejects(
    p.evaluate(() => records.addMany([{ id: "partial" }, {}])),
  );
  await p.reload();
  await p.locator(".site").first().waitFor();
  assert.deepEqual(await p.evaluate(() => records.all()), snapshot.items);
  await p.locator('[data-action="open"]').first().click();
  await p.locator('[data-action="step"][data-value="3"]').first().click();
  await p.getByRole("button", { name: "Estimate", exact: true }).click();
  assert.match(await p.locator("#paper").innerText(), /£13.10/);
});

test("directory and library snapshots, linked restore and conflict protection", async (t) => {
  const p = await workspace(t);
  await p.setViewportSize({ width: 360, height: 760 });
  const click = (action, value) =>
    p
      .locator(
        '[data-action="' +
          action +
          '"]' +
          (value ? '[data-value="' + value + '"]' : ""),
      )
      .first()
      .click();
  async function form(fields) {
    for (const [key, val] of Object.entries(fields)) {
      const el = p.locator('dialog [name="' + key + '"]');
      if (key === "customerId") await el.selectOption({ label: val });
      else await el.fill(val);
    }
    await p.locator("dialog .primary").click();
    await p.locator("dialog").waitFor({ state: "hidden" });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  await click("directory");
  await click("create-entry", "customer");
  await form({ name: "Example Firm", phone: "01234" });
  await click("create-entry", "property");
  await form({
    address: "Test Street",
    postcode: "BS1 1AA",
    customerId: "Example Firm",
  });
  await assert.rejects(
    p.evaluate(async () =>
      records.save(
        (await records.catalog()).find((c) => c.kind === "customer"),
        true,
        "catalog",
      ),
    ),
  );
  await click("library");
  await click("create-entry", "template");
  await form({
    title: "Fixture",
    note: "Example <note>",
    work: "Task",
    cost: "12.34",
  });
  await click("create-entry", "price");
  await form({ work: "Labour", cost: "5.20" });
  await p.reload();
  await p.locator(".site").first().waitFor();
  await click("properties");
  await click("visit");
  assert.equal(
    await p.locator('[data-field="client"]').inputValue(),
    "Example Firm",
  );
  await click("step", "2");
  await click("use-entry", "template");
  await click("use-entry", "price");
  await click("step", "3");
  await click("document", "Estimate");
  assert.match(await p.locator("#paper").innerText(), /£17.54/);
  await click("step", "2");
  await click("apply-price", "0");
  await p.locator("dialog .primary").click();
  await p.waitForFunction(
    () =>
      document.querySelector('[data-field="findings.0.cost"]').value === "5.20",
  );
  await p.getByText("Saved locally").waitFor();
  assert.equal(
    await p.locator('[data-field="findings.0.cost"]').inputValue(),
    "5.20",
  );
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await click("library");
  const price = await p.evaluate(() => catalog.find((c) => c.kind === "price"));
  await click("edit-entry", price.id);
  await form({ cost: "99" });
  await assert.rejects(
    p.evaluate((row) => records.save(row, false, "catalog"), price),
  );
  await click("backup");
  const data = await downloadJSON(p, "export");
  assert.equal(data.sparkflow, 3);
  assert.equal(data.items[0].findings[1].cost, "5.20");
  assert.equal(data.items[0].findings[0].note, "Example <note>");
  assert.equal(data.catalog.length, 4);
  await restoreBackup(p, data);
  const restored = await p.evaluate(() => records.snapshot());
  const copies = restored.catalog.filter(
    (row) => !data.catalog.some((old) => old.id === row.id),
  );
  assert.equal(copies.length, 4);
  assert.equal(
    copies.find((c) => c.kind === "property").customerId,
    copies.find((c) => c.kind === "customer").id,
  );
  await assert.rejects(
    p.evaluate(async () =>
      records.addMany([{ id: "rollback" }], await records.catalog()),
    ),
  );
  assert.deepEqual(await p.evaluate(() => records.snapshot()), restored);
});

test("opening a version 1 database preserves the original inspection", async (t) => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  t.after(() => browser.close());
  const context = await browser.newContext({ offline: true });
  const page = await context.newPage();
  await page.goto(pathToFileURL(resolve("README.md")).href);
  await page.evaluate(
    (row) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open("sparkflow-local", 1);
        request.onupgradeneeded = () =>
          request.result
            .createObjectStore("inspections", { keyPath: "id" })
            .add(row);
        request.onsuccess = () => {
          request.result.close();
          resolve();
        };
        request.onerror = () => reject(request.error);
      }),
    fixture.items[0],
  );
  await page.goto(pathToFileURL(resolve("index.html")).href);
  await page.locator(".site").first().waitFor({ timeout: 5000 });
  assert.deepEqual(await page.evaluate(() => records.snapshot()), {
    sparkflow: 3,
    items: fixture.items,
    catalog: [],
  });
});

test("field photos, circuit data, reminders, quotation snapshots and invoice history", async (t) => {
  const p = await workspace(t);
  const click = (action, value) =>
    p
      .locator(
        '[data-action="' +
          action +
          '"]' +
          (value ? '[data-value="' + value + '"]' : ""),
      )
      .first()
      .click();
  const fill = (k, v) => p.locator('[data-field="' + k + '"]').fill(v);
  const confirm = async (action, expected) => {
    await click(action);
    await p.locator("dialog .primary").click();
    await p
      .getByRole("button", { name: expected, exact: true })
      .first()
      .waitFor();
    await p.getByText("Saved locally", { exact: true }).waitFor();
  };
  await p.setViewportSize({ width: 360, height: 760 });
  await click("new");
  for (const [k, v] of Object.entries({
    address: "Example Road",
    postcode: "BS1 1AA",
    client: "Sample Ltd",
    next: "2024-03-01",
  }))
    await fill(k, v);
  await click("step", "1");
  await click("add");
  await fill("circuits.0.location", "Garage");
  await fill("circuits.0.impedance", "0.42");
  await click("step", "2");
  await click("add");
  await fill("findings.0.note", "Sample observation");
  await fill("findings.0.work", "Example service");
  await fill("findings.0.cost", "53.12");
  const png = await p.evaluate(
    () => document.createElement("canvas").toDataURL().split(",")[1],
  );
  await p.locator("[data-photo]").setInputFiles({
    name: "test.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  await fill("findings.0.caption", "Example image");
  await click("step", "3");
  await p.locator("#paper img").waitFor();
  assert.match(await p.locator("#paper").innerText(), /0.42/);
  await p.locator("summary").click();
  await fill("supplier", "Fictional contractor");
  await fill("terms", "Example terms");
  await confirm("quote", "Record acceptance");
  await confirm("advance", "Create invoice");
  await click("step", "2");
  await fill("findings.0.cost", "99");
  await click("step", "3");
  await confirm("advance", "Record payment");
  assert.match(await p.locator("#paper").innerText(), /£53.12/);
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.emulateMedia({ media: "print" });
  assert.ok(await p.locator("#paper").isVisible());
  assert.ok(await p.locator("aside").isHidden());
  await p.emulateMedia({ media: "screen" });
  await click("advance");
  await p.locator("dialog .primary").click();
  await p.locator("#paper").getByText(/Paid/).waitFor();
  await click("sales");
  await p.getByText(/Paid/).waitFor();
  await click("sale");
  assert.match(await p.locator("#paper").innerText(), /£53.12/);
  await click("agenda");
  await p
    .getByText(/Overdue/)
    .first()
    .waitFor();
  const event = p.waitForEvent("download");
  await click("calendar");
  assert.match(
    await readFile(await (await event).path(), "utf8"),
    /DTSTART;VALUE=DATE:20240301/,
  );
  await click("backup");
  const snapshot = await downloadJSON(p, "export");
  await restoreBackup(p, snapshot);
  await p.reload();
  await p.locator(".site").first().waitFor();
  const rows = await p.evaluate(() => records.all());
  assert.equal(rows.length, 2);
  assert.equal(rows.filter((r) => r.offers[0].archived).length, 1);
  assert.ok(
    rows.every(
      (r) =>
        r.findings[0].photo.startsWith("data:image/jpeg") &&
        r.circuits[0].impedance === "0.42" &&
        r.offers[0].paid,
    ),
  );
  const malformed = structuredClone(snapshot);
  malformed.items[0].findings[0].photo = "invalid";
  await click("backup");
  p.once("dialog", (dialog) => dialog.accept());
  await upload(p, malformed);
  assert.equal((await p.evaluate(() => records.all())).length, 2);
  await restoreBackup(p, { sparkflow: 2, items: fixture.items, catalog: [] });
  assert.equal((await p.evaluate(() => records.all())).length, 3);
});

test("inspection log stays usable with local artwork, mobile navigation, search, sorting and status filters", async (t) => {
  const p = await workspace(t);
  const { assets } = require("./server/assets.cjs");
  assert.ok(assets.includes("gridline.svg"));
  assert.ok(
    assets.some((path) => path.endsWith("manrope-latin-wght-normal.woff2")),
  );
  await p.evaluate(async () => {
    const skyline = new Image();
    skyline.src = "gridline.svg";
    await skyline.decode();
    const faces = await document.fonts.load("800 36px Manrope");
    if (!faces.length) throw Error("Missing local font");
  });
  for (const width of [320, 390, 768, 1024, 1440]) {
    await p.setViewportSize({ width, height: 740 });
    assert.ok(
      await p.evaluate(() => {
        const nav = document.querySelector("nav"),
          tabs = document.querySelector(".stats");
        return (
          document.documentElement.scrollWidth <= innerWidth &&
          nav.scrollWidth <= nav.clientWidth + 1 &&
          tabs.scrollWidth <= tabs.clientWidth + 1 &&
          [...nav.querySelectorAll("button")].every(
            (el) => el.getBoundingClientRect().right <= innerWidth + 1,
          )
        );
      }),
      "Navigation and filters should fit at " + width,
    );
  }
  await p.locator('[data-action="filter"][data-value="Draft"]').click();
  assert.equal(await p.locator(".site").count(), 2);
  await p.keyboard.press("/");
  assert.ok(
    await p.locator("#query").evaluate((el) => document.activeElement === el),
  );
  await p.keyboard.type("BS15");
  assert.equal(await p.locator(".site").count(), 1);
  await p.locator(".stat").first().click();
  await p.locator("#query").fill("");
  await p.locator("#order").selectOption("oldest");
  assert.match(await p.locator(".site").first().innerText(), /Queen Square/);
  await p.locator("#order").selectOption("address");
  assert.match(await p.locator(".site").first().innerText(), /Orchard Close/);
  await p.setViewportSize({ width: 320, height: 720 });
  for (const item of [
    "properties",
    "directory",
    "agenda",
    "library",
    "sales",
    "backup",
    "list",
  ]) {
    const button = p.locator('nav [data-action="' + item + '"]');
    await button.click();
    await p
      .locator('nav [data-action="' + item + '"][aria-current="page"]')
      .waitFor();
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      item,
    );
    assert.ok(await p.locator("#import").isHidden());
  }
});
