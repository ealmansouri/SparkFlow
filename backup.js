"use strict";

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
