// Only one inspection can be active. Navigation waits for drain().
function createSaveQueue<T>(
  write: (record: T) => Promise<void>,
  journal: { capture(record: T): boolean; clear(): void },
  events: {
    saving(protectedEdit: boolean): void;
    saved(): void;
    failed(error: unknown, protectedEdit: boolean): void;
  },
) {
  let tail = Promise.resolve(),
    generation = 0,
    dirty = false;
  function save(record: T) {
    const ticket = ++generation;
    dirty = true;
    const protectedEdit = journal.capture(record);
    events.saving(protectedEdit);
    tail = tail.then(async () => {
      // Skip superseded writes that haven't started yet.
      if (ticket !== generation) return;
      try {
        await write(record);
      } catch (error) {
        if (ticket === generation) events.failed(error, protectedEdit);
        return;
      }
      if (ticket !== generation) return;
      journal.clear();
      dirty = false;
      events.saved();
    });
    return tail;
  }
  async function drain() {
    let pending;
    do {
      pending = tail;
      await pending;
    } while (pending !== tail);
  }
  return {
    save,
    drain,
    get dirty() {
      return dirty;
    },
  };
}
