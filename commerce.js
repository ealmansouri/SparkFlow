"use strict";
function commercialControls(r) {
  const docs = r.offers || [];
  return `<details class="business" ${documentType.startsWith("Q") || documentType.startsWith("I") ? "open" : ""}><summary>Quotations &amp; invoices · ${docs.length}</summary>
  <p>Work and prices come from Observations. Note-only entries are excluded. All amounts are final GBP prices. No VAT breakdown.</p>
  <div class="grid">${field("supplier", "Business name, address and contact", "area")}${field("terms", "Validity, payment terms and details", "area")}</div>
  ${button("quote", "Create quotation", "file-plus", "primary")}
  ${docs
    .map(
      (
        q,
        i,
      ) => `<div class="catalog-row"><div><strong>${q.archived ? "Reference copy · " : ""}Q-${esc(q.reference)}</strong>
    <p>${money(offerTotal(q.lines))} · ${q.paid ? "Paid" : q.invoice ? "Invoiced" : q.accepted ? "Accepted" : "Quoted"} · ${dateText(q.issued)}</p></div><div class="actions">
    ${button("document", "Quotation", "file-text", "", "Q" + i)}
    ${q.invoice ? button("document", "Invoice", "receipt", "", "I" + i) : ""}
    ${q.archived || q.paid ? "" : button("advance", q.invoice ? "Record payment" : q.accepted ? "Create invoice" : "Record acceptance", "check", "", i)}</div></div>`,
    )
    .join("")}</details>`;
}
function businessPaper(r) {
  const invoice = documentType.startsWith("I"),
    q = r.offers[Number(documentType.slice(1))];
  return `<div class="letter"><div class="mast"><strong>SPARKFLOW / ${q.archived ? "REFERENCE COPY" : "REMEDIAL WORKS"}</strong>
    <h2>${invoice ? "Invoice" : "Quotation"}</h2><b>${invoice ? "INV" : "Q"}-${esc(q.reference)}</b> · ${dateText(invoice ? q.invoice : q.issued)}</div>
    <div class="parties"><div><small>FROM</small><p>${esc(q.supplier)}</p></div><div><small>TO</small><p>${esc(q.client)}<br>${esc(q.site)}</p></div></div>
    ${invoice ? "<p>Quotation Q-" + esc(q.reference) + " · Acceptance recorded " + dateText(q.accepted) + "</p>" : ""}
    <table><thead><tr><th>Work</th><th>Amount</th></tr></thead><tbody>${q.lines.map((line) => "<tr><td>" + esc(line.work) + "</td><td>" + money(line.amount) + "</td></tr>").join("")}</tbody></table>
    <h3>Total · ${money(offerTotal(q.lines))}</h3>
    ${invoice && q.paid ? "<p>Paid · " + dateText(q.paid) + "</p>" : ""}
    <h3>Terms</h3><p>${esc(q.terms)}</p></div>`;
}
async function commercialAction(action, index) {
  if (action === "quote") {
    const { client, address, postcode, supplier, terms } = active;
    if (![client, address, postcode, supplier, terms].every((v) => v?.trim()))
      return alert(
        "Complete client, address, postcode, business details and terms first.",
      );
    let lines;
    try {
      lines = quoteLines(active.findings);
    } catch (error) {
      return alert(error.message);
    }
    if (
      !(await confirmAction(
        "Save a fixed quotation for " +
          money(offerTotal(lines)) +
          " covering " +
          lines.length +
          " work items?",
        "Create",
      ))
    )
      return;
    const docs = (active.offers ??= []);
    docs.push({
      reference: crypto.randomUUID().slice(0, 13).toUpperCase(),
      issued: dateKey(),
      supplier,
      terms,
      client,
      site: address + ", " + postcode,
      lines,
      accepted: "",
      invoice: "",
      paid: "",
      archived: false,
    });
    documentType = "Q" + (docs.length - 1);
  } else {
    const q = active.offers[index];
    if (q.archived || q.paid) return;
    const [key, question] = q.invoice
      ? ["paid", "Has payment been received?"]
      : q.accepted
        ? ["invoice", "Create one invoice from this accepted quotation?"]
        : ["accepted", "Has the customer accepted this exact quotation?"];
    if (
      !(await confirmAction(
        question + " " + money(offerTotal(q.lines)),
        "Confirm",
      ))
    )
      return;
    q[key] = dateKey();
    documentType = (q.invoice ? "I" : "Q") + index;
  }
  changed();
  edit();
}
function sales() {
  page = "sales";
  active = null;
  const docs = items
    .flatMap((r) =>
      (r.offers || []).map((q, i) => ({ r, q, i, total: offerTotal(q.lines) })),
    )
    .filter((d) => !d.q.archived)
    .sort((a, b) =>
      (b.q.invoice || b.q.issued).localeCompare(a.q.invoice || a.q.issued),
    );
  const sum = (include) =>
    money(
      docs.filter((d) => include(d.q)).reduce((total, d) => total + d.total, 0),
    );
  show(
    "Sales",
    heading(
      "Sales",
      "Local quotations and invoices. Reference copies are excluded.",
    ) +
      `<div class="balance"><div>Awaiting acceptance<b>${sum((q) => !q.accepted)}</b></div><div>To invoice<b>${sum((q) => q.accepted && !q.invoice)}</b></div><div>Unpaid<b>${sum((q) => q.invoice && !q.paid)}</b></div></div>
    <article class="editor">${
      docs
        .map(
          ({
            r,
            q,
            i,
            total,
          }) => `<div class="catalog-row"><div><strong>${esc(q.client)} · ${money(total)}</strong>
    <p>${q.invoice ? "INV" : "Q"}-${esc(q.reference)} · ${q.paid ? "Paid" : q.invoice ? "Outstanding" : q.accepted ? "Accepted" : "Quoted"}</p><small>${esc(q.site)}</small></div>
    ${button("sale", q.invoice ? "View invoice" : "View quotation", "arrow-right", "", r.id + "|" + i)}</div>`,
        )
        .join("") ||
      "<p>Create a quotation from the Review step of an inspection.</p>"
    }</article>`,
  );
}
