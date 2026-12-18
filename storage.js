"use strict";
class RevisionConflict extends Error {}
const records = (() => {
  let db;
  const open = (blocked) =>
    new Promise((resolve, reject) => {
      const request = indexedDB.open("sparkflow-local", 2);
      request.onblocked = blocked;
      request.onupgradeneeded = (event) => {
        if (event.oldVersion < 1)
          request.result.createObjectStore("inspections", { keyPath: "id" });
        request.result.createObjectStore("catalog", { keyPath: "id" });
      };
      request.onsuccess = () => {
        db = request.result;
        db.onversionchange = () => db.close();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  function transact(mode, operation, stores = ["inspections"]) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      let result, failure;
      function abort(error) {
        failure = error;
        tx.abort();
      }
      tx.oncomplete = () => resolve(result?.result);
      tx.onabort = () =>
        reject(failure || tx.error || new Error("Write aborted"));
      try {
        result = operation(tx.objectStore(stores[0]), abort, tx);
      } catch (error) {
        // A synchronous failure must also roll back previously queued adds.
        abort(error);
      }
    });
  }
  // Check revisions inside the write transaction so two tabs cannot silently overwrite work.
  function save(record, remove = false, table = "inspections") {
    const next = structuredClone(record);
    const expected = next.revision;
    next.revision++;
    return transact(
      "readwrite",
      (store, abort) => {
        const request = store.get(next.id);
        request.onsuccess = () => {
          if ((request.result?.revision ?? 0) !== expected)
            return abort(new RevisionConflict("Conflicting edit"));
          if (table === "catalog" && next.kind === "property" && !remove) {
            const owner = store.get(next.customerId);
            owner.onsuccess = () => {
              if (owner.result?.kind !== "customer")
                return abort(new RevisionConflict("Customer no longer exists"));
              store.put(next);
            };
          } else if (
            table === "catalog" &&
            next.kind === "customer" &&
            remove
          ) {
            const rows = store.getAll();
            rows.onsuccess = () => {
              if (rows.result.some((row) => row.customerId === next.id))
                return abort(new RevisionConflict("Property still linked"));
              store.delete(next.id);
            };
          } else if (remove) store.delete(next.id);
          else store.put(next);
        };
      },
      [table],
    ).then(() => {
      record.revision = next.revision;
    });
  }
  return {
    open,
    save,
    all: () => transact("readonly", (store) => store.getAll()),
    catalog: () => transact("readonly", (store) => store.getAll(), ["catalog"]),
    async snapshot() {
      let inspections, entries;
      await transact(
        "readonly",
        (store, abort, tx) => {
          inspections = store.getAll();
          entries = tx.objectStore("catalog").getAll();
        },
        ["inspections", "catalog"],
      );
      return {
        sparkflow: 2,
        items: inspections.result,
        catalog: entries.result,
      };
    },
    addMany: (items, entries = []) =>
      transact(
        "readwrite",
        (store, abort, tx) => {
          for (const item of items) store.add(item);
          for (const entry of entries) tx.objectStore("catalog").add(entry);
        },
        ["inspections", "catalog"],
      ),
  };
})();
