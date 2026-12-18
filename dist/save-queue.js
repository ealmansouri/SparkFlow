"use strict";
// Only one inspection can be active. Navigation waits for drain().
function createSaveQueue(write, journal, events) {
    let tail = Promise.resolve(), generation = 0, dirty = false;
    function save(record) {
        const ticket = ++generation;
        dirty = true;
        const protectedEdit = journal.capture(record);
        events.saving(protectedEdit);
        tail = tail.then(async () => {
            // Skip superseded writes that haven't started yet.
            if (ticket !== generation)
                return;
            try {
                await write(record);
            }
            catch (error) {
                if (ticket === generation)
                    events.failed(error, protectedEdit);
                return;
            }
            if (ticket !== generation)
                return;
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
