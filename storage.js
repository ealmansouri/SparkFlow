"use strict";
class RevisionConflict extends Error {}
const records = (() => {
  let db;
  const open = () =>
    new Promise((resolve, reject) => {
      const request = indexedDB.open("sparkflow-local", 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore("inspections", { keyPath: "id" });
      request.onsuccess = () => {
        db = request.result;
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  function transact(mode, operation) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction("inspections", mode);
      let result, failure;
      function abort(error) {
        failure = error;
        tx.abort();
      }
      tx.oncomplete = () => resolve(result?.result);
      tx.onabort = () => reject(failure || tx.error || new Error("Write aborted"));
      try {
        result = operation(tx.objectStore("inspections"), abort);
      } catch (error) {
        // A synchronous failure must also roll back previously queued adds.
        abort(error);
      }
    });
  }
  // Check revisions inside the write transaction so two tabs cannot silently overwrite work.
  function save(record, remove = false) {
    const next = structuredClone(record);
    const expected = next.revision;
    next.revision++;
    return transact("readwrite", (store, abort) => {
      const request = store.get(next.id);
      request.onsuccess = () => {
        if ((request.result?.revision ?? 0) !== expected)
          return abort(new RevisionConflict("Conflicting edit"));
        if (remove) store.delete(next.id);
        else store.put(next);
      };
    }).then(() => {
      record.revision = next.revision;
    });
  }
  return {
    open,
    save,
    all: () => transact("readonly", (store) => store.getAll()),
    addMany: (items) =>
      transact("readwrite", (store) => {
        for (const item of items) store.add(item);
      }),
  };
})();
