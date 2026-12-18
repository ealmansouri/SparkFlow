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
    r.circuits = source.circuits.map((c) => pick({ ...circuit }, c));
    r.findings = source.findings.map((f) => pick({ ...finding }, f));
    r.revision = 1;
    return r;
  });
}
