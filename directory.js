"use strict";
const entryLabels = {
  customer: "customer",
  property: "property",
  template: "observation",
  price: "price",
};
const entriesOf = (kind) => catalog.filter((row) => row.kind === kind);
const customerName = (id) => catalog.find((row) => row.id === id)?.name || "";
function entryTitle(row) {
  return row.name || row.address || row.title || row.work;
}
function entrySummary(row) {
  switch (row.kind) {
    case "customer":
      return [row.email, row.phone].filter(Boolean).join(" · ");
    case "property":
      return row.postcode + " · " + customerName(row.customerId);
    default:
      return [
        row.note,
        row.kind === "template" ? row.work : "",
        row.cost && money(pence(row.cost)),
      ]
        .filter(Boolean)
        .join(" · ");
  }
}
function renderEntries(kind) {
  const title = {
    customer: "Contact list",
    property: "Saved properties",
    template: "Observation library",
    price: "Price book",
  }[kind];
  const empty = {
    customer:
      "Add a customer to keep their contact details with their properties.",
    property: "Link an address to a customer to start repeat visits from here.",
    template:
      "Save a frequently used observation with its suggested work and price.",
    price: "Save a job and its price to reuse it in future estimates.",
  }[kind];
  const rows = entriesOf(kind);
  return (
    `<article class="editor catalog"><div class="heading"><h2 class="chapter">${title} <small>${rows.length}</small></h2>` +
    button(
      "create-entry",
      "Add " + entryLabels[kind],
      "plus",
      "primary",
      kind,
    ) +
    "</div>" +
    (rows
      .map(
        (row) =>
          '<div class="catalog-row"><div><strong>' +
          esc(entryTitle(row)) +
          "</strong><p>" +
          esc(entrySummary(row)) +
          '</p></div><div class="actions">' +
          (kind === "property"
            ? button("visit", "New inspection", "plus", "", row.id)
            : "") +
          button("edit-entry", "Edit", "pencil", "", row.id) +
          button("delete-entry", "Delete", "trash-2", "link danger", row.id) +
          "</div></div>",
      )
      .join("") || `<p>${empty}</p>`) +
    "</article>"
  );
}
function directory() {
  active = null;
  if (page === "directory")
    show(
      "Customers",
      heading(
        "Customers",
        "Manage contact details and link properties to customers.",
      ) +
        renderEntries("customer") +
        renderEntries("property"),
    );
  else
    show(
      "Library",
      heading(
        "Library",
        "Reuse wording and prices. Changes apply to future selections only.",
      ) +
        renderEntries("template") +
        renderEntries("price"),
    );
}
function entryForm(kind, row = {}) {
  if (kind === "property" && !entriesOf("customer").length)
    return alert("Add a customer in Customers first.");
  const input = (key, label, optional = false, type = "text") =>
    "<label>" +
    label +
    '<input name="' +
    key +
    '" type="' +
    type +
    '" ' +
    (optional ? "" : "required") +
    ' value="' +
    esc(row[key] ?? "") +
    '" ' +
    (key === "cost" ? 'inputmode="decimal"' : "") +
    "></label>";
  let fields;
  if (kind === "customer")
    fields =
      input("name", "Customer name") +
      input("email", "Email (optional)", true, "email") +
      input("phone", "Phone (optional)", true, "tel");
  if (kind === "property")
    fields =
      input("address", "Property address") +
      input("postcode", "Postcode") +
      '<label>Customer<select name="customerId" required><option value="">Choose customer</option>' +
      entriesOf("customer")
        .map(
          (c) =>
            '<option value="' +
            c.id +
            '" ' +
            (row.customerId === c.id ? "selected" : "") +
            ">" +
            esc(c.name) +
            "</option>",
        )
        .join("") +
      "</select></label>";
  if (kind === "price" || kind === "template") {
    const optional = kind === "template";
    fields =
      (optional
        ? input("title", "Short title") +
          '<label>Observation<textarea name="note" required>' +
          esc(row.note ?? "") +
          "</textarea></label>"
        : "") +
      input("work", "Remedial work", optional) +
      input("cost", "Price (£)", optional);
  }
  modal.onclose = null;
  modal.innerHTML =
    '<form class="entry-form"><h2>' +
    (row.id ? "Edit " : "Add ") +
    entryLabels[kind] +
    "</h2>" +
    fields +
    '<span role="alert" class="error"></span><div class="line"><button type="button">Cancel</button><button class="primary">Save</button></div></form>';
  const form = modal.querySelector("form");
  form.querySelector("button").onclick = () => modal.close();
  modal.oncancel = (e) => {
    if (form.inert) e.preventDefault();
  };
  modal.showModal();
  form.onsubmit = async (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    form.inert = true;
    try {
      const entry = parseEntry(
        { ...values, kind },
        row.id ?? crypto.randomUUID(),
        row.revision ?? 0,
      );
      await records.save(entry, false, "catalog");
      catalog = catalog.filter((c) => c.id !== entry.id).concat(entry);
      modal.close();
      refreshEntries();
    } catch (error) {
      form.querySelector(".error").textContent =
        error instanceof RevisionConflict
          ? "Changed in another tab. Copy your edits before reloading."
          : "Could not save. " + error.message;
    } finally {
      form.inert = false;
    }
  };
}
function refreshEntries() {
  setStatus("Saved locally");
  if (page === "properties") list();
  else directory();
}
async function deleteEntry(row) {
  if (
    row.kind === "customer" &&
    entriesOf("property").some((site) => site.customerId === row.id)
  )
    return alert("Reassign or delete linked properties first.");
  if (
    !(await confirmAction(
      "Delete " + entryTitle(row) + "? Existing inspections will be kept.",
      "Delete",
    ))
  )
    return;
  $("main").inert = $("aside").inert = true;
  try {
    await records.save(row, true, "catalog");
    catalog = catalog.filter((c) => c.id !== row.id);
    refreshEntries();
  } finally {
    $("main").inert = $("aside").inert = false;
  }
}
function libraryPicker() {
  return ["template", "price"]
    .map((kind) => {
      const rows = entriesOf(kind);
      if (!rows.length) return "";
      return (
        '<div class="actions"><label>' +
        (kind === "template" ? "Saved observation" : "Price book") +
        '<select id="' +
        kind +
        '">' +
        rows
          .map(
            (row) =>
              '<option value="' +
              row.id +
              '">' +
              esc(
                entryTitle(row) +
                  (row.cost ? " · " + money(pence(row.cost)) : ""),
              ) +
              "</option>",
          )
          .join("") +
        "</select></label>" +
        button("use-entry", "Add to inspection", "plus", "", kind) +
        "</div>"
      );
    })
    .join("");
}
