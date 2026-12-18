const test = require("node:test");
const assert = require("node:assert/strict");
const { mkdtempSync, rmSync, readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { DatabaseSync } = require("node:sqlite");
const { randomUUID } = require("node:crypto");
const { createLocal } = require("./local.cjs");
const { teamService } = require("./team.cjs");
const { vault, restoreTo } = require("./vault.cjs");
const fixture = require("../fixtures/v1.json");

async function setup(t) {
  const root = mkdtempSync(join(tmpdir(), "sparkflow-pilot-"));
  const checkpoint = vault(root);
  const service = teamService(join(root, "team.sqlite"), checkpoint);
  const server = createLocal(service.api);
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => {
    server.close();
    server.closeAllConnections();
    service.close();
    rmSync(root, { recursive: true, force: true });
  });
  const url = "http://127.0.0.1:" + server.address().port + "/";
  async function post(path, data = {}, user, expected = 200) {
    const response = await fetch(url + "api/" + path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + (user?.token || ""),
      },
      body: JSON.stringify(data),
    });
    assert.equal(response.status, expected, path);
    if (expected === 200) {
      const body = await response.json();
      assert.equal(body.backedUp, true);
      return body;
    }
  }
  return { post, root, url };
}
test("firm isolation, replay, stale review protection and encrypted restore", async (t) => {
  const { post, root } = await setup(t);
  const password = randomUUID();
  const owner = await post("register", { name: "owner", password });
  const outsider = await post("register", { name: "outside", password });
  const { invite } = await post("invite", { role: "inspector" }, owner);
  const editor = await post("register", { name: "editor", password, invite });
  await post("register", { name: "reuse", password, invite }, null, 403);
  const request = {
    job: randomUUID(),
    op: randomUUID(),
    version: 0,
    notes: fixture.items[0],
  };
  await post("submit", request, editor);
  await post("submit", request, editor);
  assert.equal((await post("history", {}, owner)).rows.length, 1);
  assert.equal((await post("history", {}, outsider)).rows.length, 0);
  const decision = {
    job: request.job,
    version: 1,
    decision: "Approved",
    comment: "Sample",
  };
  await post("read", decision, outsider, 404);
  await post("decide", decision, editor, 403);
  await post("decide", decision, owner);
  await post("decide", decision, owner, 409);
  await post("submit", { ...request, op: randomUUID() }, editor, 409);
  await post("submit", { ...request, version: 1, op: randomUUID() }, owner);
  await post("decide", decision, owner, 409);
  await post("decide", { ...decision, version: 2 }, owner, 403);
  await post("logout", {}, owner);
  await post("history", {}, owner, 401);
  const source = join(root, "team.enc"),
    key = join(root, "backup.key"),
    dest = join(root, "restore.sqlite");
  restoreTo(source, key, dest);
  const db = new DatabaseSync(dest);
  assert.equal(db.prepare("SELECT count(*) AS n FROM revisions").get().n, 2);
  assert.equal(
    db.prepare("SELECT decision FROM decisions").get().decision,
    "Approved",
  );
  db.close();
  assert.throws(() => restoreTo(source, key, dest));
  const bytes = readFileSync(source);
  bytes[30] ^= 1;
  writeFileSync(source, bytes);
  assert.throws(() => restoreTo(source, key, join(root, "bad.sqlite")));
});
test("two browser profiles hand over offline notes and review the exact submitted version", async (t) => {
  const { url, post } = await setup(t);
  const password = randomUUID();
  const owner = await post("register", { name: "owner", password });
  const { invite } = await post("invite", { role: "inspector" }, owner);
  await post("register", { name: "inspector", password, invite });
  const browser = await require("playwright-core").chromium.launch({
    channel: "msedge",
    headless: true,
  });
  t.after(() => browser.close());
  const open = async (name) => {
    const p = await browser.newPage({ viewport: { width: 360, height: 780 } });
    p.setDefaultTimeout(4500);
    p.on("pageerror", (e) => console.error(e.message));
    await p.goto(url);
    await p.locator(".site").first().waitFor();
    await p.locator("#team-nav").click();
    await p.locator('[name="name"]').fill(name);
    await p.locator('[name="password"]').fill(password);
    await p.getByText("Sign in", { exact: true }).click();
    await p.getByText("Submission history").waitFor();
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    return p;
  };
  const p = await open("inspector");
  await p.locator('[data-action="list"]').first().click();
  await p.locator('[data-action="new"]').first().click();
  for (const k of ["address", "postcode", "inspector", "scope", "client"])
    await p.locator('[data-field="' + k + '"]').fill(fixture.items[0][k]);
  await p.locator('[data-action="step"][data-value="3"]').first().click();
  await p.locator('[data-field="summary"]').fill("Handover sample");
  await p.context().setOffline(true);
  await p.locator('[data-action="submit-team"]').click();
  await p.locator("dialog .primary").click();
  await p.getByText("Pending submissions · 1").waitFor();
  await p.context().setOffline(false);
  await p.getByRole("button", { name: "Refresh" }).click();
  await p.getByText("Pending submissions · 0").waitFor();
  const supervisor = await open("owner");
  await supervisor.getByText("View", { exact: true }).click();
  await supervisor.getByText("Handover sample").waitFor();
  await supervisor.locator("#decision").fill("Example review");
  await supervisor.getByText("Approve notes").click();
  await supervisor.locator("dialog .primary").click();
  await supervisor.getByText(/Approved/).waitFor();
  await p.getByRole("button", { name: "Refresh" }).click();
  await p.getByText(/Approved/).waitFor();
});

test("test-plan replay, seats, renewal and cancellation preserve read access", async (t) => {
  const { post } = await setup(t);
  const password = randomUUID(),
    owner = await post("register", { name: "owner", password });
  const change = { state: "Active", seats: 1, version: 0, event: randomUUID() };
  await post("simulate", change, owner);
  assert.equal((await post("simulate", change, owner)).revision, 1);
  await post("invite", { role: "inspector" }, owner, 409);
  const draft = {
    job: randomUUID(),
    version: 0,
    op: randomUUID(),
    notes: fixture.items[0],
  };
  await post("submit", draft, owner);
  for (const [index, state] of ["Past due", "Active", "Cancelled"].entries()) {
    await post(
      "simulate",
      { state, version: index + 1, seats: 3, event: randomUUID() },
      owner,
    );
    const copy = { ...draft, job: randomUUID(), op: randomUUID() };
    await post("submit", copy, owner, state === "Active" ? 200 : 402);
    assert.equal(
      (await post("read", { job: draft.job, version: 1 }, owner)).notes.address,
      draft.notes.address,
    );
  }
});
