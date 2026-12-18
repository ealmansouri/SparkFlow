"use strict";
let wordingAvailable = false;
if (location.hostname === "127.0.0.1") {
  fetch("/api/wording")
    .then((r) => {
      wordingAvailable = r.status === 204;
    })
    .catch(() => {});
}
function writingButton(key) {
  return wordingAvailable
    ? button("wording", "Review wording", "pen-line", "", key)
    : "";
}
function writingReview(key) {
  const target = key === "summary" ? active : active.findings[Number(key)];
  const fieldName = key === "summary" ? "summary" : "note";
  const note = target[fieldName];
  if (!note.trim() || note.length > 1500)
    return alert("Enter a note of up to 1,500 characters first.");
  const cancel = new AbortController();
  modal.innerHTML = `<form method="dialog" class="entry-form"><h2>Review wording</h2><p>Only the text below goes to the local model. Check facts, units and meaning. This is not technical guidance.</p>
 <p class="original">${esc(note)}</p><p role="status"></p><div id="suggestion"></div>
 <div class="actions"><button value="cancel" autofocus>Keep original</button><button type="button" class="primary">Suggest wording</button></div></form>`;
  modal.oncancel = null;
  modal.onclose = () => cancel.abort();
  modal.showModal();
  const status = modal.querySelector('[role="status"]'),
    submit = modal.querySelector(".primary");
  submit.onclick = async () => {
    submit.disabled = true;
    status.textContent = "Checking wording locally…";
    try {
      const res = await fetch("/api/wording", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note }),
        signal: cancel.signal,
      });
      if (!res.ok) throw Error();
      const { suggestion } = await res.json();
      if (cancel.signal.aborted) return;
      status.textContent = "Check every change before applying.";
      const input = modal.querySelector("#suggestion");
      input.innerHTML =
        '<label>AI suggestion<textarea rows="5"></textarea></label>';
      const text = input.querySelector("textarea");
      text.value = suggestion;
      submit.textContent = "Apply wording";
      submit.disabled = false;
      submit.onclick = () => {
        if (!text.value.trim() || target[fieldName] !== note) return;
        target[fieldName] = text.value.trim();
        modal.close();
        changed();
        edit();
      };
    } catch {
      status.textContent =
        "No suggestion available. Check the local model or revise the note. Original kept.";
      submit.disabled = false;
    }
  };
}
