"use strict";
// The local directory is independent of sign-in. Only explicitly submitted
// snapshots enter the queue. Every retry is bound to the originating account.
const team = (() => {
  const enabled = location.protocol !== "file:";
  let account = null,
    history = [],
    selected = null;
  const nav = document.querySelector("#team-nav");
  nav.hidden = !enabled;
  if (!enabled) nav.remove();
  const failures = {
    402: "Test plan paused. Shared work is read-only.",
    401: "Please sign in again.",
    403: "Access denied or invitation expired.",
    409: "Check available seats, username or version. Refresh Team before retrying.",
    422: "Complete the inspection details and summary first.",
    429: "Too many attempts. Try again later.",
    413: "Submission too large.",
  };
  async function request(action, data = {}, user = account) {
    const response = await fetch("/api/" + action, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(user ? { Authorization: "Bearer " + user.token } : {}),
      },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) {
      if (response.status === 401 && user === account) account = null;
      throw Object.assign(
        Error(failures[response.status] || "Team service unavailable."),
        { status: response.status },
      );
    }
    const result = await response.json();
    if (user) user.backedUp = result.backedUp;
    return result;
  }
  let opening;
  function localQueue(user, operation) {
    opening ??= new Promise((resolve, reject) => {
      const req = indexedDB.open("sparkflow-outbox", 1);
      req.onupgradeneeded = () =>
        req.result.createObjectStore("links", { keyPath: ["user", "local"] });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return opening.then(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction("links", "readwrite");
          const request = operation(tx.objectStore("links"), user.id);
          tx.oncomplete = () => resolve(request.result);
          tx.onabort = () => reject(tx.error);
        }),
    );
  }
  const links = (user) =>
    localQueue(user, (store, id) =>
      store.getAll(IDBKeyRange.bound([id, ""], [id, "\uffff"])),
    );
  const put = (user, link) => localQueue(user, (store) => store.put(link));
  const exclusive = (user, fn) =>
    navigator.locks.request("sparkflow-publish:" + user.id, fn);
  async function flush(user) {
    return exclusive(user, async () => {
      for (const link of await links(user)) {
        if (!link.pending || link.conflict) continue;
        try {
          const reply = await request("submit", link.pending, user);
          link.version = reply.version;
          delete link.pending;
        } catch (error) {
          if (error.status !== 409) throw error;
          link.conflict = true;
        }
        await put(user, link);
      }
    });
  }
  async function submit() {
    const user = account;
    let notes;
    try {
      notes = reviewNotes(active);
    } catch {
      return alert(
        "Complete all site details except next visit and enter a summary before submission.",
      );
    }
    const local = active.id;
    if (
      !(await confirmAction(
        "Share this snapshot including photos and prices with " +
          user.name +
          "’s firm for internal review?",
        "Queue snapshot",
      ))
    )
      return;
    await exclusive(user, async () => {
      const link = (await links(user)).find((link) => link.local === local) ?? {
        user: user.id,
        local,
        job: crypto.randomUUID(),
        version: 0,
      };
      if (link.pending) throw Error("A snapshot is pending. Check Team first.");
      link.pending = {
        job: link.job,
        version: link.version,
        op: crypto.randomUUID(),
        notes,
      };
      await put(user, link);
    });
    setStatus("Queued locally");
    await dashboard();
  }
  function login() {
    show(
      "Team",
      heading(
        "Team workspace",
        "Local pilot · use fictitious data on a private device only.",
      ) +
        `<article class="editor"><p>Sign-in controls shared submissions only. Local inspections, directory and backups remain visible in this browser profile.</p>
    <form id="team-login" class="entry-form">
    <label>Username<input name="name" required pattern="[a-z0-9_.\\-]{3,48}" autocomplete="username"></label>
    <label>Passphrase (12+ characters)<input name="password" type="password" required minlength="12" maxlength="256" autocomplete="current-password"></label>
    <label>Invitation for new members (optional)<input name="invite" autocomplete="off"></label>
    <p>Register without an invitation to start a separate firm. Use lowercase usernames.</p>
    <div class="actions"><button class="primary" value="login">Sign in</button><button value="register">Register</button></div>
    <p role="alert" class="error"></p></form></article>`,
    );
    const form = $("#team-login");
    form.onsubmit = async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form));
      form.inert = true;
      try {
        account = await request(e.submitter.value, data);
        if (page === "team") await dashboard();
      } catch (error) {
        form.querySelector(".error").textContent = error.message;
      } finally {
        form.inert = false;
      }
    };
  }
  async function dashboard() {
    page = "team";
    active = null;
    selected = null;
    const user = account;
    if (!user) return login();
    show("Team", "<p>Checking submissions…</p>");
    let problem = "";
    try {
      try {
        await flush(user);
      } catch (error) {
        if (error.status !== 402) throw error;
      }
      const listing = await request("history", {}, user);
      history = listing.rows;
      user.plan = listing.plan;
    } catch (error) {
      problem = error.status
        ? error.message
        : "Team offline. Queued work stays on this device.";
    }
    if (page !== "team") return;
    if (!account) return login();
    const pending = (await links(user)).filter((link) => link.pending);
    if (page !== "team" || account !== user) return;
    show(
      "Team",
      heading(
        "Team workspace",
        user.name + " · " + user.role + " · Internal review only",
        button("team", "Refresh", "refresh-cw"),
      ) +
        `<div class="actions">${button("signout", "Sign out", "log-out")}${user.role === "owner" ? ["inspector", "supervisor"].map((role) => button("invite", "Invite " + role, "user-plus", "", role)).join("") : ""}</div>
    <p id="invite-code"></p>
    ${user.plan ? planPanel(user) : ""}
    <p>Only submitted versions are shared. Local records remain on this device after sign-out.</p>
    <p role="status">${esc(problem)} ${user.backedUp ? "" : "Team backup unavailable."}</p>
    <h2>Pending submissions · ${pending.length}</h2>
    ${pending.map((link) => `<article class="editor"><strong>${esc(link.pending.notes.address)}</strong><p>${link.conflict ? "Newer version exists. Keep both by submitting a separate inspection." : "Waiting for connection. Refresh to retry."}</p><div class="actions">${button("pending", "Download copy", "download", "", link.local)}${link.conflict ? button("fork", "Submit separately", "copy", "", link.local) : ""}</div></article>`).join("")}
    <h2>Submission history</h2><article class="editor">${problem ? "History unavailable." : history.map((row, i) => `<div class="catalog-row"><div><strong>${esc(row.address)}</strong><p>v${row.version} · ${esc(row.name)} · ${esc(row.decision || "Awaiting review")} ${esc(row.reviewer || "")}</p></div>${button("inspect-team", "View", "eye", "", i)}</div>`).join("") || "Submit an inspection from Review to begin."}</article>`,
    );
  }
  function planPanel(user) {
    const { state, seats, used } = user.plan;
    return `<details class="business"><summary>Test plan · ${state} · ${used}/${seats} seats</summary>
     <p>Simulation only. No payments are taken. Past due and cancelled firms retain read access. Queued changes wait until reactivation.</p>
     ${user.role === "owner" ? '<label>Seats<input id="seats" type="number" min="' + used + '" max="100" value="' + seats + '"></label><div class="actions">' + ["Active", "Past due", "Cancelled"].map((state) => button("simulate", state, "", "", state)).join("") + "</div>" : ""}
    </details>`;
  }
  async function inspect(index) {
    const row = history[index],
      user = account;
    const { notes } = await request("read", {
      job: row.job,
      version: row.version,
    });
    if (page !== "team" || account !== user) return;
    selected = { row, notes: reviewNotes(notes) };
    documentType = "Report";
    const canDecide =
      user.role !== "inspector" &&
      row.author !== user.id &&
      !row.decision &&
      !history.some((r) => r.job === row.job && r.version > row.version);
    show(
      "Team",
      heading(
        "Submission v" + row.version,
        "Internal review only · " + (row.decision || "Pending"),
        button("team", "Team", "arrow-left"),
      ) +
        `<article class="editor"><div id="paper">${paper(selected.notes)}</div>
    <p>${esc(row.comment)}</p><div class="actions">${button("checkout", "Copy to local drafts", "copy")}${button("print", "Print notes", "printer")}</div>
    ${canDecide ? '<label>Review comment<textarea maxlength="2000" id="decision"></textarea></label><div class="actions">' + button("decide", "Return", "undo", "", "Returned") + button("decide", "Approve notes", "check", "primary", "Approved") + "</div>" : ""}</article>`,
    );
  }
  async function act(action, value) {
    const user = account;
    try {
      switch (action) {
        case "team":
          return await dashboard();
        case "submit-team":
          return await submit();
        case "inspect-team":
          return await inspect(value);
        case "signout":
          account = null;
          history = [];
          selected = null;
          login();
          await request("logout", {}, user);
          return;
        case "simulate": {
          const seats = $("#seats").valueAsNumber;
          if (!$("#seats").reportValidity() || !Number.isInteger(seats)) return;
          await request("simulate", {
            state: value,
            seats,
            version: user.plan.revision,
            event: crypto.randomUUID(),
          });
          break;
        }
        case "invite": {
          const reply = await request("invite", { role: value });
          if ($("#invite-code") && account === user)
            $("#invite-code").textContent =
              "Single-use invitation · expires in one hour · " + reply.invite;
          return;
        }
        case "checkout": {
          const { row, notes } = selected;
          const draft = { ...blank(), ...notes, revision: 1 };
          await put(user, {
            local: draft.id,
            user: user.id,
            job: row.job,
            version: row.version,
          });
          await records.addMany([draft]);
          items.push(draft);
          active = draft;
          step = 0;
          edit();
          return;
        }
        case "decide": {
          const { job, version } = selected.row;
          const comment = $("#decision").value;
          if (
            !(await confirmAction(
              "Record this internal decision on version " + version + "?",
              "Confirm",
            ))
          )
            return;
          await request("decide", { job, version, decision: value, comment });
          break;
        }
        case "pending":
        case "fork":
          await exclusive(user, async () => {
            const link = (await links(user)).find((l) => l.local === value);
            if (!link?.pending) return;
            if (action === "pending")
              return download(
                { sparkflow: 3, items: [link.pending.notes], catalog: [] },
                "-pending",
              );
            if (!link.conflict) return;
            link.job = crypto.randomUUID();
            link.version = 0;
            link.conflict = false;
            Object.assign(link.pending, {
              job: link.job,
              version: 0,
              op: crypto.randomUUID(),
            });
            await put(user, link);
          });
          break;
      }
      if (page === "team") await dashboard();
    } catch (error) {
      alert(error.message);
      if (!account && page === "team") login();
    }
  }
  window.addEventListener("online", () => {
    if (account)
      flush(account).catch(() =>
        setStatus("Check Team for pending work", true),
      );
  });
  return {
    act,
    controls: () =>
      enabled && account ? button("submit-team", "Submit to team", "send") : "",
  };
})();
