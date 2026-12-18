const { DatabaseSync } = require("node:sqlite");
const {
  randomUUID,
  randomBytes,
  createHash,
  scrypt,
  timingSafeEqual,
} = require("node:crypto");
const derive = require("node:util").promisify(scrypt);
const { reviewNotes } = require("../backup.js");
const secret = () => randomBytes(32).toString("base64url");
const hash = (value) => createHash("sha256").update(value).digest("hex");
const uuid = (value) =>
  typeof value === "string" &&
  /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);
function requireThat(ok, status = 400) {
  if (!ok) throw Object.assign(Error("Rejected"), { status });
}

function teamService(filename, backup) {
  const db = new DatabaseSync(filename);
  db.exec(`
 CREATE TABLE IF NOT EXISTS plans(firm TEXT PRIMARY KEY,state TEXT,seats INTEGER,revision INTEGER);
 CREATE TABLE IF NOT EXISTS plan_events(firm TEXT,event TEXT,change TEXT,PRIMARY KEY(firm,event));
 CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,firm TEXT,name TEXT UNIQUE,role TEXT,salt TEXT,digest BLOB);
 CREATE TABLE IF NOT EXISTS invites(code TEXT PRIMARY KEY,firm TEXT,role TEXT,expires INTEGER);
 CREATE TABLE IF NOT EXISTS revisions(firm TEXT,job TEXT,version INTEGER,author TEXT,op TEXT,notes TEXT,created INTEGER,
 PRIMARY KEY(firm,job,version),UNIQUE(firm,author,op));
 CREATE TABLE IF NOT EXISTS decisions(firm TEXT,job TEXT,version INTEGER,reviewer TEXT,decision TEXT,comment TEXT,created INTEGER,
 PRIMARY KEY(firm,job,version),FOREIGN KEY(firm,job,version) REFERENCES revisions(firm,job,version));
 `);
  const sessions = new Map();
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  let backedUp = false;
  function checkpoint() {
    try {
      backup(db);
      backedUp = true;
    } catch {
      backedUp = false;
    }
  }
  checkpoint();
  function write(fn) {
    db.exec("BEGIN IMMEDIATE");
    let result;
    try {
      result = fn();
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    checkpoint();
    return result;
  }
  function plan(firm) {
    const current = get(
      "SELECT state,seats,revision FROM plans WHERE firm=?",
      firm,
    ) ?? { state: "Trial", seats: 3, revision: 0 };
    return {
      ...current,
      used: get("SELECT COUNT(*) AS n FROM users WHERE firm=?", firm).n,
    };
  }
  function writable(firm) {
    const current = plan(firm);
    requireThat(["Trial", "Active"].includes(current.state), 402);
    return current;
  }
  let attempts = [];
  async function account(action, data) {
    const { name, password, invite } = data;
    requireThat(
      typeof name === "string" &&
        /^[a-z0-9_.-]{3,48}$/.test(name) &&
        typeof password === "string" &&
        password.length >= 12 &&
        password.length <= 256,
    );
    attempts = attempts.filter((time) => time > Date.now() - 60000);
    requireThat(attempts.length < 24, 429);
    attempts.push(Date.now());
    let user = get("SELECT * FROM users WHERE name=?", name);
    const salt = user?.salt ?? secret();
    const digest = await derive(password, salt, 32);
    if (action === "register") {
      user = write(() => {
        requireThat(!get("SELECT id FROM users WHERE name=?", name), 409);
        let firm = randomUUID(),
          role = "owner";
        if (invite) {
          const token = hash(invite);
          const access = get(
            "SELECT * FROM invites WHERE code=? AND expires>?",
            token,
            Date.now(),
          );
          requireThat(access, 403);
          firm = access.firm;
          role = access.role;
          const current = writable(firm);
          requireThat(current.used < current.seats, 409);
          run("DELETE FROM invites WHERE code=?", token);
        }
        const id = randomUUID();
        run(
          "INSERT INTO users VALUES(?,?,?,?,?,?)",
          id,
          firm,
          name,
          role,
          salt,
          digest,
        );
        return { id, name, firm, role };
      });
    } else requireThat(user && timingSafeEqual(digest, user.digest), 401);
    const { id, firm, role } = user,
      token = secret();
    for (const [key, session] of sessions)
      if (session.expires <= Date.now()) sessions.delete(key);
    sessions.set(hash(token), {
      id,
      firm,
      role,
      name,
      expires: Date.now() + 8 * 3600000,
    });
    return { id, firm, role, name, token };
  }
  function operation(user, action, data) {
    const { id, firm, role } = user;
    const { job, version } = data;
    // Simulated billing only. A hosted deployment must replace this owner
    // action with authenticated provider events and reconciliation.
    if (action === "simulate") {
      requireThat(role === "owner", 403);
      const { event, state, seats } = data;
      requireThat(
        uuid(event) &&
          ["Active", "Past due", "Cancelled"].includes(state) &&
          Number.isSafeInteger(seats) &&
          seats <= 100,
      );
      const payload = JSON.stringify({ state, seats, version });
      const previous = get(
        "SELECT change FROM plan_events WHERE firm=? AND event=?",
        firm,
        event,
      );
      if (previous) {
        requireThat(previous.change === payload, 409);
        return plan(firm);
      }
      const current = plan(firm);
      requireThat(seats >= current.used && version === current.revision, 409);
      run("INSERT INTO plan_events VALUES(?,?,?)", firm, event, payload);
      run(
        "INSERT OR REPLACE INTO plans VALUES(?,?,?,?)",
        firm,
        state,
        seats,
        version + 1,
      );
      return plan(firm);
    }
    if (action === "invite") {
      const current = writable(firm);
      requireThat(current.used < current.seats, 409);
      requireThat(role === "owner", 403);
      requireThat(["inspector", "supervisor"].includes(data.role));
      const invite = secret();
      run(
        "INSERT INTO invites VALUES(?,?,?,?)",
        hash(invite),
        firm,
        data.role,
        Date.now() + 3600000,
      );
      return { invite };
    }
    if (action === "history") {
      const rows = db
        .prepare(
          `SELECT r.job,r.version,r.author,r.created,u.name,d.decision,d.comment,v.name AS reviewer,
     json_extract(r.notes,'$.address') AS address FROM revisions r JOIN users u ON u.id=r.author
     LEFT JOIN decisions d ON d.firm=r.firm AND d.job=r.job AND d.version=r.version LEFT JOIN users v ON v.id=d.reviewer
     WHERE r.firm=? ORDER BY r.created DESC,r.version DESC`,
        )
        .all(firm);
      return { rows, plan: plan(firm) };
    }
    requireThat(uuid(job) && Number.isSafeInteger(version) && version >= 0);
    if (action === "read") {
      const row = get(
        "SELECT notes FROM revisions WHERE firm=? AND job=? AND version=?",
        firm,
        job,
        version,
      );
      requireThat(row, 404);
      return { notes: JSON.parse(row.notes) };
    }
    const latest = get(
      "SELECT version,author FROM revisions WHERE firm=? AND job=? ORDER BY version DESC LIMIT 1",
      firm,
      job,
    );
    if (action === "submit") {
      requireThat(uuid(data.op));
      let notes;
      try {
        notes = JSON.stringify(reviewNotes(data.notes));
      } catch {
        requireThat(false, 422);
      }
      const retry = get(
        "SELECT job,version,notes FROM revisions WHERE firm=? AND author=? AND op=?",
        firm,
        id,
        data.op,
      );
      if (retry) {
        requireThat(
          retry.job === job &&
            retry.version === version + 1 &&
            retry.notes === notes,
          409,
        );
        return { version: retry.version };
      }
      writable(firm);
      requireThat((latest?.version ?? 0) === version, 409);
      run(
        "INSERT INTO revisions VALUES(?,?,?,?,?,?,?)",
        firm,
        job,
        version + 1,
        id,
        data.op,
        notes,
        Date.now(),
      );
      return { version: version + 1 };
    }
    requireThat(action === "decide", 404);
    writable(firm);
    requireThat(role === "owner" || role === "supervisor", 403);
    requireThat(latest && latest.version === version, 409);
    requireThat(latest.author !== id, 403);
    requireThat(
      ["Approved", "Returned"].includes(data.decision) &&
        typeof data.comment === "string" &&
        data.comment.length <= 2000,
    );
    requireThat(
      !get(
        "SELECT 1 FROM decisions WHERE firm=? AND job=? AND version=?",
        firm,
        job,
        version,
      ),
      409,
    );
    run(
      "INSERT INTO decisions VALUES(?,?,?,?,?,?,?)",
      firm,
      job,
      version,
      id,
      data.decision,
      data.comment,
      Date.now(),
    );
    return {};
  }
  async function api(req, res) {
    try {
      requireThat(
        req.method === "POST" &&
          req.headers["content-type"] === "application/json",
        415,
      );
      const chunks = [];
      let length = 0;
      for await (const chunk of req) {
        length += chunk.length;
        requireThat(length <= 4000000, 413);
        chunks.push(chunk);
      }
      const action = req.url.slice(5),
        data = JSON.parse(Buffer.concat(chunks));
      requireThat(data && typeof data === "object");
      let result;
      if (["login", "register"].includes(action))
        result = await account(action, data);
      else {
        const key = hash(
          req.headers.authorization?.replace(/^Bearer /, "") || "",
        );
        const user = sessions.get(key);
        requireThat(user && user.expires > Date.now(), 401);
        if (action === "logout") {
          sessions.delete(key);
          result = {};
        } else if (["read", "history"].includes(action))
          result = operation(user, action, data);
        else result = write(() => operation(user, action, data));
      }
      res
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify({ ...result, backedUp }));
    } catch (error) {
      res
        .writeHead(error.status ?? (error instanceof SyntaxError ? 400 : 500))
        .end();
    }
  }
  return { api, close: () => db.close() };
}
module.exports = { teamService };
