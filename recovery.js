"use strict";

// Write synchronously before queuing IndexedDB work. Each document owns one
// slot because navigation is blocked while the current inspection is dirty.
const journal = (() => {
  const prefix = "sparkflow:pending:v1:";
  const slot = prefix + crypto.randomUUID();
  let ready = false;

  function capture(record) {
    if (!ready) return false;
    try {
      const entry = { copyId: crypto.randomUUID(), record };
      localStorage.setItem(slot, JSON.stringify(entry));
      return true;
    } catch {
      return false;
    }
  }

  function clear() {
    try {
      localStorage.removeItem(slot);
    } catch {
      // The committed inspection remains safe. Recheck on startup.
    }
  }

  async function recover(key, items, schema) {
    const raw = localStorage.getItem(key);
    if (!raw) return false;
    const { copyId, record } = JSON.parse(raw);
    if (
      typeof copyId !== "string" ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(copyId) ||
      copyId === record.id
    )
      throw Error("Invalid recovery ID");
    const [draft] = restore({ sparkflow: 1, items: [record] }, schema);
    // A close can occur between transaction completion and journal cleanup.
    const committed = items.find(
      (item) =>
        item.id === record.id &&
        item.revision > record.revision &&
        JSON.stringify({ ...item, revision: record.revision }) ===
          JSON.stringify(record),
    );
    const needed = !committed && !items.some((item) => item.id === copyId);
    if (needed) {
      draft.id = copyId;
      await records.addMany([draft]);
      recoveredIds.add(copyId);
      items.push(draft);
    }
    localStorage.removeItem(key);
    return needed;
  }

  async function start(items, schema) {
    const result = { count: 0, failed: false };
    try {
      // Hold our lock until the document is destroyed. Other tabs skip live
      // editors, and only one reopening tab can recover a given slot.
      await new Promise((resolve, reject) => {
        navigator.locks
          .request(slot, () => {
            resolve();
            return new Promise(() => {});
          })
          .catch(reject);
      });
      ready = true;
      for (const key of Object.keys(localStorage).filter((k) =>
        k.startsWith(prefix),
      )) {
        try {
          await navigator.locks.request(
            key,
            { ifAvailable: true },
            async (lock) => {
              if (lock && (await recover(key, items, schema))) result.count++;
            },
          );
        } catch {
          result.failed = true;
        }
      }
    } catch {
      result.failed = true;
    }
    return result;
  }

  const recoveredIds = new Set();
  return { start, capture, clear, recoveredIds };
})();
