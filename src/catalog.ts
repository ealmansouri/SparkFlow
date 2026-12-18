type Entry = { id: string; revision: number } & (
  | { kind: "customer"; name: string; email: string; phone: string }
  | { kind: "property"; address: string; postcode: string; customerId: string }
  | {
      kind: "template";
      title: string;
      note: string;
      work: string;
      cost: string;
    }
  | { kind: "price"; work: string; cost: string }
);

function pence(value: string) {
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value)) return null;
  const [pounds, fraction = ""] = value.split(".");
  return Number(pounds) * 100 + Number(fraction.padEnd(2, "0"));
}

function parseEntry(input: unknown, id: string, revision: number): Entry {
  if (!input || typeof input !== "object") throw Error("Invalid entry");
  const data = input as Record<string, unknown>;
  function read(key: string, optional = false) {
    const value = data[key];
    if (typeof value !== "string" || (!optional && !value.trim()))
      throw Error("Check " + key);
    return value.trim();
  }
  const kind = data.kind;
  if (kind === "customer")
    return {
      kind,
      id,
      revision,
      name: read("name"),
      email: read("email", true),
      phone: read("phone", true),
    };
  if (kind === "property")
    return {
      kind,
      id,
      revision,
      address: read("address"),
      postcode: read("postcode"),
      customerId: read("customerId"),
    };
  if (kind === "template" || kind === "price") {
    const optional = kind === "template";
    const work = read("work", optional),
      cost = read("cost", optional);
    const amount = pence(cost);
    if (cost && (amount === null || !work))
      throw Error("Enter work and a valid price, e.g. 45.50");
    const fields = {
      id,
      revision,
      work,
      cost: amount === null ? "" : (amount / 100).toFixed(2),
    };
    return kind === "price"
      ? { ...fields, kind }
      : { ...fields, kind, title: read("title"), note: read("note") };
  }
  throw Error("Unknown entry type");
}

// Remap links within this backup only. Never attach imported sites to existing customers.
function copyCatalog(source: unknown): Entry[] {
  if (!Array.isArray(source)) throw Error("Missing catalog");
  const customers = new Map<string, string>(),
    ids = new Set<string>();
  const entries = source.map((row) => {
    if (typeof row?.id !== "string" || !row.id || ids.has(row.id))
      throw Error("Invalid ID");
    ids.add(row.id);
    const entry = parseEntry(row, crypto.randomUUID(), 1);
    if (entry.kind === "customer") customers.set(row.id, entry.id);
    return entry;
  });
  for (const entry of entries)
    if (entry.kind === "property") {
      const owner = customers.get(entry.customerId);
      if (!owner) throw Error("Unknown customer");
      entry.customerId = owner;
    }
  return entries;
}
