"use strict";

const measurements = {
  location: "Location / description",
  protection: "Protective device",
  rating: "Rating (A)",
  continuity: "Continuity (Ω)",
  insulation: "Insulation resistance (MΩ)",
  impedance: "Loop impedance (Ω)",
  trip: "RCD trip time (ms)",
};
function circuitDetails(c) {
  return Object.entries(measurements)
    .filter(([k]) => c[k])
    .map(
      ([key, label]) =>
        "<div><dt>" + label + "</dt><dd>" + esc(c[key]) + "</dd></div>",
    )
    .join("");
}

function dueVisits() {
  const limit = new Date();
  limit.setDate(limit.getDate() + 30);
  return items
    .filter((r) => r.next && r.next <= dateKey(limit))
    .sort((a, b) => a.next.localeCompare(b.next));
}
function overview() {
  const upcoming = dueVisits();
  const recent = items
    .filter((r) => r.status === "Draft")
    .sort((a, b) => b.updated - a.updated)[0];
  return `<div class="overview">
  <div><small>${icon("calendar-days")} ${dateText(dateKey())}</small>
  <h2>${recent ? "Continue your inspection" : "Ready for a new visit"}</h2>
  ${recent ? button("resume", recent.address || "Untitled inspection", "arrow-right", "resume", recent.id) : button("new", "Start inspection", "plus", "resume")}</div>
  <button class="due" data-action="agenda">${icon("calendar-clock")}<span><strong>${upcoming.length}</strong> visits due within 30 days<br><small>${upcoming.filter((r) => r.next < dateKey()).length} overdue</small></span>${icon("chevron-right")}</button></div>`;
}
function agenda() {
  page = "agenda";
  active = null;
  const visits = items
    .filter((r) => r.next)
    .sort((a, b) => a.next.localeCompare(b.next));
  show(
    "Visits",
    heading(
      "Inspection reminders",
      "Scheduled here from the next visit date. Import a reminder into your calendar for alerts.",
      button("list", "Inspections", "arrow-left"),
    ) +
      '<article class="editor">' +
      (visits
        .map(
          (r) =>
            `<div class="catalog-row"><div><strong>${esc(r.address || "Untitled inspection")}</strong><p>${esc(r.client)} · ${dateText(r.next)} ${r.next < dateKey() ? "· Overdue" : ""}</p></div><div class="actions">${button("open", "Edit date", "pencil", "", r.id)}${button("calendar", "Calendar file", "calendar-plus", "", r.id)}</div></div>`,
        )
        .join("") || "<p>No next visits scheduled.</p>") +
      "</article>",
  );
}
function calendarFile(r) {
  const clean = (value) =>
    value
      .replace(/\\/g, "\\\\")
      .replace(/[\r\n]+/g, " ")
      .replace(/[,;]/g, "\\$&");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//SparkFlow//Visits//EN",
    "BEGIN:VEVENT",
    "UID:" + r.id + "@sparkflow.local",
    "SEQUENCE:" + r.revision,
    "DTSTAMP:" +
      new Date().toISOString().replace(/[-:]/g, "").split(".")[0] +
      "Z",
    "DTSTART;VALUE=DATE:" + r.next.replaceAll("-", ""),
    "SUMMARY:Inspection · " + clean(r.address),
    "LOCATION:" + clean(r.address + " " + r.postcode),
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:Inspection tomorrow",
    "TRIGGER:-P1D",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ];
  const encoder = new TextEncoder();
  const body = lines
    .map((line) => {
      let folded = "",
        bytes = 0;
      for (const char of line) {
        const n = encoder.encode(char).length;
        if (bytes + n > 74) {
          folded += "\r\n ";
          bytes = 1;
        }
        folded += char;
        bytes += n;
      }
      return folded;
    })
    .join("\r\n");
  saveFile(
    new Blob([body], { type: "text/calendar" }),
    r.next + "-inspection.ics",
  );
}
function evidence(f, index) {
  if (!f.photo)
    return index === undefined
      ? ""
      : `<label class="wide">Attach photo (JPEG, PNG or WebP)<input type="file" data-photo="${index}" accept="image/jpeg,image/png,image/webp"></label>`;
  return `<figure class="wide"><img src="${esc(f.photo)}" alt="Observation evidence">${index === undefined ? "<figcaption>" + esc(f.caption) + "</figcaption>" : field("caption", "Photo caption", "text", f, "findings." + index + ".caption") + button("remove-photo", "Remove photo", "trash-2", "link danger", index)}</figure>`;
}
document.addEventListener("change", async (event) => {
  const input = event.target;
  if (input.dataset.photo === undefined || !input.files?.length) return;
  const file = input.files[0],
    target = active.findings[Number(input.dataset.photo)];
  input.value = "";
  $("main").inert = $("aside").inert = true;
  let image;
  try {
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 15000000
    )
      throw Error();
    image = await createImageBitmap(file);
    const scale = Math.min(1, 1280 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const photo = canvas.toDataURL("image/jpeg", 0.78);
    checkPhotoBudget([...active.findings, { photo }]);
    target.photo = photo;
    target.caption = "";
    changed();
    edit();
  } catch {
    alert(
      "Photo not attached. Use a valid image up to 15 MB. Total compressed photos must fit 2 MB per inspection.",
    );
  } finally {
    image?.close();
    $("main").inert = $("aside").inert = false;
  }
});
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
