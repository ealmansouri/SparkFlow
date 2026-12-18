"use strict";
const $ = (selector) => document.querySelector(selector);
const screenRoot = $("#screen"),
  modal = $("#modal");
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const icon = (name) => `<i data-lucide="${name}"></i>`;
const button = (action, label, symbol = "", style = "", value = "") =>
  `<button class="${style}" data-action="${action}" data-value="${esc(value)}">${symbol ? icon(symbol) : ""}${esc(label)}</button>`;
const icons = () => window.lucide?.createIcons();
const dateText = (d) =>
  d
    ? new Date(d + "T12:00:00").toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "—";
const money = (pence) =>
  new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(
    pence / 100,
  );
const statuses = ["Draft", "In review", "Reviewed"];
const steps = ["Site details", "Circuits", "Observations", "Review"];
let catalog = [];
let items = [],
  active = null,
  page = "list",
  step = 0,
  query = "",
  filter = "All",
  documentType = "Report";
const examples = [
  ["28 Richmond Road", "Bristol", "BS6 5EN", "Avon Lettings", 0],
  ["6 Orchard Close", "Bath", "BA1 4AE", "Hannah Reed", 1],
  ["14 Kingsway", "Bristol", "BS15 8BH", "Westgate Homes", 0],
  ["9 Park Place", "Bath", "BA1 2TX", "Oliver Smith", 2],
  ["32 Queen Square", "Bristol", "BS1 4ND", "Avon Lettings", 2],
].map(([address, town, postcode, client, status], index) => {
  const d = new Date();
  d.setDate(d.getDate() - index);
  return {
    ...blank(),
    address: address + ", " + town,
    postcode,
    client,
    status: statuses[status],
    date: dateKey(d),
    inspector: "Sam Taylor",
    sample: true,
    scope: "Example domestic inspection",
    summary: "Sample record for exploring the workspace.",
  };
});
function setStatus(message, error = false) {
  $("#saved").className = error ? "error" : "";
  $("#saved").textContent = message;
}
const saves = createSaveQueue((record) => records.save(record), journal, {
  saving(protectedEdit) {
    setStatus(
      protectedEdit ? "Saving…" : "Saving · recovery unavailable",
      !protectedEdit,
    );
  },
  saved() {
    $("#recovery").hidden = true;
    setStatus("Saved locally");
  },
  failed(error, protectedEdit) {
    const conflict = error instanceof RevisionConflict;
    setStatus(conflict ? "Edit conflict" : "Save failed", true);
    $("#recovery p").textContent =
      (conflict
        ? "Another tab changed or deleted this inspection."
        : "Check browser storage and retry.") +
      (protectedEdit
        ? " A temporary copy is stored in this browser. Close this tab and reopen SparkFlow to recover a separate draft."
        : " Automatic recovery unavailable. Download the draft before leaving.");
    $("#recovery").hidden = false;
  },
});
function persist() {
  return saves.save(active);
}
window.addEventListener("beforeunload", (event) => {
  if (saves.dirty) {
    event.preventDefault();
    event.returnValue = true;
  }
});
function changed() {
  active.updated = Date.now();
  active.status = "Draft";
  if ($("#badge")) $("#badge").innerHTML = badge(active);
  persist();
}
function badge(r) {
  return `<span class="pill p${statuses.indexOf(r.status)}">${esc(r.status)}</span>`;
}
function show(title, content) {
  $("#trail").innerHTML = `Workspace <span> / </span> ${esc(title)}`;
  for (const b of document.querySelectorAll("nav button"))
    b.classList.toggle(
      "selected",
      b.dataset.action === (page === "edit" ? "list" : page),
    );
  screenRoot.innerHTML = content;
  icons();
  window.scrollTo(0, 0);
}
function heading(title, sub, actions = "") {
  return `<div class="heading"><div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div>${actions}</div>`;
}
function list() {
  active = null;
  const props = page === "properties";
  const data = items.length ? items : examples;
  const counts = statuses.map((s) => data.filter((r) => r.status === s).length);
  show(
    props ? "Properties" : "Inspections",
    heading(
      props ? "Properties" : "Inspections",
      props
        ? "Reuse saved site details for a new inspection."
        : "Manage your electrical inspection reports.",
      button("new", "New inspection", "plus", "primary"),
    ) +
      (props ? "" : overview()) +
      (props ? renderEntries("property") + "<h2>Previous visits</h2>" : "") +
      (items.length
        ? ""
        : `<div class="notice">${icon("info")} Sample workspace · Example records disappear when you add your first inspection.</div>`) +
      (props
        ? ""
        : `<div class="stats">${statuses
            .map(
              (
                s,
                i,
              ) => `<button class="stat ${filter === s ? "chosen" : ""}" data-action="filter" data-value="${s}">
      <b class="tile p${i}">${icon(["file-pen-line", "clock-3", "check-check"][i])}</b>
      <span>${s}<strong>${counts[i]}</strong></span></button>`,
            )
            .join("")}</div>`) +
      `<article><div class="tools"><label class="search">${icon("search")}<input id="query" aria-label="Search" placeholder="Search address, postcode or client" value="${esc(query)}"></label>
    ${props ? "" : `<select id="filter" aria-label="Filter status">${["All", ...statuses].map((s) => `<option value="${s}" ${s === filter ? "selected" : ""}>${s === "All" ? "All statuses" : s}</option>`).join("")}</select>`}</div><div id="rows"></div></article>`,
  );
  rows();
}
function rows() {
  const props = page === "properties";
  let data = (items.length ? [...items] : examples).sort((a, b) =>
    items.length ? b.updated - a.updated : 0,
  );
  const key = (r) => (r.address + r.postcode).toLowerCase().replace(/\s/g, "");
  if (props)
    data = data.filter(
      (r, i) => key(r) && data.findIndex((x) => key(x) === key(r)) === i,
    );
  data = data.filter(
    (r) =>
      (props || filter === "All" || r.status === filter) &&
      [r.address, r.postcode, r.client]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  $("#rows").innerHTML =
    `<div class="row labels"><span>Property</span><span>Client</span><span>${props ? "Next visit" : "Inspection date"}</span><span>${props ? "Action" : "Status"}</span></div>` +
    (data
      .map(
        (
          r,
        ) => `<button class="row" data-action="${props ? "repeat" : "open"}" data-value="${r.id}">
      <span class="site"><b class="house">${icon("house")}</b><span>${esc(r.address || "Untitled inspection")}<small>${journal.recoveredIds.has(r.id) ? "Recovered · " : ""}${esc(r.postcode || "No postcode")}</small></span></span>
      <span>${esc(r.client || "—")}</span><span>${dateText(props ? r.next : r.date)}</span>
      ${props ? "<span>New inspection</span>" : badge(r)}${icon("chevron-right")}</button>`,
      )
      .join("") || '<p class="empty">No matching records.</p>');
  icons();
}
function field(key, label, type = "text", r = active, path = key) {
  const attrs = `data-field="${path}"`;
  return `<label class="${type === "area" ? "wide" : ""}">${label}${
    type === "area"
      ? `<textarea rows="3" ${attrs}>${esc(r[key])}</textarea>`
      : `<input type="${type}" ${key === "cost" ? 'inputmode="decimal"' : ""} ${attrs} value="${esc(r[key])}">`
  }</label>`;
}
function reviewActions(r) {
  return r.status === "Draft"
    ? button("review", "Mark for review", "clipboard-check", "primary")
    : r.status === "In review"
      ? button("review", "Mark reviewed", "check", "primary")
      : "Reviewed locally · Edits reopen this draft.";
}
function edit() {
  page = "edit";
  const r = active;
  let body = "";
  if (step === 0)
    body = `<div class="grid">${field("address", "Property address")}${field("postcode", "Postcode")}
    ${field("client", "Client or landlord")}${field("inspector", "Inspector")}
    ${field("date", "Inspection date", "date")}${field("next", "Next visit (optional)", "date")}
    ${field("scope", "Extent and limitations", "area")}</div>`;
  if (step === 1 || step === 2) {
    const name = step === 1 ? "circuits" : "findings",
      label = step === 1 ? "circuit" : "observation";
    body =
      (step === 2 ? libraryPicker() : "") +
      r[name]
        .map((item, i) => {
          const input = (key, title, type) =>
            field(key, title, type, item, [name, i, key].join("."));
          return `<div class="entry"><div class="line"><h3>${label} ${i + 1}</h3>${button("remove", "Remove", "trash-2", "link", i)}</div>
        <div class="grid">${
          step === 1
            ? input("name", "Board / circuit reference") +
              Object.entries(measurements)
                .map(([key, label]) => input(key, label))
                .join("") +
              input("result", "Test notes and readings with units", "area")
            : input("note", "Inspector observation", "area") +
              writingButton(i) +
              input("work", "Proposed remedial work") +
              input("cost", "Estimate (£)") +
              (entriesOf("price").length
                ? button("apply-price", "Apply selected price", "tag", "", i)
                : "")
        }${step === 2 ? evidence(item, i) : ""}</div></div>`;
        })
        .join("") +
      button("add", "Add " + label, "plus");
  }
  if (step === 3)
    body =
      field("summary", "Inspector summary for the client", "area") +
      writingButton("summary") +
      team.controls() +
      commercialControls(r) +
      `<div class="tools">${["Report", "Estimate"].map((t) => button("document", t, "", documentType === t ? "selected" : "", t)).join("")}${button("print", "Print / Save PDF", "printer")}</div>
    <div id="paper">${paper(r)}</div><div class="tools" id="reviewActions">${reviewActions(r)}</div>`;
  show(
    "Inspection",
    button("list", "All inspections", "arrow-left", "link") +
      `<div class="heading"><h1>${esc(r.address || "New inspection")}</h1><div id="badge">${badge(r)}</div></div>
    <div class="steps">${steps.map((title, i) => button("step", i + 1 + "  " + title, "", step === i ? "selected" : "", i)).join("")}</div>
    <article class="editor"><h2>${steps[step]}</h2>${body}</article>
    <div class="line bottom">${button("delete", "Delete inspection", "trash-2", "link danger")}
    ${step < 3 ? button("step", "Next", "arrow-right", "primary", step + 1) : button("list", "Done", "check", "primary")}</div>
    <p>Working notes only. No official certificate or electrical sign-off is issued.</p>`,
  );
}
function paper(r) {
  if (/^[QI]\d+$/.test(documentType)) return businessPaper(r);
  const report = documentType === "Report";
  let total = 0,
    incomplete = false;
  const lines = r.findings
    .map((f, i) => {
      if (report)
        return `<div class="finding"><b>Observation ${i + 1}</b><p>${esc(f.note || "No note recorded")}</p>${f.work ? "<small>Proposed work</small><p>" + esc(f.work) + "</p>" : ""}${evidence(f)}</div>`;
      const price = pence(f.cost);
      if (price === null || !f.work.trim()) incomplete = true;
      total += price || 0;
      return `<p>${esc(f.work || "Work unspecified")} · ${price === null ? "Price required" : money(price)}</p>`;
    })
    .join("");
  return `<div class="letter"><div class="mast"><strong>SPARKFLOW / WORKING DRAFT</strong>
    <h2>${report ? "Electrical inspection notes" : "Remedial estimate"}</h2>
    ${dateText(r.date)}</div><div class="parties"><div><small>PROPERTY</small><p>${esc(r.address)}<br>${esc(r.postcode)}</p></div><div><small>CLIENT</small><p>${esc(r.client)}</p></div><div><small>INSPECTOR</small><p>${esc(r.inspector)}</p></div></div>
    ${
      report
        ? `<h3>Scope</h3><p>${esc(r.scope)}</p><h3>Circuits</h3>${r.circuits.map((c) => `<div class="finding"><b>${esc(c.name || "Unlabelled circuit")}</b><p>${esc(c.result)}</p><dl>${circuitDetails(c)}</dl></div>`).join("")}
      <h3>Observations</h3>`
        : ""
    }${lines || "<p>No observations recorded.</p>"}
    ${
      report
        ? `<h3>Summary</h3><p>${esc(r.summary)}</p><p>Next visit · ${dateText(r.next)}</p>`
        : `<h3>${incomplete || !r.findings.length ? "Estimate incomplete" : "Estimated total · " + money(total)}</h3>`
    }
    <small>Working draft only. This document is not an electrical certificate, formal EICR or safety assessment.</small></div>`;
}
function backup() {
  page = "backup";
  active = null;
  show(
    "Backups",
    heading("Backups", "Keep a separate copy of your work.") +
      `<article class="editor">
    <h2>${items.length} local inspection${items.length === 1 ? "" : "s"}</h2>
    <p>Records live only in this browser profile. Clearing site data or moving the app could make them inaccessible. Export regularly and keep the unencrypted file private.</p>
    <div class="tools">${button("export", "Export JSON", "download", "primary")}${button("import", "Restore copies", "upload")}</div>
    <p>Exports include customers, properties and library entries. Restoring creates copies and makes every imported inspection a draft. Existing records are preserved.</p></article>`,
  );
}
function confirmAction(message, label) {
  modal.oncancel = null;
  modal.innerHTML = `<form method="dialog"><h2>${esc(message)}</h2><div class="line"><button value="cancel" autofocus>Cancel</button><button class="primary" value="ok">${esc(label)}</button></div></form>`;
  modal.returnValue = "";
  modal.showModal();
  return new Promise((resolve) => {
    modal.onclose = () => resolve(modal.returnValue === "ok");
  });
}
$("#import").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file || page !== "backup") return;
  // Keep navigation from replacing the active screen during file I/O.
  $("main").inert = $("aside").inert = true;
  try {
    const data = JSON.parse(await file.text());
    const entries = [2, 3].includes(data.sparkflow)
      ? copyCatalog(data.catalog)
      : [];
    const copies = restore(
      [2, 3].includes(data.sparkflow)
        ? { sparkflow: 1, items: data.items }
        : data,
      {
        blank,
        circuit,
        finding,
      },
    );
    if (
      !(await confirmAction(
        "Restore " +
          copies.length +
          " draft copies and " +
          entries.length +
          " directory or library entries?",
        "Restore",
      ))
    )
      return;
    await records.addMany(copies, entries);
    catalog = catalog.concat(entries);
    items = items.concat(copies);
    backup();
    setStatus("Restored locally");
  } catch {
    alert("Could not restore. Check the backup file and available storage.");
  } finally {
    $("main").inert = $("aside").inert = false;
  }
};
document.addEventListener("input", (e) => {
  const el = e.target;
  if (el.id === "query") {
    query = el.value;
    return rows();
  }
  if (el.id === "filter") {
    filter = el.value;
    return rows();
  }
  if (!el.dataset.field) return;
  if (el.dataset.field === "address")
    screenRoot.querySelector("h1").textContent = el.value || "New inspection";
  const path = el.dataset.field.split("."),
    key = path.pop();
  path.reduce((obj, k) => obj[k], active)[key] = el.value;
  const previous = active.status;
  changed();
  if (step === 3) {
    $("#paper").innerHTML = paper(active);
    if (previous !== active.status) {
      $("#reviewActions").innerHTML = reviewActions(active);
      icons();
    }
  }
});
function download(data, suffix = "") {
  saveFile(
    new Blob([JSON.stringify(data)], { type: "application/json" }),
    dateKey() + suffix + ".sparkflow.json",
  );
}
function saveFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function act(action, value) {
  await saves.drain();
  if (saves.dirty) {
    if (action === "retry") return persist();
    if (action === "recover")
      return download({ sparkflow: 3, items: [active], catalog: [] }, "-draft");
    $("#recovery").scrollIntoView({ block: "center" });
    $('#recovery [data-action="retry"]').focus();
    return;
  }
  const record = [...items, ...examples].find((i) => i.id === value);
  const group = step === 1 ? "circuits" : "findings";
  const entry = catalog.find((c) => c.id === value);
  switch (action) {
    case "simulate":
    case "team":
    case "signout":
    case "invite":
    case "submit-team":
    case "inspect-team":
    case "checkout":
    case "decide":
    case "pending":
    case "fork":
      return team.act(action, value);
    case "wording":
      return writingReview(value);
    case "sales":
      return sales();
    case "sale": {
      const [id, i] = value.split("|");
      active = items.find((item) => item.id === id);
      documentType = (active.offers[i].invoice ? "I" : "Q") + i;
      step = 3;
      edit();
      return;
    }
    case "agenda":
      return agenda();
    case "calendar":
      return calendarFile(record);
    case "resume":
      return act("open", value);
    case "remove-photo":
      if (await confirmAction("Remove this photo and caption?", "Remove")) {
        delete active.findings[value].photo;
        delete active.findings[value].caption;
        changed();
        edit();
      }
      return;
    case "directory":
    case "library":
      page = action;
      directory();
      break;
    case "create-entry":
      return entryForm(value);
    case "edit-entry":
      return entryForm(entry.kind, entry);
    case "delete-entry":
      return deleteEntry(entry);
    case "visit":
      active = {
        ...blank(),
        address: entry.address,
        postcode: entry.postcode,
        client: customerName(entry.customerId),
      };
      items.push(active);
      step = 0;
      documentType = "Report";
      persist();
      edit();
      break;
    case "apply-price": {
      const price = catalog.find((row) => row.id === $("#price").value);
      const target = active.findings[Number(value)];
      if (
        !(await confirmAction(
          "Set work and price to " +
            price.work +
            " · " +
            money(pence(price.cost)) +
            "? The observation note will be kept.",
          "Apply",
        ))
      )
        return;
      target.work = price.work;
      target.cost = price.cost;
      changed();
      edit();
      break;
    }
    case "use-entry": {
      const source = catalog.find((c) => c.id === $("#" + value).value);
      active.findings.push({
        note: source.note ?? "",
        work: source.work,
        cost: source.cost,
      });
      changed();
      edit();
      break;
    }
    case "list":
    case "properties":
      page = action;
      query = "";
      filter = "All";
      list();
      break;
    case "filter":
      filter = filter === value ? "All" : value;
      list();
      break;
    case "backup":
      backup();
      break;
    case "import":
      $("#import").click();
      break;
    case "export":
      download(await records.snapshot());
      break;
    case "new":
    case "repeat":
    case "open":
      if (record?.sample) {
        if (
          !(await confirmAction(
            "Create a local draft from this example?",
            "Create copy",
          ))
        )
          return;
      }
      if (action === "open" && !record.sample) active = record;
      else {
        active = blank();
        if (record)
          for (const k of ["address", "postcode", "client", "inspector"])
            active[k] = record[k];
        items.push(active);
        persist();
      }
      step = 0;
      documentType = "Report";
      edit();
      break;
    case "step":
      step = Number(value);
      edit();
      break;
    case "add":
      active[group].push(step === 1 ? { ...circuit } : { ...finding });
      changed();
      edit();
      screenRoot
        .querySelector(
          ".entry:last-of-type input, .entry:last-of-type textarea",
        )
        ?.focus();
      break;
    case "remove":
      if (await confirmAction("Remove this entry?", "Remove")) {
        active[group].splice(Number(value), 1);
        changed();
        edit();
      }
      break;
    case "delete":
      if (active.offers?.some((q) => !q.archived))
        return alert(
          "Keep inspections with saved quotations for your records.",
        );
      if (
        await confirmAction("Permanently delete this inspection?", "Delete")
      ) {
        $("main").inert = $("aside").inert = true;
        try {
          await records.save(active, true);
        } catch (error) {
          setStatus(
            error instanceof RevisionConflict
              ? "Delete blocked · reload to check changes"
              : "Delete failed · check storage",
            true,
          );
          return;
        } finally {
          $("main").inert = $("aside").inert = false;
        }
        items = items.filter((i) => i !== active);
        page = "list";
        query = "";
        filter = "All";
        list();
      }
      break;
    case "review":
      if (
        ![
          "address",
          "postcode",
          "client",
          "inspector",
          "date",
          "scope",
          "summary",
        ].every((k) => active[k].trim())
      ) {
        alert(
          "Complete all site details except next visit and add an inspector summary first.",
        );
        return;
      }
      active.status = active.status === "Draft" ? "In review" : "Reviewed";
      active.updated = Date.now();
      persist();
      edit();
      break;
    case "quote":
    case "advance":
      return commercialAction(action, value);
    case "document":
      documentType = value;
      edit();
      break;
    case "print":
      window.print();
      break;
  }
}
async function start() {
  try {
    await records.open(() =>
      setStatus("Close other SparkFlow tabs to upgrade", true),
    );
    catalog = await records.catalog();
    items = await records.all();
    const recovery = await journal.start(items, { blank, circuit, finding });
    if (recovery.count || recovery.failed) {
      $("#recovered").textContent =
        (recovery.count
          ? `Recovered ${recovery.count} separate ${recovery.count === 1 ? "draft" : "drafts"}. Check Inspections before importing a backup. `
          : "") +
        (recovery.failed
          ? "Automatic recovery incomplete. Check browser storage and reopen SparkFlow."
          : "");
      $("#recovered").hidden = false;
    }
    setStatus("Local storage ready");
    list();
    document.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-action]");
      if (b)
        act(b.dataset.action, b.dataset.value).catch(() =>
          setStatus("Action failed · reload to check records", true),
        );
    });
  } catch {
    setStatus("Storage unavailable", true);
    screenRoot.textContent = "Open in a browser with local storage enabled.";
  }
}
start();
if (location.protocol !== "file:" && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("./sw.js", { updateViaCache: "none" })
    .then(() => navigator.serviceWorker.ready)
    .then(() => {
      $("#offline").textContent = "Offline app ready · ";
    })
    .catch(() => {
      $("#offline").textContent = "Offline launch unavailable · ";
    });
}
