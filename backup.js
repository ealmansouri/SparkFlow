"use strict";
const dateKey = (d = new Date()) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
const circuit = { name: "", result: "" },
  finding = { note: "", work: "", cost: "" };
function blank() {
  return {
    id: crypto.randomUUID(),
    revision: 0,
    updated: Date.now(),
    status: "Draft",
    address: "",
    postcode: "",
    client: "",
    inspector: "",
    date: dateKey(),
    next: "",
    scope: "",
    summary: "",
    circuits: [],
    findings: [],
  };
}
const measurements = {
  location: "Location / description",
  protection: "Protective device",
  rating: "Rating (A)",
  continuity: "Continuity (Ω)",
  insulation: "Insulation resistance (MΩ)",
  impedance: "Loop impedance (Ω)",
  trip: "RCD trip time (ms)",
};
function checkPhotoBudget(rows) {
  let size = 0;
  for (const row of rows) {
    if (row.photo === undefined) continue;
    if (
      typeof row.photo !== "string" ||
      (size += row.photo.length) > 2000000 ||
      !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(row.photo)
    )
      throw Error("Invalid photo");
  }
}

function validDate(d) {
  return (
    d === "" ||
    (/^\d{4}-\d\d-\d\d$/.test(d) && dateKey(new Date(d + "T12:00:00")) === d)
  );
}
// Copy only editable fields. Never trust imported IDs, revisions or review flags.
function restore(data, { blank, circuit, finding }) {
  if (data.sparkflow !== 1 || !Array.isArray(data.items)) throw Error();
  function pick(template, source) {
    for (const k of Object.keys(template)) {
      if (typeof template[k] !== "string" || ["id", "status"].includes(k))
        continue;
      if (typeof source[k] !== "string") throw Error();
      template[k] = source[k];
    }
    return template;
  }
  return data.items.map((source) => {
    if (!Array.isArray(source?.circuits) || !Array.isArray(source.findings))
      throw Error("Invalid inspection entries");
    const r = pick(blank(), source);
    if (!validDate(r.date) || !validDate(r.next)) throw Error();
    function optionalFields(template, input, keys) {
      const out = pick({ ...template }, input);
      for (const key of keys)
        if (key in input) {
          if (typeof input[key] !== "string") throw Error("Invalid field");
          out[key] = input[key];
        }
      return out;
    }
    checkPhotoBudget(source.findings);
    r.circuits = source.circuits.map((c) =>
      optionalFields(circuit, c, Object.keys(measurements)),
    );
    r.findings = source.findings.map((f) =>
      optionalFields(finding, f, ["photo", "caption"]),
    );
    for (const key of ["supplier", "terms"])
      if (key in source) {
        if (typeof source[key] !== "string") throw Error();
        r[key] = source[key];
      }
    if ("offers" in source) r.offers = archivedOffers(source.offers, validDate);
    r.revision = 1;
    return r;
  });
}

// Shared service accepts inspection notes only, never account data, billing
// information, approvals or review flags supplied by a client.
function reviewNotes(input) {
  const {
    address,
    postcode,
    client,
    inspector,
    date,
    next,
    scope,
    summary,
    circuits,
    findings,
  } = input;
  const [record] = restore(
    {
      sparkflow: 1,
      items: [
        {
          address,
          postcode,
          client,
          inspector,
          date,
          next,
          scope,
          summary,
          circuits,
          findings,
        },
      ],
    },
    { blank, circuit, finding },
  );
  if (
    ![address, postcode, client, inspector, date, scope, summary].every((v) =>
      v.trim(),
    )
  )
    throw Error("Incomplete inspection");
  const { id, revision, updated, status, ...notes } = record;
  return notes;
}
if (typeof module !== "undefined") module.exports = { reviewNotes };
