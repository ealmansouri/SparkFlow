const {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} = require("node:crypto");
const {
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  existsSync,
} = require("node:fs");
const { join } = require("node:path");
const { DatabaseSync } = require("node:sqlite");

// Local pilot. Keep a copy of the key apart from the machine before relying on recovery.
function vault(folder) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const keyPath = join(folder, "backup.key");
  if (
    !existsSync(join(folder, "team.sqlite")) &&
    (existsSync(join(folder, "team.enc")) ||
      existsSync(join(folder, "previous.enc")))
  )
    throw Error(
      "Database missing. Restore a backup into team.sqlite before starting.",
    );
  if (!existsSync(keyPath)) {
    if (existsSync(join(folder, "team.sqlite")))
      throw Error("Restore backup.key before reopening the team database");
    writeFileSync(keyPath, randomBytes(32), { flag: "wx", mode: 0o600 });
  }
  const key = readFileSync(keyPath);
  const current = join(folder, "team.enc");
  return (db) => {
    const iv = randomBytes(12),
      cipher = createCipheriv("aes-256-gcm", key, iv);
    const body = Buffer.concat([cipher.update(db.serialize()), cipher.final()]);
    writeFileSync(
      current + ".tmp",
      Buffer.concat([iv, cipher.getAuthTag(), body]),
      { mode: 0o600 },
    );
    if (existsSync(current)) renameSync(current, join(folder, "previous.enc"));
    renameSync(current + ".tmp", current);
  };
}
function restoreTo(source, keyPath, destination) {
  const bytes = readFileSync(source);
  const cipher = createDecipheriv(
    "aes-256-gcm",
    readFileSync(keyPath),
    bytes.subarray(0, 12),
  );
  cipher.setAuthTag(bytes.subarray(12, 28));
  const data = Buffer.concat([
    cipher.update(bytes.subarray(28)),
    cipher.final(),
  ]);
  const check = new DatabaseSync(":memory:");
  try {
    check.deserialize(data);
    if (check.prepare("PRAGMA integrity_check").get().integrity_check !== "ok")
      throw Error("Integrity check failed");
    check.prepare("SELECT COUNT(*) FROM revisions").get();
    writeFileSync(destination, data, { mode: 0o600, flag: "wx" });
  } finally {
    check.close();
  }
}
if (require.main === module) restoreTo(...process.argv.slice(2));
module.exports = { vault, restoreTo };
